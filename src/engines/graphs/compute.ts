import {
  analyseDataset,
  analyseGroupedDataset,
  formatStatNumber,
} from '../statistics/index.ts';
import type { ProjectDataset } from '../../types/index.ts';
import {
  SCALE_PRESETS,
  type AxisScaleConfig,
  type ComputedBar,
  type ComputedBoxPlot,
  type ComputedGraphSeries,
  type ComputedPictogramRow,
  type ComputedPieSlice,
  type ComputedPoint,
  type ComputedScatterInfo,
  type FrozenDatasetSnapshot,
  type GraphOverlaysConfig,
  type GraphPageConfig,
  type GraphPaperOrientation,
  type GraphPaperPreset,
  type GraphType,
  type GraphValidationResult,
  type ManualPlotItem,
  type ScalePreset,
} from './types.ts';

export const PIE_PALETTE = [
  '#1F5E5B',
  '#B85D19',
  '#2E5A88',
  '#8C3B4A',
  '#5A6E28',
  '#6E4F8C',
  '#1F7A70',
  '#A67B1F',
  '#4B5563',
  '#B93A30',
];

function defaultGraphOverlays(): GraphOverlaysConfig {
  return {
    modalClass: false,
    mean: false,
    median: false,
    q1: false,
    q3: false,
    iqr: false,
    percentile: false,
    percentileValue: 90,
    decile: false,
    decileIndex: 5,
    cumulativeFrequencies: false,
    total: false,
    classBoundaries: false,
    classMarks: false,
  };
}

export const DEFAULT_PIXELS_PER_CM = 96 / 2.54; // ~37.795 px/cm at standard 96 dpi

export function getPaperDimensionsMm(
  preset: GraphPaperPreset,
  orientation: GraphPaperOrientation,
  customWidthMm = 297,
  customHeightMm = 210,
): { widthMm: number; heightMm: number } {
  let w = 297;
  let h = 210;
  if (preset === 'A4') {
    w = orientation === 'landscape' ? 297 : 210;
    h = orientation === 'landscape' ? 210 : 297;
  } else if (preset === 'A3') {
    w = orientation === 'landscape' ? 420 : 297;
    h = orientation === 'landscape' ? 297 : 420;
  } else {
    w = Math.max(100, Math.min(1000, Math.round(customWidthMm)));
    h = Math.max(100, Math.min(1000, Math.round(customHeightMm)));
  }
  return { widthMm: w, heightMm: h };
}

export function createDefaultAxisScale(): AxisScaleConfig {
  return {
    preset: 'auto',
    start: 0,
    end: 10,
    interval: 2,
    divisions: 5,
    labelInterval: 2,
    unitsPerCm: 1,
  };
}

export function createDefaultGraphConfig(
  overrides: Partial<GraphPageConfig> = {},
): GraphPageConfig {
  return {
    graphType: 'histogram',
    mode: 'auto',
    datasetId: null,
    linkMode: 'linked',
    frozenSnapshot: null,
    ogiveStyle: 'smooth',
    title: '',
    xAxisTitle: '',
    yAxisTitle: '',
    xScale: createDefaultAxisScale(),
    yScale: createDefaultAxisScale(),
    grid: {
      showMajor: true,
      showMinor: true,
      minorDivisions: 5,
    },
    paper: {
      preset: 'A4',
      orientation: 'landscape',
      widthMm: 297,
      heightMm: 210,
    },
    manualItems: [],
    pie: {
      showFrequency: true,
      showPercentage: true,
      showAngle: true,
    },
    pictogram: {
      symbol: 'circle',
      unitsPerSymbol: 1,
    },
    scatter: {
      showRegressionLine: true,
      showEstimateLine: false,
      estimateLine: null,
    },
    boxPlot: {
      showOutliers: true,
    },
    overlays: defaultGraphOverlays(),
    axes: {
      xIntersection: 0,
      yIntersection: 0,
      xLocked: false,
      yLocked: false,
      useCustomOrigin: false,
    },
    style: {
      gridStyle: 'solid',
    },
    labelOffsets: {
      title: { dx: 0, dy: 0 },
      xAxisTitle: { dx: 0, dy: 0 },
      yAxisTitle: { dx: 0, dy: 0 },
    },
    annotations: [],
    annotationsVisible: true,
    ...overrides,
  };
}

/**
 * Produces a deterministic signature for a dataset so frozen graphs can detect edits.
 */
