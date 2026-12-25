import { computeMeasurementStats } from '../../engines/graphs/annotations.ts';
import type { GraphAnnotation, GraphDataPoint } from '../../engines/graphs/types.ts';
import { formatStatNumber } from '../../engines/statistics/format.ts';
import type { ThemePalette } from '../../types/index.ts';

interface GraphAnnotationLayerProps {
  annotations: GraphAnnotation[];
  visible: boolean;
  selectedIds: string[];
  draftAnnotation: GraphAnnotation | null;
  lassoPoints: GraphDataPoint[];
  zoomRectSvg: { x: number; y: number; width: number; height: number } | null;
  mapX: (dataX: number) => number;
  mapY: (dataY: number) => number;
  plotX: number;
  plotY: number;
  plotW: number;
  plotH: number;
  palette: ThemePalette;
  clipPathId: string;
}

function fmt(val: number): string {
  if (Math.abs(val) < 1e-9) return '0';
  return formatStatNumber(val, 2);
}

export function GraphAnnotationLayer({
  annotations,
  visible,
  selectedIds,
  draftAnnotation,
  lassoPoints,
  zoomRectSvg,
  mapX,
  mapY,
  plotX,
  plotY,
  plotW,
  plotH,
  palette,
  clipPathId,
}: GraphAnnotationLayerProps) {
  const selectedSet = new Set(selectedIds);
  const allToRender = visible
    ? draftAnnotation
      ? [...annotations, draftAnnotation]
      : annotations
    : [];

  const renderAnnotation = (ann: GraphAnnotation, isDraft = false) => {
    if (ann.points.length === 0) return null;
    const isSelected = !isDraft && selectedSet.has(ann.id);
    const p0 = ann.points[0];
    const p1 = ann.points[ann.points.length - 1];
    const sx0 = mapX(p0.x);
    const sy0 = mapY(p0.y);
    const sx1 = mapX(p1.x);
    const sy1 = mapY(p1.y);
    const sw = ann.thickness;
    const op = ann.opacity;

    const highlightStroke = isSelected ? palette.accent : undefined;

    switch (ann.kind) {
      case 'pen':
      case 'pencil':
      case 'highlighter': {
        const d = ann.points
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${mapX(pt.x).toFixed(2)} ${mapY(pt.y).toFixed(2)}`)
          .join(' ');
        const isHi = ann.kind === 'highlighter';
        const isPencil = ann.kind === 'pencil';
        return (
          <g key={ann.id} opacity={isHi ? Math.min(0.55, op * 0.45) : isPencil ? op * 0.78 : op}>
            {isSelected ? (
              <path
                d={d}
                fill="none"
                stroke={palette.accent}
                strokeWidth={(isHi ? sw * 3.2 : sw) + 6}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.35}
              />
            ) : null}
            <path
              d={d}
              fill="none"
              stroke={ann.colour}
              strokeWidth={isHi ? sw * 3.2 : sw}
              strokeLinecap={isHi ? 'square' : 'round'}
              strokeLinejoin="round"
              strokeDasharray={isPencil ? '1.5 0.9' : undefined}
            />
          </g>
        );
      }

      case 'line':
      case 'dashed':
      case 'arrow': {
        const isDashed = ann.kind === 'dashed';
        const isArrow = ann.kind === 'arrow';
        const markerId = isArrow ? `ann-arrow-${ann.id.replace(/[^a-zA-Z0-9_-]/g, '')}` : undefined;
        return (
          <g key={ann.id} opacity={op}>
            {isArrow && markerId ? (
              <defs>
                <marker
                  id={markerId}
                  markerWidth="10"
                  markerHeight="10"
                  refX="8.5"
                  refY="3.5"
                  orient="auto"
                >
                  <polygon points="0 0, 10 3.5, 0 7" fill={ann.colour} />
                </marker>
              </defs>
            ) : null}
            {isSelected ? (
              <line
                x1={sx0}
                y1={sy0}
                x2={sx1}
                y2={sy1}
                stroke={palette.accent}
                strokeWidth={sw + 6}
                opacity={0.32}
                strokeLinecap="round"
              />
            ) : null}
            <line
              x1={sx0}
              y1={sy0}
              x2={sx1}
              y2={sy1}
              stroke={ann.colour}
              strokeWidth={sw}
              strokeLinecap="round"
              strokeDasharray={isDashed ? `${sw * 2.6} ${sw * 1.8}` : undefined}
              markerEnd={markerId ? `url(#${markerId})` : undefined}
            />
          </g>
        );
      }

      case 'horizontal':
        return (
          <g key={ann.id} opacity={op}>
            {isSelected ? (
              <line
                x1={plotX}
                y1={sy0}
                x2={plotX + plotW}
                y2={sy0}
                stroke={palette.accent}
                strokeWidth={sw + 6}
                opacity={0.28}
              />
            ) : null}
            <line
              x1={plotX}
              y1={sy0}
              x2={plotX + plotW}
              y2={sy0}
              stroke={ann.colour}
              strokeWidth={sw}
              strokeDasharray="7 4"
            />
            <text
              x={plotX + plotW - 6}
              y={sy0 - 5}
              textAnchor="end"
              fill={ann.colour}
              fontSize={10.5}
              fontWeight={700}
              className="tabular-nums"
            >
              y = {fmt(p0.y)}
            </text>
          </g>
        );

      case 'vertical':
        return (
          <g key={ann.id} opacity={op}>
            {isSelected ? (
              <line
                x1={sx0}
                y1={plotY}
                x2={sx0}
                y2={plotY + plotH}
                stroke={palette.accent}
                strokeWidth={sw + 6}
                opacity={0.28}
              />
            ) : null}
            <line
              x1={sx0}
              y1={plotY}
              x2={sx0}
              y2={plotY + plotH}
              stroke={ann.colour}
              strokeWidth={sw}
              strokeDasharray="7 4"
            />
            <text
              x={sx0 + 5}
              y={plotY + 14}
              fill={ann.colour}
              fontSize={10.5}
              fontWeight={700}
              className="tabular-nums"
            >
              x = {fmt(p0.x)}
            </text>
          </g>
        );

      case 'rectangle': {
        const rx = Math.min(sx0, sx1);
        const ry = Math.min(sy0, sy1);
        const rw = Math.max(1, Math.abs(sx1 - sx0));
        const rh = Math.max(1, Math.abs(sy1 - sy0));
        return (
          <g key={ann.id} opacity={op}>
            <rect
              x={rx}
              y={ry}
              width={rw}
              height={rh}
              fill={ann.colour}
              fillOpacity={0.08}
              stroke={highlightStroke ?? ann.colour}
              strokeWidth={isSelected ? sw + 1.5 : sw}
            />
          </g>
        );
      }

      case 'circle': {
        const radius = Math.max(2, Math.hypot(sx1 - sx0, sy1 - sy0));
        return (
          <g key={ann.id} opacity={op}>
            <circle
              cx={sx0}
              cy={sy0}
              r={radius}
              fill={ann.colour}
              fillOpacity={0.08}
              stroke={highlightStroke ?? ann.colour}
              strokeWidth={isSelected ? sw + 1.5 : sw}
            />
            <circle cx={sx0} cy={sy0} r={2.5} fill={ann.colour} />
          </g>
        );
      }

      case 'ellipse': {
        const rx = Math.max(2, Math.abs(sx1 - sx0) / 2);
        const ry = Math.max(2, Math.abs(sy1 - sy0) / 2);
        const cx = (sx0 + sx1) / 2;
        const cy = (sy0 + sy1) / 2;
        return (
          <g key={ann.id} opacity={op}>
            <ellipse
              cx={cx}
              cy={cy}
              rx={rx}
              ry={ry}
              fill={ann.colour}
              fillOpacity={0.08}
              stroke={highlightStroke ?? ann.colour}
              strokeWidth={isSelected ? sw + 1.5 : sw}
            />
          </g>
        );
      }

      case 'measurement-guide': {
        const stats = computeMeasurementStats(p0, p1);
        const midX = (sx0 + sx1) / 2;
        const midY = (sy0 + sy1) / 2;
        return (
          <g key={ann.id} opacity={op}>
            {/* Right-triangle rise/run legs */}
            <line
              x1={sx0}
              y1={sy0}
              x2={sx1}
              y2={sy0}
              stroke={ann.colour}
              strokeWidth={1.2}
              strokeDasharray="3 3"
              opacity={0.7}
            />
            <line
              x1={sx1}
              y1={sy0}
              x2={sx1}
              y2={sy1}
              stroke={ann.colour}
              strokeWidth={1.2}
              strokeDasharray="3 3"
              opacity={0.7}
            />
            {/* Diagonal segment */}
            <line
              x1={sx0}
              y1={sy0}
              x2={sx1}
              y2={sy1}
              stroke={highlightStroke ?? ann.colour}
              strokeWidth={isSelected ? sw + 1.5 : sw}
            />
            <circle cx={sx0} cy={sy0} r={3.8} fill={ann.colour} />
            <circle cx={sx1} cy={sy1} r={3.8} fill={ann.colour} />
            <rect
              x={midX - 66}
              y={midY - 22}
              width={132}
              height={19}
              rx={3}
              fill={palette.surface}
              stroke={ann.colour}
              strokeWidth={1}
            />
            <text
              x={midX}
              y={midY - 9}
              textAnchor="middle"
              fill={palette.text}
              fontSize={9.5}
              fontWeight={700}
              className="tabular-nums"
            >
              Δx={fmt(stats.dx)} · Δy={fmt(stats.dy)} · d={fmt(stats.distance)}
            </text>
          </g>
        );
      }

      case 'point-marker': {
        const r = Math.max(4.5, sw * 2.1);
        return (
          <g key={ann.id} opacity={op}>
            {isSelected ? (
              <circle cx={sx0} cy={sy0} r={r + 5} fill="none" stroke={palette.accent} strokeWidth={1.8} strokeDasharray="3 2" />
            ) : null}
            <circle cx={sx0} cy={sy0} r={r} fill={ann.colour} fillOpacity={0.22} stroke={ann.colour} strokeWidth={Math.max(1.8, sw * 0.8)} />
            <line x1={sx0 - r - 3} y1={sy0} x2={sx0 + r + 3} y2={sy0} stroke={ann.colour} strokeWidth={1.2} />
            <line x1={sx0} y1={sy0 - r - 3} x2={sx0} y2={sy0 + r + 3} stroke={ann.colour} strokeWidth={1.2} />
            <circle cx={sx0} cy={sy0} r={2.2} fill={ann.colour} />
          </g>
        );
      }

      case 'coordinate-marker': {
        const label = `(${fmt(p0.x)}, ${fmt(p0.y)})`;
        const boxW = Math.max(76, label.length * 6.8 + 14);
        return (
          <g key={ann.id} opacity={op}>
            {isSelected ? (
              <circle cx={sx0} cy={sy0} r={10} fill="none" stroke={palette.accent} strokeWidth={1.8} strokeDasharray="3 2" />
            ) : null}
            <circle cx={sx0} cy={sy0} r={4.5} fill={ann.colour} stroke={palette.graphBackground} strokeWidth={1.6} />
            <rect
              x={sx0 + 8}
              y={sy0 - 24}
              width={boxW}
              height={19}
              rx={3}
              fill={palette.surface}
              stroke={highlightStroke ?? ann.colour}
              strokeWidth={1.1}
            />
            <text
              x={sx0 + 8 + boxW / 2}
              y={sy0 - 11}
              textAnchor="middle"
              fill={palette.text}
              fontSize={10.5}
              fontWeight={700}
              className="tabular-nums"
            >
              {label}
            </text>
          </g>
        );
      }

      case 'label': {
        const text = ann.text || 'Label';
        const lx = p0.x + (ann.labelOffset?.x ?? 0);
        const ly = p0.y + (ann.labelOffset?.y ?? 0);
        const lsx = ann.labelOffset ? mapX(lx) : sx0 + 28;
        const lsy = ann.labelOffset ? mapY(ly) : sy0 - 28;
        const boxW = Math.max(58, text.length * 7 + 16);
        return (
          <g key={ann.id} opacity={op}>
            <line
              x1={sx0}
              y1={sy0}
              x2={lsx}
              y2={lsy}
              stroke={ann.colour}
              strokeWidth={Math.max(1.2, sw * 0.6)}
            />
            <circle cx={sx0} cy={sy0} r={3.8} fill={ann.colour} />
            <rect
              x={lsx}
              y={lsy - 12}
              width={boxW}
              height={24}
              rx={4}
              fill={palette.surface}
              stroke={highlightStroke ?? ann.colour}
              strokeWidth={isSelected ? 2 : 1.3}
            />
            <text
              x={lsx + 8}
              y={lsy + 4}
              fill={palette.text}
              fontSize={11.5}
              fontWeight={600}
            >
              {text}
            </text>
          </g>
        );
      }

      case 'text': {
        const text = ann.text || 'Note';
        const fontSize = Math.max(11, Math.min(28, 10 + sw * 1.4));
        return (
          <g key={ann.id} opacity={op}>
            {isSelected ? (
              <rect
                x={sx0 - 5}
                y={sy0 - fontSize - 3}
                width={Math.max(46, text.length * fontSize * 0.58 + 10)}
                height={fontSize + 9}
                rx={3}
                fill={palette.highlight}
                fillOpacity={0.22}
                stroke={palette.accent}
                strokeWidth={1.3}
                strokeDasharray="3 2"
              />
            ) : null}
            <text
              x={sx0}
              y={sy0}
              fill={ann.colour}
              fontSize={fontSize}
              fontWeight={600}
            >
              {text}
            </text>
          </g>
        );
      }
    }
  };

  return (
    <g pointerEvents="none">
      <g clipPath={`url(#${clipPathId})`}>
        {allToRender.map((ann) => renderAnnotation(ann, ann === draftAnnotation))}
      </g>

      {/* Active lasso selection polygon */}
      {lassoPoints.length >= 2 ? (
        <polygon
          points={lassoPoints.map((pt) => `${mapX(pt.x).toFixed(1)},${mapY(pt.y).toFixed(1)}`).join(' ')}
          fill={palette.primary}
          fillOpacity={0.12}
          stroke={palette.primary}
          strokeWidth={1.5}
          strokeDasharray="5 3"
        />
      ) : null}

      {/* Active zoom-to-selection rectangle */}
      {zoomRectSvg ? (
        <rect
          x={zoomRectSvg.x}
          y={zoomRectSvg.y}
          width={zoomRectSvg.width}
          height={zoomRectSvg.height}
          fill={palette.primary}
          fillOpacity={0.14}
          stroke={palette.primary}
          strokeWidth={1.8}
          strokeDasharray="5 3"
        />
      ) : null}
    </g>
  );
}
