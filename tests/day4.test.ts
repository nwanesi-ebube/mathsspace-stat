import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_PEN_PRESETS,
  MAX_UNDO_STEPS,
  PEN_META_LIST,
  SHAPE_META_LIST,
  applyPartialEraser,
  clonePenPresets,
  computeSelectionBounds,
  createPage,
  deleteSelectionItems,
  extractClipboardPayload,
  getFreehandOptionsForPen,
  getShapeBounds,
  hitTestShape,
  instantiateClipboard,
  popRedo,
  popUndo,
  pushUndoEntry,
  recogniseFreehandShape,
  recolourSelection,
  rotateSelection,
  scaleSelection,
  selectInLasso,
  splitStrokeByEraser,
  translateSelection,
} from '../src/engines/ink/index.ts';
import { sanitiseSettings } from '../src/settings/defaults.ts';
import { migrateProjectRecord } from '../src/storage/projectModel.ts';
import type { CanvasShape, InkPoint, InkStroke, PageContentSnapshot } from '../src/types/index.ts';

function makeStroke(id: string, pts: [number, number][], width = 4, colour = '#1F4E8C'): InkStroke {
  return {
    id,
    colour,
    width,
    points: pts.map(([x, y]) => ({ x, y, pressure: 0.5 })),
    createdAt: '2026-06-01T12:00:00.000Z',
  };
}

function makeShape(id: string, x: number, y: number, w = 80, h = 60): CanvasShape {
  return {
    id,
    kind: 'rectangle',
    x,
    y,
    width: w,
    height: h,
    rotation: 0,
    colour: '#1B2430',
    strokeWidth: 3,
    opacity: 1,
    lineStyle: 'solid',
    createdAt: '2026-06-01T12:00:00.000Z',
  };
}

describe('Day 4: Pens, presets, and Shape Pen recognition', () => {
  it('defines all 7 distinct pens with isolated remembered settings', () => {
    assert.equal(PEN_META_LIST.length, 7);
    const ids = PEN_META_LIST.map((p) => p.id);
    assert.deepEqual(ids, [
      'fountain',
      'ballpoint',
      'pencil',
      'brush',
      'marker',
      'highlighter',
      'shape-pen',
    ]);

    const cloned = clonePenPresets(DEFAULT_PEN_PRESETS);
    cloned.fountain.colour = '#AA0000';
    cloned.highlighter.width = 30;
    assert.notEqual(DEFAULT_PEN_PRESETS.fountain.colour, cloned.fountain.colour);
    assert.notEqual(DEFAULT_PEN_PRESETS.highlighter.width, cloned.highlighter.width);

    // Distinct freehand options for fountain vs highlighter vs brush
    const fountain = getFreehandOptionsForPen('fountain', 4, true);
    const highlighter = getFreehandOptionsForPen('highlighter', 20, false);
    const brush = getFreehandOptionsForPen('brush', 8, true);
    assert.ok(fountain.thinning > 0);
    assert.equal(highlighter.thinning, 0);
    assert.ok(brush.end.taper > fountain.end.taper);
  });

  it('sanitises malformed Day 4 settings gracefully', () => {
    const clean = sanitiseSettings({
      activePenId: 'unknown-pen',
      cursorMarker: 'laser',
      eraserMode: 'invalid',
      eraserSize: 999,
      selectedShapeKind: 'hypercube',
      polygonSides: 20,
      toolbarCollapsed: true,
      penPresets: {
        fountain: { colour: '#123', width: -5, opacity: 5, pressureEnabled: 'yes', lineStyle: 'dashed' },
      },
    });
    assert.equal(clean.activePenId, 'fountain');
    assert.equal(clean.cursorMarker, 'circle');
    assert.equal(clean.eraserMode, 'partial');
    assert.equal(clean.eraserSize, 80);
    assert.equal(clean.selectedShapeKind, 'rectangle');
    assert.equal(clean.polygonSides, 10);
    assert.equal(clean.toolbarCollapsed, true);
    assert.equal(clean.penPresets.fountain.colour, '#112233');
    assert.equal(clean.penPresets.fountain.width, 1);
    assert.equal(clean.penPresets.fountain.opacity, 1);
    assert.equal(clean.penPresets.fountain.lineStyle, 'dashed');
  });

  it('recognises freehand line, rectangle, circle, and triangle', () => {
    // Line
    const linePts: InkPoint[] = Array.from({ length: 12 }, (_, i) => ({
      x: 10 + i * 15,
      y: 20 + i * 5,
      pressure: 0.5,
    }));
    assert.equal(recogniseFreehandShape(linePts)?.kind, 'line');

    // Circle
    const circlePts: InkPoint[] = Array.from({ length: 32 }, (_, i) => {
      const a = (i / 31) * Math.PI * 2;
      return { x: 200 + Math.cos(a) * 60, y: 200 + Math.sin(a) * 60, pressure: 0.5 };
    });
    assert.equal(recogniseFreehandShape(circlePts)?.kind, 'circle');

    // Rectangle
    const rectPts: InkPoint[] = [
      ...Array.from({ length: 8 }, (_, i) => ({ x: 50 + i * 20, y: 50, pressure: 0.5 })),
      ...Array.from({ length: 6 }, (_, i) => ({ x: 190, y: 50 + i * 20, pressure: 0.5 })),
      ...Array.from({ length: 8 }, (_, i) => ({ x: 190 - i * 20, y: 150, pressure: 0.5 })),
      ...Array.from({ length: 6 }, (_, i) => ({ x: 50, y: 150 - i * 20, pressure: 0.5 })),
    ];
    assert.equal(recogniseFreehandShape(rectPts)?.kind, 'rectangle');

    // Triangle
    const triPts: InkPoint[] = [
      ...Array.from({ length: 10 }, (_, i) => ({ x: 150 + i * 8, y: 50 + i * 12, pressure: 0.5 })),
      ...Array.from({ length: 10 }, (_, i) => ({ x: 230 - i * 16, y: 170, pressure: 0.5 })),
      ...Array.from({ length: 10 }, (_, i) => ({ x: 70 + i * 8, y: 170 - i * 12, pressure: 0.5 })),
    ];
    assert.equal(recogniseFreehandShape(triPts)?.kind, 'triangle');
  });
});