export function computeDatasetSignature(
  dataset: Pick<ProjectDataset, 'name' | 'mode' | 'columns' | 'rows' | 'intervalStyle'>,
): string {
  const payload = JSON.stringify({
    name: dataset.name,
    mode: dataset.mode,
    intervalStyle: dataset.intervalStyle ?? 'inclusive',
    columns: dataset.columns,
    rows: dataset.rows,
  });
  // FNV-1a 32-bit hash encoded as hex + length for quick reliable change detection.
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${payload.length}:${(hash >>> 0).toString(16)}`;
}

export function createFrozenSnapshot(dataset: ProjectDataset): FrozenDatasetSnapshot {
  return {
    name: dataset.name,
    mode: dataset.mode,
    columns: [...dataset.columns],
    rows: dataset.rows.map((r) => [...r]),
    intervalStyle: dataset.intervalStyle ?? 'inclusive',
    capturedAt: new Date().toISOString(),
    signature: computeDatasetSignature(dataset),
  };
}

export function snapshotToDataset(
  snapshot: FrozenDatasetSnapshot,
  id: string,
): ProjectDataset {
  return {
    id,
    name: snapshot.name,
    mode: snapshot.mode,
    columns: [...snapshot.columns],
    rows: snapshot.rows.map((r) => [...r]),
    intervalStyle: snapshot.intervalStyle ?? 'inclusive',
  };
}

export function isFrozenGraphOutOfDate(
  config: GraphPageConfig,
  liveDataset: ProjectDataset | null,
): boolean {
  if (config.mode !== 'auto' || config.linkMode !== 'frozen' || !config.frozenSnapshot) {
    return false;
  }
  if (!liveDataset) return false;
  return computeDatasetSignature(liveDataset) !== config.frozenSnapshot.signature;
}

function nearlyEqual(a: number, b: number, eps = 1e-9): boolean {
  return Math.abs(a - b) <= eps;
}

function roundClean(val: number): number {
  const rounded = Number(val.toPrecision(12));
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Checks whether a dataset and graph type combination is statistically appropriate.
 */
export function validateDatasetForGraph(
  dataset: ProjectDataset | null | undefined,
  graphType: GraphType,
): GraphValidationResult {
  if (!dataset) {
    return {
      ok: false,
      reason: 'No dataset is selected.',
      tip: 'Create or choose a dataset from the panel, or switch to Manual plotting.',
    };
  }

  const mode = dataset.mode;

  if (graphType === 'bar') {
    if (mode !== 'category-frequency' && mode !== 'value-frequency') {
      return {
        ok: false,
        reason: `A bar chart cannot plot ${mode === 'raw' ? 'a raw list' : mode === 'paired' ? 'paired (x, y) data' : 'grouped class intervals'}.`,
        tip:
          mode === 'grouped'
            ? 'Use a histogram, frequency polygon, or cumulative frequency curve for grouped data.'
            : 'Use a Category & frequency or Value & frequency dataset for bar charts.',
      };
    }
    const res = analyseDataset(mode, dataset.rows);
    if (mode === 'category-frequency' && (!res.category || res.category.entries.length === 0)) {
      return {
        ok: false,
        reason: 'This category dataset has no valid rows to plot.',
        tip: 'Add at least one category and whole-number frequency in Data Studio.',
      };
    }
    if (mode === 'value-frequency' && (!res.numeric || res.numeric.frequencies.length === 0)) {
      return {
        ok: false,
        reason: 'This value & frequency dataset has no valid rows to plot.',
        tip: 'Add at least one numeric value and whole-number frequency in Data Studio.',
      };
    }
    return { ok: true };
  }

  if (
    graphType === 'histogram' ||
    graphType === 'frequency-polygon' ||
    graphType === 'ogive-less-than' ||
    graphType === 'ogive-greater-than'
  ) {
    if (mode !== 'grouped') {
      const label =
        graphType === 'histogram'
          ? 'histogram'
          : graphType === 'frequency-polygon'
            ? 'frequency polygon'
            : 'cumulative frequency curve';
      return {
        ok: false,
        reason: `A ${label} requires grouped class intervals, not ${mode.replace('-', ' ')} data.`,
        tip:
          mode === 'raw' || mode === 'value-frequency'
            ? 'Open Data Studio and click "Group into classes" to build a grouped table first.'
            : mode === 'category-frequency'
              ? 'Use a bar chart or line graph for category data.'
              : 'Use a line graph for paired (x, y) observations.',
      };
    }

    const g = analyseGroupedDataset(dataset.rows, {
      intervalStyle: dataset.intervalStyle ?? 'inclusive',
    });

    if (g.validClasses.length === 0) {
      return {
        ok: false,
        reason: 'This grouped dataset has no valid class intervals yet.',
        tip: 'Enter lower limits, upper limits, and non-negative frequencies in Data Studio.',
      };
    }

    if (g.hasOpenEnded || !g.allClosed) {
      return {
        ok: false,
        reason: 'Cannot draw continuous boundaries with open-ended class intervals.',
        tip: 'Replace any missing lower or upper limit in Data Studio with a numeric bound before plotting.',
      };
    }

    if (g.boundaryIssues.some((i) => i.kind === 'overlap')) {
      return {
        ok: false,
        reason: 'Class intervals overlap, so boundaries cannot be plotted reliably.',
        tip: 'Fix the overlapping limits in Data Studio first.',
      };
    }

    if (graphType === 'frequency-polygon' && g.hasUnequalWidths) {
      return {
        ok: false,
        reason: 'A standard frequency polygon requires equal class widths.',
        tip: 'Because these classes have different widths, plot a histogram (using frequency density) or a cumulative frequency curve instead.',
      };
    }

    if (g.validClasses.some((c) => c.width === null || c.width <= 0)) {
      return {
        ok: false,
        reason: 'Every class interval must have a positive width.',
        tip: 'Check that each upper limit is greater than its lower limit.',
      };
    }

    return { ok: true };
  }

  // Line graph
  if (graphType === 'line') {
    if (mode !== 'paired' && mode !== 'value-frequency' && mode !== 'category-frequency') {
      return {
        ok: false,
        reason: `A line graph cannot directly plot ${mode === 'raw' ? 'a raw ungrouped list' : 'grouped intervals'}.`,
        tip:
          mode === 'grouped'
            ? 'Use a frequency polygon or cumulative frequency curve for grouped data.'
            : 'Use Paired (x, y), Value & frequency, or Category & frequency data.',
      };
    }
    const res = analyseDataset(mode, dataset.rows);
    const hasRows =
      (mode === 'paired' && (res.paired?.pairs.length ?? 0) > 0) ||
      (mode === 'value-frequency' && (res.numeric?.frequencies.length ?? 0) > 0) ||
      (mode === 'category-frequency' && (res.category?.entries.length ?? 0) > 0);
    if (!hasRows) {
      return {
        ok: false,
        reason: 'This dataset has no valid rows to plot as a line graph.',
        tip: 'Enter valid observations in Data Studio first.',
      };
    }
    return { ok: true };
  }

  // Pie chart & Pictogram
  if (graphType === 'pie' || graphType === 'pictogram') {
    const label = graphType === 'pie' ? 'pie chart' : 'pictogram';
    if (mode !== 'category-frequency' && mode !== 'value-frequency') {
      return {
        ok: false,
        reason: `A ${label} requires Category & frequency or Value & frequency data, not ${mode.replace('-', ' ')}.`,
        tip:
          mode === 'grouped'
            ? 'Use a histogram, frequency polygon, or cumulative frequency curve for grouped data.'
            : 'Use a Category & frequency or Value & frequency dataset with non-negative frequencies.',
      };
    }

    // Explicitly reject any negative frequency value before computing.
    for (let r = 0; r < dataset.rows.length; r += 1) {
      const rawFreq = dataset.rows[r]?.[1];
      if (rawFreq === null || rawFreq === undefined || String(rawFreq).trim() === '') continue;
      const num = typeof rawFreq === 'number' ? rawFreq : Number(String(rawFreq).trim());
      if (Number.isFinite(num) && num < 0) {
        return {
          ok: false,
          reason: `Negative frequency (${num}) in row ${r + 1} is not allowed in a ${label}.`,
          tip: 'Replace negative frequencies with zero or positive numbers in Data Studio.',
        };
      }
    }

    const res = analyseDataset(mode, dataset.rows);
    const total =
      mode === 'category-frequency'
        ? (res.category?.total ?? 0)
        : (res.numeric?.total ?? 0);
    const hasEntries =
      (mode === 'category-frequency' && (res.category?.entries.length ?? 0) > 0) ||
      (mode === 'value-frequency' && (res.numeric?.frequencies.length ?? 0) > 0);
    if (!hasEntries || total <= 0) {
      return {
        ok: false,
        reason: `A ${label} requires at least one category or value with a positive total frequency.`,
        tip: 'Enter positive frequencies in Data Studio before plotting.',
      };
    }
    return { ok: true };
  }

  // Scatter plot
  if (graphType === 'scatter') {
    if (mode !== 'paired') {
      return {
        ok: false,
        reason: `A scatter plot requires paired (x, y) data, not ${mode.replace('-', ' ')}.`,
        tip: 'Switch to or create a Paired (x, y) dataset in Data Studio.',
      };
    }
    const res = analyseDataset('paired', dataset.rows);
    if (!res.paired || res.paired.pairs.length === 0) {
      return {
        ok: false,
        reason: 'This paired dataset has no valid (x, y) points to plot.',
        tip: 'Enter numeric x and y values in Data Studio.',
      };
    }
    return { ok: true };
  }

  // Box plot
  if (graphType === 'box-plot') {
    if (mode === 'category-frequency' || mode === 'paired') {
      return {
        ok: false,
        reason: `A box plot requires a single numeric variable (raw list, value & frequency, or grouped classes), not ${mode.replace('-', ' ')}.`,
        tip: 'Choose a Raw list, Value & frequency, or Grouped dataset.',
      };
    }
    if (mode === 'grouped') {
      const g = analyseGroupedDataset(dataset.rows, {
        intervalStyle: dataset.intervalStyle ?? 'inclusive',
      });
      if (g.validClasses.length === 0 || g.totalFrequency <= 0) {
        return {
          ok: false,
          reason: 'This grouped dataset has no valid classes with positive total frequency.',
          tip: 'Add closed class intervals and positive frequencies in Data Studio.',
        };
      }
      if (g.hasOpenEnded || !g.allClosed) {
        return {
          ok: false,
          reason: 'Cannot draw a box plot with open-ended class intervals.',
          tip: 'Close any open-ended class limits in Data Studio first.',
        };
      }
      return { ok: true };
    }
    const res = analyseDataset(mode, dataset.rows);
    if (!res.numeric || res.numeric.count === 0) {
      return {
        ok: false,
        reason: 'This dataset has no valid numeric observations for a box plot.',
        tip: 'Enter numeric values in Data Studio first.',
      };
    }
    return { ok: true };
  }

  return { ok: true };
}

function emptyErrorSeries(
  graphType: GraphType,
  reason: string,
  tip?: string,
): ComputedGraphSeries {
  return {
    ok: false,
    graphType,
    errorReason: reason,
    errorTip: tip,
    warnings: [],
    bars: [],
    points: [],
    categoryLabels: [],
    isCategoricalX: false,
    isClosedPolygon: false,
    barGapRatio: 0,
    usesFrequencyDensity: false,
    yAxisQuantity: 'frequency',
    defaultTitle: 'Graph',
    defaultXAxisTitle: 'x',
    defaultYAxisTitle: 'Frequency',
    dataXMin: 0,
    dataXMax: 10,
    dataYMin: 0,
    dataYMax: 10,
  };
}

export interface ComputeGraphOptions {
  pictogramUnitsPerSymbol?: number;
}

/**
 * Splits a non-negative frequency into whole symbols plus the nearest quarter symbol
 * (0, 0.25, 0.5, or 0.75) for rendering pictograms.
 */
export function computePictogramSymbolSplit(
  frequency: number,
  unitsPerSymbol: number,
): { symbolCount: number; fullSymbols: number; fraction: number } {
  const k = Number.isFinite(unitsPerSymbol) && unitsPerSymbol > 0 ? unitsPerSymbol : 1;
  const exact = Math.max(0, frequency) / k;
  const quarters = Math.round(exact * 4);
  const fullSymbols = Math.floor(quarters / 4);
  const fraction = (quarters % 4) / 4;
  return { symbolCount: exact, fullSymbols, fraction };
}

/**
 * Computes validated SVG-ready graph series from a dataset.
 * Pure calculation — zero DOM, zero React, zero rounding of coordinates.
 */
export function computeGraphFromDataset(
  dataset: ProjectDataset | null | undefined,
  graphType: GraphType,
  options: ComputeGraphOptions = {},
): ComputedGraphSeries {
  const check = validateDatasetForGraph(dataset, graphType);
  if (!check.ok || !dataset) {
    return emptyErrorSeries(graphType, check.reason ?? 'Invalid data.', check.tip);
  }

  const warnings: string[] = [];

  if (graphType === 'bar') {
    const res = analyseDataset(dataset.mode, dataset.rows);
    const bars: ComputedBar[] = [];
    const categoryLabels: string[] = [];

    if (dataset.mode === 'category-frequency' && res.category) {
      res.category.entries.forEach((entry, idx) => {
        categoryLabels.push(entry.category);
        bars.push({
          id: `bar-${idx}`,
          label: entry.category,
          x0: idx,
          x1: idx + 1,
          y: entry.frequency,
          rawFrequency: entry.frequency,
          width: null,
          density: null,
        });
      });
    } else if (dataset.mode === 'value-frequency' && res.numeric) {
      res.numeric.frequencies.forEach((entry, idx) => {
        const label = formatStatNumber(entry.value, 4);
        categoryLabels.push(label);
        bars.push({
          id: `bar-${idx}`,
          label,
          x0: idx,
          x1: idx + 1,
          y: entry.frequency,
          rawFrequency: entry.frequency,
          width: null,
          density: null,
        });
      });
    }

    const maxY = bars.reduce((m, b) => Math.max(m, b.y), 0);
    return {
      ok: true,
      graphType,
      warnings,
      bars,
      points: [],
      categoryLabels,
      isCategoricalX: true,
      isClosedPolygon: false,
      barGapRatio: 0.28,
      usesFrequencyDensity: false,
      yAxisQuantity: 'frequency',
      defaultTitle: `${dataset.name} — Bar chart`,
      defaultXAxisTitle: dataset.columns[0] ?? 'Category',
      defaultYAxisTitle: 'Frequency',
      dataXMin: 0,
      dataXMax: Math.max(1, bars.length),
      dataYMin: 0,
      dataYMax: Math.max(1, maxY),
    };
  }

  if (graphType === 'histogram') {
    const g = analyseGroupedDataset(dataset.rows, {
      intervalStyle: dataset.intervalStyle ?? 'inclusive',
    });
    const useDensity = g.hasUnequalWidths;
    if (g.boundaryIssues.some((i) => i.kind === 'gap')) {
      warnings.push('There is a gap between some class intervals. Check your limits in Data Studio.');
    }
    if (useDensity) {
      warnings.push('Class widths differ, so bar heights show frequency density (frequency ÷ width).');
    }

    const sorted = [...g.validClasses].sort(
      (a, b) => (a.lowerBoundary ?? 0) - (b.lowerBoundary ?? 0),
    );
    const bars: ComputedBar[] = sorted.map((c, idx) => {
      const lb = c.lowerBoundary!;
      const ub = c.upperBoundary!;
      const w = c.width!;
      const density = c.frequency / w;
      const height = useDensity ? density : c.frequency;
      return {
        id: `hist-${idx}`,
        label: c.label,
        x0: roundClean(lb),
        x1: roundClean(ub),
        y: roundClean(height),
        rawFrequency: c.frequency,
        width: roundClean(w),
        density: roundClean(density),
        classMark: c.classMark !== null ? roundClean(c.classMark) : undefined,
      };
    });

    const minX = bars.reduce((m, b) => Math.min(m, b.x0), bars[0].x0);
    const maxX = bars.reduce((m, b) => Math.max(m, b.x1), bars[0].x1);
    const maxY = bars.reduce((m, b) => Math.max(m, b.y), 0);

    return {
      ok: true,
      graphType,
      warnings,
      bars,
      points: [],
      categoryLabels: [],
      isCategoricalX: false,
      isClosedPolygon: false,
      barGapRatio: 0, // Histogram bars MUST touch
      usesFrequencyDensity: useDensity,
      yAxisQuantity: useDensity ? 'frequency-density' : 'frequency',
      defaultTitle: `${dataset.name} — Histogram`,
      defaultXAxisTitle: 'Class boundary',
      defaultYAxisTitle: useDensity ? 'Frequency density' : 'Frequency',
      dataXMin: roundClean(minX),
      dataXMax: roundClean(maxX),
      dataYMin: 0,
      dataYMax: roundClean(Math.max(1, maxY)),
      classWidth: !useDensity ? sorted[0]?.width ?? undefined : undefined,
    };
  }

  if (graphType === 'frequency-polygon') {
    const g = analyseGroupedDataset(dataset.rows, {
      intervalStyle: dataset.intervalStyle ?? 'inclusive',
    });
    const sorted = [...g.validClasses].sort(
      (a, b) => (a.lowerBoundary ?? 0) - (b.lowerBoundary ?? 0),
    );
    const classWidth = sorted[0].width!;
    const firstMark = sorted[0].classMark!;
    const lastMark = sorted[sorted.length - 1].classMark!;

    const points: ComputedPoint[] = [
      {
        id: 'poly-start',
        x: roundClean(firstMark - classWidth),
        y: 0,
        label: 'Closing start',
        rawFrequency: 0,
      },
      ...sorted.map((c, idx) => ({
        id: `poly-${idx}`,
        x: roundClean(c.classMark!),
        y: roundClean(c.frequency),
        label: c.label,
        rawFrequency: c.frequency,
      })),
      {
        id: 'poly-end',
        x: roundClean(lastMark + classWidth),
        y: 0,
        label: 'Closing end',
        rawFrequency: 0,
      },
    ];

    const maxY = points.reduce((m, p) => Math.max(m, p.y), 0);
    return {
      ok: true,
      graphType,
      warnings,
      bars: [],
      points,
      categoryLabels: [],
      isCategoricalX: false,
      isClosedPolygon: true,
      barGapRatio: 0,
      usesFrequencyDensity: false,
      yAxisQuantity: 'frequency',
      defaultTitle: `${dataset.name} — Frequency polygon`,
      defaultXAxisTitle: 'Class mark (x)',
      defaultYAxisTitle: 'Frequency',
      dataXMin: points[0].x,
      dataXMax: points[points.length - 1].x,
      dataYMin: 0,
      dataYMax: roundClean(Math.max(1, maxY)),
      classWidth: roundClean(classWidth),
    };
  }

  if (graphType === 'ogive-less-than') {
    const g = analyseGroupedDataset(dataset.rows, {
      intervalStyle: dataset.intervalStyle ?? 'inclusive',
    });
    const sorted = [...g.validClasses].sort(
      (a, b) => (a.lowerBoundary ?? 0) - (b.lowerBoundary ?? 0),
    );
    let running = 0;
    const points: ComputedPoint[] = [
      {
        id: 'ogive-lt-start',
        x: roundClean(sorted[0].lowerBoundary!),
        y: 0,
        label: `≤ ${roundClean(sorted[0].lowerBoundary!)}`,
      },
    ];
    sorted.forEach((c, idx) => {
      running += c.frequency;
      points.push({
        id: `ogive-lt-${idx}`,
        x: roundClean(c.upperBoundary!),
        y: roundClean(running),
        label: `≤ ${roundClean(c.upperBoundary!)}`,
        rawFrequency: c.frequency,
      });
    });

    return {
      ok: true,
      graphType,
      warnings,
      bars: [],
      points,
      categoryLabels: [],
      isCategoricalX: false,
      isClosedPolygon: false,
      barGapRatio: 0,
      usesFrequencyDensity: false,
      yAxisQuantity: 'cumulative-frequency',
      defaultTitle: `${dataset.name} — Cumulative frequency (less-than)`,
      defaultXAxisTitle: 'Upper class boundary',
      defaultYAxisTitle: 'Cumulative frequency',
      dataXMin: points[0].x,
      dataXMax: points[points.length - 1].x,
      dataYMin: 0,
      dataYMax: roundClean(Math.max(1, running)),
    };
  }

  if (graphType === 'ogive-greater-than') {
    const g = analyseGroupedDataset(dataset.rows, {
      intervalStyle: dataset.intervalStyle ?? 'inclusive',
    });
    const sorted = [...g.validClasses].sort(
      (a, b) => (a.lowerBoundary ?? 0) - (b.lowerBoundary ?? 0),
    );
    const total = sorted.reduce((acc, c) => acc + c.frequency, 0);
    let remaining = total;
    const points: ComputedPoint[] = sorted.map((c, idx) => {
      const pt: ComputedPoint = {
        id: `ogive-gt-${idx}`,
        x: roundClean(c.lowerBoundary!),
        y: roundClean(remaining),
        label: `≥ ${roundClean(c.lowerBoundary!)}`,
        rawFrequency: c.frequency,
      };
      remaining -= c.frequency;
      return pt;
    });
    points.push({
      id: 'ogive-gt-end',
      x: roundClean(sorted[sorted.length - 1].upperBoundary!),
      y: 0,
      label: `≥ ${roundClean(sorted[sorted.length - 1].upperBoundary!)}`,
    });

    return {
      ok: true,
      graphType,
      warnings,
      bars: [],
      points,
      categoryLabels: [],
      isCategoricalX: false,
      isClosedPolygon: false,
      barGapRatio: 0,
      usesFrequencyDensity: false,
      yAxisQuantity: 'cumulative-frequency',
      defaultTitle: `${dataset.name} — Cumulative frequency (greater-than)`,
      defaultXAxisTitle: 'Lower class boundary',
      defaultYAxisTitle: 'Cumulative frequency',
      dataXMin: points[0].x,
      dataXMax: points[points.length - 1].x,
      dataYMin: 0,
      dataYMax: roundClean(Math.max(1, total)),
    };
  }

  // Pie chart
  if (graphType === 'pie') {
    const res = analyseDataset(dataset.mode, dataset.rows);
    const items: { label: string; frequency: number }[] =
      dataset.mode === 'category-frequency' && res.category
        ? res.category.entries.map((e) => ({ label: e.category, frequency: e.frequency }))
        : dataset.mode === 'value-frequency' && res.numeric
          ? res.numeric.frequencies.map((e) => ({
              label: formatStatNumber(e.value, 4),
              frequency: e.frequency,
            }))
          : [];
    const total = items.reduce((s, it) => s + it.frequency, 0);
    let cursor = 0;
    const pieSlices: ComputedPieSlice[] = items.map((it, idx) => {
      const fraction = total > 0 ? it.frequency / total : 0;
      const percentage = fraction * 100;
      const angle = fraction * 360; // Unrounded exact angle!
      const startAngle = cursor;
      const endAngle = cursor + angle;
      cursor = endAngle;
      return {
        id: `slice-${idx}`,
        label: it.label,
        frequency: it.frequency,
        fraction,
        percentage,
        angle,
        startAngle,
        endAngle,
        colour: PIE_PALETTE[idx % PIE_PALETTE.length],
      };
    });
    const pieRoundedAngleSum = Number(
      pieSlices.reduce((s, sl) => s + Math.round(sl.angle * 10) / 10, 0).toFixed(1),
    );
    if (Math.abs(pieRoundedAngleSum - 360) > 1e-6) {
      warnings.push(
        `Rounded angle labels total ${pieRoundedAngleSum.toFixed(1)}° instead of 360° due to rounding. Sectors are drawn from exact unrounded angles.`,
      );
    }

    return {
      ok: true,
      graphType,
      warnings,
      bars: [],
      points: [],
      pieSlices,
      pieTotal: total,
      pieRoundedAngleSum,
      categoryLabels: pieSlices.map((s) => s.label),
      isCategoricalX: true,
      isClosedPolygon: false,
      barGapRatio: 0,
      usesFrequencyDensity: false,
      yAxisQuantity: 'frequency',
      defaultTitle: `${dataset.name} — Pie chart`,
      defaultXAxisTitle: '',
      defaultYAxisTitle: '',
      dataXMin: 0,
      dataXMax: 1,
      dataYMin: 0,
      dataYMax: 1,
    };
  }

  // Pictogram
  if (graphType === 'pictogram') {
    const res = analyseDataset(dataset.mode, dataset.rows);
    const items: { label: string; frequency: number }[] =
      dataset.mode === 'category-frequency' && res.category
        ? res.category.entries.map((e) => ({ label: e.category, frequency: e.frequency }))
        : dataset.mode === 'value-frequency' && res.numeric
          ? res.numeric.frequencies.map((e) => ({
              label: formatStatNumber(e.value, 4),
              frequency: e.frequency,
            }))
          : [];
    const k =
      options.pictogramUnitsPerSymbol && options.pictogramUnitsPerSymbol > 0
        ? options.pictogramUnitsPerSymbol
        : 1;
    const total = items.reduce((s, it) => s + it.frequency, 0);
    const pictogramRows: ComputedPictogramRow[] = items.map((it, idx) => {
      const split = computePictogramSymbolSplit(it.frequency, k);
      return {
        id: `picto-${idx}`,
        label: it.label,
        frequency: it.frequency,
        symbolCount: split.symbolCount,
        fullSymbols: split.fullSymbols,
        fraction: split.fraction,
      };
    });

    return {
      ok: true,
      graphType,
      warnings,
      bars: [],
      points: [],
      pictogramRows,
      pictogramTotal: total,
      categoryLabels: pictogramRows.map((r) => r.label),
      isCategoricalX: true,
      isClosedPolygon: false,
      barGapRatio: 0,
      usesFrequencyDensity: false,
      yAxisQuantity: 'frequency',
      defaultTitle: `${dataset.name} — Pictogram`,
      defaultXAxisTitle: '',
      defaultYAxisTitle: '',
      dataXMin: 0,
      dataXMax: Math.max(1, ...pictogramRows.map((r) => r.fullSymbols + (r.fraction > 0 ? 1 : 0))),
      dataYMin: 0,
      dataYMax: Math.max(1, pictogramRows.length),
    };
  }

  // Scatter plot
  if (graphType === 'scatter') {
    const res = analyseDataset('paired', dataset.rows);
    const pairs = res.paired?.pairs ?? [];
    const points: ComputedPoint[] = pairs.map((pair, idx) => ({
      id: `scatter-${idx}`,
      x: roundClean(pair.x),
      y: roundClean(pair.y),
      label: `(${formatStatNumber(pair.x, 4)}, ${formatStatNumber(pair.y, 4)})`,
    }));

    const slopeVal =
      typeof res.paired?.slope.value === 'number' && Number.isFinite(res.paired.slope.value)
        ? res.paired.slope.value
        : null;
    const interceptVal =
      typeof res.paired?.intercept.value === 'number' && Number.isFinite(res.paired.intercept.value)
        ? res.paired.intercept.value
        : null;
    const rVal =
      typeof res.paired?.pearsonR.value === 'number' && Number.isFinite(res.paired.pearsonR.value)
        ? res.paired.pearsonR.value
        : null;
    const r2Val =
      typeof res.paired?.rSquared.value === 'number' && Number.isFinite(res.paired.rSquared.value)
        ? res.paired.rSquared.value
        : null;
    const eqStr =
      res.paired?.equation.status === 'ok' && typeof res.paired.equation.value === 'string'
        ? res.paired.equation.value
        : null;
    const scatterInfo: ComputedScatterInfo = {
      slope: slopeVal,
      intercept: interceptVal,
      r: rVal,
      rSquared: r2Val,
      equation: eqStr,
      undefinedReason:
        res.paired?.slope.status === 'undefined' ? res.paired.slope.undefinedReason : undefined,
    };

    const minX = points.reduce((m, p) => Math.min(m, p.x), points[0]?.x ?? 0);
    const maxX = points.reduce((m, p) => Math.max(m, p.x), points[0]?.x ?? 10);
    const minY = points.reduce((m, p) => Math.min(m, p.y), points[0]?.y ?? 0);
    const maxY = points.reduce((m, p) => Math.max(m, p.y), points[0]?.y ?? 10);
    const padX = Math.max((maxX - minX) * 0.08, 0.5);
    const padY = Math.max((maxY - minY) * 0.08, 0.5);

    return {
      ok: true,
      graphType,
      warnings,
      bars: [],
      points,
      scatterInfo,
      categoryLabels: [],
      isCategoricalX: false,
      isClosedPolygon: false,
      barGapRatio: 0,
      usesFrequencyDensity: false,
      yAxisQuantity: 'value',
      defaultTitle: `${dataset.name} — Scatter plot`,
      defaultXAxisTitle: dataset.columns[0] ?? 'x',
      defaultYAxisTitle: dataset.columns[1] ?? 'y',
      dataXMin: roundClean(minX - padX),
      dataXMax: roundClean(maxX + padX),
      dataYMin: roundClean(minY - padY),
      dataYMax: roundClean(maxY + padY),
    };
  }

  // Box plot
  if (graphType === 'box-plot') {
    let boxPlot: ComputedBoxPlot;
    if (dataset.mode === 'grouped') {
      const g = analyseGroupedDataset(dataset.rows, {
        intervalStyle: dataset.intervalStyle ?? 'inclusive',
      });
      const sorted = [...g.validClasses].sort(
        (a, b) => (a.lowerBoundary ?? 0) - (b.lowerBoundary ?? 0),
      );
      const min = sorted[0].lowerBoundary!;
      const max = sorted[sorted.length - 1].upperBoundary!;
      const q1 = typeof g.q1.value === 'number' ? g.q1.value : min;
      const median = typeof g.median.value === 'number' ? g.median.value : (min + max) / 2;
      const q3 = typeof g.q3.value === 'number' ? g.q3.value : max;
      const iqr = typeof g.iqr.value === 'number' ? g.iqr.value : q3 - q1;
      const lowerFence = q1 - 1.5 * iqr;
      const upperFence = q3 + 1.5 * iqr;
      warnings.push(
        'Grouped data does not list individual observations, so whiskers use the outer class boundaries and values are estimates.',
      );
      boxPlot = {
        min: roundClean(min),
        q1: roundClean(q1),
        median: roundClean(median),
        q3: roundClean(q3),
        max: roundClean(max),
        iqr: roundClean(iqr),
        whiskerLow: roundClean(min),
        whiskerHigh: roundClean(max),
        lowerFence: roundClean(lowerFence),
        upperFence: roundClean(upperFence),
        outliers: [],
        isEstimate: true,
        sourceLabel: 'Estimate from grouped class boundaries',
      };
    } else {
      const res = analyseDataset(dataset.mode, dataset.rows, {
        quartileMethod: dataset.quartileMethod ?? 'linear-n-plus-1',
      });
      const num = res.numeric!;
      const sorted = num.sortedAscending;
      const min = sorted[0];
      const max = sorted[sorted.length - 1];
      const q1 = typeof num.q1.value === 'number' ? num.q1.value : min;
      const median = typeof num.median.value === 'number' ? num.median.value : min;
      const q3 = typeof num.q3.value === 'number' ? num.q3.value : max;
      const iqr = typeof num.iqr.value === 'number' ? num.iqr.value : q3 - q1;
      const lowerFence = q1 - 1.5 * iqr;
      const upperFence = q3 + 1.5 * iqr;
      const outliers = sorted.filter((v) => v < lowerFence - 1e-12 || v > upperFence + 1e-12);
      const nonOutliers = sorted.filter((v) => v >= lowerFence - 1e-12 && v <= upperFence + 1e-12);
      const whiskerLow = nonOutliers.length > 0 ? nonOutliers[0] : min;
      const whiskerHigh = nonOutliers.length > 0 ? nonOutliers[nonOutliers.length - 1] : max;
      boxPlot = {
        min: roundClean(min),
        q1: roundClean(q1),
        median: roundClean(median),
        q3: roundClean(q3),
        max: roundClean(max),
        iqr: roundClean(iqr),
        whiskerLow: roundClean(whiskerLow),
        whiskerHigh: roundClean(whiskerHigh),
        lowerFence: roundClean(lowerFence),
        upperFence: roundClean(upperFence),
        outliers: outliers.map(roundClean),
        isEstimate: false,
        sourceLabel: `Exact (${num.quartileMethodLabel})`,
      };
    }

    const span = Math.max(boxPlot.max - boxPlot.min, 1);
    const pad = span * 0.1;

    return {
      ok: true,
      graphType,
      warnings,
      bars: [],
      points: [],
      boxPlot,
      categoryLabels: [],
      isCategoricalX: false,
      isClosedPolygon: false,
      barGapRatio: 0,
      usesFrequencyDensity: false,
      yAxisQuantity: 'value',
      defaultTitle: `${dataset.name} — Box plot`,
      defaultXAxisTitle: dataset.columns[0] ?? 'Value',
      defaultYAxisTitle: '',
      dataXMin: roundClean(boxPlot.min - pad),
      dataXMax: roundClean(boxPlot.max + pad),
      dataYMin: 0,
      dataYMax: 1,
    };
  }

  // Line graph
  const res = analyseDataset(dataset.mode, dataset.rows);
  let points: ComputedPoint[] = [];
  let categoryLabels: string[] = [];
  let isCategoricalX = false;
  let yAxisQuantity: 'frequency' | 'value' = 'value';

  if (dataset.mode === 'paired' && res.paired) {
    points = [...res.paired.pairs]
      .sort((a, b) => a.x - b.x)
      .map((pair, idx) => ({
        id: `line-${idx}`,
        x: roundClean(pair.x),
        y: roundClean(pair.y),
        label: `(${roundClean(pair.x)}, ${roundClean(pair.y)})`,
      }));
    yAxisQuantity = 'value';
  } else if (dataset.mode === 'value-frequency' && res.numeric) {
    points = res.numeric.frequencies.map((entry, idx) => ({
      id: `line-${idx}`,
      x: roundClean(entry.value),
      y: roundClean(entry.frequency),
      label: `(${roundClean(entry.value)}, ${entry.frequency})`,
      rawFrequency: entry.frequency,
    }));
    yAxisQuantity = 'frequency';
  } else if (dataset.mode === 'category-frequency' && res.category) {
    isCategoricalX = true;
    categoryLabels = res.category.entries.map((e) => e.category);
    points = res.category.entries.map((entry, idx) => ({
      id: `line-${idx}`,
      x: idx,
      y: roundClean(entry.frequency),
      label: entry.category,
      rawFrequency: entry.frequency,
    }));
    yAxisQuantity = 'frequency';
  }

  const minX = points.reduce((m, p) => Math.min(m, p.x), points[0]?.x ?? 0);
  const maxX = points.reduce((m, p) => Math.max(m, p.x), points[0]?.x ?? 10);
  const minY = points.reduce((m, p) => Math.min(m, p.y), 0);
  const maxY = points.reduce((m, p) => Math.max(m, p.y), 1);

  return {
    ok: true,
    graphType,
    warnings,
    bars: [],
    points,
    categoryLabels,
    isCategoricalX,
    isClosedPolygon: false,
    barGapRatio: 0,
    usesFrequencyDensity: false,
    yAxisQuantity,
    defaultTitle: `${dataset.name} — Line graph`,
    defaultXAxisTitle: dataset.columns[0] ?? 'x',
    defaultYAxisTitle: yAxisQuantity === 'frequency' ? 'Frequency' : (dataset.columns[1] ?? 'y'),
    dataXMin: isCategoricalX ? -0.4 : roundClean(minX),
    dataXMax: isCategoricalX ? Math.max(0.4, points.length - 0.6) : roundClean(maxX),
    dataYMin: yAxisQuantity === 'frequency' ? 0 : roundClean(Math.min(0, minY)),
    dataYMax: roundClean(Math.max(minY + 1, maxY)),
  };
}

/**
 * Computes SVG-ready series from user-placed manual items.
 */
export function computeGraphFromManualItems(
  items: ManualPlotItem[],
  graphType: GraphType,
): ComputedGraphSeries {
  if (graphType === 'bar' || graphType === 'histogram') {
    const isHist = graphType === 'histogram';
    const sorted = isHist ? [...items].sort((a, b) => a.x - b.x) : items;
    const bars: ComputedBar[] = sorted.map((item, idx) => {
      if (isHist) {
        const x0 = item.x;
        const x1 = item.xEnd !== undefined && item.xEnd > item.x ? item.xEnd : item.x + 10;
        const w = x1 - x0;
        return {
          id: item.id,
          label: item.label || `${roundClean(x0)}–${roundClean(x1)}`,
          x0: roundClean(x0),
          x1: roundClean(x1),
          y: roundClean(Math.max(0, item.y)),
          rawFrequency: roundClean(Math.max(0, item.y) * w),
          width: roundClean(w),
          density: roundClean(Math.max(0, item.y)),
        };
      }
      return {
        id: item.id,
        label: item.label || `Bar ${idx + 1}`,
        x0: idx,
        x1: idx + 1,
        y: roundClean(Math.max(0, item.y)),
        rawFrequency: roundClean(Math.max(0, item.y)),
        width: null,
        density: null,
      };
    });
    const minX = isHist && bars.length > 0 ? Math.min(...bars.map((b) => b.x0)) : 0;
    const maxX =
      isHist && bars.length > 0
        ? Math.max(...bars.map((b) => b.x1))
        : Math.max(5, bars.length);
    const maxY = Math.max(10, ...bars.map((b) => b.y));
    return {
      ok: true,
      graphType,
      warnings: [],
      bars,
      points: [],
      categoryLabels: isHist ? [] : bars.map((b) => b.label),
      isCategoricalX: !isHist,
      isClosedPolygon: false,
      barGapRatio: isHist ? 0 : 0.28,
      usesFrequencyDensity: false,
      yAxisQuantity: 'frequency',
      defaultTitle: isHist ? 'Manual histogram' : 'Manual bar chart',
      defaultXAxisTitle: isHist ? 'Class boundary' : 'Category',
      defaultYAxisTitle: 'Frequency',
      dataXMin: minX,
      dataXMax: maxX,
      dataYMin: 0,
      dataYMax: maxY,
    };
  }

  const sorted = [...items].sort((a, b) => a.x - b.x);
  const points: ComputedPoint[] = sorted.map((item, idx) => ({
    id: item.id,
    x: roundClean(item.x),
    y: roundClean(item.y),
    label: item.label || `P${idx + 1}`,
  }));
  const minX = points.length > 0 ? Math.min(...points.map((p) => p.x)) : 0;
  const maxX = points.length > 0 ? Math.max(...points.map((p) => p.x)) : 10;
  const minY = points.length > 0 ? Math.min(0, ...points.map((p) => p.y)) : 0;
  const maxY = points.length > 0 ? Math.max(10, ...points.map((p) => p.y)) : 10;

  return {
    ok: true,
    graphType,
    warnings: [],
    bars: [],
    points,
    categoryLabels: [],
    isCategoricalX: false,
    isClosedPolygon: graphType === 'frequency-polygon',
    barGapRatio: 0,
    usesFrequencyDensity: false,
    yAxisQuantity:
      graphType === 'ogive-less-than' || graphType === 'ogive-greater-than'
        ? 'cumulative-frequency'
        : 'frequency',
    defaultTitle: 'Manual plot',
    defaultXAxisTitle: 'x',
    defaultYAxisTitle:
      graphType === 'ogive-less-than' || graphType === 'ogive-greater-than'
        ? 'Cumulative frequency'
        : 'Frequency',
    dataXMin: minX,
    dataXMax: Math.max(minX + 1, maxX),
    dataYMin: minY,
    dataYMax: maxY,
  };
}

/**
 * Picks a human-friendly major tick step (1, 2, 2.5, 5, 10 × 10^k).
 */
export function chooseNiceInterval(span: number, targetTicks = 6): number {
  const safeSpan = Math.max(Math.abs(span), 1e-6);
  const rough = safeSpan / Math.max(1, targetTicks);
  const exponent = Math.floor(Math.log10(rough));
  const base = Math.pow(10, exponent);
  const fraction = rough / base;

  let nice = 10;
  if (fraction <= 1) nice = 1;
  else if (fraction <= 2) nice = 2;
  else if (fraction <= 2.5) nice = 2.5;
  else if (fraction <= 5) nice = 5;
  return roundClean(nice * base);
}

/**
 * Resolves an effective numeric axis scale from Auto fit, a cm preset, or Custom settings.
 */
export function resolveEffectiveAxisScale(
  scale: AxisScaleConfig,
  dataMin: number,
  dataMax: number,
  axisLengthCm: number,
  options: { preferZeroStart?: boolean; targetTicks?: number; padEndRatio?: number } = {},
): AxisScaleConfig {
  const safeLenCm = Math.max(2, axisLengthCm);
  const preferZero = options.preferZeroStart ?? false;
  const padRatio = options.padEndRatio ?? 0.05;

  if (scale.preset === 'custom') {
    const start = Number.isFinite(scale.start) ? scale.start : 0;
    const rawEnd = Number.isFinite(scale.end) ? scale.end : start + 10;
    const end = rawEnd > start ? rawEnd : start + 10;
    const divisions = Math.max(1, Math.min(40, Math.round(scale.divisions || 5)));
    const interval =
      Number.isFinite(scale.interval) && scale.interval > 0
        ? scale.interval
        : roundClean((end - start) / divisions);
    const labelInterval =
      Number.isFinite(scale.labelInterval) && scale.labelInterval > 0
        ? scale.labelInterval
        : interval;
    return {
      preset: 'custom',
      start: roundClean(start),
      end: roundClean(end),
      interval: roundClean(interval),
      divisions,
      labelInterval: roundClean(labelInterval),
      unitsPerCm: roundClean((end - start) / safeLenCm),
    };
  }

  const presetMeta = SCALE_PRESETS.find((p) => p.id === scale.preset);
  if (presetMeta && presetMeta.unitsPerCm !== null) {
    const unitsPerCm = presetMeta.unitsPerCm;
    const totalSpan = roundClean(unitsPerCm * safeLenCm);
    const rawMin = preferZero ? Math.min(0, dataMin) : dataMin;
    const start = roundClean(Math.floor(rawMin / unitsPerCm) * unitsPerCm);
    const end = roundClean(start + totalSpan);
    const step = unitsPerCm;
    const labelInterval = step >= 1 ? step : 1;
    const divisions = Math.max(1, Math.round(totalSpan / step));
    return {
      preset: scale.preset,
      start,
      end,
      interval: roundClean(step),
      divisions,
      labelInterval: roundClean(labelInterval),
      unitsPerCm,
    };
  }

  // Auto fit
  const minBound = preferZero ? Math.min(0, dataMin) : dataMin;
  const rawSpan = Math.max(dataMax - minBound, 1e-3);
  const paddedMax = dataMax + rawSpan * padRatio;
  const interval = chooseNiceInterval(paddedMax - minBound, options.targetTicks ?? 6);
  const start = roundClean(Math.floor(minBound / interval) * interval);
  const endCandidate = roundClean(Math.ceil(paddedMax / interval) * interval);
  const end = endCandidate > start ? endCandidate : roundClean(start + interval);
  const divisions = Math.max(1, Math.min(30, Math.round((end - start) / interval)));

  return {
    preset: 'auto',
    start,
    end,
    interval,
    divisions,
    labelInterval: interval,
    unitsPerCm: roundClean((end - start) / safeLenCm),
  };
}

/**
 * Generates an array of evenly spaced tick values inside [start, end].
 */
export function buildAxisTicks(start: number, end: number, interval: number): number[] {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || interval <= 0) {
    return [start, end];
  }
  const ticks: number[] = [];
  const maxSteps = 200;
  let count = 0;
  for (let v = start; v <= end + interval * 1e-6 && count < maxSteps; v += interval) {
    ticks.push(roundClean(v));
    count += 1;
  }
  return ticks;
}

/**
 * Builds an SVG straight polyline path ("M x y L x y ...").
 */
export function buildStraightSvgPath(
  points: { x: number; y: number }[],
  mapX: (x: number) => number,
  mapY: (y: number) => number,
): string {
  if (points.length === 0) return '';
  return points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${mapX(p.x).toFixed(2)} ${mapY(p.y).toFixed(2)}`)
    .join(' ');
}

