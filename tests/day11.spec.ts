import { describe, expect, it } from 'vitest';
import {
  applyGraphPresetToConfig,
  clampGraphZoom,
  computeFitGraphView,
  computeMeasurementStats,
  computeZoomAroundAnchor,
  computeZoomToRect,
  createDefaultAxesConfig,
  dataToPlotPoint,
  extractGraphPresetFromConfig,
  getGridStrokeDashArray,
  hitTestAnnotation,
  moveAxisIntersection,
  plotToDataPoint,
  resetAxesConfig,
  sanitiseAxesConfig,
  sanitiseGraphAnnotations,
  sanitiseLabelOffsets,
  sanitiseVisualStyle,
  selectAnnotationsInLasso,
  translateAnnotation,
} from '../src/engines/graphs/annotations.ts';
import {
  computeGraphFromDataset,
  createDefaultGraphConfig,
} from '../src/engines/graphs/compute.ts';
import { computeOverlaySummary } from '../src/engines/graphs/overlays.ts';
import type { GraphAnnotation } from '../src/engines/graphs/types.ts';
import type { ProjectDataset } from '../src/types/index.ts';

function makePairedDataset(): ProjectDataset {
  return {
    id: 'ds-day11',
    name: 'Test paired data',
    mode: 'paired',
    columns: ['x', 'y'],
    rows: [
      [2, 10],
      [4, 20],
      [6, 30],
      [8, 40],
    ],
    intervalStyle: 'continuous',
    assumedMean: null,
    quartileMethod: 'linear-n-plus-1',
    updatedAt: '2026-12-25T00:00:00.000Z',
  };
}

