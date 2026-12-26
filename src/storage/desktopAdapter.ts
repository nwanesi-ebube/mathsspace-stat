import type { FileFilter, SelectedFile, StorageAdapter } from './StorageAdapter.ts';
import { createIndexedDbAdapter } from './indexedDbAdapter.ts';

export interface DesktopOpenedFile {
  name: string;
  data: Uint8Array;
}

export interface DesktopBridge {
  saveFile: (suggestedName: string, data: Uint8Array) => Promise<string | null>;
  openFile: () => Promise<DesktopOpenedFile | null>;
  onBeforeClose: (handler: () => void | Promise<void>) => void;
}

declare global {
  interface Window {
    desktop?: DesktopBridge;
  }
}

export interface DesktopStorageAdapter extends StorageAdapter {
  readonly kind: 'desktop';
}

export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = window.desktop;
  if (
    !candidate ||
    typeof candidate.saveFile !== 'function' ||
    typeof candidate.openFile !== 'function' ||
    typeof candidate.onBeforeClose !== 'function'
  ) {
    return null;
  }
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
 * Electron's validated window.desktop IPC bridge for save/open dialogs.
 * Never accesses Node or filesystem APIs directly.
 */
export function createDesktopAdapter(
  bridgeOverride?: DesktopBridge,
  baseOverride?: StorageAdapter,
): DesktopStorageAdapter {
  const bridge = bridgeOverride ?? getDesktopBridge();
  if (!bridge) {
    throw new Error('Desktop IPC bridge is unavailable outside the Electron app.');
  }

  const base = baseOverride ?? createIndexedDbAdapter();

  return {
    ...base,
    kind: 'desktop',

    async pickFile(_filters?: FileFilter[]): Promise<SelectedFile | null> {
      const picked = await bridge.openFile();
      if (!picked) return null;
      const bytes = new Uint8Array(picked.data);
      return {
        name: picked.name,
        mimeType: 'application/octet-stream',
        size: bytes.byteLength,
        data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      };
    },

    async saveFile(filename: string, content: Uint8Array | string): Promise<boolean> {
      const savedName = await bridge.saveFile(filename, normaliseBytes(content));
      return savedName !== null;
    },
  };
}