/**
 * Fritsch–Carlson monotone cubic Hermite interpolation converted to SVG cubic Bézier path.
 * Preserves monotonicity so cumulative frequency curves never overshoot or turn back.
 */
export function computeMonotoneCubicTangents(
  points: { x: number; y: number }[],
): number[] {
  const n = points.length;
  if (n <= 1) return points.map(() => 0);

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];

  for (let i = 0; i < n - 1; i += 1) {
    const dxi = points[i + 1].x - points[i].x;
    const dyi = points[i + 1].y - points[i].y;
    dx.push(dxi);
    dy.push(dyi);
    m.push(nearlyEqual(dxi, 0) ? 0 : dyi / dxi);
  }

  const tangents: number[] = new Array<number>(n).fill(0);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];

  for (let i = 1; i < n - 1; i += 1) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (m[i - 1] + m[i]) / 2;
    }
  }

  // Enforce monotonicity constraint: (alpha^2 + beta^2) <= 9
  for (let i = 0; i < n - 1; i += 1) {
    if (nearlyEqual(m[i], 0)) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const alpha = tangents[i] / m[i];
    const beta = tangents[i + 1] / m[i];
    const h = Math.hypot(alpha, beta);
    if (h > 3) {
      const tau = 3 / h;
      tangents[i] = tau * alpha * m[i];
      tangents[i + 1] = tau * beta * m[i];
    }
  }

  return tangents;
}

