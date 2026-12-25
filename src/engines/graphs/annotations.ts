import type {
  AxisScaleConfig,
  GraphAnnotation,
  GraphAnnotationKind,
  GraphAxesConfig,
  GraphDataPoint,
  GraphLabelOffsets,
  GraphPageConfig,
  GraphPreset,
  GraphVisualStyle,
  GridLineStyle,
} from './types.ts';

export const MIN_GRAPH_ZOOM = 0.25;
export const MAX_GRAPH_ZOOM = 8;

const VALID_GRID_STYLES = new Set<GridLineStyle>(['solid', 'dashed', 'dotted']);

const VALID_ANNOTATION_KINDS = new Set<GraphAnnotationKind>([
  'text',
  'pen',
  'pencil',
  'highlighter',
  'line',
  'arrow',
  'horizontal',
  'vertical',
  'dashed',
  'rectangle',
  'circle',
  'ellipse',
  'measurement-guide',
  'coordinate-marker',
  'point-marker',
  'label',
]);

export function createDefaultAxesConfig(): GraphAxesConfig {
  return {
    xIntersection: 0,
    yIntersection: 0,
    xLocked: false,
    yLocked: false,
    useCustomOrigin: false,
  };
}

export function createDefaultVisualStyle(): GraphVisualStyle {
  return {
    gridStyle: 'solid',
  };
}

export function createDefaultLabelOffsets(): GraphLabelOffsets {
  return {
    title: { dx: 0, dy: 0 },
    xAxisTitle: { dx: 0, dy: 0 },
    yAxisTitle: { dx: 0, dy: 0 },
  };
}

/**
 * Pure axis movement helper.
 * Strictly refuses to move an axis when it is locked.
 * - axis === 'y': moves the vertical y-axis left/right by changing xIntersection.
 * - axis === 'x': moves the horizontal x-axis up/down by changing yIntersection.
 */
export function moveAxisIntersection(
  axes: GraphAxesConfig,
  axis: 'x' | 'y',
  nextValue: number,
  options: { force?: boolean } = {},
): GraphAxesConfig {
  if (!Number.isFinite(nextValue)) return axes;
  if (axis === 'y') {
    if (axes.xLocked && !options.force) return axes;
    return {
      ...axes,
      xIntersection: Number(nextValue.toPrecision(10)),
      useCustomOrigin: true,
    };
  }
  if (axes.yLocked && !options.force) return axes;
  return {
    ...axes,
    yIntersection: Number(nextValue.toPrecision(10)),
    useCustomOrigin: true,
  };
}

export function resetAxesConfig(current?: GraphAxesConfig): GraphAxesConfig {
  return {
    xIntersection: 0,
    yIntersection: 0,
    xLocked: current?.xLocked ?? false,
    yLocked: current?.yLocked ?? false,
    useCustomOrigin: false,
  };
}

export interface PlotBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function dataToPlotPoint(
  pt: GraphDataPoint,
  xScale: Pick<AxisScaleConfig, 'start' | 'end'>,
  yScale: Pick<AxisScaleConfig, 'start' | 'end'>,
  box: PlotBox,
): { x: number; y: number } {
  const xSpan = xScale.end - xScale.start || 1;
  const ySpan = yScale.end - yScale.start || 1;
  return {
    x: box.x + ((pt.x - xScale.start) / xSpan) * box.w,
    y: box.y + box.h - ((pt.y - yScale.start) / ySpan) * box.h,
  };
}

export function plotToDataPoint(
  svgX: number,
  svgY: number,
  xScale: Pick<AxisScaleConfig, 'start' | 'end'>,
  yScale: Pick<AxisScaleConfig, 'start' | 'end'>,
  box: PlotBox,
): GraphDataPoint {
  const xSpan = xScale.end - xScale.start || 1;
  const ySpan = yScale.end - yScale.start || 1;
  return {
    x: xScale.start + ((svgX - box.x) / (box.w || 1)) * xSpan,
    y: yScale.start + ((box.y + box.h - svgY) / (box.h || 1)) * ySpan,
  };
}

export interface GraphViewTransform {
  zoom: number;
  panX: number;
  panY: number;
}

export function clampGraphZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(MIN_GRAPH_ZOOM, Math.min(MAX_GRAPH_ZOOM, Number(zoom.toFixed(4))));
}

/**
 * Zooms the viewport around an anchor point (in container pixels relative to the centre)
 * so the graph coordinate directly beneath the cursor or pinch midpoint stays fixed.
 */
