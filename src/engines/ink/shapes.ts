import type { CanvasShape, ShapeKind } from '../../types/index.ts';

export interface ShapeMeta {
  kind: ShapeKind;
  label: string;
  group: 'basic' | 'maths';
}

export const SHAPE_META_LIST: readonly ShapeMeta[] = [
  { kind: 'line', label: 'Line', group: 'basic' },
  { kind: 'arrow', label: 'Arrow', group: 'basic' },
  { kind: 'double-arrow', label: 'Double arrow', group: 'basic' },
  { kind: 'rectangle', label: 'Rectangle', group: 'basic' },
  { kind: 'square', label: 'Square', group: 'basic' },
  { kind: 'circle', label: 'Circle', group: 'basic' },
  { kind: 'ellipse', label: 'Ellipse', group: 'basic' },
  { kind: 'triangle', label: 'Triangle', group: 'basic' },
  { kind: 'polygon', label: 'Polygon', group: 'basic' },
  { kind: 'arc', label: 'Arc', group: 'basic' },
  { kind: 'curve', label: 'Curve', group: 'basic' },
  { kind: 'number-line', label: 'Number line', group: 'maths' },
  { kind: 'axes', label: 'Coordinate axes', group: 'maths' },
  { kind: 'cube', label: 'Cube', group: 'maths' },
  { kind: 'cylinder', label: 'Cylinder', group: 'maths' },
  { kind: 'cone', label: 'Cone', group: 'maths' },
] as const;

