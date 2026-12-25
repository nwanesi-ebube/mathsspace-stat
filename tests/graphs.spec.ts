import { describe, expect, it } from 'vitest';
import {
  buildMonotoneSvgPath,
  computeGraphFromDataset,
  createDefaultGraphConfig,
  createFrozenSnapshot,
  evaluateMonotoneCubicAt,
  isFrozenGraphOutOfDate,
  resolveEffectiveAxisScale,
  snapValueToStep,
  snapshotToDataset,
  validateDatasetForGraph,
} from '../src/engines/graphs/compute.ts';
import {
  addPageAfter,
  clearPageContent,
  duplicatePage,
  getActivePages,
  renamePage,
  restoreDeletedPage,
  softDeletePage,
} from '../src/engines/ink/pages.ts';
import { createDefaultGraphPage, createProjectRecord } from '../src/storage/projectModel.ts';
import type { ProjectDataset } from '../src/types/index.ts';

function day7FirstGroupedDataset(): ProjectDataset {
  return {
    id: 'ds-day7-1',
    name: 'Day 7 Scores',
    mode: 'grouped',
    intervalStyle: 'inclusive',
    columns: ['Lower limit', 'Upper limit', 'Frequency'],
    rows: [
      ['1', '10', '3'],
      ['11', '20', '7'],
      ['21', '30', '12'],
      ['31', '40', '10'],
      ['41', '50', '8'],
    ],
  };
}

function unequalWidthGroupedDataset(): ProjectDataset {
  return {
    id: 'ds-unequal',
    name: 'Unequal Speeds',
    mode: 'grouped',
    intervalStyle: 'continuous',
    columns: ['Lower limit', 'Upper limit', 'Frequency'],
    rows: [
      ['0', '10', '20'], // width 10 -> density 2
      ['10', '20', '30'], // width 10 -> density 3
      ['20', '40', '40'], // width 20 -> density 2
      ['40', '80', '20'], // width 40 -> density 0.5
    ],
  };
}

describe('Day 9: Core statistical graphs on Day 7 grouped data', () => {
  it('histogram bars touch and sit on exact boundaries 0.5 to 50.5', () => {
    const series = computeGraphFromDataset(day7FirstGroupedDataset(), 'histogram');
    expect(series.ok).toBe(true);
    expect(series.barGapRatio).toBe(0);
    expect(series.usesFrequencyDensity).toBe(false);
    expect(series.bars).toHaveLength(5);
    expect(series.bars.map((b) => [b.x0, b.x1, b.y])).toEqual([
      [0.5, 10.5, 3],
      [10.5, 20.5, 7],
      [20.5, 30.5, 12],
      [30.5, 40.5, 10],
      [40.5, 50.5, 8],
    ]);
    // Adjacent bars share exact boundaries with zero gap
    for (let i = 0; i < series.bars.length - 1; i += 1) {
      expect(series.bars[i].x1).toBe(series.bars[i + 1].x0);
    }
    expect(series.dataXMin).toBe(0.5);
    expect(series.dataXMax).toBe(50.5);
  });

  it('frequency polygon starts at -4.5 and ends at 55.5 with class marks in between', () => {
    const series = computeGraphFromDataset(day7FirstGroupedDataset(), 'frequency-polygon');
    expect(series.ok).toBe(true);
    expect(series.isClosedPolygon).toBe(true);
    expect(series.points.map((p) => [p.x, p.y])).toEqual([
      [-4.5, 0],
      [5.5, 3],
      [15.5, 7],
      [25.5, 12],
      [35.5, 10],
      [45.5, 8],
      [55.5, 0],
    ]);
    expect(series.points[0].x).toBe(-4.5);
    expect(series.points[series.points.length - 1].x).toBe(55.5);
  });

  it('less-than ogive passes through exact points (0.5,0) (10.5,3) (20.5,10) (30.5,22) (40.5,32) (50.5,40)', () => {
    const series = computeGraphFromDataset(day7FirstGroupedDataset(), 'ogive-less-than');
    expect(series.ok).toBe(true);
    expect(series.points.map((p) => [p.x, p.y])).toEqual([
      [0.5, 0],
      [10.5, 3],
      [20.5, 10],
      [30.5, 22],
      [40.5, 32],
      [50.5, 40],
    ]);

    // Confirm monotone cubic interpolation never turns back across 200 samples
    let prevY = -Infinity;
    for (let i = 0; i <= 200; i += 1) {
      const x = 0.5 + (50 / 200) * i;
      const y = evaluateMonotoneCubicAt(series.points, x);
      expect(y).toBeGreaterThanOrEqual(prevY - 1e-9);
      prevY = y;
    }

    const svgPath = buildMonotoneSvgPath(
      series.points,
      (x) => x * 10,
      (y) => 400 - y * 8,
    );
    expect(svgPath).toContain('C ');
  });

  it('greater-than ogive starts at (0.5,40) and ends at (50.5,0) monotonically decreasing', () => {
    const series = computeGraphFromDataset(day7FirstGroupedDataset(), 'ogive-greater-than');
    expect(series.ok).toBe(true);
    expect(series.points.map((p) => [p.x, p.y])).toEqual([
      [0.5, 40],
      [10.5, 37],
      [20.5, 30],
      [30.5, 18],
      [40.5, 8],
      [50.5, 0],
    ]);

    let prevY = Infinity;
    for (let i = 0; i <= 200; i += 1) {
      const x = 0.5 + (50 / 200) * i;
      const y = evaluateMonotoneCubicAt(series.points, x);
      expect(y).toBeLessThanOrEqual(prevY + 1e-9);
      prevY = y;
    }
  });
});

