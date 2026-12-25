/**
 * Browser file save/open helpers using the File System Access API where
 * supported and allowed (top-level Chromium/Electron), with automatic
 * fallback to download / <input type="file"> inside iframes, Firefox, and Safari.
 */

import { getDesktopBridge } from './desktopAdapter.ts';

export interface SaveFileOptions {
  suggestedName: string;
  mimeType: string;
  description: string;
  extensions: string[];
}

export interface OpenFileOptions {
  description: string;
  extensions: string[];
  accept: string;
}

export interface PickedFileResult {
  name: string;
  size: number;
  bytes: Uint8Array;
}

interface FileSystemWritableLike {
  write(data: Uint8Array | Blob | string): Promise<void>;
  close(): Promise<void>;
}

interface FileSystemFileHandleLike {
  name: string;
  createWritable(): Promise<FileSystemWritableLike>;
  getFile(): Promise<File>;
}

interface PickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandleLike>;
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandleLike[]>;
}

export function triggerBlobDownload(bytes: Uint8Array | string, filename: string, mimeType: string): void {
  const blob =
    typeof bytes === 'string'
      ? new Blob([bytes], { type: mimeType })
      : new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
          type: mimeType,
        });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Save bytes using the native file picker when allowed, or fall back cleanly to
 * browser download. Returns `'saved'`, `'downloaded'`, or `'cancelled'`.
 */
export async function saveBytesWithFallback(
  bytes: Uint8Array,
  options: SaveFileOptions,
): Promise<'saved' | 'downloaded' | 'cancelled'> {
  const desktop = getDesktopBridge();
  if (desktop) {
    const result = await desktop.saveAsFile({
      filename: options.suggestedName,
      bytes,
      mimeType: options.mimeType,
      filters: [
        {
          name: options.description,
          extensions: options.extensions.map((ext) => ext.replace(/^\./, '')),
        },
      ],
    });
    if (result.cancelled) return 'cancelled';
    return result.saved ? 'saved' : 'cancelled';
  }

  const win = typeof window !== 'undefined' ? (window as PickerWindow) : null;
  if (win && typeof win.showSaveFilePicker === 'function') {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: options.suggestedName,
        types: [
          {
            description: options.description,
            accept: {
              [options.mimeType]: options.extensions.map((ext) =>
                ext.startsWith('.') ? ext : `.${ext}`,
              ),
            },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(bytes);
      await writable.close();
      return 'saved';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // SecurityError inside cross-origin iframe or unsupported mode -> fall back to download.
    }
  }

  triggerBlobDownload(bytes, options.suggestedName, options.mimeType);
  return 'downloaded';
}

/**
 * Open a file using showOpenFilePicker when allowed, or fall back to an
 * invisible <input type="file">. Returns `null` if cancelled.
 */
export async function openFileWithFallback(
  options: OpenFileOptions,
): Promise<PickedFileResult | null> {
  const desktop = getDesktopBridge();
  if (desktop) {
    const picked = await desktop.openFile({
      filters: [
        {
          name: options.description,
          extensions: options.extensions.map((ext) => ext.replace(/^\./, '')),
        },
      ],
    });
    if (!picked) return null;
    return {
      name: picked.name,
      size: picked.size,
      bytes: new Uint8Array(picked.data),
    };
  }

  const win = typeof window !== 'undefined' ? (window as PickerWindow) : null;
  if (win && typeof win.showOpenFilePicker === 'function') {
    try {
      const handles = await win.showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: options.description,
            accept: {
              'application/octet-stream': options.extensions.map((ext) =>
                ext.startsWith('.') ? ext : `.${ext}`,
              ),
            },
          },
        ],
      });
      const handle = handles[0];
      if (!handle) return null;
      const file = await handle.getFile();
      const buffer = await file.arrayBuffer();
      return { name: file.name, size: file.size, bytes: new Uint8Array(buffer) };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return null;
      }
      // Fall back to <input type="file">.
    }
  }

  return new Promise<PickedFileResult | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = options.accept;
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    let settled = false;

    const cleanup = () => {
      if (input.parentNode) {
        input.parentNode.removeChild(input);
      }
    };

    input.addEventListener('change', () => {
      if (settled) return;
      settled = true;
      const file = input.files?.[0];
      cleanup();
      if (!file) {
        resolve(null);
        return;
      }
      void file.arrayBuffer().then(
        (buf) => resolve({ name: file.name, size: file.size, bytes: new Uint8Array(buf) }),
        () => resolve(null),
      );
    });

    input.addEventListener('cancel', () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    });

    document.body.appendChild(input);
    input.click();
  });
}

export function sanitiseFilename(raw: string, fallback = 'export'): string {
  const cleaned = raw
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}
