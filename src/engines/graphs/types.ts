import type { DatasetMode, IntervalStyle } from '../../types/index.ts';

export type GraphType =
  | 'bar'
  | 'histogram'
  | 'frequency-polygon'
  | 'ogive-less-than'
  | 'ogive-greater-than'
  | 'line'
  | 'pie'
  | 'pictogram'
  | 'scatter'
  | 'box-plot';

export type GraphPlotMode = 'auto' | 'manual';

export type GraphLinkMode = 'linked' | 'frozen';

export type OgiveCurveStyle = 'smooth' | 'straight';

export type ScalePreset = 'auto' | '1cm-1' | '2cm-1' | '1cm-2' | '2cm-5' | 'custom';

export type GraphPaperPreset = 'A4' | 'A3' | 'custom';

export type GraphPaperOrientation = 'landscape' | 'portrait';

export interface AxisScaleConfig {
  preset: ScalePreset;
  start: number;
  end: number;
  interval: number;
  divisions: number;
  labelInterval: number;
  /** Data units per real centimetre (used when preset !== 'auto'). */
  unitsPerCm: number;
}

export interface GraphGridConfig {
  showMajor: boolean;
  showMinor: boolean;
  minorDivisions: number;
}

export interface GraphPaperConfig {
  preset: GraphPaperPreset;
  orientation: GraphPaperOrientation;
  widthMm: number;
  heightMm: number;
}

export interface ManualPlotItem {
  id: string;
  label?: string;
  x: number;
  y: number;
  /** Optional upper edge for manually placed bars/histogram intervals. */
  xEnd?: number;
}

export interface FrozenDatasetSnapshot {
  name: string;
  mode: DatasetMode;
  columns: string[];
  rows: (string | number | null)[][];
  intervalStyle?: IntervalStyle;
  capturedAt: string;
  signature: string;
}

export type PictogramSymbol = 'circle' | 'star' | 'square' | 'triangle' | 'person' | 'book';

export interface PieChartConfig {
  showFrequency: boolean;
  showPercentage: boolean;
  showAngle: boolean;
}

export interface PictogramConfig {
  symbol: PictogramSymbol;
  unitsPerSymbol: number;
}

export interface HandLineEndpoint {
  x: number;
  y: number;
}

export interface ScatterConfig {
  showRegressionLine: boolean;
  showEstimateLine: boolean;
  estimateLine: [HandLineEndpoint, HandLineEndpoint] | null;
}

export interface BoxPlotConfig {
  showOutliers: boolean;
}

export interface GraphOverlaysConfig {
  modalClass: boolean;
  mean: boolean;
  median: boolean;
  q1: boolean;
  q3: boolean;
  iqr: boolean;
  percentile: boolean;
  percentileValue: number;
  decile: boolean;
  decileIndex: number; // 1..9
  cumulativeFrequencies: boolean;
  total: boolean;
  classBoundaries: boolean;
  classMarks: boolean;
}

export type GridLineStyle = 'solid' | 'dashed' | 'dotted';

export interface GraphAxesConfig {
  /** Data x-coordinate where the vertical y-axis crosses. */
  xIntersection: number;
  /** Data y-coordinate where the horizontal x-axis crosses. */
  yIntersection: number;
  /** When true, the vertical y-axis cannot be dragged horizontally. */
  xLocked: boolean;
  /** When true, the horizontal x-axis cannot be dragged vertically. */
  yLocked: boolean;
  /** False = place axes at origin/plot edge automatically; true = use typed/dragged intersections. */
  useCustomOrigin: boolean;
}

export interface GraphVisualStyle {
  gridStyle: GridLineStyle;
  majorGridColour?: string;
  minorGridColour?: string;
  axisColour?: string;
  backgroundColour?: string;
}

export interface GraphLabelOffset {
  dx: number;
  dy: number;
}

export interface GraphLabelOffsets {
  title: GraphLabelOffset;
  xAxisTitle: GraphLabelOffset;
  yAxisTitle: GraphLabelOffset;
}

export interface GraphDataPoint {
  x: number;
  y: number;
}