describe('Day 11: Axes, Navigation and Graph Annotation Engine', () => {
  it('blocks moving locked x-axis and y-axis independently', () => {
    const base = createDefaultAxesConfig();
    const xLockedAxes = { ...base, yLocked: true };
    const yLockedAxes = { ...base, xLocked: true };

    // Locked x-axis (yIntersection governed by yLocked) cannot be dragged
    const attemptX = moveAxisIntersection(xLockedAxes, 'x', 25);
    expect(attemptX.yIntersection).toBe(0);
    expect(attemptX.useCustomOrigin).toBe(false);

    // Locked y-axis (xIntersection governed by xLocked) cannot be dragged
    const attemptY = moveAxisIntersection(yLockedAxes, 'y', 12);
    expect(attemptY.xIntersection).toBe(0);
    expect(attemptY.useCustomOrigin).toBe(false);

    // Moving the OTHER unlocked axis still succeeds
    const allowedY = moveAxisIntersection(xLockedAxes, 'y', 12);
    expect(allowedY.xIntersection).toBe(12);
    expect(allowedY.useCustomOrigin).toBe(true);

    const allowedX = moveAxisIntersection(yLockedAxes, 'x', 25);
    expect(allowedX.yIntersection).toBe(25);
    expect(allowedX.useCustomOrigin).toBe(true);

    // Force option still works for programmatic overrides
    const forced = moveAxisIntersection(xLockedAxes, 'x', 15, { force: true });
    expect(forced.yIntersection).toBe(15);

    // Reset restores (0, 0) while preserving lock flags
    const reset = resetAxesConfig({ ...allowedY, yLocked: true, xLocked: true });
    expect(reset.xIntersection).toBe(0);
    expect(reset.yIntersection).toBe(0);
    expect(reset.xLocked).toBe(true);
    expect(reset.yLocked).toBe(true);
    expect(reset.useCustomOrigin).toBe(false);
  });

  it('keeps data-coordinate annotations attached across scale and viewport changes', () => {
    const dataPt = { x: 4, y: 20 };

    // Scale 1, viewport 1
    const box1 = { x: 60, y: 40, w: 600, h: 400 };
    const xScale1 = { start: 0, end: 10 };
    const yScale1 = { start: 0, end: 50 };
    const plotted1 = dataToPlotPoint(dataPt, xScale1, yScale1, box1);
    const inverted1 = plotToDataPoint(plotted1.x, plotted1.y, xScale1, yScale1, box1);
    expect(inverted1.x).toBeCloseTo(dataPt.x, 8);
    expect(inverted1.y).toBeCloseTo(dataPt.y, 8);

    // After changing scales and resizing viewport window
    const box2 = { x: 80, y: 50, w: 920, h: 580 };
    const xScale2 = { start: -2, end: 18 };
    const yScale2 = { start: 10, end: 60 };
    const plotted2 = dataToPlotPoint(dataPt, xScale2, yScale2, box2);
    const inverted2 = plotToDataPoint(plotted2.x, plotted2.y, xScale2, yScale2, box2);
    expect(inverted2.x).toBeCloseTo(dataPt.x, 8);
    expect(inverted2.y).toBeCloseTo(dataPt.y, 8);

    // Exact plotted point for dataPt equals the formula in box2
    expect(plotted2.x).toBeCloseTo(box2.x + ((4 - -2) / 20) * box2.w, 8);
    expect(plotted2.y).toBeCloseTo(box2.y + box2.h - ((20 - 10) / 50) * box2.h, 8);
  });

  it('never allows annotations to alter statistical calculations or overlays', () => {
    const ds = makePairedDataset();
    const cfg = createDefaultGraphConfig({
      datasetId: ds.id,
      graphType: 'line',
    });

    const beforeSeries = computeGraphFromDataset(ds, 'line');
    const beforeOverlay = computeOverlaySummary(ds, 'line', cfg.overlays, cfg.ogiveStyle, beforeSeries);

    const heavyAnnotations: GraphAnnotation[] = [
      {
        id: 'a1',
        kind: 'point-marker',
        points: [{ x: 999, y: 9999 }],
        colour: '#B93A30',
        thickness: 4,
        opacity: 0.9,
        createdAt: '2026-12-25T00:00:00.000Z',
      },
      {
        id: 'a2',
        kind: 'measurement-guide',
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 500 },
        ],
        colour: '#1F4E8C',
        thickness: 2,
        opacity: 1,
        createdAt: '2026-12-25T00:00:00.000Z',
      },
    ];

    const cfgWithAnn = { ...cfg, annotations: heavyAnnotations };
    const afterSeries = computeGraphFromDataset(ds, cfgWithAnn.graphType);
    const afterOverlay = computeOverlaySummary(
      ds,
      cfgWithAnn.graphType,
      cfgWithAnn.overlays,
      cfgWithAnn.ogiveStyle,
      afterSeries,
    );

    expect(afterSeries).toEqual(beforeSeries);
    expect(afterOverlay).toEqual(beforeOverlay);
    // Clearing annotations leaves everything else untouched
    const cleared = { ...cfgWithAnn, annotations: [] };
    expect(cleared.annotations).toHaveLength(0);
    expect(cleared.datasetId).toBe(ds.id);
    expect(cleared.xScale).toEqual(cfgWithAnn.xScale);
    expect(cleared.yScale).toEqual(cfgWithAnn.yScale);
  });

  it('computes zoom clamping, anchor-stable zoom, fit views, and zoom-to-selection', () => {
    expect(clampGraphZoom(0.05)).toBe(0.25);
    expect(clampGraphZoom(25)).toBe(8);
    expect(clampGraphZoom(Number.NaN)).toBe(1);

    const anchorZoom = computeZoomAroundAnchor({ zoom: 1, panX: 0, panY: 0 }, 2, 100, -50);
    expect(anchorZoom.zoom).toBe(2);
    expect(anchorZoom.panX).toBe(-100);
    expect(anchorZoom.panY).toBe(50);

    const fitScreen = computeFitGraphView(1000, 800, 564, 464, 'fit-screen', 1, 32);
    expect(fitScreen.zoom).toBeCloseTo(0.5, 4);
    expect(fitScreen.panX).toBe(0);
    expect(fitScreen.panY).toBe(0);

    const fitWidth = computeFitGraphView(1000, 800, 864, 464, 'fit-width', 1, 32);
    expect(fitWidth.zoom).toBeCloseTo(0.8, 4);

    const reset = computeFitGraphView(1000, 800, 500, 400, 'reset', 3);
    expect(reset).toEqual({ zoom: 1, panX: 0, panY: 0 });

    const centred = computeFitGraphView(1000, 800, 500, 400, 'centre', 2.5);
    expect(centred).toEqual({ zoom: 2.5, panX: 0, panY: 0 });

    const zoomRect = computeZoomToRect(
      { x: 200, y: 100, width: 200, height: 100 },
      800,
      600,
      872,
      472,
      36,
    );
    expect(zoomRect.zoom).toBeCloseTo(4, 3);
  });

  it('supports hit-testing, lasso selection, translation, and measurement stats', () => {
    const lineAnn: GraphAnnotation = {
      id: 'l1',
      kind: 'line',
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ],
      colour: '#1F4E8C',
      thickness: 2,
      opacity: 1,
      createdAt: '2026-12-25T00:00:00.000Z',
    };
    const ptAnn: GraphAnnotation = {
      id: 'p1',
      kind: 'point-marker',
      points: [{ x: 5, y: 5 }],
      colour: '#B93A30',
      thickness: 2,
      opacity: 1,
      createdAt: '2026-12-25T00:00:00.000Z',
    };
    const farAnn: GraphAnnotation = {
      id: 'p2',
      kind: 'point-marker',
      points: [{ x: 50, y: 50 }],
      colour: '#B93A30',
      thickness: 2,
      opacity: 1,
      createdAt: '2026-12-25T00:00:00.000Z',
    };

    expect(hitTestAnnotation(lineAnn, { x: 5, y: 5 }, 20, 20)).toBe(true);
    expect(hitTestAnnotation(lineAnn, { x: 18, y: 2 }, 20, 20)).toBe(false);

    const selected = selectAnnotationsInLasso(
      [lineAnn, ptAnn, farAnn],
      [
        { x: 2, y: 2 },
        { x: 8, y: 2 },
        { x: 8, y: 8 },
        { x: 2, y: 8 },
      ],
    );
    expect(selected).toEqual(['p1']);

    const moved = translateAnnotation(ptAnn, 3, -2);
    expect(moved.points[0]).toEqual({ x: 8, y: 3 });

    const stats = computeMeasurementStats({ x: 1, y: 2 }, { x: 4, y: 6 });
    expect(stats.dx).toBe(3);
    expect(stats.dy).toBe(4);
    expect(stats.distance).toBe(5);
    expect(stats.midpoint).toEqual({ x: 2.5, y: 4 });
  });

  it('round-trips graph presets and sanitises malformed annotation/style data', () => {
    const cfg = createDefaultGraphConfig({
      graphType: 'histogram',
      axes: { xIntersection: 2, yIntersection: 5, xLocked: true, yLocked: false, useCustomOrigin: true },
      style: { gridStyle: 'dashed', majorGridColour: '#334455', backgroundColour: '#FAFAFA' },
    });

    const preset = extractGraphPresetFromConfig('preset-1', 'Exam grid', cfg);
    const blank = createDefaultGraphConfig({ graphType: 'bar' });
    const applied = applyGraphPresetToConfig(blank, preset);
    expect(applied.graphType).toBe('histogram');
    expect(applied.axes).toEqual(cfg.axes);
    expect(applied.style).toEqual(cfg.style);

    expect(getGridStrokeDashArray('solid', false)).toBeUndefined();
    expect(getGridStrokeDashArray('dashed', false)).toBe('6 4');
    expect(getGridStrokeDashArray('dotted', true)).toBe('1 3');

    const sanitised = sanitiseGraphAnnotations([
      { kind: 'not-a-kind', points: [{ x: 1, y: 2 }] },
      { kind: 'pen', points: [{ x: Number.NaN, y: 2 }] },
      { kind: 'text', points: [{ x: 3, y: 4 }], text: 'Peak', colour: '#112233', thickness: 999, opacity: -2 },
    ]);
    expect(sanitised).toHaveLength(1);
    expect(sanitised[0].kind).toBe('text');
    expect(sanitised[0].thickness).toBe(24);
    expect(sanitised[0].opacity).toBe(0.1);

    expect(sanitiseAxesConfig(null)).toEqual(createDefaultAxesConfig());
    expect(sanitiseVisualStyle({ gridStyle: 'zigzag' }).gridStyle).toBe('solid');
    expect(sanitiseLabelOffsets({ title: { dx: 9999, dy: -9999 } }).title).toEqual({
      dx: 800,
      dy: -600,
    });
  });
});
