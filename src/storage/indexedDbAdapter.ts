import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import type { StoredPdfAsset } from '../engines/pdf/types.ts';
import type {
  ProjectRecord,
  ProjectSnapshot,
  StorageUsageInfo,
  StoredImageAsset,
} from '../types/index.ts';
import {
  MAX_SNAPSHOTS_PER_PROJECT,
  cloneProject,
  generateId,
  migrateProjectRecord,
  shouldCreateSnapshot,
} from './projectModel.ts';
import type { SnapshotOptions, StorageAdapter } from './StorageAdapter.ts';

export const IDB_NAME = 'mathspace-studio-db';
export const IDB_SCHEMA_VERSION = 3;
const LAST_PROJECT_KEY = 'lastProjectId';

export interface MathSpaceDBSchema extends DBSchema {
  projects: {
    key: string;
    value: ProjectRecord;
    indexes: {
      'by-updated': string;
      'by-deleted': string;
    };
  };
  snapshots: {
    key: string;
    value: ProjectSnapshot;
    indexes: {
      'by-project': string;
    };
  };
  images: {
    key: string;
    value: StoredImageAsset;
    indexes: {
      'by-project': string;
    };
  };
  pdfFiles: {
    key: string;
    value: StoredPdfAsset;
    indexes: {
      'by-project': string;
    };
  };
  meta: {
    key: string;
    value: string;
  };
}

/**
 * Explicit database schema migration handler.
 * Add sequential `if (oldVersion < N)` branches when changing IndexedDB stores/indexes.
 */
export function migrateDatabase(
  db: IDBPDatabase<MathSpaceDBSchema>,
  oldVersion: number,
  _newVersion: number | null,
  _transaction: IDBPTransaction<
    MathSpaceDBSchema,
    ArrayLike<'projects' | 'snapshots' | 'images' | 'pdfFiles' | 'meta'>,
    'versionchange'
  >,
): void {
  if (oldVersion < 1) {
    const projectStore = db.createObjectStore('projects', { keyPath: 'id' });
    projectStore.createIndex('by-updated', 'updatedAt');
    projectStore.createIndex('by-deleted', 'deletedAt');

    const snapshotStore = db.createObjectStore('snapshots', { keyPath: 'id' });
    snapshotStore.createIndex('by-project', 'projectId');

    db.createObjectStore('meta');
  }
  if (oldVersion < 2) {
    if (!db.objectStoreNames.contains('images')) {
      const imageStore = db.createObjectStore('images', { keyPath: 'id' });
      imageStore.createIndex('by-project', 'projectId');
    }
  }
  if (oldVersion < 3) {
    if (!db.objectStoreNames.contains('pdfFiles')) {
      const pdfStore = db.createObjectStore('pdfFiles', { keyPath: 'id' });
      pdfStore.createIndex('by-project', 'projectId');
    }
  }
}

function readLocalSync(key: string): string | null {
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem(key)
      : null;
  } catch {
    return null;
  }
}

function writeLocalSync(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore quota errors for lightweight preference cache.
  }
}

function removeLocalSync(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore security errors.
  }
}

export interface IndexedDbAdapterOptions {
  dbName?: string;
}

