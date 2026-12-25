import React, { useMemo, useRef, useState } from 'react';
import {
  buildAxisTicks,
  getPaperDimensionsMm,
  resolveEffectiveAxisScale,
} from '../../engines/graphs/compute.ts';
import type { ComputedOverlaySummary } from '../../engines/graphs/overlays.ts';
import type {
  AxisScaleConfig,
  ComputedGraphSeries,
  GraphPageConfig,
  HandLineEndpoint,
  PictogramSymbol,
} from '../../engines/graphs/types.ts';
import { formatStatNumber } from '../../engines/statistics/format.ts';
import type { ThemePalette } from '../../types/index.ts';

interface SpecialChartsSvgProps {
  config: GraphPageConfig;
  series: ComputedGraphSeries;
  overlaySummary?: ComputedOverlaySummary;
  palette: ThemePalette;
  pixelsPerCm: number;
  fitMode?: 'fit' | 'calibrated';
  compact?: boolean;
  onEstimateLineChange?: (next: [HandLineEndpoint, HandLineEndpoint]) => void;
}

function fmtNum(val: number, dp = 2): string {
  if (Math.abs(val) < 1e-9) return '0';
  return formatStatNumber(val, dp);
}

function fmtAngle(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}°` : `${rounded.toFixed(1)}°`;
}

export function SpecialChartsSvg(props: SpecialChartsSvgProps) {
  switch (props.series.graphType) {
    case 'pie':
      return <PieChartSvg {...props} />;
    case 'pictogram':
      return <PictogramSvg {...props} />;
    case 'scatter':
      return <ScatterPlotSvg {...props} />;
    case 'box-plot':
      return <BoxPlotSvg {...props} />;
    default:
      return null;
  }
}

/* ========================= PIE CHART ========================= */

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  // Start at 12 o'clock (-90 deg) and move clockwise.
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArcSector(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx.toFixed(3)} ${cy.toFixed(3)} L ${start.x.toFixed(3)} ${start.y.toFixed(3)} A ${r.toFixed(3)} ${r.toFixed(3)} 0 ${largeArc} 1 ${end.x.toFixed(3)} ${end.y.toFixed(3)} Z`;
}