export function buildMonotoneSvgPath(
  points: { x: number; y: number }[],
  mapX: (x: number) => number,
  mapY: (y: number) => number,
): string {
  const n = points.length;
  if (n === 0) return '';
  if (n === 1) return `M ${mapX(points[0].x).toFixed(2)} ${mapY(points[0].y).toFixed(2)}`;

  // Sort by x so Hermite tangents are well-defined.
  const sorted = [...points].sort((a, b) => a.x - b.x);
  const tangents = computeMonotoneCubicTangents(sorted);

  let d = `M ${mapX(sorted[0].x).toFixed(2)} ${mapY(sorted[0].y).toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = sorted[i];
    const p1 = sorted[i + 1];
    const h = p1.x - p0.x;
    if (nearlyEqual(h, 0)) {
      d += ` L ${mapX(p1.x).toFixed(2)} ${mapY(p1.y).toFixed(2)}`;
      continue;
    }
    // Control points in data space so y(x) strictly obeys monotonicity.
    const c1x = p0.x + h / 3;
    const c1y = p0.y + (tangents[i] * h) / 3;
    const c2x = p1.x - h / 3;
    const c2y = p1.y - (tangents[i + 1] * h) / 3;

    // Clamp control y within [min(p0.y, p1.y), max(p0.y, p1.y)] to guard floating-point overshoot.
    const loY = Math.min(p0.y, p1.y);
    const hiY = Math.max(p0.y, p1.y);
    const safeC1y = Math.max(loY, Math.min(hiY, c1y));
    const safeC2y = Math.max(loY, Math.min(hiY, c2y));

    d += ` C ${mapX(c1x).toFixed(2)} ${mapY(safeC1y).toFixed(2)}, ${mapX(c2x).toFixed(2)} ${mapY(safeC2y).toFixed(2)}, ${mapX(p1.x).toFixed(2)} ${mapY(p1.y).toFixed(2)}`;
  }
  return d;
}

/**
 * Evaluates the monotone cubic curve at a given x in data space (useful for testing monotonicity!).
 */
export function evaluateMonotoneCubicAt(
  points: { x: number; y: number }[],
  x: number,
): number {
  const n = points.length;
  if (n === 0) return 0;
  if (n === 1) return points[0].y;
  const sorted = [...points].sort((a, b) => a.x - b.x);
  if (x <= sorted[0].x) return sorted[0].y;
  if (x >= sorted[n - 1].x) return sorted[n - 1].y;

  const tangents = computeMonotoneCubicTangents(sorted);
  let i = 0;
  while (i < n - 2 && x > sorted[i + 1].x) {
    i += 1;
  }
  const h = sorted[i + 1].x - sorted[i].x;
  if (nearlyEqual(h, 0)) return sorted[i].y;
  const t = (x - sorted[i].x) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return h00 * sorted[i].y + h10 * h * tangents[i] + h01 * sorted[i + 1].y + h11 * h * tangents[i + 1];
}

export function snapValueToStep(value: number, step: number): number {
  if (!Number.isFinite(step) || step <= 0) return value;
  return roundClean(Math.round(value / step) * step);
}

export function sanitiseScalePreset(raw: unknown): ScalePreset {
  const valid = new Set<ScalePreset>(['auto', '1cm-1', '2cm-1', '1cm-2', '2cm-5', 'custom']);
  return typeof raw === 'string' && valid.has(raw as ScalePreset) ? (raw as ScalePreset) : 'auto';
}
