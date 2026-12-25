import { describe, expect, it } from 'vitest';
import {
  computeGraphFromDataset,
  computeOverlaySummary,
  computePictogramSymbolSplit,
  createDefaultGraphConfig,
  createDefaultOverlaysConfig,
  findXOnCurveForY,
  validateDatasetForGraph,
} from '../src/engines/graphs/index.ts';
import type { ProjectDataset } from '../src/types/index.ts';

function makeDataset(partial: Partial<ProjectDataset> & Pick<ProjectDataset, 'mode' | 'rows'>): ProjectDataset {
  return {
    id: partial.id ?? 'ds-test',
    name: partial.name ?? 'Test dataset',
    columns: partial.columns ?? ['Label', 'Frequency'],
    intervalStyle: partial.intervalStyle ?? 'inclusive',
    quartileMethod: partial.quartileMethod ?? 'linear-n-plus-1',
    ...partial,
  };
}

describe('Day 10 — Pie Chart', () => {
  it('computes Rice 18, Beans 12, Yam 6 as exact 180°, 120°, and 60°', () => {
    const ds = makeDataset({
      name: 'Food sales',
      mode: 'category-frequency',
      rows: [
        ['Rice', 18],
        ['Beans', 12],
        ['Yam', 6],
      ],
    });
    const series = computeGraphFromDataset(ds, 'pie');
    expect(series.ok).toBe(true);
    expect(series.pieTotal).toBe(36);
    expect(series.pieSlices).toHaveLength(3);
    expect(series.pieSlices![0].angle).toBeCloseTo(180, 10);
    expect(series.pieSlices![1].angle).toBeCloseTo(120, 10);
    expect(series.pieSlices![2].angle).toBeCloseTo(60, 10);
    expect(series.pieRoundedAngleSum).toBe(360);
    expect(series.warnings).toHaveLength(0);
  });

  it('rejects negative frequencies in pie charts', () => {
    const ds = makeDataset({
      mode: 'category-frequency',
      rows: [
        ['Rice', 18],
        ['Beans', -4],
        ['Yam', 6],
      ],
    });
    const check = validateDatasetForGraph(ds, 'pie');
    expect(check.ok).toBe(false);
    expect(check.reason?.toLowerCase()).toContain('negative');
  });

  it('emits a rounding note when 1 d.p. rounded angle labels do not total 360°', () => {
    const ds = makeDataset({
      mode: 'category-frequency',
      rows: Array.from({ length: 7 }, (_, i) => [`Item ${i + 1}`, 1]),
    });
    const series = computeGraphFromDataset(ds, 'pie');
    expect(series.ok).toBe(true);
    // Unrounded angles sum cleanly to 360
    const exactSum = series.pieSlices!.reduce((s, sl) => s + sl.angle, 0);
    expect(exactSum).toBeCloseTo(360, 10);
    // Rounded 1 d.p. sum is 7 * 51.4 = 359.8 != 360
    expect(series.pieRoundedAngleSum).toBeCloseTo(359.8, 5);
    expect(series.warnings.some((w) => w.includes('359.8°'))).toBe(true);
  });
});

describe('Day 10 — Pictogram', () => {
  it('supports full, half, and quarter symbols via 1 symbol = k', () => {
    expect(computePictogramSymbolSplit(10, 4)).toEqual({
      symbolCount: 2.5,
      fullSymbols: 2,
      fraction: 0.5,
    });
    expect(computePictogramSymbolSplit(9, 4)).toEqual({
      symbolCount: 2.25,
      fullSymbols: 2,
      fraction: 0.25,
    });
    expect(computePictogramSymbolSplit(11, 4)).toEqual({
      symbolCount: 2.75,
      fullSymbols: 2,
      fraction: 0.75,
    });

    const ds = makeDataset({
      mode: 'category-frequency',
      rows: [
        ['Mon', 10],
        ['Tue', 9],
      ],
    });
    const series = computeGraphFromDataset(ds, 'pictogram', { pictogramUnitsPerSymbol: 4 });
    expect(series.ok).toBe(true);
    expect(series.pictogramRows![0].fullSymbols).toBe(2);
    expect(series.pictogramRows![0].fraction).toBe(0.5);
    expect(series.pictogramRows![1].fraction).toBe(0.25);
  });

  it('rejects negative frequencies in pictograms', () => {
    const ds = makeDataset({
      mode: 'category-frequency',
      rows: [['A', -2]],
    });
    expect(validateDatasetForGraph(ds, 'pictogram').ok).toBe(false);
  });
});

describe('Day 10 — Scatter plot', () => {
  it('calculates exact least-squares line and Pearson r from statistics engine', () => {
    const ds = makeDataset({
      mode: 'paired',
      columns: ['x', 'y'],
      rows: [
        [1, 3],
        [2, 5],
        [3, 7],
        [4, 9],
      ],
    });
    const series = computeGraphFromDataset(ds, 'scatter');
    expect(series.ok).toBe(true);
    expect(series.points).toHaveLength(4);
    expect(series.scatterInfo?.slope).toBeCloseTo(2, 10);
    expect(series.scatterInfo?.intercept).toBeCloseTo(1, 10);
    expect(series.scatterInfo?.r).toBeCloseTo(1, 10);
    expect(series.scatterInfo?.rSquared).toBeCloseTo(1, 10);
  });
});