function PieChartSvg({
  config,
  series,
  overlaySummary,
  palette,
  compact = false,
}: SpecialChartsSvgProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const slices = series.pieSlices ?? [];
  const total = series.pieTotal ?? 0;
  const roundedSum = series.pieRoundedAngleSum ?? 360;
  const sumMismatch = Math.abs(roundedSum - 360) > 1e-6;
  const displayTitle = config.title.trim() || series.defaultTitle;
  const modalSet = new Set(overlaySummary?.modalLabels ?? []);
  const highlightModal = Boolean(config.overlays.modalClass);

  const svgW = compact ? 640 : 860;
  const svgH = compact ? 360 : 490;
  const cx = compact ? 185 : 245;
  const cy = compact ? 198 : 265;
  const r = compact ? 128 : 175;
  const legendX = compact ? 355 : 470;

  const formatSliceMeta = (f: number, pct: number, angle: number): string => {
    const parts: string[] = [];
    if (config.pie.showFrequency) parts.push(`${formatStatNumber(f, 2)}`);
    if (config.pie.showPercentage) parts.push(`${pct.toFixed(1)}%`);
    if (config.pie.showAngle) parts.push(fmtAngle(angle));
    return parts.join(' · ');
  };

  return (
    <div className="flex flex-col items-center w-full gap-2">
      <svg
        role="img"
        aria-label={displayTitle}
        viewBox={`0 0 ${svgW} ${svgH}`}
        style={{
          width: '100%',
          maxWidth: `${svgW}px`,
          height: 'auto',
          backgroundColor: palette.graphBackground,
          border: `1px solid ${palette.strongBorder}`,
          display: 'block',
        }}
      >
        <rect x={0} y={0} width={svgW} height={svgH} fill={palette.graphBackground} />
        <text
          x={svgW / 2}
          y={compact ? 28 : 38}
          textAnchor="middle"
          fill={palette.text}
          fontSize={compact ? 16 : 20}
          fontWeight={700}
        >
          {displayTitle}
        </text>

        {/* Sectors drawn from exact unrounded angles */}
        {slices.map((sl) => {
          const isModal = highlightModal && modalSet.has(sl.label);
          const isHovered = activeId === sl.id;
          const midAngle = (sl.startAngle + sl.endAngle) / 2;
          const labelPos = polarToCartesian(cx, cy, r * 0.64, midAngle);
          const isFull = sl.angle >= 359.9999;

          return (
            <g
              key={sl.id}
              onPointerEnter={() => setActiveId(sl.id)}
              onPointerLeave={() => setActiveId(null)}
              onClick={() => setActiveId((prev) => (prev === sl.id ? null : sl.id))}
              style={{ cursor: 'pointer' }}
            >
              {isFull ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill={sl.colour}
                  stroke={isModal ? palette.accent : palette.graphBackground}
                  strokeWidth={isModal ? 4 : 2}
                  opacity={activeId && !isHovered ? 0.72 : 1}
                />
              ) : (
                <path
                  d={describeArcSector(cx, cy, r, sl.startAngle, sl.endAngle)}
                  fill={sl.colour}
                  stroke={isModal ? palette.accent : palette.graphBackground}
                  strokeWidth={isModal ? 4 : 1.8}
                  opacity={activeId && !isHovered ? 0.72 : 1}
                />
              )}
              {sl.angle >= 22 &&
              (config.pie.showFrequency || config.pie.showPercentage || config.pie.showAngle) ? (
                <text
                  x={labelPos.x}
                  y={labelPos.y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#FFFFFF"
                  fontSize={compact ? 10.5 : 12}
                  fontWeight={700}
                  style={{ pointerEvents: 'none' }}
                >
                  {config.pie.showAngle
                    ? fmtAngle(sl.angle)
                    : config.pie.showPercentage
                      ? `${sl.percentage.toFixed(1)}%`
                      : formatStatNumber(sl.frequency, 2)}
                </text>
              ) : null}
            </g>
          );
        })}

        {/* Legend with exact breakdown */}
        <g transform={`translate(${legendX}, ${compact ? 64 : 84})`}>
          <text x={0} y={0} fill={palette.mutedText} fontSize={11} fontWeight={700}>
            CATEGORY BREAKDOWN
          </text>
          {slices.slice(0, compact ? 8 : 12).map((sl, idx) => {
            const y = 24 + idx * (compact ? 26 : 30);
            const isModal = highlightModal && modalSet.has(sl.label);
            return (
              <g key={`leg-${sl.id}`} opacity={activeId && activeId !== sl.id ? 0.65 : 1}>
                <rect
                  x={0}
                  y={y - 10}
                  width={13}
                  height={13}
                  rx={2}
                  fill={sl.colour}
                  stroke={isModal ? palette.accent : 'none'}
                  strokeWidth={isModal ? 2 : 0}
                />
                <text
                  x={20}
                  y={y + 1}
                  fill={palette.text}
                  fontSize={compact ? 11 : 12.5}
                  fontWeight={isModal ? 700 : 600}
                >
                  {sl.label.length > 16 ? `${sl.label.slice(0, 15)}…` : sl.label}
                  {isModal ? ' (mode)' : ''}
                </text>
                <text
                  x={svgW - legendX - 24}
                  y={y + 1}
                  textAnchor="end"
                  fill={palette.mutedText}
                  fontSize={compact ? 10.5 : 12}
                  className="tabular-nums"
                >
                  {formatSliceMeta(sl.frequency, sl.percentage, sl.angle)}
                </text>
              </g>
            );
          })}
          {config.overlays.total ? (
            <text
              x={0}
              y={Math.min(svgH - (compact ? 92 : 125), 34 + Math.min(slices.length, compact ? 8 : 12) * (compact ? 26 : 30))}
              fill={palette.text}
              fontSize={12}
              fontWeight={700}
              className="tabular-nums"
            >
              Total (N) = {formatStatNumber(total, 0)}
            </text>
          ) : null}
        </g>

        {/* Rounding check note */}
        <text
          x={20}
          y={svgH - 16}
          fill={sumMismatch ? palette.accent : palette.mutedText}
          fontSize={11}
          fontWeight={sumMismatch ? 700 : 500}
        >
          {sumMismatch
            ? `Note: Rounded angle labels sum to ${roundedSum.toFixed(1)}° (not 360°); sectors use exact unrounded angles.`
            : 'Sectors are drawn from exact unrounded angles (f ÷ total × 360°).'}
        </text>
      </svg>
    </div>
  );
}

/* ========================= PICTOGRAM ========================= */

function SymbolShape({
  symbol,
  size,
  colour,
}: {
  symbol: PictogramSymbol;
  size: number;
  colour: string;
}) {
  const c = size / 2;
  switch (symbol) {
    case 'circle':
      return <circle cx={c} cy={c} r={size * 0.4} fill={colour} />;
    case 'square':
      return (
        <rect
          x={size * 0.14}
          y={size * 0.14}
          width={size * 0.72}
          height={size * 0.72}
          rx={3}
          fill={colour}
        />
      );
    case 'triangle':
      return (
        <polygon
          points={`${c},${size * 0.1} ${size * 0.9},${size * 0.88} ${size * 0.1},${size * 0.88}`}
          fill={colour}
        />
      );
    case 'star': {
      const pts: string[] = [];
      for (let i = 0; i < 10; i += 1) {
        const radius = i % 2 === 0 ? size * 0.44 : size * 0.19;
        const angle = (Math.PI / 5) * i - Math.PI / 2;
        pts.push(`${(c + radius * Math.cos(angle)).toFixed(1)},${(c + radius * Math.sin(angle)).toFixed(1)}`);
      }
      return <polygon points={pts.join(' ')} fill={colour} />;
    }
    case 'person':
      return (
        <g fill={colour}>
          <circle cx={c} cy={size * 0.28} r={size * 0.17} />
          <path d={`M ${size * 0.18} ${size * 0.88} C ${size * 0.18} ${size * 0.56}, ${size * 0.82} ${size * 0.56}, ${size * 0.82} ${size * 0.88} Z`} />
        </g>
      );
    case 'book':
      return (
        <g fill={colour}>
          <path d={`M ${size * 0.12} ${size * 0.22} Q ${size * 0.34} ${size * 0.14} ${c} ${size * 0.26} Q ${size * 0.66} ${size * 0.14} ${size * 0.88} ${size * 0.22} L ${size * 0.88} ${size * 0.8} Q ${size * 0.66} ${size * 0.72} ${c} ${size * 0.84} Q ${size * 0.34} ${size * 0.72} ${size * 0.12} ${size * 0.8} Z`} />
          <line x1={c} y1={size * 0.26} x2={c} y2={size * 0.84} stroke="#FFFFFF" strokeWidth={1.6} />
        </g>
      );
  }
}

