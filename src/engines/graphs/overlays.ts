import {
  analyseDataset,
  analyseGroupedDataset,
  formatStatNumber,
} from '../statistics/index.ts';
import type { ProjectDataset } from '../../types/index.ts';
import { computeMonotoneCubicTangents } from './compute.ts';
import type {
  ComputedGraphSeries,
  ComputedPoint,
  GraphOverlaysConfig,
  GraphType,
  OgiveCurveStyle,
} from './types.ts';

export type OverlayKey =
  | 'modalClass'
  | 'mean'
  | 'median'
  | 'q1'
  | 'q3'
  | 'iqr'
  | 'percentile'
  | 'decile'
  | 'cumulativeFrequencies'
  | 'total'
  | 'classBoundaries'
  | 'classMarks';

export interface OverlayDescriptor {
  key: OverlayKey;
  label: string;
  enabled: boolean;
  /** Explanation shown when disabled (or when a note applies). */
  reason?: string;
  /** Calculated value from the statistics engine (never from pixel coordinates). */
  valueText?: string;
  isEstimate?: boolean;
}

export interface OgiveGuideLine {
  id: string;
  label: string;
  targetY: number;
  readFromGraphX: number;
  calculatedX: number | null;
  differsFromFormula: boolean;
  colourRole: 'primary' | 'accent' | 'secondary' | 'text';
}

export interface ComputedOverlaySummary {
  descriptors: OverlayDescriptor[];
  meanValue: number | null;
  medianValue: number | null;
  q1Value: number | null;
  q3Value: number | null;
  iqrValue: number | null;
  percentileValue: number | null;
  decileValue: number | null;
  totalValue: number | null;
  modalLabel: string | null;
  modalLabels: string[];
  modalIndices: number[];
  modalRange: [number, number] | null;
  classBoundaries: number[];
  classMarks: number[];
  cumulativeFrequencies: { x: number; label: string; cf: number }[];
  isEstimate: boolean;
  ogiveGuides: OgiveGuideLine[];
}

