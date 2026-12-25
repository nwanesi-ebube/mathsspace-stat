import type {
  PdfAnnotationStore,
  PdfPageAnnotations,
  PdfPoint,
  PdfRect,
  PdfRotation,
} from './types.ts';
import { MAX_PDF_ZOOM, MIN_PDF_ZOOM } from './types.ts';

export function clampPdfZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(MIN_PDF_ZOOM, Math.min(MAX_PDF_ZOOM, Number(zoom.toFixed(4))));
}

export function normalisePdfRotation(deg: number): PdfRotation {
  const mod = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

export function rotatePdfClockwise(current: PdfRotation): PdfRotation {
  return normalisePdfRotation(current + 90);
}

export function rotatePdfCounterClockwise(current: PdfRotation): PdfRotation {
  return normalisePdfRotation(current - 90);
}

export function getRotatedPageSize(
  pageWidthPt: number,
  pageHeightPt: number,
  rotation: PdfRotation,
  scale = 1,
): { width: number; height: number } {
  const s = clampPdfZoom(scale);
  if (rotation === 90 || rotation === 270) {
    return {
      width: pageHeightPt * s,
      height: pageWidthPt * s,
    };
  }
  return {
    width: pageWidthPt * s,
    height: pageHeightPt * s,
  };
}

/**
 * Returns the 2D Canvas affine transform `[a, b, c, d, e, f]` mapping canonical
 * unrotated PDF page coordinates (top-left origin, points) into rotated & scaled
 * view CSS pixels. Using this exact matrix allows Writing Studio's `drawStroke`
 * and `drawCanvasShape` to render identically at any zoom or rotation.
 */
export function getPdfToViewMatrix(
  pageWidthPt: number,
  pageHeightPt: number,
  rotation: PdfRotation,
  scale: number,
): [number, number, number, number, number, number] {
  const s = clampPdfZoom(scale);
  switch (rotation) {
    case 90:
      // (x, y) -> ((H - y)*s, x*s)
      return [0, s, -s, 0, pageHeightPt * s, 0];
    case 180:
      // (x, y) -> ((W - x)*s, (H - y)*s)
      return [-s, 0, 0, -s, pageWidthPt * s, pageHeightPt * s];
    case 270:
      // (x, y) -> (y*s, (W - x)*s)
      return [0, -s, s, 0, 0, pageWidthPt * s];
    case 0:
    default:
      return [s, 0, 0, s, 0, 0];
  }
}

export function pdfPointToViewPoint(
  pt: PdfPoint,
  pageWidthPt: number,
  pageHeightPt: number,
  rotation: PdfRotation,
  scale: number,
): PdfPoint {
  const [a, b, c, d, e, f] = getPdfToViewMatrix(pageWidthPt, pageHeightPt, rotation, scale);
  return {
    x: a * pt.x + c * pt.y + e,
    y: b * pt.x + d * pt.y + f,
  };
}

export function viewPointToPdfPoint(
  pt: PdfPoint,
  pageWidthPt: number,
  pageHeightPt: number,
  rotation: PdfRotation,
  scale: number,
): PdfPoint {
  const s = clampPdfZoom(scale);
  switch (rotation) {
    case 90:
      return {
        x: pt.y / s,
        y: pageHeightPt - pt.x / s,
      };
    case 180:
      return {
        x: pageWidthPt - pt.x / s,
        y: pageHeightPt - pt.y / s,
      };
    case 270:
      return {
        x: pageWidthPt - pt.y / s,
        y: pt.x / s,
      };
    case 0:
    default:
      return {
        x: pt.x / s,
        y: pt.y / s,
      };
  }
}

export function pdfRectToViewRect(
  rect: PdfRect,
  pageWidthPt: number,
  pageHeightPt: number,
  rotation: PdfRotation,
  scale: number,
): PdfRect {
  const p1 = pdfPointToViewPoint({ x: rect.x, y: rect.y }, pageWidthPt, pageHeightPt, rotation, scale);
  const p2 = pdfPointToViewPoint(
    { x: rect.x + rect.width, y: rect.y + rect.height },
    pageWidthPt,
    pageHeightPt,
    rotation,
    scale,
  );
  const minX = Math.min(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  return {
    x: minX,
    y: minY,
    width: Math.abs(p2.x - p1.x),
    height: Math.abs(p2.y - p1.y),
  };
}

export function viewRectToPdfRect(
  rect: PdfRect,
  pageWidthPt: number,
  pageHeightPt: number,
  rotation: PdfRotation,
  scale: number,
): PdfRect {
  const p1 = viewPointToPdfPoint({ x: rect.x, y: rect.y }, pageWidthPt, pageHeightPt, rotation, scale);
  const p2 = viewPointToPdfPoint(
    { x: rect.x + rect.width, y: rect.y + rect.height },
    pageWidthPt,
    pageHeightPt,
    rotation,
    scale,
  );
  const minX = Math.min(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  return {
    x: minX,
    y: minY,
    width: Math.abs(p2.x - p1.x),
    height: Math.abs(p2.y - p1.y),
  };
}

export function computePdfFitZoom(
  pageWidthPt: number,
  pageHeightPt: number,
  rotation: PdfRotation,
  viewportWidth: number,
  viewportHeight: number,
  mode: 'fit-width' | 'fit-page',
  padding = 48,
): number {
  const base = getRotatedPageSize(pageWidthPt, pageHeightPt, rotation, 1);
  const availW = Math.max(120, viewportWidth - padding);
  const availH = Math.max(120, viewportHeight - padding);
  if (mode === 'fit-width') {
    return clampPdfZoom(availW / (base.width || 1));
  }
  return clampPdfZoom(Math.min(availW / (base.width || 1), availH / (base.height || 1)));
}

export function createEmptyPdfPageAnnotations(): PdfPageAnnotations {
  return {
    strokes: [],
    shapes: [],
    markups: [],
    notes: [],
  };
}

export function createEmptyPdfAnnotationStore(): PdfAnnotationStore {
  return { pages: {} };
}

export function getPageAnnotations(
  store: PdfAnnotationStore | undefined,
  pageNumber: number,
): PdfPageAnnotations {
  const existing = store?.pages?.[String(pageNumber)];
  if (!existing) return createEmptyPdfPageAnnotations();
  return existing;
}

export function countPdfAnnotations(store: PdfAnnotationStore | undefined): number {
  if (!store?.pages) return 0;
  let total = 0;
  for (const page of Object.values(store.pages)) {
    total +=
      (page.strokes?.length ?? 0) +
      (page.shapes?.length ?? 0) +
      (page.markups?.length ?? 0) +
      (page.notes?.length ?? 0);
  }
  return total;
}

export function sanitisePdfAnnotationStore(raw: unknown): PdfAnnotationStore {
  if (!raw || typeof raw !== 'object') return createEmptyPdfAnnotationStore();
  const obj = raw as Record<string, unknown>;
  const rawPages = obj.pages;
  if (!rawPages || typeof rawPages !== 'object') return createEmptyPdfAnnotationStore();

  const pages: Record<string, PdfPageAnnotations> = {};
  for (const [key, val] of Object.entries(rawPages as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const pageNum = Number(key);
    if (!Number.isInteger(pageNum) || pageNum < 1) continue;
    const p = val as Record<string, unknown>;
    const strokes = Array.isArray(p.strokes) ? p.strokes : [];
    const shapes = Array.isArray(p.shapes) ? p.shapes : [];
    const markups = Array.isArray(p.markups)
      ? p.markups
          .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
          .filter((m) => (m.kind === 'highlight' || m.kind === 'underline') && Array.isArray(m.rects))
          .map((m, idx) => ({
            id: typeof m.id === 'string' && m.id ? m.id : `markup-${pageNum}-${idx}`,
            kind: m.kind as 'highlight' | 'underline',
            rects: (m.rects as unknown[])
              .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
              .filter(
                (r) =>
                  typeof r.x === 'number' &&
                  Number.isFinite(r.x) &&
                  typeof r.y === 'number' &&
                  Number.isFinite(r.y) &&
                  typeof r.width === 'number' &&
                  Number.isFinite(r.width) &&
                  typeof r.height === 'number' &&
                  Number.isFinite(r.height),
              )
              .map((r) => ({
                x: r.x as number,
                y: r.y as number,
                width: Math.max(1, r.width as number),
                height: Math.max(1, r.height as number),
              })),
            colour: typeof m.colour === 'string' && m.colour ? m.colour : '#F5C443',
            opacity:
              typeof m.opacity === 'number' && Number.isFinite(m.opacity)
                ? Math.max(0.1, Math.min(1, m.opacity))
                : 0.36,
            text: typeof m.text === 'string' ? m.text.slice(0, 500) : '',
            createdAt: typeof m.createdAt === 'string' ? m.createdAt : new Date().toISOString(),
          }))
          .filter((m) => m.rects.length > 0)
      : [];
    const notes = Array.isArray(p.notes)
      ? p.notes
          .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === 'object'))
          .filter(
            (n) =>
              typeof n.x === 'number' &&
              Number.isFinite(n.x) &&
              typeof n.y === 'number' &&
              Number.isFinite(n.y),
          )
          .map((n, idx) => ({
            id: typeof n.id === 'string' && n.id ? n.id : `note-${pageNum}-${idx}`,
            x: n.x as number,
            y: n.y as number,
            text: typeof n.text === 'string' ? n.text.slice(0, 2000) : '',
            colour: typeof n.colour === 'string' && n.colour ? n.colour : '#F5C443',
            createdAt: typeof n.createdAt === 'string' ? n.createdAt : new Date().toISOString(),
          }))
      : [];

    if (strokes.length > 0 || shapes.length > 0 || markups.length > 0 || notes.length > 0) {
      pages[String(pageNum)] = { strokes, shapes, markups, notes };
    }
  }

  return { pages };
}