function PictogramSvg({
  config,
  series,
  overlaySummary,
  palette,
  compact = false,
}: SpecialChartsSvgProps) {
  const rows = series.pictogramRows ?? [];
  const total = series.pictogramTotal ?? 0;
  const k = Math.max(0.01, config.pictogram.unitsPerSymbol || 1);
  const symbol = config.pictogram.symbol || 'circle';
  const displayTitle = config.title.trim() || series.defaultTitle;
  const modalSet = new Set(overlaySummary?.modalLabels ?? []);
  const highlightModal = Boolean(config.overlays.modalClass);

  const symSize = compact ? 22 : 28;
  const symGap = compact ? 5 : 7;
  const rowH = compact ? 42 : 52;
  const labelW = compact ? 130 : 170;
  const rightMetaW = compact ? 64 : 84;
  const maxSymbols = Math.max(
    1,
    ...rows.map((r) => Math.min(20, r.fullSymbols + (r.fraction > 0 ? 1 : 0))),
  );
  const symbolsAreaW = Math.max(compact ? 260 : 420, maxSymbols * (symSize + symGap) + 20);
  const svgW = labelW + symbolsAreaW + rightMetaW + 32;
  const headerH = compact ? 54 : 68;
  const keyH = compact ? 62 : 76;
  const svgH = headerH + Math.max(1, rows.length) * rowH + keyH;

  const hasHalf = rows.some((r) => Math.abs(r.fraction - 0.5) < 1e-6);
  const hasQuarter = rows.some(
    (r) => Math.abs(r.fraction - 0.25) < 1e-6 || Math.abs(r.fraction - 0.75) < 1e-6,
  );
  const symColour = config.colour || palette.primary;

  return (
    <div className="flex flex-col items-center w-full overflow-x-auto">
      <svg
        role="img"
        aria-label={displayTitle}
        viewBox={`0 0 ${svgW} ${svgH}`}
        style={{
          width: '100%',
          maxWidth: `${Math.max(svgW, 640)}px`,
          height: 'auto',
          backgroundColor: palette.graphBackground,
          border: `1px solid ${palette.strongBorder}`,
          display: 'block',
        }}
      >
        <defs>
          <clipPath id="picto-clip-25">
            <rect x={0} y={0} width={symSize * 0.28} height={symSize} />
          </clipPath>
          <clipPath id="picto-clip-50">
            <rect x={0} y={0} width={symSize * 0.5} height={symSize} />
          </clipPath>
          <clipPath id="picto-clip-75">
            <rect x={0} y={0} width={symSize * 0.72} height={symSize} />
          </clipPath>
        </defs>

        <rect x={0} y={0} width={svgW} height={svgH} fill={palette.graphBackground} />
        <text
          x={svgW / 2}
          y={compact ? 30 : 38}
          textAnchor="middle"
          fill={palette.text}
          fontSize={compact ? 16 : 20}
          fontWeight={700}
        >
          {displayTitle}
        </text>

        {/* Rows */}
        {rows.map((row, idx) => {
          const y = headerH + idx * rowH;
          const isModal = highlightModal && modalSet.has(row.label);
          const cappedFull = Math.min(20, row.fullSymbols);
          const overflow = row.fullSymbols > 20;

          return (
            <g key={row.id}>
              {isModal ? (
                <rect
                  x={12}
                  y={y + 2}
                  width={svgW - 24}
                  height={rowH - 4}
                  rx={4}
                  fill={palette.highlight}
                  fillOpacity={0.28}
                />
              ) : null}
              <line
                x1={16}
                y1={y + rowH}
                x2={svgW - 16}
                y2={y + rowH}
                stroke={palette.border}
                strokeWidth={1}
              />
              <text
                x={labelW}
                y={y + rowH / 2 + 4}
                textAnchor="end"
                fill={palette.text}
                fontSize={compact ? 12 : 13.5}
                fontWeight={isModal ? 700 : 600}
              >
                {row.label.length > 18 ? `${row.label.slice(0, 17)}…` : row.label}
              </text>

              {/* Full symbols */}
              {Array.from({ length: cappedFull }, (_, sIdx) => (
                <g
                  key={`f-${sIdx}`}
                  transform={`translate(${labelW + 18 + sIdx * (symSize + symGap)}, ${y + (rowH - symSize) / 2})`}
                >
                  <SymbolShape symbol={symbol} size={symSize} colour={symColour} />
                </g>
              ))}

              {/* Fractional symbol (quarter, half, three-quarter) */}
              {!overflow && row.fraction > 0 ? (
                <g
                  transform={`translate(${labelW + 18 + cappedFull * (symSize + symGap)}, ${y + (rowH - symSize) / 2})`}
                >
                  {/* Subtle ghost outline for fractional reference */}
                  <g opacity={0.14}>
                    <SymbolShape symbol={symbol} size={symSize} colour={palette.text} />
                  </g>
                  <g
                    clipPath={
                      Math.abs(row.fraction - 0.25) < 1e-6
                        ? 'url(#picto-clip-25)'
                        : Math.abs(row.fraction - 0.5) < 1e-6
                          ? 'url(#picto-clip-50)'
                          : 'url(#picto-clip-75)'
                    }
                  >
                    <SymbolShape symbol={symbol} size={symSize} colour={symColour} />
                  </g>
                </g>
              ) : null}

              {overflow ? (
                <text
                  x={labelW + 18 + 20 * (symSize + symGap)}
                  y={y + rowH / 2 + 4}
                  fill={palette.mutedText}
                  fontSize={11}
                  fontWeight={600}
                >
                  +{row.fullSymbols - 20} more (increase k)
                </text>
              ) : null}

              {/* Row count */}
              <text
                x={svgW - 22}
                y={y + rowH / 2 + 4}
                textAnchor="end"
                fill={palette.mutedText}
                fontSize={12}
                fontWeight={600}
                className="tabular-nums"
              >
                {formatStatNumber(row.frequency, 2)}
              </text>
            </g>
          );
        })}

        {/* Always-visible Key box */}
        <g transform={`translate(18, ${svgH - keyH + 14})`}>
          <rect
            x={0}
            y={0}
            width={svgW - 36}
            height={keyH - 26}
            rx={4}
            fill={palette.surface}
            stroke={palette.strongBorder}
            strokeWidth={1.2}
          />
          <text x={14} y={(keyH - 26) / 2 + 4} fill={palette.text} fontSize={12.5} fontWeight={700}>
            Key:
          </text>
          <g transform={`translate(54, ${(keyH - 26 - 22) / 2})`}>
            <SymbolShape symbol={symbol} size={22} colour={symColour} />
          </g>
          <text x={82} y={(keyH - 26) / 2 + 4} fill={palette.text} fontSize={12.5} fontWeight={600}>
            = {formatStatNumber(k, 2)} {k === 1 ? 'unit' : 'units'}
          </text>
          {hasHalf || hasQuarter ? (
            <text x={210} y={(keyH - 26) / 2 + 4} fill={palette.mutedText} fontSize={11.5}>
              · Half = {formatStatNumber(k / 2, 2)} · Quarter = {formatStatNumber(k / 4, 2)}
            </text>
          ) : null}
          {config.overlays.total ? (
            <text
              x={svgW - 52}
              y={(keyH - 26) / 2 + 4}
              textAnchor="end"
              fill={palette.text}
              fontSize={12}
              fontWeight={700}
              className="tabular-nums"
            >
              Total (N) = {formatStatNumber(total, 0)}
            </text>
          ) : null}
        </g>
      </svg>
    </div>
  );
}