export function createIndexedDbAdapter(options: IndexedDbAdapterOptions = {}): StorageAdapter {
  const dbName = options.dbName ?? IDB_NAME;
  let dbPromise: Promise<IDBPDatabase<MathSpaceDBSchema>> | null = null;

  function getDb(): Promise<IDBPDatabase<MathSpaceDBSchema>> {
    if (!dbPromise) {
      dbPromise = openDB<MathSpaceDBSchema>(dbName, IDB_SCHEMA_VERSION, {
        upgrade(db, oldVersion, newVersion, transaction) {
          migrateDatabase(db, oldVersion, newVersion, transaction);
        },
        blocked() {
          console.warn('Database upgrade is waiting for another tab to close.');
        },
      });
    }
    return dbPromise;
  }

  return {
    kind: 'indexed-db',

    async getItem(key) {
      const db = await getDb();
      const fromDb = await db.get('meta', `pref:${key}`);
      if (fromDb !== undefined) {
        return fromDb;
      }
      return readLocalSync(key);
    },
    async setItem(key, value) {
      writeLocalSync(key, value);
      const db = await getDb();
      const tx = db.transaction('meta', 'readwrite');
      await tx.store.put(value, `pref:${key}`);
      await tx.done;
    },
    async removeItem(key) {
      removeLocalSync(key);
      const db = await getDb();
      const tx = db.transaction('meta', 'readwrite');
      await tx.store.delete(`pref:${key}`);
      await tx.done;
    },
    getItemSync(key) {
      return readLocalSync(key);
    },
    setItemSync(key, value) {
      writeLocalSync(key, value);
    },
    removeItemSync(key) {
      removeLocalSync(key);
    },

    async listProjects(listOptions) {
      const db = await getDb();
      const includeDeleted = Boolean(listOptions?.includeDeleted);
      const all = await db.getAll('projects');
      return all
        .map((item) => migrateProjectRecord(item))
        .filter((project) => (includeDeleted ? true : project.deletedAt === null))
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    },

    async getProject(id) {
      const db = await getDb();
      const record = await db.get('projects', id);
      return record ? migrateProjectRecord(record) : null;
    },

    async saveProject(project) {
      const db = await getDb();
      const migrated = migrateProjectRecord(project);
      const tx = db.transaction('projects', 'readwrite');
      await tx.store.put(cloneProject(migrated));
      await tx.done;
      return cloneProject(migrated);
    },

    async softDeleteProject(id, deletedAt = new Date().toISOString()) {
      const db = await getDb();
      const tx = db.transaction('projects', 'readwrite');
      const existing = await tx.store.get(id);
      if (!existing) {
        await tx.done;
        return null;
      }
      const updated: ProjectRecord = {
        ...migrateProjectRecord(existing),
        deletedAt,
        updatedAt: deletedAt,
      };
      await tx.store.put(updated);
      await tx.done;
      return cloneProject(updated);
    },

    async restoreProject(id) {
      const db = await getDb();
      const tx = db.transaction('projects', 'readwrite');
      const existing = await tx.store.get(id);
      if (!existing) {
        await tx.done;
        return null;
      }
      const updated: ProjectRecord = {
        ...migrateProjectRecord(existing),
        deletedAt: null,
        updatedAt: new Date().toISOString(),
      };
      await tx.store.put(updated);
      await tx.done;
      return cloneProject(updated);
    },

    async permanentlyDeleteProject(id) {
      const db = await getDb();
      const tx = db.transaction(['projects', 'snapshots', 'images', 'pdfFiles'], 'readwrite');
      await tx.objectStore('projects').delete(id);
      const snapStore = tx.objectStore('snapshots');
      const projectSnaps = await snapStore.index('by-project').getAllKeys(id);
      for (const key of projectSnaps) {
        await snapStore.delete(key);
      }
      const imageStore = tx.objectStore('images');
      const projectImages = await imageStore.index('by-project').getAllKeys(id);
      for (const key of projectImages) {
        await imageStore.delete(key);
      }
      const pdfStore = tx.objectStore('pdfFiles');
      const projectPdfs = await pdfStore.index('by-project').getAllKeys(id);
      for (const key of projectPdfs) {
        await pdfStore.delete(key);
      }
      await tx.done;
    },

    async getLastProjectId() {
      const db = await getDb();
      const value = await db.get('meta', LAST_PROJECT_KEY);
      return value ?? null;
    },

    async setLastProjectId(id) {
      const db = await getDb();
      const tx = db.transaction('meta', 'readwrite');
      if (id === null) {
        await tx.store.delete(LAST_PROJECT_KEY);
      } else {
        await tx.store.put(id, LAST_PROJECT_KEY);
      }
      await tx.done;
    },

    async listSnapshots(projectId) {
      const db = await getDb();
      const all = await db.getAllFromIndex('snapshots', 'by-project', projectId);
      return all
        .map((snap) => ({
          ...snap,
          project: migrateProjectRecord(snap.project),
        }))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    },

    async maybeCreateSnapshot(project, snapOptions: SnapshotOptions = {}) {
      const nowMs = snapOptions.nowMs ?? Date.now();
      const db = await getDb();
      const tx = db.transaction('snapshots', 'readwrite');
      const index = tx.store.index('by-project');
      const existing = await index.getAll(project.id);

      if (!shouldCreateSnapshot(existing, Boolean(snapOptions.force), nowMs)) {
        await tx.done;
        return null;
      }

      const migrated = migrateProjectRecord(project);
      const snapshot: ProjectSnapshot = {
        id: generateId('snap'),
        projectId: migrated.id,
        createdAt: new Date(nowMs).toISOString(),
        reason: snapOptions.reason ?? 'auto',
        projectTitle: migrated.title,
        project: cloneProject(migrated),
      };
      await tx.store.put(snapshot);

      const updated = [...existing, snapshot].sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      );
      for (const stale of updated.slice(MAX_SNAPSHOTS_PER_PROJECT)) {
        await tx.store.delete(stale.id);
      }

      await tx.done;
      return cloneProject(snapshot);
    },

    async restoreSnapshot(snapshotId) {
      const db = await getDb();
      const tx = db.transaction(['projects', 'snapshots'], 'readwrite');
      const snapStore = tx.objectStore('snapshots');
      const projectStore = tx.objectStore('projects');

      const snap = await snapStore.get(snapshotId);
      if (!snap) {
        await tx.done;
        return null;
      }

      const current = await projectStore.get(snap.projectId);
      if (current) {
        const backupSnapshot: ProjectSnapshot = {
          id: generateId('snap'),
          projectId: current.id,
          createdAt: new Date().toISOString(),
          reason: 'before-restore',
          projectTitle: current.title,
          project: cloneProject(migrateProjectRecord(current)),
        };
        await snapStore.put(backupSnapshot);

        const allSnaps = await snapStore.index('by-project').getAll(current.id);
        allSnaps.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        for (const stale of allSnaps.slice(MAX_SNAPSHOTS_PER_PROJECT)) {
          await snapStore.delete(stale.id);
        }
      }

      const restored: ProjectRecord = {
        ...cloneProject(migrateProjectRecord(snap.project)),
        id: snap.projectId,
        deletedAt: null,
        updatedAt: new Date().toISOString(),
      };
      await projectStore.put(restored);
      await tx.done;
      return cloneProject(restored);
    },

    async saveImage(asset) {
      const db = await getDb();
      const tx = db.transaction('images', 'readwrite');
      await tx.store.put(cloneProject(asset));
      await tx.done;
      return cloneProject(asset);
    },

    async getImage(id) {
      const db = await getDb();
      const found = await db.get('images', id);
      return found ? cloneProject(found) : null;
    },

    async listProjectImages(projectId) {
      const db = await getDb();
      const all = await db.getAllFromIndex('images', 'by-project', projectId);
      return all.map((img) => cloneProject(img));
    },

    async deleteImage(id) {
      const db = await getDb();
      const tx = db.transaction('images', 'readwrite');
      await tx.store.delete(id);
      await tx.done;
    },

    async savePdf(asset) {
      const db = await getDb();
      const copy: StoredPdfAsset = { ...asset, data: asset.data.slice(0) };
      const tx = db.transaction('pdfFiles', 'readwrite');
      await tx.store.put(copy);
      await tx.done;
      return { ...copy, data: copy.data.slice(0) };
    },

    async getPdf(id) {
      const db = await getDb();
      const found = await db.get('pdfFiles', id);
      return found ? { ...found, data: found.data.slice(0) } : null;
    },

    async listProjectPdfs(projectId) {
      const db = await getDb();
      const all = await db.getAllFromIndex('pdfFiles', 'by-project', projectId);
      return all.map((p) => ({ ...p, data: p.data.slice(0) }));
    },

    async deletePdf(id) {
      const db = await getDb();
      const tx = db.transaction('pdfFiles', 'readwrite');
      await tx.store.delete(id);
      await tx.done;
    },

    async requestPersistentStorage() {
      try {
        if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
          return await navigator.storage.persist();
        }
        return null;
      } catch {
        return null;
      }
    },

    async getStorageUsage(): Promise<StorageUsageInfo> {
      try {
        if (typeof navigator === 'undefined' || !navigator.storage) {
          return { supported: false, persisted: null, usageBytes: null, quotaBytes: null };
        }
        const [persisted, estimate] = await Promise.all([
          navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(null),
          navigator.storage.estimate ? navigator.storage.estimate() : Promise.resolve(null),
        ]);
        return {
          supported: true,
          persisted,
          usageBytes: typeof estimate?.usage === 'number' ? estimate.usage : null,
          quotaBytes: typeof estimate?.quota === 'number' ? estimate.quota : null,
        };
      } catch {
        return { supported: false, persisted: null, usageBytes: null, quotaBytes: null };
      }
    },
  };
}
