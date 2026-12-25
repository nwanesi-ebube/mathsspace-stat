import type { StoredPdfAsset } from '../engines/pdf/types.ts';
import type {
  ProjectRecord,
  ProjectSnapshot,
  SnapshotReason,
  StorageUsageInfo,
  StoredImageAsset,
} from '../types/index.ts';

/**
 * Single storage and file access adapter interface.
 *
 * All persistence across web (IndexedDB / localStorage) and desktop (Electron)
 * must flow through this contract so workspaces and engines never touch
 * browser or OS APIs directly.
 */
export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface SelectedFile {
  name: string;
  mimeType: string;
  size: number;
  data: ArrayBuffer;
}

export interface SnapshotOptions {
  force?: boolean;
  reason?: SnapshotReason;
  nowMs?: number;
}

export interface StorageAdapter {
  readonly kind: 'browser-local' | 'indexed-db' | 'desktop';

  /* Key-value preferences (settings, lock metadata) */
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getItemSync?(key: string): string | null;
  setItemSync?(key: string, value: string): void;
  removeItemSync?(key: string): void;

  /* Projects & recovery snapshots */
  listProjects(options?: { includeDeleted?: boolean }): Promise<ProjectRecord[]>;
  getProject(id: string): Promise<ProjectRecord | null>;
  saveProject(project: ProjectRecord): Promise<ProjectRecord>;
  softDeleteProject(id: string, deletedAt?: string): Promise<ProjectRecord | null>;
  restoreProject(id: string): Promise<ProjectRecord | null>;
  permanentlyDeleteProject(id: string): Promise<void>;
  getLastProjectId(): Promise<string | null>;
  setLastProjectId(id: string | null): Promise<void>;

  listSnapshots(projectId: string): Promise<ProjectSnapshot[]>;
  maybeCreateSnapshot(
    project: ProjectRecord,
    options?: SnapshotOptions,
  ): Promise<ProjectSnapshot | null>;
  restoreSnapshot(snapshotId: string): Promise<ProjectRecord | null>;

  /* Binary image assets stored separately from project JSON */
  saveImage(asset: StoredImageAsset): Promise<StoredImageAsset>;
  getImage(id: string): Promise<StoredImageAsset | null>;
  listProjectImages(projectId: string): Promise<StoredImageAsset[]>;
  deleteImage(id: string): Promise<void>;

  /* Binary PDF files stored separately from project JSON (never uploaded or modified) */
  savePdf(asset: StoredPdfAsset): Promise<StoredPdfAsset>;
  getPdf(id: string): Promise<StoredPdfAsset | null>;
  listProjectPdfs(projectId: string): Promise<StoredPdfAsset[]>;
  deletePdf(id: string): Promise<void>;

  /* Storage quota & persistence */
  requestPersistentStorage(): Promise<boolean | null>;
  getStorageUsage(): Promise<StorageUsageInfo>;

  /* Future desktop / file system access */
  pickFile?(filters?: FileFilter[]): Promise<SelectedFile | null>;
  saveFile?(filename: string, content: Uint8Array | string, mimeType: string): Promise<boolean>;
}
