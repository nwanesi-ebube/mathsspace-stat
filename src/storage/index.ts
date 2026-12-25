import type { StorageAdapter } from './StorageAdapter.ts';
import { createDesktopAdapter, isDesktopRuntime } from './desktopAdapter.ts';
import { createIndexedDbAdapter } from './indexedDbAdapter.ts';
import { createLocalStorageAdapter } from './localStorageAdapter.ts';

function createDefaultBrowserAdapter(): StorageAdapter {
  if (isDesktopRuntime()) {
    return createDesktopAdapter();
  }
  if (typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined') {
    return createIndexedDbAdapter();
  }
  return createLocalStorageAdapter();
}

let activeAdapter: StorageAdapter = createDefaultBrowserAdapter();

export function getStorageAdapter(): StorageAdapter {
  return activeAdapter;
}

export function setStorageAdapter(adapter: StorageAdapter): void {
  activeAdapter = adapter;
}

export type {
  StorageAdapter,
  FileFilter,
  SelectedFile,
  SnapshotOptions,
} from './StorageAdapter.ts';
export type {
  DesktopMenuAction,
  DesktopPickedFile,
  DesktopRecentFile,
  DesktopSavePayload,
  DesktopSaveResult,
  DesktopStorageAdapter,
  MathspaceDesktopBridge,
} from './desktopAdapter.ts';
export {
  createDesktopAdapter,
  getDesktopBridge,
  isDesktopRuntime,
} from './desktopAdapter.ts';
export { createIndexedDbAdapter, IDB_NAME, IDB_SCHEMA_VERSION } from './indexedDbAdapter.ts';
export { createLocalStorageAdapter, createMemoryStorageAdapter } from './localStorageAdapter.ts';
export {
  DEFAULT_PROJECT_TITLE,
  MAX_SNAPSHOTS_PER_PROJECT,
  SNAPSHOT_MIN_INTERVAL_MS,
  createDefaultGraphPage,
  createProjectRecord,
  formatBytes,
  generateId,
  migrateProjectRecord,
  sanitiseProjectTitle,
} from './projectModel.ts';
