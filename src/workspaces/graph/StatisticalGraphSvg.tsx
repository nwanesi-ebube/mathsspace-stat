import React, { useMemo, useRef, useState } from 'react';
import {
  buildAxisTicks,
  buildMonotoneSvgPath,
  buildStraightSvgPath,
  getPaperDimensionsMm,
  resolveEffectiveAxisScale,
  snapValueToStep,
} from '../../engines/graphs/compute.ts';
import {
  getGridStrokeDashArray,
  hitTestAnnotation,
  moveAxisIntersection,
  selectAnnotationsInLasso,
  translateAnnotation,
} from '../../engines/graphs/annotations.ts';
import type { ComputedOverlaySummary } from '../../engines/graphs/overlays.ts';
import type {
  AxisScaleConfig,
  ComputedGraphSeries,
  GraphAnnotation,
  GraphAnnotationKind,
  GraphAxesConfig,
  GraphDataPoint,
  GraphPageConfig,
  GraphToolId,
  ManualPlotItem,
} from '../../engines/graphs/types.ts';
import { formatStatNumber } from '../../engines/statistics/format.ts';
import { generateId } from '../../storage/projectModel.ts';
import type { ThemePalette } from '../../types/index.ts';
import { GraphAnnotationLayer } from './GraphAnnotationLayer.tsx';

export type SelectableGraphLabel = 'title' | 'xAxisTitle' | 'yAxisTitle';

interface StatisticalGraphSvgProps {
  config: GraphPageConfig;
  series: ComputedGraphSeries;
  overlaySummary?: ComputedOverlaySummary;
  palette: ThemePalette;
  pixelsPerCm: number;
  fitMode?: 'fit' | 'calibrated';
  zoom?: number;
  compact?: boolean;
  activeTool?: GraphToolId;
  annotationStyle?: { colour: string; thickness: number; opacity: number };
  selectedAnnotationIds?: string[];
  selectedLabel?: SelectableGraphLabel | null;
  onSelectLabel?: (label: SelectableGraphLabel | null) => void;
  onLabelOffsetChange?: (label: SelectableGraphLabel, offset: { dx: number; dy: number }) => void;
  onAxesChange?: (nextAxes: GraphAxesConfig) => void;
  onAnnotationsChange?: (next: GraphAnnotation[], commitHistory?: boolean) => void;
  onSelectionChange?: (ids: string[]) => void;
  onRequestTextAnnotation?: (kind: 'text' | 'label', point: GraphDataPoint) => void;
  onCursorDataCoord?: (coord: GraphDataPoint | null) => void;
  onZoomRect?: (rect: { x: number; y: number; width: number; height: number }) => void;
  onZoomClick?: (factor: number, clientX: number, clientY: number) => void;
  onManualItemsChange?: (nextItems: ManualPlotItem[], commitHistory?: boolean) => void;
  onTitleChange?: (nextTitle: string) => void;
}

const PLOT_PAD_LEFT_CM = 2.1;
const PLOT_PAD_RIGHT_CM = 0.85;
const PLOT_PAD_TOP_CM = 1.65;
const PLOT_PAD_BOTTOM_CM = 1.75;

function fmtTick(val: number): string {
  if (Math.abs(val) < 1e-9) return '0';
  return formatStatNumber(val, 3);
}