describe('Day 9: Unequal widths, validation refusals, bar gaps, and line graphs', () => {
  it('plots unequal-width histogram as frequency density and refuses unequal-width frequency polygon', () => {
    const ds = unequalWidthGroupedDataset();
    const hist = computeGraphFromDataset(ds, 'histogram');
    expect(hist.ok).toBe(true);
    expect(hist.usesFrequencyDensity).toBe(true);
    expect(hist.yAxisQuantity).toBe('frequency-density');
    expect(hist.bars.map((b) => [b.x0, b.x1, b.y])).toEqual([
      [0, 10, 2],
      [10, 20, 3],
      [20, 40, 2],
      [40, 80, 0.5],
    ]);

    const polyCheck = validateDatasetForGraph(ds, 'frequency-polygon');
    expect(polyCheck.ok).toBe(false);
    expect(polyCheck.reason?.toLowerCase()).toContain('equal class widths');
  });

  it('gives bar charts visible gaps and refuses unsuitable data combinations', () => {
    const catDs: ProjectDataset = {
      id: 'ds-cat',
      name: 'Transport',
      mode: 'category-frequency',
      columns: ['Mode', 'Frequency'],
      rows: [
        ['Bus', '12'],
        ['Walk', '18'],
        ['Cycle', '5'],
      ],
    };
    const bar = computeGraphFromDataset(catDs, 'bar');
    expect(bar.ok).toBe(true);
    expect(bar.barGapRatio).toBeGreaterThan(0);
    expect(bar.isCategoricalX).toBe(true);
    expect(bar.bars).toHaveLength(3);

    // Category data refused for histogram & ogive
    expect(validateDatasetForGraph(catDs, 'histogram').ok).toBe(false);
    expect(validateDatasetForGraph(catDs, 'ogive-less-than').ok).toBe(false);

    // Raw data refused for bar & histogram
    const rawDs: ProjectDataset = {
      id: 'ds-raw',
      name: 'Raw',
      mode: 'raw',
      columns: ['Value'],
      rows: [['4'], ['7'], ['9']],
    };
    expect(validateDatasetForGraph(rawDs, 'bar').ok).toBe(false);
    expect(validateDatasetForGraph(rawDs, 'histogram').ok).toBe(false);

    // Paired data works for line graph sorted by x
    const pairedDs: ProjectDataset = {
      id: 'ds-pair',
      name: 'Motion',
      mode: 'paired',
      columns: ['t', 'd'],
      rows: [
        ['4', '12'],
        ['1', '3'],
        ['2', '6'],
      ],
    };
    const line = computeGraphFromDataset(pairedDs, 'line');
    expect(line.ok).toBe(true);
    expect(line.points.map((p) => [p.x, p.y])).toEqual([
      [1, 3],
      [2, 6],
      [4, 12],
    ]);

    // Open-ended grouped dataset refused for histogram
    const openDs: ProjectDataset = {
      id: 'ds-open',
      name: 'Open',
      mode: 'grouped',
      intervalStyle: 'continuous',
      columns: ['Lower limit', 'Upper limit', 'Frequency'],
      rows: [
        ['', '10', '5'],
        ['10', '20', '9'],
      ],
    };
    expect(validateDatasetForGraph(openDs, 'histogram').ok).toBe(false);
  });
});