describe('Day 4: Partial vs object eraser behaviour', () => {
  it('splits a stroke into two pieces when partially erased through the middle', () => {
    const longStroke = makeStroke(
      'long-1',
      Array.from({ length: 21 }, (_, i) => [i * 10, 100]),
    );
    const untouched = makeStroke('untouched-1', [[10, 300], [200, 300]]);

    const split = splitStrokeByEraser(longStroke, [{ x: 100, y: 100 }], 15);
    assert.equal(split.changed, true);
    assert.equal(split.pieces.length, 2);
    assert.ok(split.pieces[0].points.every((p) => p.x < 85));
    assert.ok(split.pieces[1].points.every((p) => p.x > 115));

    const batch = applyPartialEraser([longStroke, untouched], [{ x: 100, y: 100 }], 15);
    assert.equal(batch.changed, true);
    assert.equal(batch.strokes.length, 3);
    assert.equal(batch.strokes[2].id, 'untouched-1');
  });
});

describe('Day 4: Lasso selection, cross-page cut/paste, and transforms', () => {
  it('cuts a lasso selection from page 1 and pastes onto page 2 with fresh IDs', () => {
    const page1 = createPage('Page 1', 0);
    const page2 = createPage('Page 2', 1);
    page1.strokes = [
      makeStroke('inside-s', [[110, 110], [150, 150]]),
      makeStroke('outside-s', [[600, 600], [650, 650]]),
    ];
    page1.shapes = [makeShape('inside-sh', 120, 120, 40, 40)];

    const lassoPolygon = [
      { x: 80, y: 80 },
      { x: 220, y: 80 },
      { x: 220, y: 220 },
      { x: 80, y: 220 },
    ];
    const sel = selectInLasso(page1.strokes, page1.shapes, lassoPolygon);
    assert.deepEqual(sel.strokeIds, ['inside-s']);
    assert.deepEqual(sel.shapeIds, ['inside-sh']);

    const payload = extractClipboardPayload(page1.strokes, page1.shapes, sel);
    const afterCut = deleteSelectionItems(page1.strokes, page1.shapes, sel);
    page1.strokes = afterCut.strokes;
    page1.shapes = afterCut.shapes;

    assert.equal(page1.strokes.length, 1);
    assert.equal(page1.strokes[0].id, 'outside-s');
    assert.equal(page1.shapes.length, 0);

    const pasted = instantiateClipboard(payload, 20, 20);
    page2.strokes = [...page2.strokes, ...pasted.strokes];
    page2.shapes = [...page2.shapes, ...pasted.shapes];

    assert.equal(page2.strokes.length, 1);
    assert.equal(page2.shapes.length, 1);
    assert.notEqual(page2.strokes[0].id, 'inside-s');
    assert.notEqual(page2.shapes[0].id, 'inside-sh');
    assert.equal(page2.strokes[0].points[0].x, 130);
    assert.equal(page2.shapes[0].x, 140);
  });

  it('supports move, resize, rotate, and recolour on selected items', () => {
    const strokes = [makeStroke('s1', [[100, 100], [200, 100]])];
    const shapes = [makeShape('sh1', 100, 100, 100, 50)];
    const sel = { strokeIds: ['s1'], shapeIds: ['sh1'] };

    const moved = translateSelection(strokes, shapes, sel, 30, -10);
    assert.equal(moved.strokes[0].points[0].x, 130);
    assert.equal(moved.shapes[0].y, 90);

    const bounds = computeSelectionBounds(moved.strokes, moved.shapes, sel)!;
    const scaled = scaleSelection(moved.strokes, moved.shapes, sel, bounds.minX, bounds.minY, 2, 2);
    assert.equal(scaled.shapes[0].width, 200);

    const rotated = rotateSelection(moved.strokes, moved.shapes, sel, bounds.cx, bounds.cy, Math.PI / 2);
    assert.ok(Math.abs(rotated.shapes[0].rotation - Math.PI / 2) < 1e-6);

    const recoloured = recolourSelection(moved.strokes, moved.shapes, sel, '#B93A30');
    assert.equal(recoloured.strokes[0].colour, '#B93A30');
    assert.equal(recoloured.shapes[0].colour, '#B93A30');
  });

  it('includes all 16 basic and maths diagram shapes with working hit testing', () => {
    assert.equal(SHAPE_META_LIST.length, 16);
    const axes = { ...makeShape('axes-1', 100, 100, 160, 160), kind: 'axes' as const };
    const b = getShapeBounds(axes);
    assert.equal(b.cx, 180);
    assert.equal(hitTestShape(axes, 180, 180), true);
    assert.equal(hitTestShape(axes, 500, 500), false);
  });
});

