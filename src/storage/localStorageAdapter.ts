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

const LAST_PROJECT_KEY = 'lastProjectId';

/**
 * In-memory fallback implementing the full StorageAdapter contract.
 * Used in restricted privacy modes or Node-based unit tests.
 */
export function createMemoryStorageAdapter(): StorageAdapter {
  const kv = new Map<string, string>();
  const projects = new Map<string, ProjectRecord>();
  const snapshots = new Map<string, ProjectSnapshot>();
  const images = new Map<string, StoredImageAsset>();
  const pdfFiles = new Map<string, StoredPdfAsset>();
  const meta = new Map<string, string>();

  return {
    kind: 'browser-local',
    async getItem(key) {
      return kv.get(key) ?? null;
    },
    async setItem(key, value) {
      kv.set(key, value);
    },
    async removeItem(key) {
      kv.delete(key);
    },
    getItemSync(key) {
      return kv.get(key) ?? null;
    },
    setItemSync(key, value) {
      kv.set(key, value);
    },
    removeItemSync(key) {
      kv.delete(key);
    },

    async listProjects(options) {
      const includeDeleted = Boolean(options?.includeDeleted);
      return Array.from(projects.values())
        .filter((project) => (includeDeleted ? true : project.deletedAt === null))
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
        .map((project) => cloneProject(project));
    },
    async getProject(id) {
      const found = projects.get(id);
      return found ? cloneProject(found) : null;
    },
    async saveProject(project) {
      const migrated = migrateProjectRecord(project);
      projects.set(migrated.id, cloneProject(migrated));
      return cloneProject(migrated);
    },
    async softDeleteProject(id, deletedAt = new Date().toISOString()) {
      const found = projects.get(id);
      if (!found) return null;
      const updated = { ...found, deletedAt, updatedAt: deletedAt };
      projects.set(id, cloneProject(updated));
      return cloneProject(updated);
    },
    async restoreProject(id) {
      const found = projects.get(id);
      if (!found) return null;
      const updated = { ...found, deletedAt: null, updatedAt: new Date().toISOString() };
      projects.set(id, cloneProject(updated));
      return cloneProject(updated);
    },
    async permanentlyDeleteProject(id) {
      projects.delete(id);
      for (const [snapId, snap] of snapshots.entries()) {
        if (snap.projectId === id) {
          snapshots.delete(snapId);
        }
      }
      for (const [imgId, img] of images.entries()) {
        if (img.projectId === id) {
          images.delete(imgId);
        }
      }
      for (const [pdfId, pdf] of pdfFiles.entries()) {
        if (pdf.projectId === id) {
          pdfFiles.delete(pdfId);
        }
      }
    },
    async getLastProjectId() {
      return meta.get(LAST_PROJECT_KEY) ?? null;
    },
    async setLastProjectId(id) {
      if (id === null) {
        meta.delete(LAST_PROJECT_KEY);
      } else {
        meta.set(LAST_PROJECT_KEY, id);
      }
    },

    async listSnapshots(projectId) {
      return Array.from(snapshots.values())
        .filter((s) => s.projectId === projectId)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .map((s) => cloneProject(s));
    },
    async maybeCreateSnapshot(project, options: SnapshotOptions = {}) {
      const nowMs = options.nowMs ?? Date.now();
      const existing = Array.from(snapshots.values()).filter((s) => s.projectId === project.id);
      if (!shouldCreateSnapshot(existing, Boolean(options.force), nowMs)) {
        return null;
      }
      const snapshot: ProjectSnapshot = {
        id: generateId('snap'),
        projectId: project.id,
        createdAt: new Date(nowMs).toISOString(),
        reason: options.reason ?? 'auto',
        projectTitle: project.title,
        project: cloneProject(migrateProjectRecord(project)),
      };
      snapshots.set(snapshot.id, cloneProject(snapshot));
      const updatedList = Array.from(snapshots.values())
        .filter((s) => s.projectId === project.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      for (const stale of updatedList.slice(MAX_SNAPSHOTS_PER_PROJECT)) {
        snapshots.delete(stale.id);
      }
      return cloneProject(snapshot);
    },
    async restoreSnapshot(snapshotId) {
      const snap = snapshots.get(snapshotId);
      if (!snap) return null;
      const current = projects.get(snap.projectId);
      if (current) {
        const backup: ProjectSnapshot = {
          id: generateId('snap'),
          projectId: current.id,
          createdAt: new Date().toISOString(),
          reason: 'before-restore',
          projectTitle: current.title,
          project: cloneProject(current),
        };
        snapshots.set(backup.id, backup);
      }
      const restored: ProjectRecord = {
        ...cloneProject(migrateProjectRecord(snap.project)),
        id: snap.projectId,
        deletedAt: null,
        updatedAt: new Date().toISOString(),
      };
      projects.set(restored.id, cloneProject(restored));
      return cloneProject(restored);
    },

    async saveImage(asset) {
      images.set(asset.id, cloneProject(asset));
      return cloneProject(asset);
    },
    async getImage(id) {
      const found = images.get(id);
      return found ? cloneProject(found) : null;
    },
    async listProjectImages(projectId) {
      return Array.from(images.values())
        .filter((img) => img.projectId === projectId)
        .map((img) => cloneProject(img));
    },
    async deleteImage(id) {
      images.delete(id);
    },

    async savePdf(asset) {
      const copy: StoredPdfAsset = { ...asset, data: asset.data.slice(0) };
      pdfFiles.set(copy.id, copy);
      return { ...copy, data: copy.data.slice(0) };
    },
    async getPdf(id) {
      const found = pdfFiles.get(id);
      return found ? { ...found, data: found.data.slice(0) } : null;
    },
    async listProjectPdfs(projectId) {
      return Array.from(pdfFiles.values())
        .filter((p) => p.projectId === projectId)
        .map((p) => ({ ...p, data: p.data.slice(0) }));
    },
    async deletePdf(id) {
      pdfFiles.delete(id);
    },

    async requestPersistentStorage() {
      return null;
    },
    async getStorageUsage(): Promise<StorageUsageInfo> {
      return { supported: false, persisted: null, usageBytes: null, quotaBytes: null };
    },
  };
}

function canUseLocalStorage(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    const probeKey = '__mathspace_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

export function createLocalStorageAdapter(): StorageAdapter {
  const memory = createMemoryStorageAdapter();
  if (!canUseLocalStorage()) {
    return memory;
  }

  return {
    ...memory,
    kind: 'browser-local',
    async getItem(key) {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    async setItem(key, value) {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Ignore storage quota errors in fallback adapter.
      }
    },
    async removeItem(key) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore security errors.
      }
    },
    getItemSync(key) {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    setItemSync(key, value) {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Ignore storage quota errors in fallback adapter.
      }
    },
    removeItemSync(key) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore security errors.
      }
    },
  };
}