describe('Day 10 — Box plot', () => {
  it('detects 1.5 × IQR outliers on ungrouped raw data', () => {
    const ds = makeDataset({
      mode: 'raw',
      columns: ['Score'],
      rows: [[10], [11], [12], [12], [13], [14], [15], [40]],
    });
    const series = computeGraphFromDataset(ds, 'box-plot');
    expect(series.ok).toBe(true);
    expect(series.boxPlot?.isEstimate).toBe(false);
    expect(series.boxPlot?.outliers).toContain(40);
    expect(series.boxPlot?.whiskerHigh).toBeLessThan(40);
  });

  it('marks grouped box plot as an estimate using outer class boundaries', () => {
    const ds = makeDataset({
      mode: 'grouped',
      intervalStyle: 'inclusive',
      columns: ['Lower', 'Upper', 'Frequency'],
      rows: [
        [1, 10, 3],
        [11, 20, 7],
        [21, 30, 12],
        [31, 40, 10],
        [41, 50, 8],
      ],
    });
    const series = computeGraphFromDataset(ds, 'box-plot');
    expect(series.ok).toBe(true);
    expect(series.boxPlot?.isEstimate).toBe(true);
    expect(series.boxPlot?.min).toBeCloseTo(0.5, 6);
    expect(series.boxPlot?.max).toBeCloseTo(50.5, 6);
  });
});

describe('Day 10 — Overlays & Ogive guide lines', () => {
  const day7FirstGrouped = makeDataset({
    name: 'Day 7 Grouped 1',
    mode: 'grouped',
    intervalStyle: 'inclusive',
    columns: ['Lower', 'Upper', 'Frequency'],
    rows: [
      [1, 10, 3],
      [11, 20, 7],
      [21, 30, 12],
      [31, 40, 10],
      [41, 50, 8],
    ],
  });

  it('starts with all overlays switched off by default', () => {
    const cfg = createDefaultGraphConfig();
    const ov = createDefaultOverlaysConfig();
    const booleans = Object.entries(ov).filter(
      ([k]) => k !== 'percentileValue' && k !== 'decileIndex',
    );
    expect(booleans.every(([, v]) => v === false)).toBe(true);
    expect(cfg.overlays.mean).toBe(false);
    expect(cfg.overlays.median).toBe(false);
  });

  it('does not offer mean on a category bar chart and explains why', () => {
    const catDs = makeDataset({
      mode: 'category-frequency',
      rows: [
        ['Rice', 18],
        ['Beans', 12],
        ['Yam', 6],
      ],
    });
    const series = computeGraphFromDataset(catDs, 'bar');
    const summary = computeOverlaySummary(
      catDs,
      'bar',
      createDefaultOverlaysConfig(),
      'straight',
      series,
    );
    const meanDesc = summary.descriptors.find((d) => d.key === 'mean');
    expect(meanDesc?.enabled).toBe(false);
    expect(meanDesc?.reason).toMatch(/categories/i);

    const modalDesc = summary.descriptors.find((d) => d.key === 'modalClass');
    expect(modalDesc?.enabled).toBe(true);
    expect(modalDesc?.valueText).toBe('Rice');

    const totalDesc = summary.descriptors.find((d) => d.key === 'total');
    expect(totalDesc?.enabled).toBe(true);
    expect(totalDesc?.valueText).toBe('36');
  });

  it('reads 28.83 on a straight-segment less-than ogive of the Day 7 first grouped dataset', () => {
    const series = computeGraphFromDataset(day7FirstGrouped, 'ogive-less-than');
    expect(series.ok).toBe(true);

    const ov = { ...createDefaultOverlaysConfig(), median: true };
    const summary = computeOverlaySummary(
      day7FirstGrouped,
      'ogive-less-than',
      ov,
      'straight',
      series,
    );
    const medGuide = summary.ogiveGuides.find((g) => g.id === 'og-median');
    expect(medGuide).toBeDefined();
    expect(medGuide!.targetY).toBe(20);
    expect(medGuide!.readFromGraphX).toBeCloseTo(28.833333, 4);
    expect(Number(medGuide!.readFromGraphX.toFixed(2))).toBe(28.83);
    expect(medGuide!.differsFromFormula).toBe(false);
  });

  it('separates read from graph and calculated when reading a smooth monotone ogive', () => {
    const series = computeGraphFromDataset(day7FirstGrouped, 'ogive-less-than');
    const readSmooth = findXOnCurveForY(series.points, 20, 'smooth');
    expect(readSmooth).not.toBeNull();
    expect(readSmooth!).toBeGreaterThan(20.5);
    expect(readSmooth!).toBeLessThan(30.5);
  });

  it('toggles each overlay independently', () => {
    const series = computeGraphFromDataset(day7FirstGrouped, 'histogram');
    const onlyMean = computeOverlaySummary(
      day7FirstGrouped,
      'histogram',
      { ...createDefaultOverlaysConfig(), mean: true },
      'straight',
      series,
    );
    const meanAndQ1 = computeOverlaySummary(
      day7FirstGrouped,
      'histogram',
      { ...createDefaultOverlaysConfig(), mean: true, q1: true },
      'straight',
      series,
    );
    expect(onlyMean.meanValue).not.toBeNull();
    expect(meanAndQ1.q1Value).not.toBeNull();
    expect(onlyMean.ogiveGuides).toHaveLength(0);
  });
});