describe('Day 9: Linked vs frozen updates, scales, and graph page lifecycle', () => {
  it('updates linked graph immediately when a frequency changes, while frozen stays unchanged and flags stale', () => {
    const original = day7FirstGroupedDataset();
    const frozenCfg = createDefaultGraphConfig({
      datasetId: original.id,
      graphType: 'histogram',
      linkMode: 'frozen',
      frozenSnapshot: createFrozenSnapshot(original),
    });
    const linkedCfg = createDefaultGraphConfig({
      datasetId: original.id,
      graphType: 'histogram',
      linkMode: 'linked',
    });

    // Edit a frequency: class 1 from 3 -> 9
    const edited: ProjectDataset = {
      ...original,
      rows: original.rows.map((r, i) => (i === 0 ? ['1', '10', '9'] : [...r])),
    };

    expect(isFrozenGraphOutOfDate(frozenCfg, edited)).toBe(true);
    expect(isFrozenGraphOutOfDate(linkedCfg, edited)).toBe(false);

    const linkedSeries = computeGraphFromDataset(edited, 'histogram');
    const frozenSeries = computeGraphFromDataset(
      snapshotToDataset(frozenCfg.frozenSnapshot!, original.id),
      'histogram',
    );
    expect(linkedSeries.bars[0].y).toBe(9);
    expect(frozenSeries.bars[0].y).toBe(3);

    // Updating the frozen snapshot clears the out-of-date flag
    const refreshedCfg = {
      ...frozenCfg,
      frozenSnapshot: createFrozenSnapshot(edited),
    };
    expect(isFrozenGraphOutOfDate(refreshedCfg, edited)).toBe(false);
    expect(
      computeGraphFromDataset(
        snapshotToDataset(refreshedCfg.frozenSnapshot!, original.id),
        'histogram',
      ).bars[0].y,
    ).toBe(9);
  });

  it('resolves all scale presets and snaps manual coordinates cleanly', () => {
    const base = createDefaultGraphConfig().xScale;
    const s1 = resolveEffectiveAxisScale({ ...base, preset: '1cm-1' }, 0, 12, 15);
    expect(s1.unitsPerCm).toBe(1);
    const s2 = resolveEffectiveAxisScale({ ...base, preset: '2cm-1' }, 0, 6, 15);
    expect(s2.unitsPerCm).toBe(0.5);
    const s3 = resolveEffectiveAxisScale({ ...base, preset: '1cm-2' }, 0, 20, 15);
    expect(s3.unitsPerCm).toBe(2);
    const s4 = resolveEffectiveAxisScale({ ...base, preset: '2cm-5' }, 0, 30, 15);
    expect(s4.unitsPerCm).toBe(2.5);
    const custom = resolveEffectiveAxisScale(
      { ...base, preset: 'custom', start: 5, end: 55, divisions: 10, interval: 5, labelInterval: 10 },
      0,
      50,
      10,
    );
    expect(custom.start).toBe(5);
    expect(custom.end).toBe(55);
    expect(custom.interval).toBe(5);
    expect(custom.labelInterval).toBe(10);

    expect(snapValueToStep(12.37, 0.5)).toBe(12.5);
    expect(snapValueToStep(-4.42, 0.1)).toBe(-4.4);
  });

  it('supports adding, switching, renaming, duplicating, clearing, deleting, and restoring graph pages without deleting datasets', () => {
    const project = createProjectRecord({ title: 'Graph Test Project' });
    const ds = day7FirstGroupedDataset();
    project.datasets = [ds];
    const p1 = createDefaultGraphPage('Graph 1', 0, { datasetId: ds.id, graphType: 'histogram' });
    let pages = [p1];

    const added = addPageAfter(pages, p1.id, 'stats-graph');
    pages = added.pages;
    expect(getActivePages(pages)).toHaveLength(2);

    pages = renamePage(pages, added.newPage.id, 'Ogive Page');
    expect(getActivePages(pages).find((p) => p.id === added.newPage.id)?.title).toBe('Ogive Page');

    const dup = duplicatePage(pages, added.newPage.id);
    pages = dup.pages;
    expect(getActivePages(pages)).toHaveLength(3);

    const cleared = clearPageContent(pages, p1.id);
    pages = cleared.pages;
    expect(project.datasets).toHaveLength(1);

    const del = softDeletePage(pages, added.newPage.id);
    pages = del.pages;
    expect(del.blockedLastPage).toBe(false);
    expect(getActivePages(pages)).toHaveLength(2);
    expect(project.datasets).toHaveLength(1);

    const restored = restoreDeletedPage(pages, added.newPage.id);
    pages = restored.pages;
    expect(getActivePages(pages)).toHaveLength(3);

    // Deleting the sole remaining page is blocked
    const lone = [p1];
    const blocked = softDeletePage(lone, p1.id);
    expect(blocked.blockedLastPage).toBe(true);
    expect(project.datasets).toHaveLength(1);
  });
});