export function computeZoomAroundAnchor(
  view: GraphViewTransform,
  factor: number,
  anchorX: number,
  anchorY: number,
): GraphViewTransform {
  const oldZoom = clampGraphZoom(view.zoom);
  const newZoom = clampGraphZoom(oldZoom * factor);
  const ratio = newZoom / oldZoom;
  return {
    zoom: newZoom,
    panX: anchorX - (anchorX - view.panX) * ratio,
    panY: anchorY - (anchorY - view.panY) * ratio,
  };
}

export function computeFitGraphView(
  contentW: number,
  contentH: number,
  viewportW: number,
  viewportH: number,
  mode: 'fit-screen' | 'fit-width' | 'fit-page' | 'actual-size' | 'reset' | 'centre',
  currentZoom = 1,
  padding = 32,
): GraphViewTransform {
  const availW = Math.max(120, viewportW - padding * 2);
  const availH = Math.max(120, viewportH - padding * 2);
  const safeW = Math.max(100, contentW);
  const safeH = Math.max(100, contentH);

  if (mode === 'reset') {
    return { zoom: 1, panX: 0, panY: 0 };
  }
  if (mode === 'centre') {
    return { zoom: clampGraphZoom(currentZoom), panX: 0, panY: 0 };
  }
  if (mode === 'actual-size') {
    return { zoom: 1, panX: 0, panY: 0 };
  }
  if (mode === 'fit-width') {
    return { zoom: clampGraphZoom(availW / safeW), panX: 0, panY: 0 };
  }
  // fit-screen / fit-page
  const zoom = clampGraphZoom(Math.min(availW / safeW, availH / safeH));
  return { zoom, panX: 0, panY: 0 };
}

/**
 * Computes zoom and pan so a rectangle (in SVG base pixels) fills the viewport cleanly.
 */
export function computeZoomToRect(
  rect: { x: number; y: number; width: number; height: number },
  svgW: number,
  svgH: number,
  viewportW: number,
  viewportH: number,
  padding = 36,
): GraphViewTransform {
  const rw = Math.max(16, rect.width);
  const rh = Math.max(16, rect.height);
  const availW = Math.max(120, viewportW - padding * 2);
  const availH = Math.max(120, viewportH - padding * 2);
  const zoom = clampGraphZoom(Math.min(availW / rw, availH / rh));
  const rectCx = rect.x + rw / 2;
  const rectCy = rect.y + rh / 2;
  const svgCx = svgW / 2;
  const svgCy = svgH / 2;
  return {
    zoom,
    panX: -(rectCx - svgCx) * zoom,
    panY: -(rectCy - svgCy) * zoom,
  };
}

export function computeMeasurementStats(a: GraphDataPoint, b: GraphDataPoint): {
  dx: number;
  dy: number;
  distance: number;
  midpoint: GraphDataPoint;
} {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    dx,
    dy,
    distance: Math.hypot(dx, dy),
    midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
  };
}