/* ========================= SCATTER PLOT ========================= */

function ScatterPlotSvg({
  config,
  series,
  overlaySummary,
  palette,
  pixelsPerCm,
  fitMode = 'fit',
  compact = false,
  onEstimateLineChange,
}: SpecialChartsSvgProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [selectedPt, setSelectedPt] = useState<{ x: number; y: number; label: string } | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<0 | 1 | null>(null);

  const paperDims = useMemo(
    () =>
      getPaperDimensionsMm(
        config.paper.preset,
        config.paper.orientation,
        config.paper.widthMm,
        config.paper.heightMm,
      ),
    [config.paper],
  );
  const pxPerCm = Math.max(15, Math.min(120, pixelsPerCm));
  const svgWidth = (compact ? 18 : paperDims.widthMm / 10) * pxPerCm;
  const svgHeight = (compact ? 11.5 : paperDims.heightMm / 10) * pxPerCm;
  const padLeft = (compact ? 1.6 : 2.1) * pxPerCm;
  const padRight = (compact ? 0.65 : 0.85) * pxPerCm;
  const padTop = (compact ? 1.1 : 1.7) * pxPerCm;
  const padBottom = (compact ? 1.25 : 1.8) * pxPerCm;
  const plotX = padLeft;
  const plotY = padTop;
  const plotW = Math.max(pxPerCm * 4, svgWidth - padLeft - padRight);
  const plotH = Math.max(pxPerCm * 3, svgHeight - padTop - padBottom);

  const xScale: AxisScaleConfig = useMemo(
    () =>
      resolveEffectiveAxisScale(
        config.xScale,
        series.dataXMin,
        series.dataXMax,
        plotW / pxPerCm,
        { preferZeroStart: false, targetTicks: compact ? 5 : 8, padEndRatio: 0.04 },
      ),
    [compact, config.xScale, plotW, pxPerCm, series.dataXMax, series.dataXMin],
  );
  const yScale: AxisScaleConfig = useMemo(
    () =>
      resolveEffectiveAxisScale(
        config.yScale,
        series.dataYMin,
        series.dataYMax,
        plotH / pxPerCm,
        { preferZeroStart: false, targetTicks: compact ? 4 : 6, padEndRatio: 0.04 },
      ),
    [compact, config.yScale, plotH, pxPerCm, series.dataYMax, series.dataYMin],
  );

  const mapX = (dx: number) => plotX + ((dx - xScale.start) / (xScale.end - xScale.start || 1)) * plotW;
  const mapY = (dy: number) =>
    plotY + plotH - ((dy - yScale.start) / (yScale.end - yScale.start || 1)) * plotH;
  const unmapX = (sx: number) =>
    xScale.start + ((sx - plotX) / plotW) * (xScale.end - xScale.start || 1);
  const unmapY = (sy: number) =>
    yScale.start + ((plotY + plotH - sy) / plotH) * (yScale.end - yScale.start || 1);

  const xTicks = useMemo(
    () => buildAxisTicks(xScale.start, xScale.end, xScale.interval),
    [xScale.end, xScale.interval, xScale.start],
  );
  const yTicks = useMemo(
    () => buildAxisTicks(yScale.start, yScale.end, yScale.interval),
    [yScale.end, yScale.interval, yScale.start],
  );

  const reg = series.scatterInfo;
  const defaultEstimate: [HandLineEndpoint, HandLineEndpoint] = [
    { x: xScale.start + (xScale.end - xScale.start) * 0.12, y: yScale.start + (yScale.end - yScale.start) * 0.25 },
    { x: xScale.start + (xScale.end - xScale.start) * 0.88, y: yScale.start + (yScale.end - yScale.start) * 0.78 },
  ];
  const estimatePts = config.scatter.estimateLine ?? defaultEstimate;

  const estSlope =
    Math.abs(estimatePts[1].x - estimatePts[0].x) > 1e-9
      ? (estimatePts[1].y - estimatePts[0].y) / (estimatePts[1].x - estimatePts[0].x)
      : null;
  const estIntercept = estSlope !== null ? estimatePts[0].y - estSlope * estimatePts[0].x : null;

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * svgWidth,
      y: ((clientY - rect.top) / rect.height) * svgHeight,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingHandle === null || !onEstimateLineChange || compact) return;
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (!pt) return;
    const clampedX = Math.max(xScale.start, Math.min(xScale.end, unmapX(pt.x)));
    const clampedY = Math.max(yScale.start, Math.min(yScale.end, unmapY(pt.y)));
    const next: [HandLineEndpoint, HandLineEndpoint] = [
      draggingHandle === 0 ? { x: clampedX, y: clampedY } : estimatePts[0],
      draggingHandle === 1 ? { x: clampedX, y: clampedY } : estimatePts[1],
    ];
    onEstimateLineChange(next);
  };

  const displayTitle = config.title.trim() || series.defaultTitle;
  const displayXTitle = config.xAxisTitle.trim() || series.defaultXAxisTitle;
  const displayYTitle = config.yAxisTitle.trim() || series.defaultYAxisTitle;
  const pointColour = config.colour || palette.primary;

  const wrapperStyle: React.CSSProperties =
    fitMode === 'calibrated' && !compact
      ? { width: `${svgWidth}px`, height: `${svgHeight}px`, maxWidth: 'none' }
      : { width: '100%', maxWidth: `${Math.round(svgWidth)}px`, height: 'auto' };

  return (
    <div className="flex flex-col items-center w-full gap-2">
      <svg
        ref={svgRef}
        role="img"
        aria-label={displayTitle}
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        style={{
          ...wrapperStyle,
          backgroundColor: palette.graphBackground,
          border: `1px solid ${palette.strongBorder}`,
          display: 'block',
          touchAction: draggingHandle !== null ? 'none' : 'auto',
          userSelect: 'none',
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDraggingHandle(null)}
        onPointerLeave={() => {
          setDraggingHandle(null);
          setSelectedPt(null);
        }}
      >
        <defs>
          <clipPath id={`scat-clip-${compact ? 'c' : 'f'}`}>
            <rect x={plotX} y={plotY} width={plotW} height={plotH} />
          </clipPath>
        </defs>
        <rect x={0} y={0} width={svgWidth} height={svgHeight} fill={palette.graphBackground} />
        <text
          x={plotX + plotW / 2}
          y={Math.max(18, plotY * 0.56)}
          textAnchor="middle"
          fill={palette.text}
          fontSize={compact ? 14 : 18}
          fontWeight={700}
        >
          {displayTitle}
        </text>

        {/* Gridlines */}
        {config.grid.showMajor ? (
          <g stroke={palette.grid} strokeWidth={1} opacity={0.8}>
            {xTicks.map((t) => (
              <line key={`xg-${t}`} x1={mapX(t)} y1={plotY} x2={mapX(t)} y2={plotY + plotH} />
            ))}
            {yTicks.map((t) => (
              <line key={`yg-${t}`} x1={plotX} y1={mapY(t)} x2={plotX + plotW} y2={mapY(t)} />
            ))}
          </g>
        ) : null}

        <rect x={plotX} y={plotY} width={plotW} height={plotH} fill="none" stroke={palette.strongBorder} strokeWidth={1.3} />

        {/* Data & lines */}
        <g clipPath={`url(#scat-clip-${compact ? 'c' : 'f'})`}>
          {/* Optional Mean of x overlay */}
          {config.overlays.mean && overlaySummary?.meanValue !== null && overlaySummary?.meanValue !== undefined ? (
            <g>
              <line
                x1={mapX(overlaySummary.meanValue)}
                y1={plotY}
                x2={mapX(overlaySummary.meanValue)}
                y2={plotY + plotH}
                stroke={palette.secondary}
                strokeWidth={1.8}
                strokeDasharray="6 4"
              />
              <text
                x={mapX(overlaySummary.meanValue) + 5}
                y={plotY + 14}
                fill={palette.secondary}
                fontSize={11}
                fontWeight={700}
              >
                Mean x = {fmtNum(overlaySummary.meanValue)}
              </text>
            </g>
          ) : null}

          {/* Calculated least-squares line */}
          {config.scatter.showRegressionLine && reg && reg.slope !== null && reg.intercept !== null ? (
            <line
              x1={mapX(xScale.start)}
              y1={mapY(reg.slope * xScale.start + reg.intercept)}
              x2={mapX(xScale.end)}
              y2={mapY(reg.slope * xScale.end + reg.intercept)}
              stroke={palette.primary}
              strokeWidth={2.4}
            />
          ) : null}

          {/* Hand-placed estimate line */}
          {config.scatter.showEstimateLine ? (
            <g>
              <line
                x1={mapX(estimatePts[0].x)}
                y1={mapY(estimatePts[0].y)}
                x2={mapX(estimatePts[1].x)}
                y2={mapY(estimatePts[1].y)}
                stroke={palette.accent}
                strokeWidth={2.2}
                strokeDasharray="7 5"
              />
              {!compact && onEstimateLineChange
                ? estimatePts.map((ep, idx) => (
                    <circle
                      key={`eh-${idx}`}
                      cx={mapX(ep.x)}
                      cy={mapY(ep.y)}
                      r={8}
                      fill={palette.graphBackground}
                      stroke={palette.accent}
                      strokeWidth={2.5}
                      style={{ cursor: 'grab' }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        svgRef.current?.setPointerCapture?.(e.pointerId);
                        setDraggingHandle(idx as 0 | 1);
                      }}
                    />
                  ))
                : null}
            </g>
          ) : null}

          {/* Scatter points */}
          {series.points.map((pt) => {
            const cx = mapX(pt.x);
            const cy = mapY(pt.y);
            const active = selectedPt?.label === pt.label;
            return (
              <circle
                key={pt.id}
                cx={cx}
                cy={cy}
                r={active ? 7 : compact ? 4 : 5.2}
                fill={pointColour}
                fillOpacity={0.85}
                stroke={palette.graphBackground}
                strokeWidth={1.6}
                style={{ cursor: 'pointer' }}
                onPointerEnter={() => setSelectedPt(pt)}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPt((prev) => (prev?.label === pt.label ? null : pt));
                }}
              />
            );
          })}
        </g>

        {/* Ticks & labels */}
        <g fontSize={compact ? 10 : 12} fill={palette.text} className="tabular-nums">
          {xTicks.map((t) => (
            <text key={`xt-${t}`} x={mapX(t)} y={plotY + plotH + 18} textAnchor="middle">
              {fmtNum(t, 2)}
            </text>
          ))}
          {yTicks.map((t) => (
            <text key={`yt-${t}`} x={plotX - 8} y={mapY(t) + 4} textAnchor="end">
              {fmtNum(t, 2)}
            </text>
          ))}
        </g>

        <text x={plotX + plotW / 2} y={svgHeight - 10} textAnchor="middle" fill={palette.text} fontSize={compact ? 11 : 13} fontWeight={600}>
          {displayXTitle}
        </text>
        <text
          x={16}
          y={plotY + plotH / 2}
          textAnchor="middle"
          fill={palette.text}
          fontSize={compact ? 11 : 13}
          fontWeight={600}
          transform={`rotate(-90 16 ${plotY + plotH / 2})`}
        >
          {displayYTitle}
        </text>

        {/* Legend badges clearly distinguishing "calculated" vs "your estimate" */}
        {config.scatter.showRegressionLine && reg?.equation ? (
          <text x={plotX + 8} y={plotY - 8} fill={palette.primary} fontSize={11} fontWeight={700}>
            calculated: {reg.equation} · r = {reg.r !== null ? reg.r.toFixed(3) : '—'}
          </text>
        ) : null}
        {config.scatter.showEstimateLine ? (
          <text x={plotX + plotW - 6} y={plotY - 8} textAnchor="end" fill={palette.accent} fontSize={11} fontWeight={700}>
            your estimate:{' '}
            {estSlope !== null && estIntercept !== null
              ? `y = ${fmtNum(estSlope)}x ${estIntercept >= 0 ? '+' : '−'} ${fmtNum(Math.abs(estIntercept))}`
              : 'vertical line'}
          </text>
        ) : null}

        {config.overlays.total ? (
          <text x={plotX + plotW - 8} y={plotY + 18} textAnchor="end" fill={palette.text} fontSize={11.5} fontWeight={700}>
            N = {series.points.length}
          </text>
        ) : null}

        {/* Coordinate readout on hover or tap */}
        {selectedPt ? (
          <g pointerEvents="none">
            <rect
              x={Math.min(svgWidth - 150, Math.max(plotX + 6, mapX(selectedPt.x) - 64))}
              y={Math.max(plotY + 4, mapY(selectedPt.y) - 34)}
              width={136}
              height={26}
              rx={4}
              fill={palette.surface}
              stroke={palette.strongBorder}
              strokeWidth={1.1}
            />
            <text
              x={Math.min(svgWidth - 150, Math.max(plotX + 6, mapX(selectedPt.x) - 64)) + 68}
              y={Math.max(plotY + 4, mapY(selectedPt.y) - 34) + 17}
              textAnchor="middle"
              fill={palette.text}
              fontSize={11.5}
              fontWeight={700}
              className="tabular-nums"
            >
              {selectedPt.label}
            </text>
          </g>
        ) : null}
      </svg>
    </div>
  );
}

