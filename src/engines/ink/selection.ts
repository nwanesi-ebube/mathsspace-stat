import type {
  CanvasShape,
  ClipboardPayload,
  InkPoint,
  InkStroke,
} from '../../types/index.ts';
import { cloneProject, generateId } from '../../storage/projectModel.ts';
import { getShapeBounds, hitTestShape } from './shapes.ts';

export interface SelectionBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export interface SelectionIds {
  strokeIds: string[];
  shapeIds: string[];
}

export function isSelectionEmpty(sel: SelectionIds): boolean {
  return sel.strokeIds.length === 0 && sel.shapeIds.length === 0;
}

export function getStrokeBounds(stroke: InkStroke): SelectionBounds | null {
  if (stroke.points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const pad = stroke.width * 0.5;
  for (const p of stroke.points) {
    if (p.x - pad < minX) minX = p.x - pad;
    if (p.x + pad > maxX) maxX = p.x + pad;
    if (p.y - pad < minY) minY = p.y - pad;
    if (p.y + pad > maxY) maxY = p.y + pad;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(4, maxX - minX),
    height: Math.max(4, maxY - minY),
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

export function computeSelectionBounds(
  strokes: InkStroke[],
  shapes: CanvasShape[],
  selection: SelectionIds,
): SelectionBounds | null {
  const strokeSet = new Set(selection.strokeIds);
  const shapeSet = new Set(selection.shapeIds);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of strokes) {
    if (!strokeSet.has(s.id)) continue;
    const b = getStrokeBounds(s);
    if (!b) continue;
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }

  for (const sh of shapes) {
    if (!shapeSet.has(sh.id)) continue;
    const b = getShapeBounds(sh);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }

  if (!Number.isFinite(minX)) return null;

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(12, maxX - minX),
    height: Math.max(12, maxY - minY),
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

/**
 * Ray-casting point-in-polygon check used by the lasso selection tool.
 */
export function pointInPolygon(
  point: Pick<InkPoint, 'x' | 'y'>,
  polygon: Pick<InkPoint, 'x' | 'y'>[],
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function selectInRect(
  strokes: InkStroke[],
  shapes: CanvasShape[],
  rect: { minX: number; minY: number; maxX: number; maxY: number },
): SelectionIds {
  const strokeIds = strokes
    .filter((s) => {
      const b = getStrokeBounds(s);
      if (!b) return false;
      return b.maxX >= rect.minX && b.minX <= rect.maxX && b.maxY >= rect.minY && b.minY <= rect.maxY;
    })
    .map((s) => s.id);

  const shapeIds = shapes
    .filter((sh) => {
      const b = getShapeBounds(sh);
      return b.maxX >= rect.minX && b.minX <= rect.maxX && b.maxY >= rect.minY && b.minY <= rect.maxY;
    })
    .map((sh) => sh.id);

  return { strokeIds, shapeIds };
}

export function selectInLasso(
  strokes: InkStroke[],
  shapes: CanvasShape[],
  polygon: Pick<InkPoint, 'x' | 'y'>[],
): SelectionIds {
  const strokeIds = strokes
    .filter((s) => {
      if (s.points.length === 0) return false;
      let hits = 0;
      for (const p of s.points) {
        if (pointInPolygon(p, polygon)) {
          hits += 1;
        }
      }
      return hits > 0 && hits >= Math.ceil(s.points.length * 0.25);
    })
    .map((s) => s.id);

  const shapeIds = shapes
    .filter((sh) => {
      const b = getShapeBounds(sh);
      return (
        pointInPolygon({ x: b.cx, y: b.cy }, polygon) ||
        pointInPolygon({ x: b.minX, y: b.minY }, polygon) ||
        pointInPolygon({ x: b.maxX, y: b.maxY }, polygon)
      );
    })
    .map((sh) => sh.id);

  return { strokeIds, shapeIds };
}

export function hitTestSelectionTarget(
  strokes: InkStroke[],
  shapes: CanvasShape[],
  x: number,
  y: number,
): SelectionIds | null {
  for (let i = shapes.length - 1; i >= 0; i -= 1) {
    if (hitTestShape(shapes[i], x, y, 8)) {
      return { strokeIds: [], shapeIds: [shapes[i].id] };
    }
  }
  for (let i = strokes.length - 1; i >= 0; i -= 1) {
    const b = getStrokeBounds(strokes[i]);
    if (b && x >= b.minX - 6 && x <= b.maxX + 6 && y >= b.minY - 6 && y <= b.maxY + 6) {
      return { strokeIds: [strokes[i].id], shapeIds: [] };
    }
  }
  return null;
}

export function translateSelection(
  strokes: InkStroke[],
  shapes: CanvasShape[],
  selection: SelectionIds,
  dx: number,
  dy: number,
): { strokes: InkStroke[]; shapes: CanvasShape[] } {
  const strokeSet = new Set(selection.strokeIds);
  const shapeSet = new Set(selection.shapeIds);

  return {
    strokes: strokes.map((s) =>
      strokeSet.has(s.id)
        ? { ...s, points: s.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) }
        : s,
    ),
    shapes: shapes.map((sh) =>
      shapeSet.has(sh.id) ? { ...sh, x: sh.x + dx, y: sh.y + dy } : sh,
    ),
  };
}

export function scaleSelection(
  strokes: InkStroke[],
  shapes: CanvasShape[],
  selection: SelectionIds,
  anchorX: number,
  anchorY: number,
  scaleX: number,
  scaleY: number,
): { strokes: InkStroke[]; shapes: CanvasShape[] } {
  const strokeSet = new Set(selection.strokeIds);
  const shapeSet = new Set(selection.shapeIds);
  const sx = Math.abs(scaleX) < 0.08 ? 0.08 : scaleX;
  const sy = Math.abs(scaleY) < 0.08 ? 0.08 : scaleY;
  const avgScale = (Math.abs(sx) + Math.abs(sy)) / 2;

  return {
    strokes: strokes.map((s) =>
      strokeSet.has(s.id)
        ? {
            ...s,
            width: Math.max(0.8, s.width * avgScale),
            points: s.points.map((p) => ({
              ...p,
              x: anchorX + (p.x - anchorX) * sx,
              y: anchorY + (p.y - anchorY) * sy,
            })),
          }
        : s,
    ),
    shapes: shapes.map((sh) => {
      if (!shapeSet.has(sh.id)) return sh;
      return {
        ...sh,
        x: anchorX + (sh.x - anchorX) * sx,
        y: anchorY + (sh.y - anchorY) * sy,
        width: sh.width * sx,
        height: sh.height * sy,
      };
    }),
  };
}

export function rotateSelection(
  strokes: InkStroke[],
  shapes: CanvasShape[],
  selection: SelectionIds,
  cx: number,
  cy: number,
  deltaRad: number,
): { strokes: InkStroke[]; shapes: CanvasShape[] } {
  const strokeSet = new Set(selection.strokeIds);
  const shapeSet = new Set(selection.shapeIds);
  const cos = Math.cos(deltaRad);
  const sin = Math.sin(deltaRad);

  const rotatePt = (x: number, y: number) => ({
    x: cx + (x - cx) * cos - (y - cy) * sin,
    y: cy + (x - cx) * sin + (y - cy) * cos,
  });

  return {
    strokes: strokes.map((s) =>
      strokeSet.has(s.id)
        ? { ...s, points: s.points.map((p) => ({ ...p, ...rotatePt(p.x, p.y) })) }
        : s,
    ),
    shapes: shapes.map((sh) => {
      if (!shapeSet.has(sh.id)) return sh;
      const b = getShapeBounds(sh);
      const nextCentre = rotatePt(b.cx, b.cy);
      return {
        ...sh,
        x: sh.x + (nextCentre.x - b.cx),
        y: sh.y + (nextCentre.y - b.cy),
        rotation: sh.rotation + deltaRad,
      };
    }),
  };
}

export function recolourSelection(
  strokes: InkStroke[],
  shapes: CanvasShape[],
  selection: SelectionIds,
  colour: string,
): { strokes: InkStroke[]; shapes: CanvasShape[] } {
  const strokeSet = new Set(selection.strokeIds);
  const shapeSet = new Set(selection.shapeIds);
  return {
    strokes: strokes.map((s) => (strokeSet.has(s.id) ? { ...s, colour } : s)),
    shapes: shapes.map((sh) => (shapeSet.has(sh.id) ? { ...sh, colour } : sh)),
  };
}

export function extractClipboardPayload(
  strokes: InkStroke[],
  shapes: CanvasShape[],
  selection: SelectionIds,
): ClipboardPayload {
  const strokeSet = new Set(selection.strokeIds);
  const shapeSet = new Set(selection.shapeIds);
  return {
    strokes: strokes.filter((s) => strokeSet.has(s.id)).map((s) => cloneProject(s)),
    shapes: shapes.filter((sh) => shapeSet.has(sh.id)).map((sh) => cloneProject(sh)),
  };
}

export function deleteSelectionItems(
  strokes: InkStroke[],
  shapes: CanvasShape[],
  selection: SelectionIds,
): { strokes: InkStroke[]; shapes: CanvasShape[] } {
  const strokeSet = new Set(selection.strokeIds);
  const shapeSet = new Set(selection.shapeIds);
  return {
    strokes: strokes.filter((s) => !strokeSet.has(s.id)),
    shapes: shapes.filter((sh) => !shapeSet.has(sh.id)),
  };
}

export function instantiateClipboard(
  payload: ClipboardPayload,
  offsetX = 24,
  offsetY = 24,
): {
  strokes: InkStroke[];
  shapes: CanvasShape[];
  selection: SelectionIds;
} {
  const strokes = payload.strokes.map((s) => ({
    ...cloneProject(s),
    id: generateId('stroke'),
    points: s.points.map((p) => ({ ...p, x: p.x + offsetX, y: p.y + offsetY })),
  }));
  const shapes = payload.shapes.map((sh) => ({
    ...cloneProject(sh),
    id: generateId('shape'),
    x: sh.x + offsetX,
    y: sh.y + offsetY,
  }));
  return {
    strokes,
    shapes,
    selection: {
      strokeIds: strokes.map((s) => s.id),
      shapeIds: shapes.map((sh) => sh.id),
    },
  };
}
