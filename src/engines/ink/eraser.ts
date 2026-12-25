import type { InkPoint, InkStroke } from '../../types/index.ts';
import { generateId } from '../../storage/projectModel.ts';
import { distancePointToSegment } from './geometry.ts';

/**
 * Splits a single stroke into zero or more untouched sub-strokes wherever its
 * path passes within `radius` page units of any eraser sample point.
 */
export function splitStrokeByEraser(
  stroke: InkStroke,
  eraserPoints: Pick<InkPoint, 'x' | 'y'>[],
  radiusPageUnits: number,
): { changed: boolean; pieces: InkStroke[] } {
  const pts = stroke.points;
  if (pts.length === 0 || eraserPoints.length === 0) {
    return { changed: false, pieces: [stroke] };
  }

  const threshold = radiusPageUnits + stroke.width * 0.45;

  const isErasedPoint = (pt: InkPoint) =>
    eraserPoints.some((ep) => Math.hypot(pt.x - ep.x, pt.y - ep.y) <= threshold);

  // Also check segment midpoint crossings so fast eraser drags never skip a straight line.
  const isErasedSegment = (a: InkPoint, b: InkPoint) =>
    eraserPoints.some(
      (ep) => distancePointToSegment(ep.x, ep.y, a.x, a.y, b.x, b.y) <= threshold,
    );

  // Fast bounding-box rejection before testing individual segments
  const pieces: InkPoint[][] = [];
  let currentPiece: InkPoint[] = [];
  let changed = false;

  for (let i = 0; i < pts.length; i += 1) {
    const pt = pts[i];
    const ptErased = isErasedPoint(pt);
    const prev = i > 0 ? pts[i - 1] : null;
    const segErased = prev ? isErasedSegment(prev, pt) : false;

    if (ptErased || (segErased && currentPiece.length > 0)) {
      changed = true;
      if (currentPiece.length > 0) {
        pieces.push(currentPiece);
        currentPiece = [];
      }
      if (!ptErased) {
        currentPiece.push({ ...pt });
      }
    } else {
      currentPiece.push({ ...pt });
    }
  }

  if (currentPiece.length > 0) {
    pieces.push(currentPiece);
  }

  if (!changed) {
    return { changed: false, pieces: [stroke] };
  }

  const resultStrokes = pieces
    .filter((piece) => piece.length >= 2 || (pts.length === 1 && piece.length === 1))
    .map((piece, idx) => ({
      ...stroke,
      id: idx === 0 && pieces.length === 1 ? stroke.id : generateId('stroke'),
      points: piece,
    }));

  return { changed: true, pieces: resultStrokes };
}

export function applyPartialEraser(
  strokes: InkStroke[],
  eraserPoints: Pick<InkPoint, 'x' | 'y'>[],
  radiusPageUnits: number,
): { changed: boolean; strokes: InkStroke[] } {
  let anyChanged = false;
  const next: InkStroke[] = [];

  for (const stroke of strokes) {
    const split = splitStrokeByEraser(stroke, eraserPoints, radiusPageUnits);
    if (split.changed) {
      anyChanged = true;
    }
    next.push(...split.pieces);
  }

  return { changed: anyChanged, strokes: anyChanged ? next : strokes };
}