/* ========================= BOX PLOT ========================= */

function BoxPlotSvg({
  config,
  series,
  overlaySummary,
  palette,
  compact = false,
}: SpecialChartsSvgProps) {
  const bp = series.boxPlot;
  if (!bp) return null;

  const svgW = compact ? 640 : 860;
  const svgH = compact ? 290 : 370;
  const padL = compact ? 48 : 66;
  const padR = compact ? 48 : 66;
  const plotX = padL;
  const plotW = svgW - padL - padR;
  const axisY = compact ? 190 : 245;
  const boxMidY = compact ? 120 : 155;
  const boxHalfH = compact ? 30 : 40;

  const xScale = resolveEffectiveAxisScale(
    config.xScale,
    series.dataXMin,
    series.dataXMax,
    18,
    { preferZeroStart: false, targetTicks: compact ? 6 : 8, padEndRatio: 0.04 },
  );
  const mapX = (dx: number) => plotX + ((dx - xScale.start) / (xScale.end - xScale.start || 1)) * plotW;
  const xTicks = buildAxisTicks(xScale.start, xScale.end, xScale.interval);

  const showOutliers = config.boxPlot.showOutliers && !bp.isEstimate;
  const lowEnd = showOutliers ? bp.whiskerLow : bp.min;
  const highEnd = showOutliers ? bp.whiskerHigh : bp.max;
  const displayTitle = config.title.trim() || series.defaultTitle;
  const displayXTitle = config.xAxisTitle.trim() || series.defaultXAxisTitle;
  const boxColour = config.colour || palette.primary;

  return (
    <div className="flex flex-col items-center w-full gap-2">
      <svg
        role="img"
        aria-label={displayTitle}
        viewBox={`0 0 ${svgW} ${svgH}`}
        style={{
          width: '100%',
          maxWidth: `${svgW}px`,
          height: 'auto',
          backgroundColor: palette.graphBackground,
          border: `1px solid ${palette.strongBorder}`,
          display: 'block',
        }}
      >
        <rect x={0} y={0} width={svgW} height={svgH} fill={palette.graphBackground} />
        <text
          x={svgW / 2}
          y={compact ? 28 : 38}
          textAnchor="middle"
          fill={palette.text}
          fontSize={compact ? 16 : 20}
          fontWeight={700}
        >
          {displayTitle}
        </text>

        {bp.isEstimate ? (
          <text
            x={svgW / 2}
            y={compact ? 48 : 62}
            textAnchor="middle"
            fill={palette.accent}
            fontSize={12}
            fontWeight={700}
          >
            Estimate from grouped class boundaries (individual outliers unavailable)
          </text>
        ) : (
          <text
            x={svgW / 2}
            y={compact ? 48 : 62}
            textAnchor="middle"
            fill={palette.mutedText}
            fontSize={11.5}
          >
            {bp.sourceLabel}
          </text>
        )}

        {/* Vertical guide grid */}
        <g stroke={palette.grid} strokeWidth={1} opacity={0.7}>
          {xTicks.map((t) => (
            <line key={`bg-${t}`} x1={mapX(t)} y1={compact ? 62 : 80} x2={mapX(t)} y2={axisY} />
          ))}
        </g>

        {/* Class boundaries overlay (for grouped box plots) */}
        {config.overlays.classBoundaries && overlaySummary?.classBoundaries.length ? (
          <g stroke={palette.secondary} strokeWidth={1} strokeDasharray="3 3" opacity={0.75}>
            {overlaySummary.classBoundaries.map((b) => (
              <line key={`cb-${b}`} x1={mapX(b)} y1={compact ? 68 : 88} x2={mapX(b)} y2={axisY} />
            ))}
          </g>
        ) : null}

        {/* Class marks overlay */}
        {config.overlays.classMarks && overlaySummary?.classMarks.length ? (
          <g fill={palette.secondary}>
            {overlaySummary.classMarks.map((m) => (
              <polygon
                key={`cm-${m}`}
                points={`${mapX(m)},${axisY - 9} ${mapX(m) + 4},${axisY - 4} ${mapX(m)},${axisY + 1} ${mapX(m) - 4},${axisY - 4}`}
              />
            ))}
          </g>
        ) : null}

        {/* Whiskers */}
        <line
          x1={mapX(lowEnd)}
          y1={boxMidY}
          x2={mapX(bp.q1)}
          y2={boxMidY}
          stroke={palette.text}
          strokeWidth={2.2}
          strokeDasharray={bp.isEstimate ? '6 4' : undefined}
        />
        <line
          x1={mapX(bp.q3)}
          y1={boxMidY}
          x2={mapX(highEnd)}
          y2={boxMidY}
          stroke={palette.text}
          strokeWidth={2.2}
          strokeDasharray={bp.isEstimate ? '6 4' : undefined}
        />
        <line x1={mapX(lowEnd)} y1={boxMidY - boxHalfH * 0.55} x2={mapX(lowEnd)} y2={boxMidY + boxHalfH * 0.55} stroke={palette.text} strokeWidth={2.2} />
        <line x1={mapX(highEnd)} y1={boxMidY - boxHalfH * 0.55} x2={mapX(highEnd)} y2={boxMidY + boxHalfH * 0.55} stroke={palette.text} strokeWidth={2.2} />

        {/* Box (Q1 to Q3) */}
        <rect
          x={mapX(bp.q1)}
          y={boxMidY - boxHalfH}
          width={Math.max(2, mapX(bp.q3) - mapX(bp.q1))}
          height={boxHalfH * 2}
          fill={boxColour}
          fillOpacity={0.25}
          stroke={boxColour}
          strokeWidth={2.5}
        />

        {/* Median line */}
        <line
          x1={mapX(bp.median)}
          y1={boxMidY - boxHalfH}
          x2={mapX(bp.median)}
          y2={boxMidY + boxHalfH}
          stroke={palette.accent}
          strokeWidth={3}
        />

        {/* Optional 1.5 x IQR Outliers */}
        {showOutliers &&
          bp.outliers.map((val, idx) => (
            <circle
              key={`out-${idx}`}
              cx={mapX(val)}
              cy={boxMidY}
              r={5.5}
              fill={palette.graphBackground}
              stroke={palette.accent}
              strokeWidth={2.2}
            />
          ))}

        {/* Optional Mean marker */}
        {config.overlays.mean && overlaySummary?.meanValue !== null && overlaySummary?.meanValue !== undefined ? (
          <g>
            <line
              x1={mapX(overlaySummary.meanValue)}
              y1={boxMidY - boxHalfH - 12}
              x2={mapX(overlaySummary.meanValue)}
              y2={axisY}
              stroke={palette.secondary}
              strokeWidth={1.8}
              strokeDasharray="5 4"
            />
            <text
              x={mapX(overlaySummary.meanValue)}
              y={boxMidY - boxHalfH - 16}
              textAnchor="middle"
              fill={palette.secondary}
              fontSize={11}
              fontWeight={700}
            >
              Mean {fmtNum(overlaySummary.meanValue)}
            </text>
          </g>
        ) : null}

        {/* Optional IQR bracket */}
        {config.overlays.iqr ? (
          <g stroke={palette.primary} strokeWidth={1.6}>
            <line x1={mapX(bp.q1)} y1={boxMidY + boxHalfH + 14} x2={mapX(bp.q3)} y2={boxMidY + boxHalfH + 14} />
            <line x1={mapX(bp.q1)} y1={boxMidY + boxHalfH + 9} x2={mapX(bp.q1)} y2={boxMidY + boxHalfH + 19} />
            <line x1={mapX(bp.q3)} y1={boxMidY + boxHalfH + 9} x2={mapX(bp.q3)} y2={boxMidY + boxHalfH + 19} />
            <text
              x={(mapX(bp.q1) + mapX(bp.q3)) / 2}
              y={boxMidY + boxHalfH + 29}
              textAnchor="middle"
              fill={palette.primary}
              stroke="none"
              fontSize={11}
              fontWeight={700}
            >
              IQR = {fmtNum(bp.iqr)}
            </text>
          </g>
        ) : null}

        {/* X Axis */}
        <line x1={plotX} y1={axisY} x2={plotX + plotW} y2={axisY} stroke={palette.text} strokeWidth={1.6} />
        <g fontSize={compact ? 10.5 : 12} fill={palette.text} className="tabular-nums">
          {xTicks.map((t) => (
            <g key={`bt-${t}`}>
              <line x1={mapX(t)} y1={axisY} x2={mapX(t)} y2={axisY + 6} stroke={palette.text} strokeWidth={1.2} />
              <text x={mapX(t)} y={axisY + 20} textAnchor="middle">
                {fmtNum(t, 2)}
              </text>
            </g>
          ))}
        </g>

        <text x={svgW / 2} y={axisY + 42} textAnchor="middle" fill={palette.text} fontSize={compact ? 11 : 13} fontWeight={600}>
          {displayXTitle}
        </text>

        {/* Five-number summary footer strip */}
        <rect
          x={plotX}
          y={svgH - 52}
          width={plotW}
          height={36}
          rx={4}
          fill={palette.surface}
          stroke={palette.border}
          strokeWidth={1}
        />
        <text
          x={svgW / 2}
          y={svgH - 30}
          textAnchor="middle"
          fill={palette.text}
          fontSize={compact ? 11 : 12.5}
          fontWeight={600}
          className="tabular-nums"
        >
          Min: {fmtNum(bp.min)}   ·   Q1: {fmtNum(bp.q1)}   ·   Median: {fmtNum(bp.median)}   ·   Q3: {fmtNum(bp.q3)}   ·   Max: {fmtNum(bp.max)}   ·   IQR: {fmtNum(bp.iqr)}
          {showOutliers && bp.outliers.length > 0 ? `   ·   Outliers: ${bp.outliers.length}` : ''}
          {config.overlays.total && overlaySummary?.totalValue !== null && overlaySummary?.totalValue !== undefined
            ? `   ·   N = ${formatStatNumber(overlaySummary.totalValue, 0)}`
            : ''}
        </text>
      </svg>
    </div>
  );
}
