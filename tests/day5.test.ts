import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TEMPLATE_META_LIST,
  computePageDimensions,
  createPage,
  findOutOfBoundsContent,
  popRedo,
  popUndo,
  pushUndoEntry,
} from '../src/engines/ink/index.ts';
import { createIndexedDbAdapter } from '../src/storage/indexedDbAdapter.ts';
import {
  createProjectRecord,
  migrateProjectRecord,
  normaliseTemplate,
} from '../src/storage/projectModel.ts';
import {
  PROJECT_SCHEMA_VERSION,
  type EquationObject,
  type PageContentSnapshot,
  type StoredImageAsset,
  type TextObject,
} from '../src/types/index.ts';

function uniqueDbName(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

describe('Day 5: Templates, page sizes, and out-of-bounds warning', () => {
  it('includes all 13 required templates and migrates legacy template names', () => {
    const ids = TEMPLATE_META_LIST.map((t) => t.id);
    assert.equal(ids.length, 13);
    for (const required of [
      'blank',
      'ruled',
      'wide-ruled',
      'narrow-ruled',
      'square-grid',
      'small-graph',
      'large-graph',
      'dotted',
      'isometric',
      'coordinate-plane',
      'maths-working',
      'stats-graph',
      'custom',
    ]) {
      assert.ok(ids.includes(required as (typeof ids)[number]), `Missing template: ${required}`);
    }

    assert.equal(normaliseTemplate('lined'), 'ruled');
    assert.equal(normaliseTemplate('grid'), 'square-grid');
    assert.equal(normaliseTemplate('unknown-x'), 'ruled');
  });

  it('computes A4, A3, 16:9, and custom page dimensions in portrait and landscape', () => {
    const a4P = computePageDimensions('A4', 'portrait');
    const a4L = computePageDimensions('A4', 'landscape');
    assert.equal(a4P.width, 794);
    assert.equal(a4P.height, 1123);
    assert.equal(a4L.width, 1123);
    assert.equal(a4L.height, 794);

    const a3P = computePageDimensions('A3', 'portrait');
    assert.equal(a3P.width, 1123);
    assert.equal(a3P.height, 1587);

    const wideL = computePageDimensions('16:9', 'landscape');
    assert.equal(wideL.width, 1280);
    assert.equal(wideL.height, 720);

    const custom = computePageDimensions('custom', 'portrait', 50, 9999);
    assert.equal(custom.width, 200);
    assert.equal(custom.height, 4000);
  });

  it('detects out-of-bounds strokes, shapes, and objects without deleting them', () => {
    const page = createPage('Notes', 0, 'ruled');
    page.strokes = [
      {
        id: 's-out',
        colour: '#1B2430',
        width: 3,
        points: [{ x: 900, y: 100, pressure: 0.5 }],
        createdAt: '2026-06-01T00:00:00.000Z',
      },
    ];
    page.shapes = [
      {
        id: 'sh-out',
        kind: 'rectangle',
        x: 650,
        y: 100,
        width: 200,
        height: 80,
        rotation: 0,
        colour: '#1F4E8C',
        strokeWidth: 2,
        opacity: 1,
        lineStyle: 'solid',
        createdAt: '2026-06-01T00:00:00.000Z',
      },
    ];
    page.objects = [
      {
        id: 'eq-in',
        kind: 'equation',
        latex: '\\sqrt{\\frac{a}{b}}',
        fontSize: 26,
        colour: '#1B2430',
        x: 100,
        y: 100,
        width: 180,
        height: 80,
        createdAt: '2026-06-01T00:00:00.000Z',
      },
      {
        id: 'tx-out',
        kind: 'text',
        text: 'Far note',
        fontSize: 16,
        colour: '#1B2430',
        x: 700,
        y: 1100,
        width: 200,
        height: 60,
        createdAt: '2026-06-01T00:00:00.000Z',
      },
    ];

    const summary = findOutOfBoundsContent(page, 794, 1123);
    assert.equal(summary.strokeCount, 1);
    assert.equal(summary.shapeCount, 1);
    assert.equal(summary.objectCount, 1);
    assert.equal(summary.total, 3);
    // Nothing was deleted
    assert.equal(page.strokes.length, 1);
    assert.equal(page.shapes.length, 1);
    assert.equal(page.objects.length, 2);
  });
});

describe('Day 5: Schema v4 page objects and link sanitisation', () => {
  it('migrates and preserves equations (nested fraction in sqrt), text, tables, images, and safe links while rejecting unsafe URLs', () => {
    const migrated = migrateProjectRecord({
      schemaVersion: 3,
      id: 'proj-day5',
      title: 'Day 5 Maths',
      canvasPages: [
        {
          id: 'p1',
          title: 'Page 1',
          order: 0,
          template: 'coordinate-plane',
          pageSizePreset: 'A4',
          orientation: 'portrait',
          width: 794,
          height: 1123,
          strokes: [],
          shapes: [],
          objects: [
            {
              id: 'eq1',
              kind: 'equation',
              latex: '\\sqrt{\\frac{x+1}{2}}',
              fontSize: 28,
              colour: '#1F4E8C',
              x: 120,
              y: 140,
              width: 240,
              height: 90,
            },
            {
              id: 'tx1',
              kind: 'text',
              text: 'Quadratic formula',
              fontSize: 18,
              colour: '#1B2430',
              x: 50,
              y: 50,
              width: 200,
              height: 60,
            },
            {
              id: 'img1',
              kind: 'image',
              imageId: 'imgasset-1',
              name: 'diagram.png',
              naturalWidth: 400,
              naturalHeight: 300,
              x: 80,
              y: 300,
              width: 280,
              height: 210,
            },
            {
              id: 'tbl1',
              kind: 'table',
              rows: 2,
              cols: 2,
              cells: [['x', 'y'], ['1', '3']],
              fontSize: 14,
              colour: '#1B2430',
              x: 80,
              y: 560,
              width: 240,
              height: 100,
            },
            {
              id: 'lnk-ok',
              kind: 'link',
              label: 'Maths reference',
              url: 'https://example.org/maths',
              colour: '#1F4E8C',
              x: 80,
              y: 700,
              width: 240,
              height: 44,
            },
            {
              id: 'lnk-bad',
              kind: 'link',
              label: 'Evil link',
              url: 'javascript:alert(1)',
              colour: '#1F4E8C',
              x: 80,
              y: 760,
              width: 240,
              height: 44,
            },
          ],
          viewport: { zoom: 1, panX: 397, panY: 561 },
          deletedAt: null,
          updatedAt: '2026-06-01T00:00:00.000Z',
        },
      ],
    });

    assert.equal(migrated.schemaVersion, PROJECT_SCHEMA_VERSION);
    const objs = migrated.canvasPages[0].objects;
    assert.equal(objs.length, 5);
    const eq = objs.find((o) => o.id === 'eq1') as EquationObject;
    assert.equal(eq.latex, '\\sqrt{\\frac{x+1}{2}}');
    assert.ok(objs.some((o) => o.id === 'lnk-ok'));
    assert.ok(!objs.some((o) => o.id === 'lnk-bad'));
  });

  it('keeps page objects inside undo/redo history', () => {
    const empty: PageContentSnapshot = { strokes: [], shapes: [], objects: [] };
    const eq: EquationObject = {
      id: 'eq-1',
      kind: 'equation',
      latex: '\\sqrt{\\frac{1}{2}}',
      fontSize: 26,
      colour: '#1B2430',
      x: 100,
      y: 100,
      width: 220,
      height: 90,
      createdAt: '2026-06-01T00:00:00.000Z',
    };
    const tx: TextObject = {
      id: 'tx-1',
      kind: 'text',
      text: 'Hello',
      fontSize: 18,
      colour: '#1B2430',
      x: 50,
      y: 50,
      width: 180,
      height: 60,
      createdAt: '2026-06-01T00:00:00.000Z',
    };

    let hist = pushUndoEntry(undefined, empty);
    const state1: PageContentSnapshot = { strokes: [], shapes: [], objects: [eq] };
    hist = pushUndoEntry(hist, state1);
    const state2: PageContentSnapshot = { strokes: [], shapes: [], objects: [eq, tx] };

    const undo1 = popUndo(hist, state2);
    assert.ok(undo1);
    assert.equal(undo1.content.objects.length, 1);
    assert.equal(undo1.content.objects[0].id, 'eq-1');

    const redo1 = popRedo(undo1.history, undo1.content);
    assert.ok(redo1);
    assert.equal(redo1.content.objects.length, 2);
  });
});

describe('Day 5: IndexedDB v2 image storage adapter', () => {
  it('saves, reads, lists, deletes, and cleans up project images on permanent deletion', async () => {
    const adapter = createIndexedDbAdapter({ dbName: uniqueDbName('images-db') });
    const proj = createProjectRecord({ title: 'Image Project' });
    await adapter.saveProject(proj);

    const img: StoredImageAsset = {
      id: 'imgasset-test-1',
      projectId: proj.id,
      name: 'triangle.png',
      mimeType: 'image/png',
      size: 128,
      width: 200,
      height: 150,
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      createdAt: '2026-06-01T00:00:00.000Z',
    };

    await adapter.saveImage(img);
    const fetched = await adapter.getImage(img.id);
    assert.ok(fetched);
    assert.equal(fetched.name, 'triangle.png');
    assert.equal(fetched.dataUrl, img.dataUrl);

    const listed = await adapter.listProjectImages(proj.id);
    assert.equal(listed.length, 1);

    await adapter.permanentlyDeleteProject(proj.id);
    assert.equal(await adapter.getImage(img.id), null);
    assert.equal((await adapter.listProjectImages(proj.id)).length, 0);
  });
});