export function pointInPolygon(pt: GraphDataPoint, polygon: GraphDataPoint[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distPointToSegment(
  p: GraphDataPoint,
  a: GraphDataPoint,
  b: GraphDataPoint,
  xScaleNorm: number,
  yScaleNorm: number,
): number {
  const px = p.x / xScaleNorm;
  const py = p.y / yScaleNorm;
  const ax = a.x / xScaleNorm;
  const ay = a.y / yScaleNorm;
  const bx = b.x / xScaleNorm;
  const by = b.y / yScaleNorm;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Hit-tests a single annotation in data space using normalised axis tolerances
 * so clicking works reliably regardless of data magnitude (e.g. 0..1 vs 0..1000).
 */
export function hitTestAnnotation(
  ann: GraphAnnotation,
  pt: GraphDataPoint,
  xSpan: number,
  ySpan: number,
  toleranceRatio = 0.03,
): boolean {
  if (ann.points.length === 0) return false;
  const nx = Math.max(Math.abs(xSpan), 1e-6);
  const ny = Math.max(Math.abs(ySpan), 1e-6);
  const tol = Math.max(0.015, toleranceRatio);

  if (ann.kind === 'horizontal') {
    return Math.abs(pt.y - ann.points[0].y) / ny <= tol;
  }
  if (ann.kind === 'vertical') {
    return Math.abs(pt.x - ann.points[0].x) / nx <= tol;
  }
  if (
    ann.kind === 'text' ||
    ann.kind === 'coordinate-marker' ||
    ann.kind === 'point-marker' ||
    ann.kind === 'label'
  ) {
    const a = ann.points[0];
    const hitAnchor = Math.hypot((pt.x - a.x) / nx, (pt.y - a.y) / ny) <= tol * 2.1;
    if (hitAnchor) return true;
    if (ann.kind === 'label' && ann.labelOffset) {
      const lx = a.x + ann.labelOffset.x;
      const ly = a.y + ann.labelOffset.y;
      return Math.hypot((pt.x - lx) / nx, (pt.y - ly) / ny) <= tol * 2.8;
    }
    return false;
  }
  if (ann.kind === 'rectangle' || ann.kind === 'circle' || ann.kind === 'ellipse') {
    if (ann.points.length < 2) return false;
    const minX = Math.min(ann.points[0].x, ann.points[1].x);
    const maxX = Math.max(ann.points[0].x, ann.points[1].x);
    const minY = Math.min(ann.points[0].y, ann.points[1].y);
    const maxY = Math.max(ann.points[0].y, ann.points[1].y);
    const padX = nx * tol * 0.7;
    const padY = ny * tol * 0.7;
    return pt.x >= minX - padX && pt.x <= maxX + padX && pt.y >= minY - padY && pt.y <= maxY + padY;
  }
  // Freehand strokes, lines, arrows, dashed, measurement guide
  if (ann.points.length === 1) {
    return Math.hypot((pt.x - ann.points[0].x) / nx, (pt.y - ann.points[0].y) / ny) <= tol * 1.5;
  }
  for (let i = 0; i < ann.points.length - 1; i += 1) {
    if (distPointToSegment(pt, ann.points[i], ann.points[i + 1], nx, ny) <= tol) {
      return true;
    }
  }
  return false;
}

export function selectAnnotationsInLasso(
  annotations: GraphAnnotation[],
  lassoPoints: GraphDataPoint[],
): string[] {
  if (lassoPoints.length < 3) return [];
  const selected: string[] = [];
  for (const ann of annotations) {
    if (ann.points.some((p) => pointInPolygon(p, lassoPoints))) {
      selected.push(ann.id);
    }
  }
  return selected;
}

export function translateAnnotation(
  ann: GraphAnnotation,
  dx: number,
  dy: number,
): GraphAnnotation {
  return {
    ...ann,
    points: ann.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
  };
}

export function sanitiseAxesConfig(raw: unknown): GraphAxesConfig {
  const base = createDefaultAxesConfig();
  if (!raw || typeof raw !== 'object') return base;
  const o = raw as Record<string, unknown>;
  return {
    xIntersection:
      typeof o.xIntersection === 'number' && Number.isFinite(o.xIntersection)
        ? o.xIntersection
        : base.xIntersection,
    yIntersection:
      typeof o.yIntersection === 'number' && Number.isFinite(o.yIntersection)
        ? o.yIntersection
        : base.yIntersection,
    xLocked: typeof o.xLocked === 'boolean' ? o.xLocked : false,
    yLocked: typeof o.yLocked === 'boolean' ? o.yLocked : false,
    useCustomOrigin: typeof o.useCustomOrigin === 'boolean' ? o.useCustomOrigin : false,
  };
}

export function sanitiseVisualStyle(raw: unknown): GraphVisualStyle {
  const base = createDefaultVisualStyle();
  if (!raw || typeof raw !== 'object') return base;
  const o = raw as Record<string, unknown>;
  const gridStyle: GridLineStyle = VALID_GRID_STYLES.has(o.gridStyle as GridLineStyle)
    ? (o.gridStyle as GridLineStyle)
    : 'solid';
  return {
    gridStyle,
    majorGridColour: typeof o.majorGridColour === 'string' && o.majorGridColour ? o.majorGridColour : undefined,
    minorGridColour: typeof o.minorGridColour === 'string' && o.minorGridColour ? o.minorGridColour : undefined,
    axisColour: typeof o.axisColour === 'string' && o.axisColour ? o.axisColour : undefined,
    backgroundColour: typeof o.backgroundColour === 'string' && o.backgroundColour ? o.backgroundColour : undefined,
  };
}

export function sanitiseLabelOffsets(raw: unknown): GraphLabelOffsets {
  const base = createDefaultLabelOffsets();
  if (!raw || typeof raw !== 'object') return base;
  const o = raw as Record<string, unknown>;
  const parse = (v: unknown): { dx: number; dy: number } => {
    if (!v || typeof v !== 'object') return { dx: 0, dy: 0 };
    const p = v as Record<string, unknown>;
    return {
      dx: typeof p.dx === 'number' && Number.isFinite(p.dx) ? Math.max(-800, Math.min(800, p.dx)) : 0,
      dy: typeof p.dy === 'number' && Number.isFinite(p.dy) ? Math.max(-600, Math.min(600, p.dy)) : 0,
    };
  };
  return {
    title: parse(o.title),
    xAxisTitle: parse(o.xAxisTitle),
    yAxisTitle: parse(o.yAxisTitle),
  };
}

export function sanitiseGraphAnnotations(raw: unknown): GraphAnnotation[] {
  if (!Array.isArray(raw)) return [];
  const result: GraphAnnotation[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (!VALID_ANNOTATION_KINDS.has(o.kind as GraphAnnotationKind)) continue;
    const pts: GraphDataPoint[] = Array.isArray(o.points)
      ? o.points
          .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
          .filter(
            (p) =>
              typeof p.x === 'number' &&
              Number.isFinite(p.x) &&
              typeof p.y === 'number' &&
              Number.isFinite(p.y),
          )
          .map((p) => ({ x: p.x as number, y: p.y as number }))
      : [];
    if (pts.length === 0) continue;
    const rawOffset = o.labelOffset as Record<string, unknown> | undefined;
    const labelOffset =
      rawOffset &&
      typeof rawOffset.x === 'number' &&
      Number.isFinite(rawOffset.x) &&
      typeof rawOffset.y === 'number' &&
      Number.isFinite(rawOffset.y)
        ? { x: rawOffset.x, y: rawOffset.y }
        : undefined;
    result.push({
      id: typeof o.id === 'string' && o.id.length > 0 ? o.id : `ann-${result.length}`,
      kind: o.kind as GraphAnnotationKind,
      points: pts,
      colour: typeof o.colour === 'string' && o.colour.length > 0 ? o.colour : '#1F4E8C',
      thickness:
        typeof o.thickness === 'number' && Number.isFinite(o.thickness)
          ? Math.max(1, Math.min(24, o.thickness))
          : 2.5,
      opacity:
        typeof o.opacity === 'number' && Number.isFinite(o.opacity)
          ? Math.max(0.1, Math.min(1, o.opacity))
          : 1,
      text: typeof o.text === 'string' ? o.text.slice(0, 240) : undefined,
      labelOffset,
      createdAt: typeof o.createdAt === 'string' ? o.createdAt : new Date().toISOString(),
    });
  }
  return result;
}

export function extractGraphPresetFromConfig(
  id: string,
  name: string,
  config: GraphPageConfig,
): GraphPreset {
  return {
    id,
    name: name.trim().slice(0, 60) || 'Graph preset',
    graphType: config.graphType,
    ogiveStyle: config.ogiveStyle,
    xScale: { ...config.xScale },
    yScale: { ...config.yScale },
    grid: { ...config.grid },
    paper: { ...config.paper },
    axes: { ...config.axes },
    style: { ...config.style },
    colour: config.colour,
    pie: { ...config.pie },
    pictogram: { ...config.pictogram },
    scatter: {
      showRegressionLine: config.scatter.showRegressionLine,
      showEstimateLine: config.scatter.showEstimateLine,
    },
    boxPlot: { ...config.boxPlot },
    overlays: { ...config.overlays },
    createdAt: new Date().toISOString(),
  };
}

export function applyGraphPresetToConfig(
  prev: GraphPageConfig,
  preset: GraphPreset,
): GraphPageConfig {
  return {
    ...prev,
    graphType: preset.graphType,
    ogiveStyle: preset.ogiveStyle,
    xScale: { ...preset.xScale },
    yScale: { ...preset.yScale },
    grid: { ...preset.grid },
    paper: { ...preset.paper },
    axes: { ...preset.axes },
    style: { ...preset.style },
    colour: preset.colour,
    pie: { ...preset.pie },
    pictogram: { ...preset.pictogram },
    scatter: {
      ...prev.scatter,
      showRegressionLine: preset.scatter.showRegressionLine,
      showEstimateLine: preset.scatter.showEstimateLine,
    },
    boxPlot: { ...preset.boxPlot },
    overlays: { ...preset.overlays },
  };
}

export function getGridStrokeDashArray(style: GridLineStyle, isMinor: boolean): string | undefined {
  if (style === 'dashed') return isMinor ? '3 3' : '6 4';
  if (style === 'dotted') return isMinor ? '1 3' : '1.5 4';
  return undefined;
}
