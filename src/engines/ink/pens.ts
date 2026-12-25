import type {
  CursorMarker,
  EraserMode,
  InkPoint,
  PenId,
  PenPresetConfig,
  ShapeKind,
} from '../../types/index.ts';

export interface PenMeta {
  id: PenId;
  label: string;
  shortLabel: string;
  description: string;
}

export const PEN_META_LIST: readonly PenMeta[] = [
  {
    id: 'fountain',
    label: 'Fountain pen',
    shortLabel: 'Fountain',
    description: 'Width responds smoothly to pressure and writing speed.',
  },
  {
    id: 'ballpoint',
    label: 'Ballpoint pen',
    shortLabel: 'Ballpoint',
    description: 'Even, consistent width for neat notes and equations.',
  },
  {
    id: 'pencil',
    label: 'Pencil',
    shortLabel: 'Pencil',
    description: 'Soft graphite stroke with gentle grain texture.',
  },
  {
    id: 'brush',
    label: 'Brush',
    shortLabel: 'Brush',
    description: 'Expressive taper at the start and end of each stroke.',
  },
  {
    id: 'marker',
    label: 'Marker',
    shortLabel: 'Marker',
    description: 'Bold stroke for diagrams and headings.',
  },
  {
    id: 'highlighter',
    label: 'Highlighter',
    shortLabel: 'Highlighter',
    description: 'See-through tint that never darkens where a single stroke crosses itself.',
  },
  {
    id: 'shape-pen',
    label: 'Shape pen',
    shortLabel: 'Shape pen',
    description: 'Tidies rough lines, rectangles, circles, and triangles (Undo restores raw ink).',
  },
] as const;

export const DEFAULT_PEN_PRESETS: Record<PenId, PenPresetConfig> = {
  fountain: {
    colour: '#1F4E8C',
    width: 4,
    opacity: 1,
    pressureEnabled: true,
    lineStyle: 'solid',
  },
  ballpoint: {
    colour: '#1B2430',
    width: 2.5,
    opacity: 1,
    pressureEnabled: false,
    lineStyle: 'solid',
  },
  pencil: {
    colour: '#4A5868',
    width: 3.5,
    opacity: 0.78,
    pressureEnabled: true,
    lineStyle: 'solid',
  },
  brush: {
    colour: '#1B2430',
    width: 8,
    opacity: 1,
    pressureEnabled: true,
    lineStyle: 'solid',
  },
  marker: {
    colour: '#B93A30',
    width: 9,
    opacity: 0.92,
    pressureEnabled: false,
    lineStyle: 'solid',
  },
  highlighter: {
    colour: '#F2C14E',
    width: 22,
    opacity: 0.36,
    pressureEnabled: false,
    lineStyle: 'solid',
  },
  'shape-pen': {
    colour: '#1F4E8C',
    width: 3,
    opacity: 1,
    pressureEnabled: false,
    lineStyle: 'solid',
  },
};

export const ERASER_SIZES = [8, 16, 28, 44] as const;

export const CURSOR_MARKER_OPTIONS: { id: CursorMarker; label: string }[] = [
  { id: 'dot', label: 'Dot' },
  { id: 'circle', label: 'Size circle' },
  { id: 'none', label: 'None' },
];

export const ERASER_MODE_OPTIONS: { id: EraserMode; label: string }[] = [
  { id: 'partial', label: 'Partial (split)' },
  { id: 'object', label: 'Whole object' },
];

export const DEFAULT_SELECTED_SHAPE: ShapeKind = 'rectangle';

export function clonePenPresets(
  presets: Record<PenId, PenPresetConfig>,
): Record<PenId, PenPresetConfig> {
  return {
    fountain: { ...presets.fountain },
    ballpoint: { ...presets.ballpoint },
    pencil: { ...presets.pencil },
    brush: { ...presets.brush },
    marker: { ...presets.marker },
    highlighter: { ...presets.highlighter },
    'shape-pen': { ...presets['shape-pen'] },
  };
}

