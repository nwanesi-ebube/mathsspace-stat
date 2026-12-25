import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

let configured = false;
const loadingTasks = new WeakMap<pdfjsLib.PDFDocumentProxy, pdfjsLib.PDFDocumentLoadingTask>();

/**
 * Configures pdfjs-dist to run strictly offline with its bundled local worker,
 * bundled cmaps, and bundled standard fonts. Zero CDN requests are ever made.
 */
export function ensurePdfJsConfigured(): typeof pdfjsLib {
  if (!configured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    configured = true;
  }
  return pdfjsLib;
}

export async function openPdfDocument(
  data: ArrayBuffer,
  password?: string,
): Promise<pdfjsLib.PDFDocumentProxy> {
  const lib = ensurePdfJsConfigured();
  // Always hand pdf.js a fresh copy so it never detaches the ArrayBuffer kept in IndexedDB/state.
  const copy = new Uint8Array(data.slice(0));
  const task = lib.getDocument({
    data: copy,
    password,
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    useSystemFonts: true,
  });
  const doc = await task.promise;
  loadingTasks.set(doc, task);
  return doc;
}

export async function destroyPdfDocument(doc: pdfjsLib.PDFDocumentProxy | null): Promise<void> {
  if (!doc) return;
  try {
    await doc.cleanup();
  } catch {
    // ignore cleanup error if already destroyed
  }
  const task = loadingTasks.get(doc);
  if (task) {
    loadingTasks.delete(doc);
    try {
      await task.destroy();
    } catch {
      // ignore destroy error
    }
  }
}

export type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
