import type { FileFilter, SelectedFile, StorageAdapter } from './StorageAdapter.ts';
import { createIndexedDbAdapter } from './indexedDbAdapter.ts';

export type DesktopMenuAction =
  | 'new-project'
  | 'open-project'
  | 'save-project'
  | 'save-as-project'
  | 'about';

export interface DesktopRecentFile {
  id: string;
  name: string;
  updatedAt: string;
}

export interface DesktopPickedFile extends SelectedFile {
  token: string;
}

export interface DesktopSavePayload {
  token?: string;
  filename: string;
  bytes: Uint8Array;
  mimeType: string;
  filters?: FileFilter[];
}

export interface DesktopSaveResult {
  saved: boolean;
  cancelled: boolean;
  name: string | null;
  token: string | null;
}

export interface MathspaceDesktopBridge {
  readonly isDesktop: true;
  readonly platform: string;
  openFile(options?: { filters?: FileFilter[] }): Promise<DesktopPickedFile | null>;
  openRecentFile(id: string): Promise<DesktopPickedFile | null>;
  saveFile(payload: DesktopSavePayload): Promise<DesktopSaveResult>;
  saveAsFile(payload: DesktopSavePayload): Promise<DesktopSaveResult>;
  getRecentFiles(): Promise<DesktopRecentFile[]>;
  clearRecentFiles(): Promise<DesktopRecentFile[]>;
  onMenuAction(listener: (action: DesktopMenuAction) => void): () => void;
}

declare global {
  interface Window {
    mathspaceDesktop?: MathspaceDesktopBridge;
  }
}

export interface DesktopStorageAdapter extends StorageAdapter {
  readonly kind: 'desktop';
  pickDesktopFile(filters?: FileFilter[]): Promise<DesktopPickedFile | null>;
  openRecentDesktopFile(id: string): Promise<DesktopPickedFile | null>;
  saveDesktopFile(payload: DesktopSavePayload): Promise<DesktopSaveResult>;
  saveDesktopFileAs(payload: DesktopSavePayload): Promise<DesktopSaveResult>;
  getRecentDesktopFiles(): Promise<DesktopRecentFile[]>;
  clearRecentDesktopFiles(): Promise<DesktopRecentFile[]>;
}

export function getDesktopBridge(): MathspaceDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = window.mathspaceDesktop;
  if (!candidate || candidate.isDesktop !== true) return null;
  return candidate;
}

export function isDesktopRuntime(): boolean {
  return getDesktopBridge() !== null;
}

function normaliseBytes(content: Uint8Array | string): Uint8Array {
  if (typeof content === 'string') {
    return new TextEncoder().encode(content);
  }
  return content;
}

/**
 * Desktop storage adapter backed by IndexedDB for fast workspace autosave and
 * Electron's validated IPC bridge for atomic OS file access (open, save,
 * save as, recent files). Never accesses Node or filesystem APIs directly.
 */
export function createDesktopAdapter(
  bridgeOverride?: MathspaceDesktopBridge,
  baseOverride?: StorageAdapter,
): DesktopStorageAdapter {
  const bridge = bridgeOverride ?? getDesktopBridge();
  if (!bridge) {
    throw new Error('Desktop IPC bridge is unavailable outside the Electron app.');
  }

  const base = baseOverride ?? createIndexedDbAdapter();
  let lastSavedToken: string | undefined;

  return {
    ...base,
    kind: 'desktop',

    async pickFile(filters?: FileFilter[]): Promise<SelectedFile | null> {
      const picked = await bridge.openFile(filters ? { filters } : undefined);
      if (!picked) return null;
      lastSavedToken = picked.token;
      return {
        name: picked.name,
        mimeType: picked.mimeType,
        size: picked.size,
        data: picked.data,
      };
    },

    async saveFile(
      filename: string,
      content: Uint8Array | string,
      mimeType: string,
    ): Promise<boolean> {
      const result = await bridge.saveFile({
        token: lastSavedToken,
        filename,
        bytes: normaliseBytes(content),
        mimeType,
      });
      if (result.token) {
        lastSavedToken = result.token;
      }
      return result.saved;
    },

    async pickDesktopFile(filters?: FileFilter[]): Promise<DesktopPickedFile | null> {
      const picked = await bridge.openFile(filters ? { filters } : undefined);
      if (picked?.token) {
        lastSavedToken = picked.token;
      }
      return picked;
    },

    async openRecentDesktopFile(id: string): Promise<DesktopPickedFile | null> {
      const picked = await bridge.openRecentFile(id);
      if (picked?.token) {
        lastSavedToken = picked.token;
      }
      return picked;
    },

    async saveDesktopFile(payload: DesktopSavePayload): Promise<DesktopSaveResult> {
      const result = await bridge.saveFile({
        ...payload,
        token: payload.token ?? lastSavedToken,
      });
      if (result.token) {
        lastSavedToken = result.token;
      }
      return result;
    },

    async saveDesktopFileAs(payload: DesktopSavePayload): Promise<DesktopSaveResult> {
      const result = await bridge.saveAsFile(payload);
      if (result.token) {
        lastSavedToken = result.token;
      }
      return result;
    },

    getRecentDesktopFiles(): Promise<DesktopRecentFile[]> {
      return bridge.getRecentFiles();
    },

    clearRecentDesktopFiles(): Promise<DesktopRecentFile[]> {
      lastSavedToken = undefined;
      return bridge.clearRecentFiles();
    },
  };
}
