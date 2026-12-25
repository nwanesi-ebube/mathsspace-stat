import type { InkPoint, InkStroke, PageViewport } from '../../types/index.ts';

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4.0;
export const FIT_PADDING_PX = 36;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

export function getCappedDpr(max = 2): number {
  if (typeof window === 'undefined' || !Number.isFinite(window.devicePixelRatio)) {
    return 1;
  }
  return Math.max(1, Math.min(max, window.devicePixelRatio));
}

/**
 * Converts screen CSS coordinates inside the canvas element into page units.
 * panX / panY represent the page coordinate anchored at the viewport centre.
 */
export function screenToPage(
  sx: number,
  sy: number,
  viewWidth: number,
  viewHeight: number,
  viewport: PageViewport,
): { x: number; y: number } {
  const z = clampZoom(viewport.zoom);
  return {
    x: viewport.panX + (sx - viewWidth / 2) / z,
    y: viewport.panY + (sy - viewHeight / 2) / z,
  };
}

export function pageToScreen(
  px: number,
  py: number,
  viewWidth: number,
  viewHeight: number,
  viewport: PageViewport,
): { x: number; y: number } {
  const z = clampZoom(viewport.zoom);
  return {
    x: viewWidth / 2 + (px - viewport.panX) * z,
    y: viewHeight / 2 + (py - viewport.panY) * z,
  };
}

export function computeFitPageViewport(
  pageWidth: number,
  pageHeight: number,
  viewWidth: number,
  viewHeight: number,
  padding = FIT_PADDING_PX,
): PageViewport {
  const availW = Math.max(120, viewWidth - padding * 2);
  const availH = Math.max(120, viewHeight - padding * 2);
  const zoom = clampZoom(Math.min(availW / pageWidth, availH / pageHeight));
  return {
    zoom,
    panX: pageWidth / 2,
    panY: pageHeight / 2,
  };
}

export function computeFitWidthViewport(
  pageWidth: number,
  pageHeight: number,
  viewWidth: number,
  viewHeight: number,
  padding = FIT_PADDING_PX,
): PageViewport {
  const availW = Math.max(120, viewWidth - padding * 2);
  const zoom = clampZoom(availW / pageWidth);
  // Align top of page near top of viewport when taller than the screen.
  const visiblePageHeight = viewHeight / zoom;
  const panY =
    pageHeight > visiblePageHeight
      ? visiblePageHeight / 2 - padding / zoom
      : pageHeight / 2;
  return {
    zoom,
    panX: pageWidth / 2,
    panY,
  };
}

/**
 * Zooms smoothly around a given screen anchor point (mouse cursor or pinch midpoint)
 * so the page unit beneath that point stays fixed.
 */
export function zoomAtScreenPoint(
  viewport: PageViewport,
  nextZoomRaw: number,
  sx: number,
  sy: number,
  viewWidth: number,
  viewHeight: number,
): PageViewport {
  const nextZoom = clampZoom(nextZoomRaw);
  const anchorBefore = screenToPage(sx, sy, viewWidth, viewHeight, viewport);
  return {
    zoom: nextZoom,
    panX: anchorBefore.x - (sx - viewWidth / 2) / nextZoom,
    panY: anchorBefore.y - (sy - viewHeight / 2) / nextZoom,
  };
}

export function distancePointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq === 0) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

export function hitTestStroke(
  stroke: InkStroke,
  point: { x: number; y: number },
  radiusPageUnits: number,
): boolean {
  const threshold = radiusPageUnits + stroke.width * 0.6;
  const pts = stroke.points;
  if (pts.length === 0) return false;
  if (pts.length === 1) {
    return Math.hypot(point.x - pts[0].x, point.y - pts[0].y) <= threshold;
  }
  for (let i = 0; i < pts.length - 1; i += 1) {
    const d = distancePointToSegment(
      point.x,
      point.y,
      pts[i].x,
      pts[i].y,
      pts[i + 1].x,
      pts[i + 1].y,
    );
    if (d <= threshold) {
      return true;
    }
  }
  return false;
}

export function findHitStrokeIds(
  strokes: InkStroke[],
  queryPoints: Pick<InkPoint, 'x' | 'y'>[],
  radiusPageUnits: number,
): string[] {
  const hits: string[] = [];
  for (const stroke of strokes) {
    if (queryPoints.some((pt) => hitTestStroke(stroke, pt, radiusPageUnits))) {
      hits.push(stroke.id);
    }
  }
  return hits;
}
