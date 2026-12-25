import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addPageAfter,
  clearPageContent,
  computeFitPageViewport,
  computeFitWidthViewport,
  createPage,
  duplicatePage,
  findHitStrokeIds,
  getActivePages,
  getDeletedPages,
  hitTestStroke,
  movePage,
  pageToScreen,
  popRedo,
  popUndo,
  pushUndoEntry,
  renamePage,
  reorderPages,
  restoreDeletedPage,
  screenToPage,
  softDeletePage,
  zoomAtScreenPoint,
} from '../src/engines/ink/index.ts';
import { migrateProjectRecord } from '../src/storage/projectModel.ts';
import { PROJECT_SCHEMA_VERSION, type InkStroke } from '../src/types/index.ts';

function sampleStroke(id: string, xOffset = 0): InkStroke {
  return {
    id,
    colour: '#1F4E8C',
    width: 4,
    points: [
      { x: 100 + xOffset, y: 100, pressure: 0.5 },
      { x: 200 + xOffset, y: 150, pressure: 0.7 },
    ],
    createdAt: '2026-06-01T12:00:00.000Z',
  };
}

describe('Ink geometry and viewport transforms', () => {
  it('round-trips screenToPage and pageToScreen accurately at arbitrary zoom/pan', () => {
    const vp = { zoom: 1.75, panX: 420, panY: 610 };
    const vw = 1024;
    const vh = 768;
    const pagePt = screenToPage(312, 480, vw, vh, vp);
    const back = pageToScreen(pagePt.x, pagePt.y, vw, vh, vp);
    assert.ok(Math.abs(back.x - 312) < 1e-6);
    assert.ok(Math.abs(back.y - 480) < 1e-6);
  });

  it('keeps anchor point fixed during zoomAtScreenPoint', () => {
    const vp = { zoom: 1.0, panX: 450, panY: 600 };
    const anchorScreen = { x: 260, y: 310 };
    const beforePage = screenToPage(anchorScreen.x, anchorScreen.y, 1000, 800, vp);
    const zoomed = zoomAtScreenPoint(vp, 2.2, anchorScreen.x, anchorScreen.y, 1000, 800);
    const afterPage = screenToPage(anchorScreen.x, anchorScreen.y, 1000, 800, zoomed);
    assert.ok(Math.abs(beforePage.x - afterPage.x) < 1e-6);
    assert.ok(Math.abs(beforePage.y - afterPage.y) < 1e-6);
  });

  it('computes sensible fit page and fit width viewports', () => {
    const fitPage = computeFitPageViewport(900, 1200, 1000, 700);
    assert.ok(fitPage.zoom > 0.25 && fitPage.zoom < 1);
    assert.equal(fitPage.panX, 450);
    assert.equal(fitPage.panY, 600);

    const fitWidth = computeFitWidthViewport(900, 1200, 1000, 700);
    assert.ok(fitWidth.zoom > fitPage.zoom);
  });

  it('hit-tests strokes accurately for stroke eraser', () => {
    const stroke = sampleStroke('s1', 0);
    assert.equal(hitTestStroke(stroke, { x: 150, y: 125 }, 10), true);
    assert.equal(hitTestStroke(stroke, { x: 500, y: 500 }, 10), false);
    assert.deepEqual(
      findHitStrokeIds([stroke, sampleStroke('s2', 300)], [{ x: 150, y: 125 }], 12),
      ['s1'],
    );
  });
});

describe('CanvasPages operations and per-page undo history', () => {
  it('supports four pages with independent drawings, rename, duplicate, move, and reorder', () => {
    const p1 = { ...createPage('Page 1', 0), strokes: [sampleStroke('a')] };
    const r2 = addPageAfter([p1], p1.id);
    const r3 = addPageAfter(r2.pages, r2.newPage.id);
    const r4 = addPageAfter(r3.pages, r3.newPage.id);

    let pages = r4.pages.map((p, idx) =>
      idx === 0 ? p : { ...p, strokes: [sampleStroke(`s-${idx}`, idx * 50)] },
    );
    assert.equal(getActivePages(pages).length, 4);

    // Rename page 2
    pages = renamePage(pages, r2.newPage.id, 'Algebra Working');
    assert.equal(getActivePages(pages)[1].title, 'Algebra Working');

    // Duplicate page 2
    const dup = duplicatePage(pages, r2.newPage.id);
    assert.ok(dup.duplicated);
    assert.equal(dup.duplicated.title, 'Algebra Working (copy)');
    assert.notEqual(dup.duplicated.strokes[0].id, pages[1].strokes[0].id);
    pages = dup.pages;

    // Move left & reorder
    pages = movePage(pages, dup.duplicated.id, 'left');
    assert.equal(getActivePages(pages)[1].id, dup.duplicated.id);

    pages = reorderPages(pages, r4.newPage.id, p1.id);
    assert.equal(getActivePages(pages)[0].id, r4.newPage.id);
  });

  it('clears only the targeted page and supports undo restore', () => {
    const p1 = { ...createPage('Page 1', 0), strokes: [sampleStroke('one')] };
    const p2 = { ...createPage('Page 2', 1), strokes: [sampleStroke('two')] };
    const cleared = clearPageContent([p1, p2], p2.id);

    assert.equal(cleared.pages[0].strokes.length, 1);
    assert.equal(cleared.pages[1].strokes.length, 0);
    assert.equal(cleared.pages[1].title, 'Page 2');

    let history = pushUndoEntry(undefined, cleared.previousContent);
    const undone = popUndo(history, {
      strokes: cleared.pages[1].strokes,
      shapes: cleared.pages[1].shapes,
      objects: cleared.pages[1].objects,
    });
    assert.ok(undone);
    assert.equal(undone.content.strokes.length, 1);
    assert.equal(undone.content.strokes[0].id, 'two');

    const redone = popRedo(undone.history, undone.content);
    assert.ok(redone);
    assert.equal(redone.content.strokes.length, 0);
  });

  it('soft-deletes pages, picks neighbour, restores, and blocks deleting the last page', () => {
    const p1 = createPage('Page 1', 0);
    const p2 = createPage('Page 2', 1);
    const p3 = createPage('Page 3', 2);

    const del3 = softDeletePage([p1, p2, p3], p3.id);
    assert.equal(del3.blockedLastPage, false);
    assert.equal(del3.nextActiveId, p2.id);
    assert.equal(getActivePages(del3.pages).length, 2);
    assert.equal(getDeletedPages(del3.pages).length, 1);

    // Restore deleted page 3
    const restored = restoreDeletedPage(del3.pages, p3.id);
    assert.ok(restored.restoredPage);
    assert.equal(getActivePages(restored.pages).length, 3);

    // Attempt to delete the only remaining page
    const single = softDeletePage([p1], p1.id);
    assert.equal(single.blockedLastPage, true);
    assert.equal(getActivePages(single.pages).length, 1);
  });

  it('migrates legacy Day 2 projects with empty canvasPages to schema v2 with Page 1', () => {
    const migrated = migrateProjectRecord({
      schemaVersion: 1,
      id: 'legacy-proj',
      title: 'Geometry Notes',
      canvasPages: [],
    });
    assert.equal(migrated.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.equal(migrated.canvasPages.length, 1);
    assert.equal(migrated.activeCanvasPageId, migrated.canvasPages[0].id);
    assert.deepEqual(migrated.canvasPages[0].strokes, []);
    assert.deepEqual(migrated.canvasPages[0].shapes, []);
  });
});
