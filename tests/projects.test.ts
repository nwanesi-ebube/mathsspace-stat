import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createIndexedDbAdapter } from '../src/storage/indexedDbAdapter.ts';
import {
  DEFAULT_PROJECT_TITLE,
  MAX_SNAPSHOTS_PER_PROJECT,
  SNAPSHOT_MIN_INTERVAL_MS,
  createProjectRecord,
  formatBytes,
  migrateProjectRecord,
  sanitiseProjectTitle,
} from '../src/storage/projectModel.ts';
import {
  LOCK_STALE_MS,
  isLockConflict,
  parseLockEntry,
} from '../src/storage/projectTabLock.ts';
import { PROJECT_SCHEMA_VERSION } from '../src/types/index.ts';

function uniqueDbName(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

describe('Project model, migration, and formatting', () => {
  it('sanitises blank titles and creates valid schema-v3 project records', () => {
    assert.equal(sanitiseProjectTitle('   '), DEFAULT_PROJECT_TITLE);
    const project = createProjectRecord({ title: '  GCSE Quadratics  ', activeRoute: 'graph' });
    assert.equal(project.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.equal(project.title, 'GCSE Quadratics');
    assert.equal(project.deletedAt, null);
    assert.equal(project.canvasPages.length, 1);
    assert.equal(project.canvasPages[0].title, 'Page 1');
    assert.equal(project.activeCanvasPageId, project.canvasPages[0].id);
    assert.deepEqual(project.datasets, []);
    assert.deepEqual(project.referenceFiles, []);
    assert.equal(project.layout.activeRoute, 'graph');
  });

  it('migrates partial legacy project records cleanly', () => {
    const migrated = migrateProjectRecord({
      id: 'legacy-1',
      title: 'Old Notes',
      schemaVersion: 0,
      layout: { propertiesPanelWidth: 9999 },
    });
    assert.equal(migrated.id, 'legacy-1');
    assert.equal(migrated.title, 'Old Notes');
    assert.equal(migrated.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.equal(migrated.layout.propertiesPanelWidth, 480);
    assert.equal(migrated.projectSettings.defaultPageTemplate, 'ruled');
    assert.equal(migrated.canvasPages.length, 1);
  });

  it('formats byte counts clearly', () => {
    assert.equal(formatBytes(null), 'Unknown');
    assert.equal(formatBytes(512), '512 B');
    assert.equal(formatBytes(2048), '2.0 KB');
    assert.equal(formatBytes(5 * 1024 * 1024), '5.00 MB');
  });
});

describe('IndexedDB adapter (via idb + fake-indexeddb)', () => {
  it('persists two projects and recalls last opened project ID', async () => {
    const adapter = createIndexedDbAdapter({ dbName: uniqueDbName('two-projects') });
    const first = createProjectRecord({ title: 'Algebra 1', nowIso: '2026-01-01T10:00:00.000Z' });
    const second = createProjectRecord({ title: 'Statistics 2', nowIso: '2026-01-01T11:00:00.000Z' });

    await adapter.saveProject(first);
    await adapter.saveProject(second);
    await adapter.setLastProjectId(second.id);

    const list = await adapter.listProjects();
    assert.equal(list.length, 2);
    assert.equal(list[0].title, 'Statistics 2');
    assert.equal(list[1].title, 'Algebra 1');
    assert.equal(await adapter.getLastProjectId(), second.id);
  });

  it('supports title updates, soft delete, restore, and permanent deletion', async () => {
    const adapter = createIndexedDbAdapter({ dbName: uniqueDbName('delete-restore') });
    const project = createProjectRecord({ title: 'Original Title' });
    await adapter.saveProject(project);

    // Rename & persist
    await adapter.saveProject({ ...project, title: 'Renamed Title' });
    assert.equal((await adapter.getProject(project.id))?.title, 'Renamed Title');

    // Create a snapshot so we verify permanent deletion cleans up snapshots too
    await adapter.maybeCreateSnapshot({ ...project, title: 'Renamed Title' }, { force: true });
    assert.equal((await adapter.listSnapshots(project.id)).length, 1);

    // Soft delete
    await adapter.softDeleteProject(project.id);
    assert.equal((await adapter.listProjects()).length, 0);
    assert.equal((await adapter.listProjects({ includeDeleted: true })).length, 1);

    // Restore
    const restored = await adapter.restoreProject(project.id);
    assert.equal(restored?.deletedAt, null);
    assert.equal((await adapter.listProjects()).length, 1);

    // Permanent delete removes project and snapshots
    await adapter.permanentlyDeleteProject(project.id);
    assert.equal(await adapter.getProject(project.id), null);
    assert.equal((await adapter.listSnapshots(project.id)).length, 0);
  });

  it('enforces 5-minute snapshot interval and keeps at most 10 snapshots', async () => {
    const adapter = createIndexedDbAdapter({ dbName: uniqueDbName('snapshots') });
    const project = createProjectRecord({ title: 'Calculus Notes' });
    await adapter.saveProject(project);

    const baseMs = Date.parse('2026-06-01T12:00:00.000Z');
    const first = await adapter.maybeCreateSnapshot(project, { nowMs: baseMs });
    assert.ok(first !== null);

    // Within 5 minutes: skipped
    const skipped = await adapter.maybeCreateSnapshot(project, { nowMs: baseMs + 60_000 });
    assert.equal(skipped, null);

    // Exactly at 5 minutes: created
    const second = await adapter.maybeCreateSnapshot(project, {
      nowMs: baseMs + SNAPSHOT_MIN_INTERVAL_MS,
    });
    assert.ok(second !== null);

    // Add 12 more forced snapshots spaced 1 minute apart; cap must remain 10
    for (let i = 1; i <= 12; i += 1) {
      await adapter.maybeCreateSnapshot(
        { ...project, title: `Revision ${i}` },
        { force: true, nowMs: baseMs + SNAPSHOT_MIN_INTERVAL_MS + i * 60_000 },
      );
    }

    const snaps = await adapter.listSnapshots(project.id);
    assert.equal(snaps.length, MAX_SNAPSHOTS_PER_PROJECT);
    assert.equal(snaps[0].projectTitle, 'Revision 12');
  });

  it('restores a snapshot while keeping a before-restore backup', async () => {
    const adapter = createIndexedDbAdapter({ dbName: uniqueDbName('restore-snap') });
    const project = createProjectRecord({ title: 'Version A' });
    await adapter.saveProject(project);
    const snapA = await adapter.maybeCreateSnapshot(project, {
      force: true,
      nowMs: Date.parse('2026-06-01T12:00:00.000Z'),
    });
    assert.ok(snapA);

    await adapter.saveProject({ ...project, title: 'Version B' });
    const restored = await adapter.restoreSnapshot(snapA.id);
    assert.equal(restored?.title, 'Version A');
    assert.equal(restored?.id, project.id);

    const snaps = await adapter.listSnapshots(project.id);
    assert.ok(snaps.some((s) => s.reason === 'before-restore' && s.projectTitle === 'Version B'));
  });
});

describe('Multi-tab lock detection', () => {
  it('flags conflicts from another live tab and ignores self or stale locks', () => {
    const now = 1_000_000;
    const otherTab = { tabId: 'tab-b', projectId: 'proj-1', heartbeatAt: now - 2000 };
    assert.equal(isLockConflict(otherTab, 'tab-a', now), true);
    assert.equal(isLockConflict(otherTab, 'tab-b', now), false);

    const staleTab = {
      tabId: 'tab-b',
      projectId: 'proj-1',
      heartbeatAt: now - LOCK_STALE_MS - 1000,
    };
    assert.equal(isLockConflict(staleTab, 'tab-a', now), false);

    assert.equal(parseLockEntry(JSON.stringify(otherTab))?.tabId, 'tab-b');
    assert.equal(parseLockEntry('{bad-json'), null);
  });
});