export function getShapeBounds(shape: CanvasShape): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
} {
  const minX = Math.min(shape.x, shape.x + shape.width);
  const maxX = Math.max(shape.x, shape.x + shape.width);
  const minY = Math.min(shape.y, shape.y + shape.height);
  const maxY = Math.max(shape.y, shape.y + shape.height);
  return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

export function hitTestShape(
  shape: CanvasShape,
  px: number,
  py: number,
  tolerance = 10,
): boolean {
  const b = getShapeBounds(shape);
  // Transform query point into unrotated local box space
  const cos = Math.cos(-shape.rotation);
  const sin = Math.sin(-shape.rotation);
  const dx = px - b.cx;
  const dy = py - b.cy;
  const lx = b.cx + dx * cos - dy * sin;
  const ly = b.cy + dx * sin + dy * cos;

  const pad = tolerance + shape.strokeWidth;
  return lx >= b.minX - pad && lx <= b.maxX + pad && ly >= b.minY - pad && ly <= b.maxY + pad;
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  headLength: number,
): void {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(
    toX - headLength * Math.cos(angle - Math.PI / 6),
    toY - headLength * Math.sin(angle - Math.PI / 6),
  );
  ctx.moveTo(toX, toY);
  ctx.lineTo(
    toX - headLength * Math.cos(angle + Math.PI / 6),
    toY - headLength * Math.sin(angle + Math.PI / 6),
  );
  ctx.stroke();
}

export function drawCanvasShape(ctx: CanvasRenderingContext2D, shape: CanvasShape): void {
  const b = getShapeBounds(shape);
  const w = Math.max(2, b.maxX - b.minX);
  const h = Math.max(2, b.maxY - b.minY);
  const cx = b.cx;
  const cy = b.cy;
  const headLen = Math.max(10, shape.strokeWidth * 3.8);

  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, shape.opacity));
  ctx.strokeStyle = shape.colour;
  ctx.fillStyle = shape.colour;
  ctx.lineWidth = Math.max(1, shape.strokeWidth);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (shape.rotation !== 0) {
    ctx.translate(cx, cy);
    ctx.rotate(shape.rotation);
    ctx.translate(-cx, -cy);
  }

  const setDash = (dashed: boolean) => {
    ctx.setLineDash(dashed ? [Math.max(6, shape.strokeWidth * 2.5), Math.max(5, shape.strokeWidth * 2)] : []);
  };
  setDash(shape.lineStyle === 'dashed');

  switch (shape.kind) {
    case 'line': {
      ctx.beginPath();
      ctx.moveTo(shape.x, shape.y);
      ctx.lineTo(shape.x + shape.width, shape.y + shape.height);
      ctx.stroke();
      break;
    }
    case 'arrow': {
      const ex = shape.x + shape.width;
      const ey = shape.y + shape.height;
      ctx.beginPath();
      ctx.moveTo(shape.x, shape.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      setDash(false);
      drawArrowHead(ctx, shape.x, shape.y, ex, ey, headLen);
      break;
    }
    case 'double-arrow': {
      const ex = shape.x + shape.width;
      const ey = shape.y + shape.height;
      ctx.beginPath();
      ctx.moveTo(shape.x, shape.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      setDash(false);
      drawArrowHead(ctx, shape.x, shape.y, ex, ey, headLen);
      drawArrowHead(ctx, ex, ey, shape.x, shape.y, headLen);
      break;
    }
    case 'rectangle':
    case 'square': {
      ctx.strokeRect(b.minX, b.minY, w, h);
      break;
    }
    case 'circle':
    case 'ellipse': {
      ctx.beginPath();
      ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'triangle': {
      ctx.beginPath();
      ctx.moveTo(cx, b.minY);
      ctx.lineTo(b.maxX, b.maxY);
      ctx.lineTo(b.minX, b.maxY);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'polygon': {
      const sides = Math.max(3, Math.min(10, Math.round(shape.sides ?? 6)));
      const rx = w / 2;
      const ry = h / 2;
      ctx.beginPath();
      for (let i = 0; i < sides; i += 1) {
        const angle = -Math.PI / 2 + (i * Math.PI * 2) / sides;
        const px = cx + Math.cos(angle) * rx;
        const py = cy + Math.sin(angle) * ry;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'arc': {
      ctx.beginPath();
      ctx.ellipse(cx, b.maxY, w / 2, Math.max(4, h), 0, Math.PI, 0, false);
      ctx.stroke();
      break;
    }
    case 'curve': {
      ctx.beginPath();
      ctx.moveTo(shape.x, shape.y + shape.height);
      ctx.quadraticCurveTo(
        shape.x + shape.width * 0.5,
        shape.y - shape.height * 0.35,
        shape.x + shape.width,
        shape.y + shape.height * 0.25,
      );
      ctx.stroke();
      break;
    }
    case 'number-line': {
      const midY = cy;
      ctx.beginPath();
      ctx.moveTo(b.minX, midY);
      ctx.lineTo(b.maxX, midY);
      ctx.stroke();
      setDash(false);
      drawArrowHead(ctx, b.maxX - 20, midY, b.maxX, midY, Math.max(8, headLen * 0.8));
      drawArrowHead(ctx, b.minX + 20, midY, b.minX, midY, Math.max(8, headLen * 0.8));

      const count = 10;
      const innerStart = b.minX + Math.min(24, w * 0.1);
      const innerEnd = b.maxX - Math.min(24, w * 0.1);
      const step = (innerEnd - innerStart) / count;
      ctx.font = `${Math.max(10, Math.min(14, w / 28))}px "Atkinson Hyperlegible", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i <= count; i += 1) {
        const x = innerStart + i * step;
        const val = i - count / 2;
        ctx.beginPath();
        ctx.moveTo(x, midY - 7);
        ctx.lineTo(x, midY + 7);
        ctx.stroke();
        if (w >= 120 || val % 2 === 0) {
          ctx.fillText(String(val), x, midY + 11);
        }
      }
      break;
    }
    case 'axes': {
      // Horizontal x-axis
      ctx.beginPath();
      ctx.moveTo(b.minX, cy);
      ctx.lineTo(b.maxX, cy);
      // Vertical y-axis
      ctx.moveTo(cx, b.maxY);
      ctx.lineTo(cx, b.minY);
      ctx.stroke();
      setDash(false);
      drawArrowHead(ctx, b.maxX - 18, cy, b.maxX, cy, Math.max(8, headLen * 0.8));
      drawArrowHead(ctx, cx, b.minY + 18, cx, b.minY, Math.max(8, headLen * 0.8));

      // Ticks
      const tickCount = 6;
      const xStep = (w * 0.8) / tickCount;
      const yStep = (h * 0.8) / tickCount;
      ctx.beginPath();
      for (let i = -3; i <= 3; i += 1) {
        if (i === 0) continue;
        ctx.moveTo(cx + i * xStep, cy - 5);
        ctx.lineTo(cx + i * xStep, cy + 5);
        ctx.moveTo(cx - 5, cy + i * yStep);
        ctx.lineTo(cx + 5, cy + i * yStep);
      }
      ctx.stroke();

      ctx.font = `italic bold ${Math.max(12, Math.min(18, Math.min(w, h) / 14))}px "Atkinson Hyperlegible", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('x', b.maxX + 6, cy);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('y', cx, b.minY - 4);
      ctx.font = `${Math.max(10, Math.min(13, Math.min(w, h) / 16))}px "Atkinson Hyperlegible", sans-serif`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText('O', cx - 6, cy + 5);
      break;
    }
    case 'cube': {
      const dx = w * 0.28;
      const dy = h * 0.25;
      const fw = w - dx;
      const fh = h - dy;
      const fx = b.minX;
      const fy = b.minY + dy;
      const bx = b.minX + dx;
      const by = b.minY;

      // Front face (solid)
      ctx.strokeRect(fx, fy, fw, fh);
      // Visible back edges
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(bx, by);
      ctx.moveTo(fx + fw, fy);
      ctx.lineTo(bx + fw, by);
      ctx.moveTo(fx + fw, fy + fh);
      ctx.lineTo(bx + fw, by + fh);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + fw, by);
      ctx.lineTo(bx + fw, by + fh);
      ctx.stroke();

      // Hidden back edges (dashed)
      ctx.save();
      setDash(true);
      ctx.globalAlpha *= 0.65;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx, by + fh);
      ctx.lineTo(fx, fy + fh);
      ctx.moveTo(bx, by + fh);
      ctx.lineTo(bx + fw, by + fh);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'cylinder': {
      const ry = Math.max(6, Math.min(h * 0.16, w * 0.28));
      const rx = w / 2;
      const topY = b.minY + ry;
      const botY = b.maxY - ry;

      // Top ellipse (full)
      ctx.beginPath();
      ctx.ellipse(cx, topY, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Side walls
      ctx.beginPath();
      ctx.moveTo(b.minX, topY);
      ctx.lineTo(b.minX, botY);
      ctx.moveTo(b.maxX, topY);
      ctx.lineTo(b.maxX, botY);
      ctx.stroke();

      // Bottom front arc (solid)
      ctx.beginPath();
      ctx.ellipse(cx, botY, rx, ry, 0, 0, Math.PI, false);
      ctx.stroke();

      // Bottom back arc (dashed)
      ctx.save();
      setDash(true);
      ctx.globalAlpha *= 0.65;
      ctx.beginPath();
      ctx.ellipse(cx, botY, rx, ry, 0, Math.PI, Math.PI * 2, false);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'cone': {
      const ry = Math.max(6, Math.min(h * 0.18, w * 0.28));
      const rx = w / 2;
      const baseY = b.maxY - ry;

      // Slant edges
      ctx.beginPath();
      ctx.moveTo(cx, b.minY);
      ctx.lineTo(b.minX, baseY);
      ctx.moveTo(cx, b.minY);
      ctx.lineTo(b.maxX, baseY);
      ctx.stroke();

      // Base front arc (solid)
      ctx.beginPath();
      ctx.ellipse(cx, baseY, rx, ry, 0, 0, Math.PI, false);
      ctx.stroke();

      // Base back arc (dashed)
      ctx.save();
      setDash(true);
      ctx.globalAlpha *= 0.65;
      ctx.beginPath();
      ctx.ellipse(cx, baseY, rx, ry, 0, Math.PI, Math.PI * 2, false);
      ctx.stroke();
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}
