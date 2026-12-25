import {
  Circle,
  Cylinder,
  Feather,
  Hexagon,
  Highlighter,
  LineChart,
  Minus,
  MoveHorizontal,
  MoveRight,
  Paintbrush,
  Pencil,
  PenTool,
  RectangleHorizontal,
  Ruler,
  Shapes,
  Spline,
  Square,
  Triangle,
  Box,
} from 'lucide-react';
import type { PenId, ShapeKind } from '../../types/index.ts';

export function PenIcon({ penId, size = 16 }: { penId: PenId; size?: number }) {
  switch (penId) {
    case 'fountain':
      return <Feather size={size} aria-hidden="true" />;
    case 'ballpoint':
      return <PenTool size={size} aria-hidden="true" />;
    case 'pencil':
      return <Pencil size={size} aria-hidden="true" />;
    case 'brush':
      return <Paintbrush size={size} aria-hidden="true" />;
    case 'marker':
      // Crisp custom chisel-tip marker SVG so it is immediately distinct from other pens.
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m14 4 6 6-9 9-5 1 1-5 7-11Z" />
          <path d="M5 19l-2 2" />
          <path d="m11 7 6 6" />
        </svg>
      );
    case 'highlighter':
      return <Highlighter size={size} aria-hidden="true" />;
    case 'shape-pen':
      return <Shapes size={size} aria-hidden="true" />;
  }
}

export function ShapeIcon({ kind, size = 16 }: { kind: ShapeKind; size?: number }) {
  switch (kind) {
    case 'line':
      return <Minus size={size} className="-rotate-45" aria-hidden="true" />;
    case 'arrow':
      return <MoveRight size={size} className="-rotate-45" aria-hidden="true" />;
    case 'double-arrow':
      return <MoveHorizontal size={size} aria-hidden="true" />;
    case 'rectangle':
      return <RectangleHorizontal size={size} aria-hidden="true" />;
    case 'square':
      return <Square size={size} aria-hidden="true" />;
    case 'circle':
      return <Circle size={size} aria-hidden="true" />;
    case 'ellipse':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <ellipse cx="12" cy="12" rx="9" ry="5.5" />
        </svg>
      );
    case 'triangle':
      return <Triangle size={size} aria-hidden="true" />;
    case 'polygon':
      return <Hexagon size={size} aria-hidden="true" />;
    case 'arc':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M4 17a8 8 0 0 1 16 0" />
        </svg>
      );
    case 'curve':
      return <Spline size={size} aria-hidden="true" />;
    case 'number-line':
      return <Ruler size={size} aria-hidden="true" />;
    case 'axes':
      return <LineChart size={size} aria-hidden="true" />;
    case 'cube':
      return <Box size={size} aria-hidden="true" />;
    case 'cylinder':
      return <Cylinder size={size} aria-hidden="true" />;
    case 'cone':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3 4 17" />
          <path d="M12 3 20 17" />
          <path d="M4 17c0 2.2 3.6 4 8 4s8-1.8 8-4" />
          <path d="M4 17c0-2.2 3.6-4 8-4s8 1.8 8 4" strokeDasharray="2 3" />
        </svg>
      );
  }
}