export type GraphToolId =
  | 'pointer'
  | 'select'
  | 'lasso'
  | 'pan'
  | 'zoom'
  | 'move-axes'
  | 'text'
  | 'pen'
  | 'pencil'
  | 'highlighter'
  | 'line'
  | 'arrow'
  | 'horizontal'
  | 'vertical'
  | 'dashed'
  | 'rectangle'
  | 'circle'
  | 'ellipse'
  | 'measurement-guide'
  | 'coordinate-marker'
  | 'point-marker'
  | 'label'
  | 'eraser';

export type GraphAnnotationKind =
  | 'text'
  | 'pen'
  | 'pencil'
  | 'highlighter'
  | 'line'
  | 'arrow'
  | 'horizontal'
  | 'vertical'
  | 'dashed'
  | 'rectangle'
  | 'circle'
  | 'ellipse'
  | 'measurement-guide'
  | 'coordinate-marker'
  | 'point-marker'
  | 'label';

export interface GraphAnnotation {
  id: string;
  kind: GraphAnnotationKind;
  /** Stored strictly in graph (data) coordinates so marks stay attached across zoom, resize, or scale changes. */
  points: GraphDataPoint[];
  colour: string;
  thickness: number;
  opacity: number;
  text?: string;
  labelOffset?: GraphDataPoint;
  createdAt: string;
}

export interface GraphPreset {
  id: string;
  name: string;
  graphType: GraphType;
  ogiveStyle: OgiveCurveStyle;
  xScale: AxisScaleConfig;
  yScale: AxisScaleConfig;
  grid: GraphGridConfig;
  paper: GraphPaperConfig;
  axes: GraphAxesConfig;
  style: GraphVisualStyle;
  colour?: string;
  pie: PieChartConfig;
  pictogram: PictogramConfig;
  scatter: { showRegressionLine: boolean; showEstimateLine: boolean };
  boxPlot: BoxPlotConfig;
  overlays: GraphOverlaysConfig;
  createdAt: string;
}

export interface GraphPageConfig {
  graphType: GraphType;
  mode: GraphPlotMode;
  datasetId: string | null;
  linkMode: GraphLinkMode;
  frozenSnapshot: FrozenDatasetSnapshot | null;
  ogiveStyle: OgiveCurveStyle;
  title: string;
  xAxisTitle: string;
  yAxisTitle: string;
  xScale: AxisScaleConfig;
  yScale: AxisScaleConfig;
  grid: GraphGridConfig;
  paper: GraphPaperConfig;
  manualItems: ManualPlotItem[];
  colour?: string;
  pie: PieChartConfig;
  pictogram: PictogramConfig;
  scatter: ScatterConfig;
  boxPlot: BoxPlotConfig;
  overlays: GraphOverlaysConfig;
  axes: GraphAxesConfig;
  style: GraphVisualStyle;
  labelOffsets: GraphLabelOffsets;
  annotations: GraphAnnotation[];
  annotationsVisible: boolean;
}

export interface GraphValidationResult {
  ok: boolean;
  reason?: string;
  tip?: string;
}

export interface ComputedBar {
  id: string;
  label: string;
  /** Numeric left boundary on the x-axis (for category bars, index - 0.5 + gap). */
  x0: number;
  /** Numeric right boundary on the x-axis. */
  x1: number;
  /** Height plotted on the y-axis (frequency, or frequency density for unequal-width histograms). */
  y: number;
  rawFrequency: number;
  width: number | null;
  density: number | null;
  classMark?: number;
}

export interface ComputedPoint {
  id: string;
  x: number;
  y: number;
  label: string;
  rawFrequency?: number;
}

export type YAxisQuantity =
  | 'frequency'
  | 'frequency-density'
  | 'cumulative-frequency'
  | 'value';

export interface ComputedPieSlice {
  id: string;
  label: string;
  frequency: number;
  fraction: number;
  percentage: number;
  /** Exact unrounded angle in degrees (f / total * 360). */
  angle: number;
  startAngle: number;
  endAngle: number;
  colour: string;
}

export interface ComputedPictogramRow {
  id: string;
  label: string;
  frequency: number;
  /** Exact symbol count = frequency / unitsPerSymbol. */
  symbolCount: number;
  fullSymbols: number;
  /** Fractional remainder rounded to nearest quarter (0, 0.25, 0.5, 0.75). */
  fraction: number;
}

export interface ComputedScatterInfo {
  slope: number | null;
  intercept: number | null;
  r: number | null;
  rSquared: number | null;
  equation: string | null;
  undefinedReason?: string;
}