describe('Day 4: 100+ step undo/redo and schema v3 migration', () => {
  it('replays 20+ sequential undos and redos accurately and supports >= 100 steps', () => {
    assert.ok(MAX_UNDO_STEPS >= 100);
    let history = undefined;
    let current: PageContentSnapshot = { strokes: [], shapes: [], objects: [] };

    // Push 25 distinct states
    for (let i = 1; i <= 25; i += 1) {
      history = pushUndoEntry(history, current);
      current = {
        strokes: [...current.strokes, makeStroke(`s-${i}`, [[i * 10, 50], [i * 10 + 5, 60]])],
        shapes: current.shapes,
        objects: current.objects,
      };
    }
    assert.equal(current.strokes.length, 25);

    // 20 sequential undos -> should leave exactly 5 strokes
    for (let u = 0; u < 20; u += 1) {
      const res = popUndo(history, current);
      assert.ok(res);
      history = res.history;
      current = res.content;
    }
    assert.equal(current.strokes.length, 5);
    assert.equal(current.strokes[4].id, 's-5');

    // 20 sequential redos -> should restore exactly 25 strokes
    for (let r = 0; r < 20; r += 1) {
      const res = popRedo(history, current);
      assert.ok(res);
      history = res.history;
      current = res.content;
    }
    assert.equal(current.strokes.length, 25);
    assert.equal(current.strokes[24].id, 's-25');

    // Confirm capacity holds 105+ steps without dropping down below 100
    let bigHistory = undefined;
    for (let i = 0; i < 110; i += 1) {
      bigHistory = pushUndoEntry(bigHistory, {
        strokes: [makeStroke(`b-${i}`, [[0, 0], [1, 1]])],
        shapes: [],
        objects: [],
      });
    }
    assert.ok(bigHistory!.past.length >= 100);
  });

  it('migrates schema v2 pages (without shapes or objects) cleanly to schema v10', () => {
    const migrated = migrateProjectRecord({
      schemaVersion: 2,
      id: 'v2-proj',
      title: 'Old Drawing',
      canvasPages: [
        {
          id: 'p1',
          title: 'Page 1',
          order: 0,
          template: 'grid',
          width: 900,
          height: 1200,
          strokes: [makeStroke('s1', [[10, 10], [20, 20]])],
          viewport: { zoom: 1, panX: 450, panY: 600 },
          deletedAt: null,
          updatedAt: '2026-06-01T00:00:00.000Z',
        },
      ],
    });
    assert.equal(migrated.schemaVersion, 10);
    assert.deepEqual(migrated.canvasPages[0].shapes, []);
    assert.deepEqual(migrated.canvasPages[0].objects, []);
    assert.equal(migrated.canvasPages[0].template, 'square-grid');
    assert.equal(migrated.canvasPages[0].strokes.length, 1);
    assert.ok(Array.isArray(migrated.graphPages) && migrated.graphPages.length >= 1);
  });
});