export function createDefaultOverlaysConfig(): GraphOverlaysConfig {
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

/**
 * Pure mathematical inversion: given a monotonically increasing or decreasing curve
 * defined by sorted (x, y) points, solve y(x) = targetY accurately.
 * - For 'straight': exact piecewise linear interpolation.
 * - For 'smooth': bisection on Fritsch–Carlson monotone cubic Hermite interpolation.
 */
export function findXOnCurveForY(
  points: { x: number; y: number }[],
  targetY: number,
  style: OgiveCurveStyle,
): number | null {
  if (points.length < 2 || !Number.isFinite(targetY)) return null;
  const sorted = [...points].sort((a, b) => a.x - b.x);
  const ascending = sorted[sorted.length - 1].y >= sorted[0].y;

  const yMin = Math.min(sorted[0].y, sorted[sorted.length - 1].y);
  const yMax = Math.max(sorted[0].y, sorted[sorted.length - 1].y);
  if (targetY < yMin - 1e-9 || targetY > yMax + 1e-9) return null;

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const p0 = sorted[i];
    const p1 = sorted[i + 1];
    const segLo = Math.min(p0.y, p1.y);
    const segHi = Math.max(p0.y, p1.y);
    if (targetY < segLo - 1e-9 || targetY > segHi + 1e-9) continue;

    const dy = p1.y - p0.y;
    const dx = p1.x - p0.x;
    if (Math.abs(dy) < 1e-12) {
      return p0.x;
    }

    if (style === 'straight') {
      const t = (targetY - p0.y) / dy;
      return p0.x + t * dx;
    }

    // Smooth monotone cubic segment inversion via bisection
    const tangents = computeMonotoneCubicTangents(sorted);
    const evalSeg = (t: number): number => {
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      return h00 * p0.y + h10 * dx * tangents[i] + h01 * p1.y + h11 * dx * tangents[i + 1];
    };

    let lo = 0;
    let hi = 1;
    for (let iter = 0; iter < 50; iter += 1) {
      const mid = (lo + hi) / 2;
      const val = evalSeg(mid);
      if (Math.abs(val - targetY) < 1e-9) {
        return p0.x + mid * dx;
      }
      if ((ascending && val < targetY) || (!ascending && val > targetY)) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return p0.x + ((lo + hi) / 2) * dx;
  }

  return null;
}

function asFiniteNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

/**
 * Computes overlay availability, disabled reasons, and exact summary statistics strictly
 * from the pure statistics engine — never from SVG pixel positions.
 */
export function computeOverlaySummary(
  dataset: ProjectDataset | null | undefined,
  graphType: GraphType,
  overlays: GraphOverlaysConfig,
  ogiveStyle: OgiveCurveStyle,
  series: ComputedGraphSeries,
  roundingPlaces = 2,
): ComputedOverlaySummary {
  const empty: ComputedOverlaySummary = {
    descriptors: [],
    meanValue: null,
    medianValue: null,
    q1Value: null,
    q3Value: null,
    iqrValue: null,
    percentileValue: null,
    decileValue: null,
    totalValue: null,
    modalLabel: null,
    modalLabels: [],
    modalIndices: [],
    modalRange: null,
    classBoundaries: [],
    classMarks: [],
    cumulativeFrequencies: [],
    isEstimate: false,
    ogiveGuides: [],
  };

  if (!dataset) {
    const keys: { key: OverlayKey; label: string }[] = [
      { key: 'modalClass', label: 'Modal class / category' },
      { key: 'mean', label: 'Mean' },
      { key: 'median', label: 'Median (Q2)' },
      { key: 'q1', label: 'Lower quartile (Q1)' },
      { key: 'q3', label: 'Upper quartile (Q3)' },
      { key: 'iqr', label: 'Interquartile range (IQR)' },
      { key: 'percentile', label: `Percentile (P${overlays.percentileValue})` },
      { key: 'decile', label: `Decile (D${overlays.decileIndex})` },
      { key: 'cumulativeFrequencies', label: 'Cumulative frequencies' },
      { key: 'total', label: 'Total (N)' },
      { key: 'classBoundaries', label: 'Class boundaries' },
      { key: 'classMarks', label: 'Class marks' },
    ];
    return {
      ...empty,
      descriptors: keys.map((k) => ({
        key: k.key,
        label: k.label,
        enabled: false,
        reason: 'Select a dataset to calculate overlays.',
      })),
    };
  }

  const isGrouped = dataset.mode === 'grouped';
  const isCategory = dataset.mode === 'category-frequency';
  const isPaired = dataset.mode === 'paired';
  const isNumericAxis =
    graphType === 'histogram' ||
    graphType === 'frequency-polygon' ||
    graphType === 'ogive-less-than' ||
    graphType === 'ogive-greater-than' ||
    graphType === 'box-plot' ||
    (graphType === 'line' && !series.isCategoricalX);
  const isOgive =
    graphType === 'ogive-less-than' || graphType === 'ogive-greater-than';
  const isOgiveGreater = graphType === 'ogive-greater-than';
  const isPieOrPicto = graphType === 'pie' || graphType === 'pictogram';

  let meanValue: number | null = null;
  let medianValue: number | null = null;
  let q1Value: number | null = null;
  let q3Value: number | null = null;
  let iqrValue: number | null = null;
  let percentileValue: number | null = null;
  let decileValue: number | null = null;
  let totalValue: number | null = null;
  let modalLabel: string | null = null;
  const modalLabels: string[] = [];
  const modalIndices: number[] = [];
  let modalRange: [number, number] | null = null;
  const classBoundaries: number[] = [];
  const classMarks: number[] = [];
  const cumulativeFrequencies: { x: number; label: string; cf: number }[] = [];

  if (isGrouped) {
    const g = analyseGroupedDataset(dataset.rows, {
      intervalStyle: dataset.intervalStyle ?? 'inclusive',
      customPercentile: overlays.percentileValue,
      roundingPlaces,
    });
    totalValue = g.totalFrequency;
    meanValue = asFiniteNumber(g.meanDirect.value);
    medianValue = asFiniteNumber(g.median.value);
    q1Value = asFiniteNumber(g.q1.value);
    q3Value = asFiniteNumber(g.q3.value);
    iqrValue = asFiniteNumber(g.iqr.value);
    percentileValue = asFiniteNumber(g.customPercentile.value);
    decileValue = asFiniteNumber(g.deciles[overlays.decileIndex - 1]?.stat.value);

    const sorted = [...g.validClasses].sort(
      (a, b) => (a.lowerBoundary ?? 0) - (b.lowerBoundary ?? 0),
    );
    const seenBounds = new Set<number>();
    sorted.forEach((c) => {
      if (c.lowerBoundary !== null && !seenBounds.has(c.lowerBoundary)) {
        seenBounds.add(c.lowerBoundary);
        classBoundaries.push(c.lowerBoundary);
      }
      if (c.upperBoundary !== null && !seenBounds.has(c.upperBoundary)) {
        seenBounds.add(c.upperBoundary);
        classBoundaries.push(c.upperBoundary);
      }
      if (c.classMark !== null) classMarks.push(c.classMark);
      if (c.upperBoundary !== null) {
        cumulativeFrequencies.push({
          x: c.upperBoundary,
          label: isOgiveGreater ? `≥ ${c.lowerBoundary}` : `≤ ${c.upperBoundary}`,
          cf: isOgiveGreater ? c.cfGreaterThan : c.cfLessThan,
        });
      }
    });
    classBoundaries.sort((a, b) => a - b);

    if (g.modalClass && g.modalClass.labels.length > 0) {
      modalLabel = g.modalClass.labels.join(', ');
      g.modalClass.labels.forEach((lbl) => modalLabels.push(lbl));
      const firstModalIdx = g.modalClass.indices[0];
      const modalRow = g.classes[firstModalIdx];
      if (modalRow && modalRow.lowerBoundary !== null && modalRow.upperBoundary !== null) {
        modalRange = [modalRow.lowerBoundary, modalRow.upperBoundary];
      }
      g.modalClass.indices.forEach((i) => modalIndices.push(i));
    }
  } else if (isCategory) {
    const res = analyseDataset(dataset.mode, dataset.rows, { roundingPlaces });
    if (res.category) {
      totalValue = res.category.total;
      let run = 0;
      res.category.entries.forEach((e, idx) => {
        run += e.frequency;
        cumulativeFrequencies.push({ x: idx, label: e.category, cf: run });
      });
      if (res.category.mode.status === 'ok' && res.category.entries.length > 0) {
        const maxFreq = Math.max(...res.category.entries.map((e) => e.frequency));
        const modes = res.category.entries
          .filter((e) => e.frequency === maxFreq)
          .map((e) => e.category);
        modalLabel = modes.join(', ');
        modes.forEach((lbl) => modalLabels.push(lbl));
        res.category.entries.forEach((e, idx) => {
          if (e.frequency === maxFreq) {
            modalIndices.push(idx);
          }
        });
      }
    }
  } else if (isPaired) {
    const res = analyseDataset(dataset.mode, dataset.rows, { roundingPlaces });
    if (res.paired) {
      totalValue = res.paired.pairs.length;
      meanValue = asFiniteNumber(res.paired.xSummary.mean.value);
      medianValue = asFiniteNumber(res.paired.xSummary.median.value);
      q1Value = asFiniteNumber(res.paired.xSummary.q1.value);
      q3Value = asFiniteNumber(res.paired.xSummary.q3.value);
      iqrValue = asFiniteNumber(res.paired.xSummary.iqr.value);
    }
  } else {
    const res = analyseDataset(dataset.mode, dataset.rows, {
      quartileMethod: dataset.quartileMethod ?? 'linear-n-plus-1',
      customPercentile: overlays.percentileValue,
      roundingPlaces,
    });
    if (res.numeric) {
      totalValue = res.numeric.count;
      meanValue = asFiniteNumber(res.numeric.mean.value);
      medianValue = asFiniteNumber(res.numeric.median.value);
      q1Value = asFiniteNumber(res.numeric.q1.value);
      q3Value = asFiniteNumber(res.numeric.q3.value);
      iqrValue = asFiniteNumber(res.numeric.iqr.value);
      percentileValue = asFiniteNumber(res.numeric.customPercentile.value);
      decileValue = asFiniteNumber(res.numeric.deciles[overlays.decileIndex - 1]?.stat.value);
      if (Array.isArray(res.numeric.mode.value)) {
        modalLabel = res.numeric.mode.value.map((v) => formatStatNumber(v, roundingPlaces)).join(', ');
        res.numeric.mode.value.forEach((v) => modalLabels.push(formatStatNumber(v, 4)));
      }
      let run = 0;
      res.numeric.frequencies.forEach((e, idx) => {
        run += e.frequency;
        cumulativeFrequencies.push({ x: idx, label: String(e.value), cf: run });
      });
    }
  }

  const fmt = (v: number | null) =>
    v === null ? undefined : formatStatNumber(v, roundingPlaces);

  const numericReason = isCategory
    ? 'Categories have no numeric order or scale, so this measure is undefined.'
    : !isNumericAxis && graphType !== 'scatter'
      ? isPieOrPicto
        ? 'Not meaningful on a proportional pie chart or pictogram.'
        : 'Requires a continuous numeric horizontal axis to draw as a guide line.'
      : undefined;

  const canDrawNumericOverlay = (val: number | null, allowOnScatter = false): { enabled: boolean; reason?: string } => {
    if (isCategory) {
      return {
        enabled: false,
        reason: 'Categories have no numeric order or scale, so this measure cannot be calculated.',
      };
    }
    if (isPieOrPicto) {
      return {
        enabled: false,
        reason: 'Not drawn on a pie chart or pictogram (value shown in summary when valid).',
      };
    }
    if (graphType === 'bar' && series.isCategoricalX) {
      return {
        enabled: false,
        reason: 'Categorical bar spacing does not form a continuous number line for overlay lines.',
      };
    }
    if (graphType === 'scatter' && !allowOnScatter) {
      return {
        enabled: false,
        reason: 'Scatter plots show bivariate (x, y) pairs; use the least-squares line instead.',
      };
    }
    if (val === null) {
      return {
        enabled: false,
        reason: 'Cannot be computed for the current dataset values.',
      };
    }
    return { enabled: true };
  };

  const meanCheck = canDrawNumericOverlay(meanValue, true);
  const medianCheck = canDrawNumericOverlay(medianValue);
  const q1Check = canDrawNumericOverlay(q1Value);
  const q3Check = canDrawNumericOverlay(q3Value);
  const iqrCheck = canDrawNumericOverlay(iqrValue);
  const pctCheck = canDrawNumericOverlay(percentileValue);
  const decCheck = canDrawNumericOverlay(decileValue);

  const modalEnabled =
    modalLabel !== null &&
    (graphType === 'bar' ||
      graphType === 'histogram' ||
      graphType === 'pie' ||
      graphType === 'pictogram' ||
      graphType === 'frequency-polygon');

  const cfEnabled =
    cumulativeFrequencies.length > 0 &&
    !isPaired &&
    (graphType === 'bar' ||
      graphType === 'histogram' ||
      graphType === 'ogive-less-than' ||
      graphType === 'ogive-greater-than' ||
      graphType === 'frequency-polygon');

  const descriptors: OverlayDescriptor[] = [
    {
      key: 'modalClass',
      label: isGrouped ? 'Modal class' : isCategory ? 'Modal category' : 'Mode',
      enabled: modalEnabled,
      reason: modalEnabled
        ? undefined
        : modalLabel === null
          ? 'No unique modal class or value for this dataset.'
          : 'Not drawn on this graph type.',
      valueText: modalLabel ?? undefined,
      isEstimate: isGrouped,
    },
    {
      key: 'mean',
      label: isPaired ? 'Mean of x' : 'Mean',
      enabled: meanCheck.enabled && graphType !== 'ogive-less-than' && graphType !== 'ogive-greater-than',
      reason:
        graphType === 'ogive-less-than' || graphType === 'ogive-greater-than'
          ? 'Cumulative frequency curves locate medians and quartiles, not the mean.'
          : meanCheck.reason,
      valueText: fmt(meanValue),
      isEstimate: isGrouped,
    },
    {
      key: 'median',
      label: 'Median (Q2)',
      enabled: medianCheck.enabled,
      reason: medianCheck.reason ?? numericReason,
      valueText: fmt(medianValue),
      isEstimate: isGrouped,
    },
    {
      key: 'q1',
      label: 'Lower quartile (Q1)',
      enabled: q1Check.enabled,
      reason: q1Check.reason,
      valueText: fmt(q1Value),
      isEstimate: isGrouped,
    },
    {
      key: 'q3',
      label: 'Upper quartile (Q3)',
      enabled: q3Check.enabled,
      reason: q3Check.reason,
      valueText: fmt(q3Value),
      isEstimate: isGrouped,
    },
    {
      key: 'iqr',
      label: 'Interquartile range (IQR)',
      enabled: iqrCheck.enabled,
      reason: iqrCheck.reason,
      valueText: fmt(iqrValue),
      isEstimate: isGrouped,
    },
    {
      key: 'percentile',
      label: `Percentile (P${overlays.percentileValue})`,
      enabled: pctCheck.enabled,
      reason: pctCheck.reason,
      valueText: fmt(percentileValue),
      isEstimate: isGrouped,
    },
    {
      key: 'decile',
      label: `Decile (D${overlays.decileIndex})`,
      enabled: decCheck.enabled,
      reason: decCheck.reason,
      valueText: fmt(decileValue),
      isEstimate: isGrouped,
    },
    {
      key: 'cumulativeFrequencies',
      label: 'Cumulative frequencies',
      enabled: cfEnabled,
      reason: cfEnabled
        ? undefined
        : isPaired
          ? 'Paired (x, y) data does not have cumulative frequencies.'
          : 'Not applicable to this chart type.',
      valueText:
        cumulativeFrequencies.length > 0
          ? `0 → ${totalValue ?? ''}`
          : undefined,
    },
    {
      key: 'total',
      label: 'Total (N)',
      enabled: totalValue !== null,
      reason: totalValue === null ? 'No observations to total.' : undefined,
      valueText: totalValue !== null ? formatStatNumber(totalValue, 0) : undefined,
    },
    {
      key: 'classBoundaries',
      label: 'Class boundaries',
      enabled: isGrouped && classBoundaries.length > 0 && isNumericAxis && !isPieOrPicto,
      reason: !isGrouped
        ? 'Only grouped class intervals have class boundaries.'
        : !isNumericAxis
          ? 'Only shown on continuous numeric axes.'
          : undefined,
      valueText:
        classBoundaries.length > 0
          ? `${formatStatNumber(classBoundaries[0], 2)} to ${formatStatNumber(classBoundaries[classBoundaries.length - 1], 2)}`
          : undefined,
    },
    {
      key: 'classMarks',
      label: 'Class marks',
      enabled: isGrouped && classMarks.length > 0 && isNumericAxis && !isPieOrPicto,
      reason: !isGrouped
        ? 'Only grouped class intervals have class marks (midpoints).'
        : !isNumericAxis
          ? 'Only shown on continuous numeric axes.'
          : undefined,
      valueText: classMarks.length > 0 ? `${classMarks.length} marks` : undefined,
    },
  ];

  // Build ogive guide lines strictly from statistical targets & mathematical curve inversion
  const ogiveGuides: OgiveGuideLine[] = [];
  if (isOgive && series.ok && series.points.length >= 2 && totalValue !== null && totalValue > 0) {
    const pts: ComputedPoint[] = series.points;
    const makeGuide = (
      id: string,
      label: string,
      fraction: number,
      calculatedX: number | null,
      colourRole: OgiveGuideLine['colourRole'],
    ) => {
      const targetY = isOgiveGreater ? (1 - fraction) * totalValue! : fraction * totalValue!;
      const readX = findXOnCurveForY(pts, targetY, ogiveStyle);
      if (readX === null) return;
      const differs =
        calculatedX !== null && Math.abs(readX - calculatedX) > 0.005;
      ogiveGuides.push({
        id,
        label,
        targetY,
        readFromGraphX: readX,
        calculatedX,
        differsFromFormula: differs,
        colourRole,
      });
    };

    if (overlays.median && medianCheck.enabled) {
      makeGuide('og-median', 'Median', 0.5, medianValue, 'accent');
    }
    if (overlays.q1 && q1Check.enabled) {
      makeGuide('og-q1', 'Q1', 0.25, q1Value, 'secondary');
    }
    if (overlays.q3 && q3Check.enabled) {
      makeGuide('og-q3', 'Q3', 0.75, q3Value, 'secondary');
    }
    if (overlays.percentile && pctCheck.enabled) {
      makeGuide(
        'og-pct',
        `P${overlays.percentileValue}`,
        overlays.percentileValue / 100,
        percentileValue,
        'primary',
      );
    }
    if (overlays.decile && decCheck.enabled) {
      makeGuide(
        'og-dec',
        `D${overlays.decileIndex}`,
        overlays.decileIndex / 10,
        decileValue,
        'text',
      );
    }
  }

  return {
    descriptors,
    meanValue,
    medianValue,
    q1Value,
    q3Value,
    iqrValue,
    percentileValue,
    decileValue,
    totalValue,
    modalLabel,
    modalLabels,
    modalIndices,
    modalRange,
    classBoundaries,
    classMarks,
    cumulativeFrequencies,
    isEstimate: isGrouped,
    ogiveGuides,
  };
}