export interface ComputedBoxPlot {
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  iqr: number;
  whiskerLow: number;
  whiskerHigh: number;
  lowerFence: number;
  upperFence: number;
  outliers: number[];
  isEstimate: boolean;
  sourceLabel: string;
}

export interface ComputedGraphSeries {
  ok: boolean;
  graphType: GraphType;
  errorReason?: string;
  errorTip?: string;
  warnings: string[];
  bars: ComputedBar[];
  points: ComputedPoint[];
  pieSlices?: ComputedPieSlice[];
  pieTotal?: number;
  pieRoundedAngleSum?: number;
  pictogramRows?: ComputedPictogramRow[];
  pictogramTotal?: number;
  scatterInfo?: ComputedScatterInfo;
  boxPlot?: ComputedBoxPlot;
  /** Categorical tick labels (used when x-axis is categorical). */
  categoryLabels: string[];
  isCategoricalX: boolean;
  isClosedPolygon: boolean;
  barGapRatio: number;
  usesFrequencyDensity: boolean;
  yAxisQuantity: YAxisQuantity;
  defaultTitle: string;
  defaultXAxisTitle: string;
  defaultYAxisTitle: string;
  dataXMin: number;
  dataXMax: number;
  dataYMin: number;
  dataYMax: number;
  /** Optional class-width metadata for equal-width grouped graphs. */
  classWidth?: number;
}

export interface GraphTypeMeta {
  id: GraphType;
  label: string;
  shortLabel: string;
  description: string;
}

export const GRAPH_TYPE_META: GraphTypeMeta[] = [
  {
    id: 'bar',
    label: 'Bar chart',
    shortLabel: 'Bar',
    description: 'Categorical or discrete values with visible gaps between bars.',
  },
  {
    id: 'histogram',
    label: 'Histogram',
    shortLabel: 'Histogram',
    description: 'Touching bars on class boundaries; uses frequency density when widths differ.',
  },
  {
    id: 'frequency-polygon',
    label: 'Frequency polygon',
    shortLabel: 'Polygon',
    description: 'Class marks joined with lines and closed at zero one class width beyond each end.',
  },
  {
    id: 'ogive-less-than',
    label: 'Cumulative frequency (less-than)',
    shortLabel: 'Ogive (<)',
    description: 'Upper boundaries starting at (first lower boundary, 0).',
  },
  {
    id: 'ogive-greater-than',
    label: 'Cumulative frequency (greater-than)',
    shortLabel: 'Ogive (>)',
    description: 'Lower boundaries ending at (last upper boundary, 0).',
  },
  {
    id: 'line',
    label: 'Line graph',
    shortLabel: 'Line',
    description: 'Connected observations for paired (x, y), value-frequency, or category data.',
  },
  {
    id: 'pie',
    label: 'Pie chart',
    shortLabel: 'Pie',
    description: 'Sector angles f ÷ total × 360° drawn from unrounded values.',
  },
  {
    id: 'pictogram',
    label: 'Pictogram',
    shortLabel: 'Pictogram',
    description: 'Category frequencies shown with full, half, and quarter symbols and a key.',
  },
  {
    id: 'scatter',
    label: 'Scatter plot',
    shortLabel: 'Scatter',
    description: 'Paired (x, y) points with calculated least-squares line and optional hand estimate.',
  },
  {
    id: 'box-plot',
    label: 'Box plot',
    shortLabel: 'Box plot',
    description: 'Five-number summary (min, Q1, median, Q3, max) with optional 1.5 × IQR outliers.',
  },
];

export const SCALE_PRESETS: { id: ScalePreset; label: string; unitsPerCm: number | null }[] = [
  { id: 'auto', label: 'Auto fit', unitsPerCm: null },
  { id: '1cm-1', label: '1 cm to 1 unit', unitsPerCm: 1 },
  { id: '2cm-1', label: '2 cm to 1 unit', unitsPerCm: 0.5 },
  { id: '1cm-2', label: '1 cm to 2 units', unitsPerCm: 2 },
  { id: '2cm-5', label: '2 cm to 5 units', unitsPerCm: 2.5 },
  { id: 'custom', label: 'Custom scale', unitsPerCm: null },
];