export function getFreehandOptionsForPen(
  penId: PenId,
  width: number,
  pressureEnabled: boolean,
) {
  const simulate = !pressureEnabled;
  switch (penId) {
    case 'fountain':
      return {
        size: width * 1.45,
        thinning: pressureEnabled ? 0.65 : 0.32,
        smoothing: 0.55,
        streamline: 0.5,
        simulatePressure: simulate,
        start: { cap: true, taper: width * 0.8 },
        end: { cap: true, taper: width * 1.2 },
      };
    case 'brush':
      return {
        size: width * 1.75,
        thinning: 0.72,
        smoothing: 0.6,
        streamline: 0.55,
        simulatePressure: simulate,
        start: { cap: false, taper: Math.min(48, width * 4.5) },
        end: { cap: false, taper: Math.min(64, width * 6) },
      };
    case 'highlighter':
      return {
        size: width,
        thinning: 0,
        smoothing: 0.45,
        streamline: 0.5,
        simulatePressure: false,
        start: { cap: false, taper: 0 },
        end: { cap: false, taper: 0 },
      };
    case 'marker':
      return {
        size: width * 1.2,
        thinning: 0.08,
        smoothing: 0.5,
        streamline: 0.45,
        simulatePressure: false,
        start: { cap: true, taper: 0 },
        end: { cap: true, taper: 0 },
      };
    case 'pencil':
      return {
        size: width * 1.15,
        thinning: pressureEnabled ? 0.45 : 0.15,
        smoothing: 0.35,
        streamline: 0.3,
        simulatePressure: simulate,
        start: { cap: true, taper: 0 },
        end: { cap: true, taper: 0 },
      };
    case 'ballpoint':
    case 'shape-pen':
    default:
      return {
        size: width,
        thinning: 0,
        smoothing: 0.5,
        streamline: 0.45,
        simulatePressure: false,
        start: { cap: true, taper: 0 },
        end: { cap: true, taper: 0 },
      };
  }
}

export function getSvgPathFromStrokeOutline(points: number[][]): string {
  if (!points.length) return '';
  const d = points.reduce(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ['M', ...points[0], 'Q'] as (string | number)[],
  );
  d.push('Z');
  return d.join(' ');
}

export interface RecognisedShapeResult {
  kind: 'line' | 'rectangle' | 'circle' | 'triangle';
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Lightweight geometric recogniser for Shape Pen.
 * Detects freehand line, rectangle, circle, or triangle in page units.
 */
export function recogniseFreehandShape(points: InkPoint[]): RecognisedShapeResult | null {
  if (points.length < 4) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let pathLength = 0;

  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLength += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    }
  }

  const width = maxX - minX;
  const height = maxY - minY;
  const diag = Math.hypot(width, height);
  if (diag < 18 || pathLength < 18) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const endDist = Math.hypot(last.x - first.x, last.y - first.y);

  // 1. Straight line check: endpoints are nearly as far apart as total path length.
  if (endDist / pathLength > 0.84) {
    return {
      kind: 'line',
      x: first.x,
      y: first.y,
      width: last.x - first.x,
      height: last.y - first.y,
    };
  }

  // Only detect closed shapes when endpoints meet reasonably closely.
  const isClosed = endDist <= Math.max(40, diag * 0.38);
  if (!isClosed || width < 14 || height < 14) {
    return null;
  }

  // 2. Circle / ellipse check: consistent distance from bounding box centre.
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = width / 2;
  const ry = height / 2;
  let radialErrorSum = 0;
  for (const p of points) {
    const nx = (p.x - cx) / rx;
    const ny = (p.y - cy) / ry;
    radialErrorSum += Math.abs(Math.hypot(nx, ny) - 1);
  }
  const avgRadialError = radialErrorSum / points.length;
  if (avgRadialError < 0.19) {
    const size = (width + height) / 2;
    return {
      kind: 'circle',
      x: cx - size / 2,
      y: cy - size / 2,
      width: size,
      height: size,
    };
  }

  // 3. Triangle vs Rectangle check using area ratio vs bounding box area (shoelace formula).
  let twiceArea = 0;
  for (let i = 0; i < points.length; i += 1) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    twiceArea += p1.x * p2.y - p2.x * p1.y;
  }
  const polygonArea = Math.abs(twiceArea) / 2;
  const bboxArea = width * height;
  const fillRatio = polygonArea / bboxArea;

  if (fillRatio >= 0.72) {
    return { kind: 'rectangle', x: minX, y: minY, width, height };
  }
  if (fillRatio >= 0.32 && fillRatio < 0.72) {
    return { kind: 'triangle', x: minX, y: minY, width, height };
  }

  return { kind: 'rectangle', x: minX, y: minY, width, height };
}
