import getStroke from 'perfect-freehand';
import type {
  CanvasShape,
  CursorMarker,
  InkPoint,
  InkStroke,
  PageViewport,
  PenId,
  ProjectCanvasPage,
  ThemePalette,
} from '../../types/index.ts';
import { getFreehandOptionsForPen, getSvgPathFromStrokeOutline } from './pens.ts';
import type { SelectionBounds } from './selection.ts';
import { drawCanvasShape } from './shapes.ts';
import { drawTemplateLayer } from './templates.ts';

function applyViewportTransform(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  viewHeight: number,
  dpr: number,
  viewport: PageViewport,
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(viewWidth / 2, viewHeight / 2);
  ctx.scale(viewport.zoom, viewport.zoom);
  ctx.translate(-viewport.panX, -viewport.panY);
}

/**
 * Deterministic lightweight hash used for pencil grain so strokes never shimmer
 * or flicker between redraws.
 */
function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeSeededRandom(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Always paints the dedicated opaque page background & template layer beneath
 * ink and shapes so erasing can never damage template lines.
 */
export function drawPageBackground(
  ctx: CanvasRenderingContext2D,
  page: Pick<ProjectCanvasPage, 'width' | 'height' | 'template' | 'customTemplate'>,
  palette: Pick<ThemePalette, 'page' | 'grid' | 'strongBorder' | 'accent' | 'text'>,
): void {
  drawTemplateLayer(ctx, page, palette);
}

function drawDashedOrEvenPath(
  ctx: CanvasRenderingContext2D,
  stroke: InkStroke,
  dashed: boolean,
): void {
  const pts = stroke.points;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.colour;
  ctx.lineWidth = Math.max(1, stroke.width);
  if (dashed) {
    ctx.setLineDash([Math.max(5, stroke.width * 2.4), Math.max(5, stroke.width * 2)]);
  } else {
    ctx.setLineDash([]);
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
  } else {
    for (let i = 1; i < pts.length - 1; i += 1) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }
  ctx.stroke();
}

function drawPencilGrain(ctx: CanvasRenderingContext2D, stroke: InkStroke): void {
  const pts = stroke.points;
  const rand = makeSeededRandom(hashString(stroke.id));
  ctx.fillStyle = stroke.colour;
  const baseAlpha = Math.max(0.08, Math.min(1, stroke.opacity ?? 0.78));

  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const spread = Math.max(1.5, stroke.width * (stroke.pressureEnabled ? 0.65 + p.pressure * 0.9 : 1.0));
    const speckCount = Math.max(2, Math.min(5, Math.round(stroke.width * 0.9)));
    for (let k = 0; k < speckCount; k += 1) {
      const angle = rand() * Math.PI * 2;
      const dist = rand() * spread * 0.62;
      const r = 0.45 + rand() * 0.75;
      ctx.globalAlpha = baseAlpha * (0.28 + rand() * 0.42);
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(angle) * dist, p.y + Math.sin(angle) * dist, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * Draws a stroke using `perfect-freehand` polygon outlines where expressive
 * pressure/taper or non-self-darkening highlighter fill is required.
 */
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: InkStroke): void {
  const pts = stroke.points;
  if (pts.length === 0) return;

  const penId: PenId = stroke.penId ?? 'fountain';
  const opacity = Math.max(0.05, Math.min(1, stroke.opacity ?? (penId === 'highlighter' ? 0.36 : penId === 'pencil' ? 0.78 : 1)));
  const isDashed = stroke.lineStyle === 'dashed';
  const pressureEnabled = stroke.pressureEnabled ?? (penId === 'fountain' || penId === 'brush' || penId === 'pencil');

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.fillStyle = stroke.colour;
  ctx.strokeStyle = stroke.colour;

  // Single tap / dot
  if (pts.length === 1) {
    const p0 = pts[0];
    const r = Math.max(
      0.85,
      stroke.width * (pressureEnabled ? 0.45 + 0.55 * p0.pressure : 0.55),
    );
    ctx.beginPath();
    ctx.arc(p0.x, p0.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Dashed style or crisp ballpoint/shape-pen render with clean uniform line path.
  if (isDashed || penId === 'ballpoint' || penId === 'shape-pen') {
    drawDashedOrEvenPath(ctx, stroke, isDashed);
    ctx.restore();
    return;
  }

  // Highlighter: single closed polygon fill via Path2D so a self-crossing stroke NEVER darkens itself.
  const freehandInput = pts.map((p) => [p.x, p.y, pressureEnabled ? p.pressure : 0.5]);
  const options = getFreehandOptionsForPen(penId, stroke.width, pressureEnabled);
  const outline = getStroke(freehandInput, {
    ...options,
    last: true,
  });

  if (outline.length >= 3 && typeof Path2D !== 'undefined') {
    const pathData = getSvgPathFromStrokeOutline(outline);
    const path = new Path2D(pathData);
    ctx.fill(path, 'nonzero');
  } else {
    drawDashedOrEvenPath(ctx, stroke, false);
  }

  // Pencil adds deterministic graphite grain speckles along the stroke path.
  if (penId === 'pencil') {
    drawPencilGrain(ctx, stroke);
  }

  ctx.restore();
}

export function renderCommittedLayer(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  viewHeight: number,
  dpr: number,
  page: ProjectCanvasPage,
  viewport: PageViewport,
  palette: ThemePalette,
  transparentBackground = false,
): void {
  // Always paint outer workspace canvas background opaquely unless rendering above a DOM background image/GIF.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (transparentBackground) {
    ctx.clearRect(0, 0, viewWidth, viewHeight);
  } else {
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, viewWidth, viewHeight);
  }

  applyViewportTransform(ctx, viewWidth, viewHeight, dpr, viewport);
  if (!transparentBackground) {
    drawPageBackground(ctx, page, palette);
  }

  // Clip ink and shapes cleanly inside the page bounds.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, page.width, page.height);
  ctx.clip();

  for (const stroke of page.strokes) {
    drawStroke(ctx, stroke);
  }
  for (const shape of page.shapes ?? []) {
    drawCanvasShape(ctx, shape);
  }

  ctx.restore();
}

export interface LiveOverlayState {
  liveStroke: InkStroke | null;
  liveShape: CanvasShape | null;
  marqueeRect: { x1: number; y1: number; x2: number; y2: number } | null;
  lassoPoints: InkPoint[] | null;
  selectionBounds: SelectionBounds | null;
  hoverPoint: { x: number; y: number } | null;
  cursorMarker: CursorMarker;
  penColour: string;
  penWidth: number;
  isEraser: boolean;
  eraserRadiusPage: number;
  showToolCursor: boolean;
}

export const SELECTION_HANDLE_RADIUS = 7;
export const ROTATE_HANDLE_OFFSET = 28;

export function getSelectionHandlePoints(bounds: SelectionBounds, zoom: number) {
  const rotateOffset = ROTATE_HANDLE_OFFSET / Math.max(0.25, zoom);
  return {
    nw: { x: bounds.minX, y: bounds.minY },
    ne: { x: bounds.maxX, y: bounds.minY },
    se: { x: bounds.maxX, y: bounds.maxY },
    sw: { x: bounds.minX, y: bounds.maxY },
    rotate: { x: bounds.cx, y: bounds.minY - rotateOffset },
  };
}

export function renderLiveLayer(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  viewHeight: number,
  dpr: number,
  overlay: LiveOverlayState,
  page: ProjectCanvasPage,
  viewport: PageViewport,
  palette: ThemePalette,
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, viewWidth, viewHeight);

  const hasContent =
    (overlay.liveStroke && overlay.liveStroke.points.length > 0) ||
    overlay.liveShape !== null ||
    overlay.marqueeRect !== null ||
    (overlay.lassoPoints && overlay.lassoPoints.length > 1) ||
    overlay.selectionBounds !== null ||
    (overlay.hoverPoint !== null && overlay.showToolCursor);

  if (!hasContent) {
    return;
  }

  applyViewportTransform(ctx, viewWidth, viewHeight, dpr, viewport);
  const invZ = 1 / Math.max(0.25, viewport.zoom);

  // Clip active ink & shape previews to the page bounds.
  if (overlay.liveStroke || overlay.liveShape) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, page.width, page.height);
    ctx.clip();
    if (overlay.liveStroke) {
      drawStroke(ctx, overlay.liveStroke);
    }
    if (overlay.liveShape) {
      drawCanvasShape(ctx, overlay.liveShape);
    }
    ctx.restore();
  }

  // Marquee selection box
  if (overlay.marqueeRect) {
    const r = overlay.marqueeRect;
    const x = Math.min(r.x1, r.x2);
    const y = Math.min(r.y1, r.y2);
    const w = Math.abs(r.x2 - r.x1);
    const h = Math.abs(r.y2 - r.y1);
    ctx.save();
    ctx.fillStyle = palette.primary;
    ctx.globalAlpha = 0.1;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = palette.primary;
    ctx.lineWidth = 1.5 * invZ;
    ctx.setLineDash([6 * invZ, 4 * invZ]);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  // Lasso selection polygon
  if (overlay.lassoPoints && overlay.lassoPoints.length > 1) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(overlay.lassoPoints[0].x, overlay.lassoPoints[0].y);
    for (let i = 1; i < overlay.lassoPoints.length; i += 1) {
      ctx.lineTo(overlay.lassoPoints[i].x, overlay.lassoPoints[i].y);
    }
    ctx.closePath();
    ctx.fillStyle = palette.primary;
    ctx.globalAlpha = 0.1;
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = palette.primary;
    ctx.lineWidth = 1.75 * invZ;
    ctx.setLineDash([6 * invZ, 4 * invZ]);
    ctx.stroke();
    ctx.restore();
  }

  // Selection bounding box + resize corners + rotation handle
  if (overlay.selectionBounds) {
    const b = overlay.selectionBounds;
    const handles = getSelectionHandlePoints(b, viewport.zoom);
    const hr = SELECTION_HANDLE_RADIUS * invZ;

    ctx.save();
    ctx.strokeStyle = palette.primary;
    ctx.lineWidth = 1.5 * invZ;
    ctx.setLineDash([5 * invZ, 3 * invZ]);
    ctx.strokeRect(b.minX, b.minY, b.width, b.height);

    // Stem to rotation handle
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(b.cx, b.minY);
    ctx.lineTo(handles.rotate.x, handles.rotate.y);
    ctx.stroke();

    // Corner resize handles
    for (const pt of [handles.nw, handles.ne, handles.se, handles.sw]) {
      ctx.fillStyle = palette.surface;
      ctx.strokeStyle = palette.primary;
      ctx.lineWidth = 1.75 * invZ;
      ctx.fillRect(pt.x - hr * 0.75, pt.y - hr * 0.75, hr * 1.5, hr * 1.5);
      ctx.strokeRect(pt.x - hr * 0.75, pt.y - hr * 0.75, hr * 1.5, hr * 1.5);
    }

    // Rotation circle handle
    ctx.beginPath();
    ctx.arc(handles.rotate.x, handles.rotate.y, hr * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = palette.primary;
    ctx.fill();
    ctx.lineWidth = 1.5 * invZ;
    ctx.strokeStyle = palette.surface;
    ctx.stroke();
    ctx.restore();
  }

  // Hover tool cursor (eraser radius ring or pen-tip marker: dot / size circle / none)
  if (overlay.hoverPoint && overlay.showToolCursor) {
    const hp = overlay.hoverPoint;
    ctx.save();
    if (overlay.isEraser) {
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, overlay.eraserRadiusPage, 0, Math.PI * 2);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1.5 * invZ;
      ctx.setLineDash([4 * invZ, 3 * invZ]);
      ctx.stroke();
      ctx.fillStyle = palette.accent;
      ctx.globalAlpha = 0.08;
      ctx.fill();
    } else if (overlay.cursorMarker === 'dot') {
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, Math.max(2.5 * invZ, 2), 0, Math.PI * 2);
      ctx.fillStyle = overlay.penColour;
      ctx.fill();
      ctx.strokeStyle = palette.surface;
      ctx.lineWidth = 1 * invZ;
      ctx.stroke();
    } else if (overlay.cursorMarker === 'circle') {
      const r = Math.max(2.5 * invZ, overlay.penWidth * 0.5);
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = overlay.penColour;
      ctx.lineWidth = 1.4 * invZ;
      ctx.stroke();
      ctx.strokeStyle = palette.surface;
      ctx.lineWidth = 0.7 * invZ;
      ctx.globalAlpha = 0.65;
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function renderPageThumbnail(
  canvas: HTMLCanvasElement,
  page: ProjectCanvasPage,
  palette: ThemePalette,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = palette.page;
  ctx.fillRect(0, 0, w, h);

  const scale = Math.min(w / page.width, h / page.height);
  const offsetX = (w - page.width * scale) / 2;
  const offsetY = (h - page.height * scale) / 2;
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  drawPageBackground(ctx, page, palette);
  for (const stroke of page.strokes) {
    drawStroke(ctx, stroke);
  }
  for (const shape of page.shapes ?? []) {
    drawCanvasShape(ctx, shape);
  }
}