export function StatisticalGraphSvg({
  config,
  series,
  overlaySummary,
  palette,
  pixelsPerCm,
  fitMode = 'fit',
  zoom = 1,
  compact = false,
  activeTool = 'pointer',
  annotationStyle = { colour: '#1F4E8C', thickness: 2.5, opacity: 1 },
  selectedAnnotationIds = [],
  selectedLabel = null,
  onSelectLabel,
  onLabelOffsetChange,
  onAxesChange,
  onAnnotationsChange,
  onSelectionChange,
  onRequestTextAnnotation,
  onCursorDataCoord,
  onZoomRect,
  onZoomClick,
  onManualItemsChange,
}: StatisticalGraphSvgProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    y: number;
    title: string;
    detail: string;
  } | null>(null);
  const [dragState, setDragState] = useState<{
    itemId: string;
    part: 'body' | 'right-edge';
  } | null>(null);
  const [axisDrag, setAxisDrag] = useState<'x' | 'y' | null>(null);
  const [draftAnnotation, setDraftAnnotation] = useState<GraphAnnotation | null>(null);
  const [lassoPoints, setLassoPoints] = useState<GraphDataPoint[]>([]);
  const [moveAnnDrag, setMoveAnnDrag] = useState<{
    startData: GraphDataPoint;
    initialAnns: GraphAnnotation[];
  } | null>(null);
  const [labelDrag, setLabelDrag] = useState<{
    target: SelectableGraphLabel;
    startSvg: { x: number; y: number };
    startOffset: { dx: number; dy: number };
  } | null>(null);
  const [zoomDragStart, setZoomDragStart] = useState<{ x: number; y: number } | null>(null);
  const [zoomRectSvg, setZoomRectSvg] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const eraserDirtyRef = useRef(false);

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

  // Use a clean logical SVG viewBox measured in pixels at DEFAULT 1 cm = 37.795 px OR user-calibrated px/cm.
  const pxPerCm = Math.max(15, Math.min(120, pixelsPerCm));
  const pageWidthCm = compact ? 18 : paperDims.widthMm / 10;
  const pageHeightCm = compact ? 11.5 : paperDims.heightMm / 10;

  const svgWidth = pageWidthCm * pxPerCm;
  const svgHeight = pageHeightCm * pxPerCm;

  const padLeft = (compact ? 1.6 : PLOT_PAD_LEFT_CM) * pxPerCm;
  const padRight = (compact ? 0.65 : PLOT_PAD_RIGHT_CM) * pxPerCm;
  const padTop = (compact ? 1.1 : PLOT_PAD_TOP_CM) * pxPerCm;
  const padBottom = (compact ? 1.25 : PLOT_PAD_BOTTOM_CM) * pxPerCm;

  const plotX = padLeft;
  const plotY = padTop;
  const plotW = Math.max(pxPerCm * 4, svgWidth - padLeft - padRight);
  const plotH = Math.max(pxPerCm * 3, svgHeight - padTop - padBottom);
  const plotWidthCm = plotW / pxPerCm;
  const plotHeightCm = plotH / pxPerCm;

  const xScale: AxisScaleConfig = useMemo(() => {
    if (series.isCategoricalX) {
      const count = Math.max(1, series.bars.length || series.points.length);
      return {
        preset: 'auto',
        start: 0,
        end: series.graphType === 'line' ? Math.max(1, count - 1) : count,
        interval: 1,
        divisions: count,
        labelInterval: 1,
        unitsPerCm: count / plotWidthCm,
      };
    }
    return resolveEffectiveAxisScale(
      config.xScale,
      series.dataXMin,
      series.dataXMax,
      plotWidthCm,
      { preferZeroStart: false, targetTicks: compact ? 5 : 8, padEndRatio: 0.04 },
    );
  }, [
    compact,
    config.xScale,
    plotWidthCm,
    series.bars.length,
    series.dataXMax,
    series.dataXMin,
    series.graphType,
    series.isCategoricalX,
    series.points.length,
  ]);

  const yScale: AxisScaleConfig = useMemo(
    () =>
      resolveEffectiveAxisScale(
        config.yScale,
        series.dataYMin,
        series.dataYMax,
        plotHeightCm,
        { preferZeroStart: true, targetTicks: compact ? 4 : 6, padEndRatio: 0.08 },
      ),
    [compact, config.yScale, plotHeightCm, series.dataYMax, series.dataYMin],
  );

  const mapX = (dataX: number): number => {
    const span = xScale.end - xScale.start || 1;
    return plotX + ((dataX - xScale.start) / span) * plotW;
  };
  const mapY = (dataY: number): number => {
    const span = yScale.end - yScale.start || 1;
    return plotY + plotH - ((dataY - yScale.start) / span) * plotH;
  };
  const unmapX = (svgX: number): number => {
    const span = xScale.end - xScale.start || 1;
    return xScale.start + ((svgX - plotX) / plotW) * span;
  };
  const unmapY = (svgY: number): number => {
    const span = yScale.end - yScale.start || 1;
    return yScale.start + ((plotY + plotH - svgY) / plotH) * span;
  };

  const xMajorTicks = useMemo(
    () =>
      series.isCategoricalX
        ? []
        : buildAxisTicks(xScale.start, xScale.end, xScale.interval),
    [series.isCategoricalX, xScale.end, xScale.interval, xScale.start],
  );
  const yMajorTicks = useMemo(
    () => buildAxisTicks(yScale.start, yScale.end, yScale.interval),
    [yScale.end, yScale.interval, yScale.start],
  );

  const minorDiv = Math.max(2, Math.min(10, Math.round(config.grid.minorDivisions || 5)));
  const xSnapStep = series.isCategoricalX ? 1 : xScale.interval / minorDiv;
  const ySnapStep = yScale.interval / minorDiv;

  const seriesColour = config.colour || palette.primary;
  const graphBg = config.style?.backgroundColour || palette.graphBackground;
  const majorGridColour = config.style?.majorGridColour || palette.grid;
  const minorGridColour = config.style?.minorGridColour || palette.grid;
  const axisColour = config.style?.axisColour || palette.text;
  const mutedColour = palette.mutedText;
  const majorDash = getGridStrokeDashArray(config.style?.gridStyle ?? 'solid', false);
  const minorDash = getGridStrokeDashArray(config.style?.gridStyle ?? 'solid', true);

  const displayTitle = config.title.trim() || series.defaultTitle;
  const displayXTitle = config.xAxisTitle.trim() || series.defaultXAxisTitle;
  const displayYTitle = config.yAxisTitle.trim() || series.defaultYAxisTitle;

  const baselineY = Math.min(plotY + plotH, Math.max(plotY, mapY(0)));
  const showXZeroAxis = yScale.start <= 0 && yScale.end >= 0;
  const showYZeroAxis = !series.isCategoricalX && xScale.start <= 0 && xScale.end >= 0;
  const axesCfg = config.axes ?? {
    xIntersection: 0,
    yIntersection: 0,
    xLocked: false,
    yLocked: false,
    useCustomOrigin: false,
  };
  const yAxisX =
    axesCfg.useCustomOrigin && !series.isCategoricalX
      ? Math.max(plotX, Math.min(plotX + plotW, mapX(axesCfg.xIntersection)))
      : showYZeroAxis
        ? mapX(0)
        : plotX;
  const xAxisY = axesCfg.useCustomOrigin
    ? Math.max(plotY, Math.min(plotY + plotH, mapY(axesCfg.yIntersection)))
    : showXZeroAxis
      ? baselineY
      : plotY + plotH;

  // Compute SVG paths for line / polygon / ogive curves.
  const curvePath = (() => {
    if (!series.ok || series.points.length === 0) return '';
    const isOgive =
      series.graphType === 'ogive-less-than' || series.graphType === 'ogive-greater-than';
    if (isOgive && config.ogiveStyle === 'smooth') {
      return buildMonotoneSvgPath(series.points, mapX, mapY);
    }
    return buildStraightSvgPath(series.points, mapX, mapY);
  })();

  const toSvgCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * svgWidth,
      y: ((clientY - rect.top) / rect.height) * svgHeight,
    };
  };

  const canInteractManual =
    config.mode === 'manual' &&
    Boolean(onManualItemsChange) &&
    !compact &&
    activeTool === 'pointer';

  const isFreehandTool =
    activeTool === 'pen' || activeTool === 'pencil' || activeTool === 'highlighter';
  const isTwoPointTool =
    activeTool === 'line' ||
    activeTool === 'arrow' ||
    activeTool === 'dashed' ||
    activeTool === 'rectangle' ||
    activeTool === 'circle' ||
    activeTool === 'ellipse' ||
    activeTool === 'measurement-guide';
  const isSingleClickAnnTool =
    activeTool === 'horizontal' ||
    activeTool === 'vertical' ||
    activeTool === 'coordinate-marker' ||
    activeTool === 'point-marker';

  const xSpan = xScale.end - xScale.start || 1;
  const ySpan = yScale.end - yScale.start || 1;

  const eraseAt = (dataPt: GraphDataPoint) => {
    if (!onAnnotationsChange || !config.annotationsVisible) return;
    const hit = config.annotations.find((a) => hitTestAnnotation(a, dataPt, xSpan, ySpan, 0.035));
    if (hit) {
      eraserDirtyRef.current = true;
      onAnnotationsChange(
        config.annotations.filter((a) => a.id !== hit.id),
        false,
      );
    }
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (compact || e.button !== 0) return;
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (!pt) return;
    const dataPt: GraphDataPoint = { x: unmapX(pt.x), y: unmapY(pt.y) };

    // Zoom tool: drag box for zoom-to-selection or click to zoom step
    if (activeTool === 'zoom') {
      e.stopPropagation();
      svgRef.current?.setPointerCapture?.(e.pointerId);
      setZoomDragStart(pt);
      setZoomRectSvg({ x: pt.x, y: pt.y, width: 0, height: 0 });
      return;
    }

    // Pan tool is handled by the outer GraphStudio viewport container
    if (activeTool === 'pan') return;

    // Text / Callout label placement
    if ((activeTool === 'text' || activeTool === 'label') && onRequestTextAnnotation) {
      e.stopPropagation();
      onRequestTextAnnotation(activeTool, dataPt);
      return;
    }

    // Single-click data annotations (stay pinned across zoom/resize/scale!)
    if (isSingleClickAnnTool && onAnnotationsChange) {
      e.stopPropagation();
      const newAnn: GraphAnnotation = {
        id: generateId('ann'),
        kind: activeTool as GraphAnnotationKind,
        points: [dataPt],
        colour: annotationStyle.colour,
        thickness: annotationStyle.thickness,
        opacity: annotationStyle.opacity,
        createdAt: new Date().toISOString(),
      };
      onAnnotationsChange([...config.annotations, newAnn], true);
      onSelectionChange?.([newAnn.id]);
      return;
    }

    // Freehand drawing annotations
    if (isFreehandTool && onAnnotationsChange) {
      e.stopPropagation();
      svgRef.current?.setPointerCapture?.(e.pointerId);
      setDraftAnnotation({
        id: generateId('ann'),
        kind: activeTool as GraphAnnotationKind,
        points: [dataPt],
        colour: annotationStyle.colour,
        thickness: annotationStyle.thickness,
        opacity: annotationStyle.opacity,
        createdAt: new Date().toISOString(),
      });
      return;
    }

    // Two-point shape / guide annotations
    if (isTwoPointTool && onAnnotationsChange) {
      e.stopPropagation();
      svgRef.current?.setPointerCapture?.(e.pointerId);
      setDraftAnnotation({
        id: generateId('ann'),
        kind: activeTool as GraphAnnotationKind,
        points: [dataPt, dataPt],
        colour: annotationStyle.colour,
        thickness: annotationStyle.thickness,
        opacity: annotationStyle.opacity,
        createdAt: new Date().toISOString(),
      });
      return;
    }

    // Lasso select
    if (activeTool === 'lasso') {
      e.stopPropagation();
      svgRef.current?.setPointerCapture?.(e.pointerId);
      setLassoPoints([dataPt]);
      return;
    }

    // Annotation eraser
    if (activeTool === 'eraser') {
      e.stopPropagation();
      svgRef.current?.setPointerCapture?.(e.pointerId);
      eraserDirtyRef.current = false;
      eraseAt(dataPt);
      return;
    }

    // Select & move annotations
    if (activeTool === 'select') {
      const hit = [...config.annotations]
        .reverse()
        .find((a) => hitTestAnnotation(a, dataPt, xSpan, ySpan, 0.035));
      if (hit && config.annotationsVisible) {
        e.stopPropagation();
        svgRef.current?.setPointerCapture?.(e.pointerId);
        onSelectLabel?.(null);
        const alreadySelected = selectedAnnotationIds.includes(hit.id);
        const nextIds = alreadySelected ? selectedAnnotationIds : [hit.id];
        onSelectionChange?.(nextIds);
        setMoveAnnDrag({
          startData: dataPt,
          initialAnns: config.annotations.filter((a) => nextIds.includes(a.id)),
        });
        return;
      }
      onSelectionChange?.([]);
      onSelectLabel?.(null);
      return;
    }

    // Fallback: manual plotting when in Pointer mode
    if (!canInteractManual || dragState) return;
    if (pt.x < plotX || pt.x > plotX + plotW || pt.y < plotY || pt.y > plotY + plotH) return;

    const rawX = unmapX(pt.x);
    const rawY = Math.max(0, unmapY(pt.y));
    const snappedX = snapValueToStep(rawX, xSnapStep);
    const snappedY = snapValueToStep(rawY, ySnapStep);

    const isHist = config.graphType === 'histogram';
    const newItem: ManualPlotItem = isHist
      ? {
          id: generateId('bar'),
          x: snappedX,
          xEnd: snappedX + Math.max(xScale.interval, 1),
          y: Math.max(0, snappedY),
        }
      : config.graphType === 'bar'
        ? {
            id: generateId('bar'),
            label: `Bar ${config.manualItems.length + 1}`,
            x: config.manualItems.length,
            y: Math.max(0, snappedY),
          }
        : {
            id: generateId('pt'),
            x: snappedX,
            y: snappedY,
          };

    onManualItemsChange?.([...config.manualItems, newItem], true);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (!pt) return;
    const dataPt: GraphDataPoint = { x: unmapX(pt.x), y: unmapY(pt.y) };

    if (!compact && onCursorDataCoord) {
      if (pt.x >= plotX && pt.x <= plotX + plotW && pt.y >= plotY && pt.y <= plotY + plotH) {
        onCursorDataCoord(dataPt);
      } else {
        onCursorDataCoord(null);
      }
    }

    if (axisDrag && onAxesChange) {
      const next = moveAxisIntersection(axesCfg, axisDrag, axisDrag === 'x' ? dataPt.y : dataPt.x);
      if (next !== axesCfg) {
        onAxesChange(next);
      }
      return;
    }

    if (labelDrag && onLabelOffsetChange) {
      onLabelOffsetChange(labelDrag.target, {
        dx: Math.round(labelDrag.startOffset.dx + (pt.x - labelDrag.startSvg.x)),
        dy: Math.round(labelDrag.startOffset.dy + (pt.y - labelDrag.startSvg.y)),
      });
      return;
    }

    if (zoomDragStart) {
      setZoomRectSvg({
        x: Math.min(zoomDragStart.x, pt.x),
        y: Math.min(zoomDragStart.y, pt.y),
        width: Math.abs(pt.x - zoomDragStart.x),
        height: Math.abs(pt.y - zoomDragStart.y),
      });
      return;
    }

    if (draftAnnotation) {
      if (isFreehandTool) {
        setDraftAnnotation((prev) =>
          prev ? { ...prev, points: [...prev.points, dataPt] } : null,
        );
      } else {
        setDraftAnnotation((prev) =>
          prev ? { ...prev, points: [prev.points[0], dataPt] } : null,
        );
      }
      return;
    }

    if (lassoPoints.length > 0) {
      setLassoPoints((prev) => [...prev, dataPt]);
      return;
    }

    if (activeTool === 'eraser' && e.buttons === 1) {
      eraseAt(dataPt);
      return;
    }

    if (moveAnnDrag && onAnnotationsChange) {
      const dx = dataPt.x - moveAnnDrag.startData.x;
      const dy = dataPt.y - moveAnnDrag.startData.y;
      const movedMap = new Map(
        moveAnnDrag.initialAnns.map((a) => [a.id, translateAnnotation(a, dx, dy)]),
      );
      onAnnotationsChange(
        config.annotations.map((a) => movedMap.get(a.id) ?? a),
        false,
      );
      return;
    }

    if (!canInteractManual || !dragState) return;
    const snappedX = snapValueToStep(dataPt.x, xSnapStep);
    const snappedY = snapValueToStep(dataPt.y, ySnapStep);

    const next = config.manualItems.map((item) => {
      if (item.id !== dragState.itemId) return item;
      if (dragState.part === 'right-edge') {
        const minEnd = item.x + xSnapStep;
        return { ...item, xEnd: Math.max(minEnd, snappedX) };
      }
      if (config.graphType === 'bar') {
        return { ...item, y: Math.max(0, snappedY) };
      }
      if (config.graphType === 'histogram') {
        const width = item.xEnd !== undefined ? item.xEnd - item.x : xScale.interval;
        return { ...item, x: snappedX, xEnd: snappedX + Math.max(xSnapStep, width), y: Math.max(0, snappedY) };
      }
      return { ...item, x: snappedX, y: snappedY };
    });
    onManualItemsChange?.(next, false);
  };

  const handleSvgPointerUp = (e?: React.PointerEvent<SVGSVGElement>) => {
    if (axisDrag) {
      setAxisDrag(null);
      return;
    }
    if (labelDrag) {
      setLabelDrag(null);
      return;
    }
    if (zoomDragStart) {
      const finalRect = zoomRectSvg;
      setZoomDragStart(null);
      setZoomRectSvg(null);
      if (finalRect && (finalRect.width > 16 || finalRect.height > 16)) {
        onZoomRect?.(finalRect);
      } else if (e && onZoomClick) {
        onZoomClick(e.shiftKey || e.altKey ? 1 / 1.25 : 1.25, e.clientX, e.clientY);
      }
      return;
    }
    if (draftAnnotation && onAnnotationsChange) {
      const committed = draftAnnotation;
      setDraftAnnotation(null);
      onAnnotationsChange([...config.annotations, committed], true);
      return;
    }
    if (lassoPoints.length > 0) {
      const picked = selectAnnotationsInLasso(config.annotations, lassoPoints);
      onSelectionChange?.(picked);
      setLassoPoints([]);
      return;
    }
    if (activeTool === 'eraser' && eraserDirtyRef.current && onAnnotationsChange) {
      eraserDirtyRef.current = false;
      onAnnotationsChange(config.annotations, true);
      return;
    }
    if (moveAnnDrag && onAnnotationsChange) {
      setMoveAnnDrag(null);
      onAnnotationsChange(config.annotations, true);
      return;
    }
    if (dragState) {
      onManualItemsChange?.(config.manualItems, true);
      setDragState(null);
    }
  };

  const startLabelDrag = (e: React.PointerEvent, target: SelectableGraphLabel) => {
    if (compact || (activeTool !== 'select' && activeTool !== 'pointer')) return;
    e.stopPropagation();
    onSelectLabel?.(target);
    onSelectionChange?.([]);
    if (activeTool === 'select') {
      const pt = toSvgCoords(e.clientX, e.clientY);
      if (!pt) return;
      svgRef.current?.setPointerCapture?.(e.pointerId);
      setLabelDrag({
        target,
        startSvg: pt,
        startOffset: { ...(config.labelOffsets?.[target] ?? { dx: 0, dy: 0 }) },
      });
    }
  };

  const startDragItem = (
    e: React.PointerEvent,
    itemId: string,
    part: 'body' | 'right-edge' = 'body',
  ) => {
    if (!canInteractManual) return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDragState({ itemId, part });
  };

  const shouldLabelTick = (val: number, start: number, labelInterval: number): boolean => {
    if (labelInterval <= 0) return true;
    const ratio = (val - start) / labelInterval;
    return Math.abs(ratio - Math.round(ratio)) < 1e-4;
  };

  const fontScale = compact ? 0.85 : 1;
  const labelFontSize = Math.max(10, Math.round(pxPerCm * 0.31 * fontScale));
  const titleFontSize = Math.max(13, Math.round(pxPerCm * 0.44 * fontScale));
  const axisTitleFontSize = Math.max(11, Math.round(pxPerCm * 0.35 * fontScale));

  const svgCursor =
    activeTool === 'pan'
      ? 'grab'
      : activeTool === 'zoom'
        ? 'zoom-in'
        : activeTool === 'eraser'
          ? 'cell'
          : activeTool === 'move-axes'
            ? 'default'
            : activeTool === 'text' || activeTool === 'label'
              ? 'text'
              : activeTool === 'select'
                ? moveAnnDrag || labelDrag
                  ? 'grabbing'
                  : 'default'
                : activeTool !== 'pointer'
                  ? 'crosshair'
                  : canInteractManual
                    ? dragState
                      ? 'grabbing'
                      : 'crosshair'
                    : 'default';

  const scaledWidthPx = Math.round(svgWidth * zoom);
  const scaledHeightPx = Math.round(svgHeight * zoom);
  const wrapperStyle: React.CSSProperties = compact
    ? {
        width: '100%',
        maxWidth: `${Math.round(svgWidth)}px`,
        height: 'auto',
      }
    : fitMode === 'calibrated'
      ? {
          width: `${scaledWidthPx}px`,
          height: `${scaledHeightPx}px`,
          maxWidth: 'none',
        }
      : {
          width: `${scaledWidthPx}px`,
          height: `${scaledHeightPx}px`,
          maxWidth: 'none',
        };

  const titleOffset = config.labelOffsets?.title ?? { dx: 0, dy: 0 };
  const xTitleOffset = config.labelOffsets?.xAxisTitle ?? { dx: 0, dy: 0 };
  const yTitleOffset = config.labelOffsets?.yAxisTitle ?? { dx: 0, dy: 0 };
  const clipId = `plot-clip-${compact ? 'c' : 'f'}`;

  return (
    <div className="relative flex flex-col items-center">
      <svg
        ref={svgRef}
        role="img"
        aria-label={displayTitle}
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        style={{
          ...wrapperStyle,
          backgroundColor: graphBg,
          border: `1px solid ${palette.strongBorder}`,
          display: 'block',
          touchAction: activeTool === 'pan' || activeTool !== 'pointer' || canInteractManual ? 'none' : 'auto',
          cursor: svgCursor,
          userSelect: 'none',
        }}
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onPointerLeave={() => {
          setHoverInfo(null);
          onCursorDataCoord?.(null);
          if (dragState || axisDrag || labelDrag || draftAnnotation || moveAnnDrag) {
            handleSvgPointerUp();
          }
        }}
      >
        <defs>
          <clipPath id={clipId}>
            <rect x={plotX} y={plotY} width={plotW} height={plotH} />
          </clipPath>
        </defs>

        {/* Paper background */}
        <rect x={0} y={0} width={svgWidth} height={svgHeight} fill={graphBg} />

        {/* Graph Title (selectable & movable) */}
        <text
          x={plotX + plotW / 2 + titleOffset.dx}
          y={Math.max(titleFontSize + 6, plotY * 0.56) + titleOffset.dy}
          textAnchor="middle"
          fill={selectedLabel === 'title' ? palette.accent : axisColour}
          fontSize={titleFontSize}
          fontWeight={700}
          style={{
            cursor: activeTool === 'select' ? 'move' : activeTool === 'pointer' ? 'pointer' : 'inherit',
            textDecoration: selectedLabel === 'title' ? 'underline' : 'none',
          }}
          onPointerDown={(e) => startLabelDrag(e, 'title')}
        >
          {displayTitle}
        </text>

        {/* Minor gridlines */}
        {config.grid.showMinor ? (
          <g
            stroke={minorGridColour}
            strokeWidth={0.65}
            strokeDasharray={minorDash}
            opacity={0.48}
            aria-hidden="true"
          >
            {!series.isCategoricalX &&
              xMajorTicks.slice(0, -1).map((tick) =>
                Array.from({ length: minorDiv - 1 }, (_, k) => {
                  const x = mapX(tick + ((k + 1) * xScale.interval) / minorDiv);
                  if (x < plotX - 0.5 || x > plotX + plotW + 0.5) return null;
                  return <line key={`xm-${tick}-${k}`} x1={x} y1={plotY} x2={x} y2={plotY + plotH} />;
                }),
              )}
            {yMajorTicks.slice(0, -1).map((tick) =>
              Array.from({ length: minorDiv - 1 }, (_, k) => {
                const y = mapY(tick + ((k + 1) * yScale.interval) / minorDiv);
                if (y < plotY - 0.5 || y > plotY + plotH + 0.5) return null;
                return <line key={`ym-${tick}-${k}`} x1={plotX} y1={y} x2={plotX + plotW} y2={y} />;
              }),
            )}
          </g>
        ) : null}

        {/* Major gridlines */}
        {config.grid.showMajor ? (
          <g
            stroke={majorGridColour}
            strokeWidth={1.1}
            strokeDasharray={majorDash}
            opacity={0.85}
            aria-hidden="true"
          >
            {!series.isCategoricalX
              ? xMajorTicks.map((tick) => {
                  const x = mapX(tick);
                  return <line key={`xM-${tick}`} x1={x} y1={plotY} x2={x} y2={plotY + plotH} />;
                })
              : series.bars.map((b) => {
                  const x = mapX(b.x1);
                  return <line key={`xc-${b.id}`} x1={x} y1={plotY} x2={x} y2={plotY + plotH} />;
                })}
            {yMajorTicks.map((tick) => {
              const y = mapY(tick);
              return <line key={`yM-${tick}`} x1={plotX} y1={y} x2={plotX + plotW} y2={y} />;
            })}
          </g>
        ) : null}

        {/* Plot border frame */}
        <rect
          x={plotX}
          y={plotY}
          width={plotW}
          height={plotH}
          fill="none"
          stroke={palette.border}
          strokeWidth={1}
        />

        {/* Data layer */}
        <g clipPath={`url(#plot-clip-${compact ? 'c' : 'f'})`}>
          {/* Bars / Histogram */}
          {series.bars.map((bar) => {
            const rawX0 = mapX(bar.x0);
            const rawX1 = mapX(bar.x1);
            const fullW = Math.max(0, rawX1 - rawX0);
            const gap = fullW * series.barGapRatio;
            const drawX = rawX0 + gap / 2;
            const drawW = Math.max(1, fullW - gap);
            const topY = mapY(bar.y);
            const drawH = Math.max(0, baselineY - topY);

            const detail =
              series.graphType === 'histogram' && bar.width !== null
                ? series.usesFrequencyDensity
                  ? `Freq: ${bar.rawFrequency} · Width: ${formatStatNumber(bar.width, 3)} · Density: ${formatStatNumber(bar.density ?? 0, 3)}`
                  : `Freq: ${bar.rawFrequency} · Boundaries: ${fmtTick(bar.x0)} to ${fmtTick(bar.x1)}`
                : `Freq: ${bar.rawFrequency}`;

            const modalLabelSet = new Set(overlaySummary?.modalLabels ?? []);
            const isModalBar = Boolean(config.overlays.modalClass && modalLabelSet.has(bar.label));

            return (
              <g key={bar.id}>
                <rect
                  x={drawX}
                  y={topY}
                  width={drawW}
                  height={drawH}
                  fill={isModalBar ? palette.accent : seriesColour}
                  fillOpacity={isModalBar ? 0.86 : series.graphType === 'histogram' ? 0.72 : 0.86}
                  stroke={isModalBar ? palette.text : palette.background}
                  strokeWidth={isModalBar ? 2 : series.graphType === 'histogram' ? 1.25 : 1}
                  style={{ cursor: canInteractManual ? 'grab' : 'default' }}
                  onPointerDown={(e) => startDragItem(e, bar.id, 'body')}
                  onPointerEnter={() =>
                    setHoverInfo({
                      x: drawX + drawW / 2,
                      y: Math.max(plotY + 14, topY),
                      title: isModalBar ? `${bar.label} (modal)` : bar.label,
                      detail,
                    })
                  }
                />
                {canInteractManual && series.graphType === 'histogram' ? (
                  <rect
                    x={drawX + drawW - 5}
                    y={topY}
                    width={10}
                    height={drawH}
                    fill="transparent"
                    style={{ cursor: 'ew-resize' }}
                    onPointerDown={(e) => startDragItem(e, bar.id, 'right-edge')}
                  />
                ) : null}
              </g>
            );
          })}

          {/* Frequency polygon fill */}
          {series.isClosedPolygon && series.points.length >= 2 ? (
            <path
              d={`${curvePath} L ${mapX(series.points[series.points.length - 1].x).toFixed(2)} ${baselineY.toFixed(2)} L ${mapX(series.points[0].x).toFixed(2)} ${baselineY.toFixed(2)} Z`}
              fill={seriesColour}
              fillOpacity={0.14}
              stroke="none"
            />
          ) : null}

          {/* Line / Polygon / Ogive curve */}
          {curvePath ? (
            <path
              d={curvePath}
              fill="none"
              stroke={seriesColour}
              strokeWidth={compact ? 2 : 2.6}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}

          {/* Interactive points */}
          {series.points.map((pt) => {
            const cx = mapX(pt.x);
            const cy = mapY(pt.y);
            const labelCoord = series.isCategoricalX
              ? `${pt.label}: ${fmtTick(pt.y)}`
              : `(${fmtTick(pt.x)}, ${fmtTick(pt.y)})`;
            return (
              <circle
                key={pt.id}
                cx={cx}
                cy={cy}
                r={canInteractManual ? 6.5 : compact ? 3.5 : 4.6}
                fill={graphBg}
                stroke={seriesColour}
                strokeWidth={2.2}
                style={{ cursor: canInteractManual ? 'grab' : 'default' }}
                onPointerDown={(e) => startDragItem(e, pt.id, 'body')}
                onPointerEnter={() =>
                  setHoverInfo({
                    x: cx,
                    y: cy,
                    title: pt.label,
                    detail: labelCoord,
                  })
                }
              />
            );
          })}

          {/* Statistical Overlays & Ogive Guide Lines */}
          {overlaySummary ? (() => {
            const isOgive =
              series.graphType === 'ogive-less-than' ||
              series.graphType === 'ogive-greater-than';
            const ov = config.overlays;

            const verticalLines: { id: string; x: number; label: string; colour: string; row: number }[] = [];
            if (!isOgive && !series.isCategoricalX) {
              if (ov.mean && overlaySummary.meanValue !== null) {
                verticalLines.push({
                  id: 'ov-mean',
                  x: overlaySummary.meanValue,
                  label: `Mean ${fmtTick(overlaySummary.meanValue)}`,
                  colour: palette.secondary,
                  row: 0,
                });
              }
              if (ov.median && overlaySummary.medianValue !== null) {
                verticalLines.push({
                  id: 'ov-med',
                  x: overlaySummary.medianValue,
                  label: `Median ${fmtTick(overlaySummary.medianValue)}`,
                  colour: palette.accent,
                  row: 1,
                });
              }
              if (ov.q1 && overlaySummary.q1Value !== null) {
                verticalLines.push({
                  id: 'ov-q1',
                  x: overlaySummary.q1Value,
                  label: `Q1 ${fmtTick(overlaySummary.q1Value)}`,
                  colour: palette.primary,
                  row: 2,
                });
              }
              if (ov.q3 && overlaySummary.q3Value !== null) {
                verticalLines.push({
                  id: 'ov-q3',
                  x: overlaySummary.q3Value,
                  label: `Q3 ${fmtTick(overlaySummary.q3Value)}`,
                  colour: palette.primary,
                  row: 2,
                });
              }
              if (ov.percentile && overlaySummary.percentileValue !== null) {
                verticalLines.push({
                  id: 'ov-pct',
                  x: overlaySummary.percentileValue,
                  label: `P${ov.percentileValue} ${fmtTick(overlaySummary.percentileValue)}`,
                  colour: palette.text,
                  row: 3,
                });
              }
              if (ov.decile && overlaySummary.decileValue !== null) {
                verticalLines.push({
                  id: 'ov-dec',
                  x: overlaySummary.decileValue,
                  label: `D${ov.decileIndex} ${fmtTick(overlaySummary.decileValue)}`,
                  colour: palette.mutedText,
                  row: 4,
                });
              }
            }

            return (
              <g pointerEvents="none">
                {/* Class boundaries */}
                {ov.classBoundaries && !series.isCategoricalX && overlaySummary.classBoundaries.length > 0 ? (
                  <g stroke={palette.secondary} strokeWidth={1.1} strokeDasharray="3 3" opacity={0.7}>
                    {overlaySummary.classBoundaries.map((b) => (
                      <line key={`cb-${b}`} x1={mapX(b)} y1={plotY} x2={mapX(b)} y2={baselineY} />
                    ))}
                  </g>
                ) : null}

                {/* Class marks */}
                {ov.classMarks && !series.isCategoricalX && overlaySummary.classMarks.length > 0 ? (
                  <g fill={palette.secondary}>
                    {overlaySummary.classMarks.map((m) => (
                      <g key={`cm-${m}`}>
                        <polygon
                          points={`${mapX(m)},${baselineY - 10} ${mapX(m) + 4},${baselineY - 5} ${mapX(m)},${baselineY} ${mapX(m) - 4},${baselineY - 5}`}
                        />
                        {!compact ? (
                          <text
                            x={mapX(m)}
                            y={baselineY - 13}
                            textAnchor="middle"
                            fontSize={9.5}
                            fontWeight={700}
                            fill={palette.secondary}
                          >
                            {fmtTick(m)}
                          </text>
                        ) : null}
                      </g>
                    ))}
                  </g>
                ) : null}

                {/* Cumulative frequency labels */}
                {ov.cumulativeFrequencies && overlaySummary.cumulativeFrequencies.length > 0 ? (
                  <g fill={palette.text} fontSize={10} fontWeight={700} className="tabular-nums">
                    {isOgive
                      ? series.points.map((pt) => (
                          <text
                            key={`cfp-${pt.id}`}
                            x={mapX(pt.x)}
                            y={Math.max(plotY + 12, mapY(pt.y) - 9)}
                            textAnchor="middle"
                          >
                            {fmtTick(pt.y)}
                          </text>
                        ))
                      : series.bars.map((bar, idx) => {
                          const cfItem = overlaySummary.cumulativeFrequencies[idx];
                          if (!cfItem) return null;
                          return (
                            <text
                              key={`cfb-${bar.id}`}
                              x={mapX((bar.x0 + bar.x1) / 2)}
                              y={Math.max(plotY + 12, mapY(bar.y) - 6)}
                              textAnchor="middle"
                            >
                              cf {cfItem.cf}
                            </text>
                          );
                        })}
                  </g>
                ) : null}

                {/* Vertical overlay lines for Histogram / Polygon / Line */}
                {verticalLines.map((vl) => {
                  const sx = mapX(vl.x);
                  const ly = plotY + 14 + vl.row * 14;
                  return (
                    <g key={vl.id}>
                      <line
                        x1={sx}
                        y1={plotY}
                        x2={sx}
                        y2={baselineY}
                        stroke={vl.colour}
                        strokeWidth={1.8}
                        strokeDasharray="6 4"
                      />
                      <text
                        x={sx + 4}
                        y={ly}
                        fill={vl.colour}
                        fontSize={10.5}
                        fontWeight={700}
                      >
                        {vl.label}
                      </text>
                    </g>
                  );
                })}

                {/* IQR horizontal bracket */}
                {ov.iqr &&
                overlaySummary.q1Value !== null &&
                overlaySummary.q3Value !== null &&
                overlaySummary.iqrValue !== null &&
                !series.isCategoricalX ? (
                  <g stroke={palette.primary} strokeWidth={1.8}>
                    <line
                      x1={mapX(overlaySummary.q1Value)}
                      y1={plotY + 34}
                      x2={mapX(overlaySummary.q3Value)}
                      y2={plotY + 34}
                    />
                    <line
                      x1={mapX(overlaySummary.q1Value)}
                      y1={plotY + 28}
                      x2={mapX(overlaySummary.q1Value)}
                      y2={plotY + 40}
                    />
                    <line
                      x1={mapX(overlaySummary.q3Value)}
                      y1={plotY + 28}
                      x2={mapX(overlaySummary.q3Value)}
                      y2={plotY + 40}
                    />
                    <text
                      x={(mapX(overlaySummary.q1Value) + mapX(overlaySummary.q3Value)) / 2}
                      y={plotY + 26}
                      textAnchor="middle"
                      fill={palette.primary}
                      stroke="none"
                      fontSize={10.5}
                      fontWeight={700}
                    >
                      IQR = {fmtTick(overlaySummary.iqrValue)}
                    </text>
                  </g>
                ) : null}

                {/* Ogive guide lines: horizontal from y-axis to curve, then straight down to x-axis */}
                {isOgive && overlaySummary.ogiveGuides.length > 0
                  ? overlaySummary.ogiveGuides.map((g) => {
                      const gx = mapX(g.readFromGraphX);
                      const gy = mapY(g.targetY);
                      const col =
                        g.colourRole === 'accent'
                          ? palette.accent
                          : g.colourRole === 'primary'
                            ? palette.primary
                            : g.colourRole === 'secondary'
                              ? palette.secondary
                              : palette.text;
                      return (
                        <g key={g.id}>
                          <line
                            x1={yAxisX}
                            y1={gy}
                            x2={gx}
                            y2={gy}
                            stroke={col}
                            strokeWidth={1.9}
                            strokeDasharray="6 4"
                          />
                          <line
                            x1={gx}
                            y1={gy}
                            x2={gx}
                            y2={baselineY}
                            stroke={col}
                            strokeWidth={1.9}
                            strokeDasharray="6 4"
                          />
                          <circle cx={gx} cy={gy} r={4.5} fill={col} stroke={graphBg} strokeWidth={1.4} />
                          <text
                            x={yAxisX + 6}
                            y={gy - 5}
                            fill={col}
                            fontSize={10.5}
                            fontWeight={700}
                          >
                            {g.label}: read from graph = {formatStatNumber(g.readFromGraphX, 2)}
                          </text>
                          {g.differsFromFormula && g.calculatedX !== null ? (
                            <g>
                              <line
                                x1={mapX(g.calculatedX)}
                                y1={gy - 10}
                                x2={mapX(g.calculatedX)}
                                y2={baselineY}
                                stroke={palette.mutedText}
                                strokeWidth={1.2}
                                strokeDasharray="2 3"
                              />
                              <text
                                x={gx + 5}
                                y={baselineY - 8}
                                fill={palette.mutedText}
                                fontSize={9.5}
                                fontWeight={600}
                              >
                                calculated: {formatStatNumber(g.calculatedX, 2)}
                              </text>
                            </g>
                          ) : null}
                        </g>
                      );
                    })
                  : null}
              </g>
            );
          })() : null}
        </g>

        {/* Total (N) overlay badge */}
        {config.overlays.total && overlaySummary?.totalValue !== null && overlaySummary?.totalValue !== undefined ? (
          <text
            x={plotX + 8}
            y={plotY - 6}
            fill={palette.text}
            fontSize={Math.max(10, Math.round(pxPerCm * 0.27))}
            fontWeight={700}
          >
            Total (N) = {formatStatNumber(overlaySummary.totalValue, 0)}
          </text>
        ) : null}

        {/* Principal X and Y Axes */}
        <g stroke={axisColour} strokeWidth={activeTool === 'move-axes' ? 2.4 : 1.6} aria-hidden="true">
          <line x1={plotX} y1={xAxisY} x2={plotX + plotW} y2={xAxisY} />
          <line x1={yAxisX} y1={plotY} x2={yAxisX} y2={plotY + plotH} />
        </g>

        {/* Move axes interactive drag handles (strictly blocked when locked) */}
        {activeTool === 'move-axes' && !compact ? (
          <g>
            {/* X-axis drag strip (moves up/down -> yIntersection) */}
            <rect
              x={plotX}
              y={xAxisY - 10}
              width={plotW}
              height={20}
              fill={axesCfg.yLocked ? palette.accent : palette.primary}
              fillOpacity={0.14}
              style={{ cursor: axesCfg.yLocked ? 'not-allowed' : 'ns-resize' }}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (axesCfg.yLocked) return;
                svgRef.current?.setPointerCapture?.(e.pointerId);
                setAxisDrag('x');
              }}
            />
            <text
              x={plotX + plotW - 6}
              y={xAxisY - 12}
              textAnchor="end"
              fill={axesCfg.yLocked ? palette.accent : palette.primary}
              fontSize={10.5}
              fontWeight={700}
              pointerEvents="none"
            >
              {axesCfg.yLocked ? 'x-axis locked' : 'drag x-axis ↕'}
            </text>

            {/* Y-axis drag strip (moves left/right -> xIntersection) */}
            {!series.isCategoricalX ? (
              <>
                <rect
                  x={yAxisX - 10}
                  y={plotY}
                  width={20}
                  height={plotH}
                  fill={axesCfg.xLocked ? palette.accent : palette.primary}
                  fillOpacity={0.14}
                  style={{ cursor: axesCfg.xLocked ? 'not-allowed' : 'ew-resize' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (axesCfg.xLocked) return;
                    svgRef.current?.setPointerCapture?.(e.pointerId);
                    setAxisDrag('y');
                  }}
                />
                <text
                  x={yAxisX + 12}
                  y={plotY + 14}
                  fill={axesCfg.xLocked ? palette.accent : palette.primary}
                  fontSize={10.5}
                  fontWeight={700}
                  pointerEvents="none"
                >
                  {axesCfg.xLocked ? 'y-axis locked' : 'drag y-axis ↔'}
                </text>
              </>
            ) : null}
          </g>
        ) : null}

        {/* Separate vector Graph Annotation layer in data coordinates */}
        <GraphAnnotationLayer
          annotations={config.annotations ?? []}
          visible={config.annotationsVisible ?? true}
          selectedIds={selectedAnnotationIds}
          draftAnnotation={draftAnnotation}
          lassoPoints={lassoPoints}
          zoomRectSvg={zoomRectSvg}
          mapX={mapX}
          mapY={mapY}
          plotX={plotX}
          plotY={plotY}
          plotW={plotW}
          plotH={plotH}
          palette={palette}
          clipPathId={clipId}
        />

        {/* Y-axis ticks & labels */}
        <g fontSize={labelFontSize} fill={axisColour} className="tabular-nums">
          {yMajorTicks.map((tick) => {
            const y = mapY(tick);
            const showLabel = shouldLabelTick(tick, yScale.start, yScale.labelInterval);
            return (
              <g key={`yt-${tick}`}>
                <line x1={yAxisX - 5} y1={y} x2={yAxisX} y2={y} stroke={axisColour} strokeWidth={1.2} />
                {showLabel ? (
                  <text x={yAxisX - 8} y={y + labelFontSize * 0.34} textAnchor="end">
                    {fmtTick(tick)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>

        {/* X-axis ticks & labels */}
        <g fontSize={labelFontSize} fill={axisColour} className="tabular-nums">
          {!series.isCategoricalX
            ? xMajorTicks.map((tick) => {
                const x = mapX(tick);
                const showLabel = shouldLabelTick(tick, xScale.start, xScale.labelInterval);
                return (
                  <g key={`xt-${tick}`}>
                    <line
                      x1={x}
                      y1={xAxisY}
                      x2={x}
                      y2={xAxisY + 5}
                      stroke={axisColour}
                      strokeWidth={1.2}
                    />
                    {showLabel ? (
                      <text x={x} y={xAxisY + labelFontSize + 6} textAnchor="middle">
                        {fmtTick(tick)}
                      </text>
                    ) : null}
                  </g>
                );
              })
            : series.graphType === 'line'
              ? series.points.map((pt, idx) => (
                  <text
                    key={`xcat-l-${pt.id}`}
                    x={mapX(idx)}
                    y={xAxisY + labelFontSize + 6}
                    textAnchor="middle"
                  >
                    {pt.label.length > 12 ? `${pt.label.slice(0, 11)}…` : pt.label}
                  </text>
                ))
              : series.bars.map((bar) => {
                  const cx = mapX((bar.x0 + bar.x1) / 2);
                  return (
                    <text
                      key={`xcat-${bar.id}`}
                      x={cx}
                      y={xAxisY + labelFontSize + 6}
                      textAnchor="middle"
                    >
                      {bar.label.length > 12 ? `${bar.label.slice(0, 11)}…` : bar.label}
                    </text>
                  );
                })}
        </g>

        {/* X-axis title (selectable & movable) */}
        <text
          x={plotX + plotW / 2 + xTitleOffset.dx}
          y={svgHeight - Math.max(8, axisTitleFontSize * 0.6) + xTitleOffset.dy}
          textAnchor="middle"
          fill={selectedLabel === 'xAxisTitle' ? palette.accent : axisColour}
          fontSize={axisTitleFontSize}
          fontWeight={600}
          style={{
            cursor: activeTool === 'select' ? 'move' : activeTool === 'pointer' ? 'pointer' : 'inherit',
            textDecoration: selectedLabel === 'xAxisTitle' ? 'underline' : 'none',
          }}
          onPointerDown={(e) => startLabelDrag(e, 'xAxisTitle')}
        >
          {displayXTitle}
        </text>

        {/* Y-axis title (selectable & movable) */}
        <text
          x={Math.max(14, axisTitleFontSize * 1.15) + yTitleOffset.dx}
          y={plotY + plotH / 2 + yTitleOffset.dy}
          textAnchor="middle"
          fill={selectedLabel === 'yAxisTitle' ? palette.accent : axisColour}
          fontSize={axisTitleFontSize}
          fontWeight={600}
          transform={`rotate(-90 ${Math.max(14, axisTitleFontSize * 1.15) + yTitleOffset.dx} ${plotY + plotH / 2 + yTitleOffset.dy})`}
          style={{
            cursor: activeTool === 'select' ? 'move' : activeTool === 'pointer' ? 'pointer' : 'inherit',
            textDecoration: selectedLabel === 'yAxisTitle' ? 'underline' : 'none',
          }}
          onPointerDown={(e) => startLabelDrag(e, 'yAxisTitle')}
        >
          {displayYTitle}
        </text>

        {/* Subtle scale note */}
        {!compact && config.mode === 'auto' && !series.isCategoricalX ? (
          <text
            x={plotX + plotW}
            y={plotY - 6}
            textAnchor="end"
            fill={mutedColour}
            fontSize={Math.max(9, Math.round(pxPerCm * 0.24))}
          >
            Approx. scale: 1 cm ≈ {fmtTick(xScale.unitsPerCm)} (x), {fmtTick(yScale.unitsPerCm)} (y)
          </text>
        ) : null}

        {/* Hover readout inside SVG */}
        {hoverInfo && !compact ? (
          <g pointerEvents="none">
            <rect
              x={Math.min(svgWidth - 220, Math.max(plotX + 4, hoverInfo.x - 100))}
              y={Math.max(4, hoverInfo.y - 44)}
              width={212}
              height={36}
              rx={4}
              fill={palette.surface}
              stroke={palette.strongBorder}
              strokeWidth={1}
            />
            <text
              x={Math.min(svgWidth - 220, Math.max(plotX + 4, hoverInfo.x - 100)) + 10}
              y={Math.max(4, hoverInfo.y - 44) + 14}
              fontSize={11}
              fontWeight={700}
              fill={palette.text}
            >
              {hoverInfo.title}
            </text>
            <text
              x={Math.min(svgWidth - 220, Math.max(plotX + 4, hoverInfo.x - 100)) + 10}
              y={Math.max(4, hoverInfo.y - 44) + 28}
              fontSize={10}
              fill={palette.mutedText}
            >
              {hoverInfo.detail}
            </text>
          </g>
        ) : null}
      </svg>
    </div>
  );
}
