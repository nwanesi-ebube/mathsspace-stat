import { validateImportFile } from './spreadsheetParser.ts';
import type { ParsedWorkbook, WorkerParseRequest, WorkerParseResponse } from './types.ts';

let requestSeq = 1;

/**
 * Validates file size/extension and parses XLSX, XLS, or CSV inside a dedicated Web Worker
 * so large spreadsheets never block the main UI thread.
 */
export async function parseSpreadsheetFile(file: File): Promise<ParsedWorkbook> {
  const check = validateImportFile(file.name, file.size);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const buffer = await file.arrayBuffer();
  const id = requestSeq++;

  return new Promise<ParsedWorkbook>((resolve, reject) => {
    const worker = new Worker(new URL('./spreadsheet.worker.ts', import.meta.url), {
      type: 'module',
    });

    const cleanup = () => {
      worker.terminate();
    };

    worker.onmessage = (event: MessageEvent<WorkerParseResponse>) => {
      if (event.data.id !== id) return;
      cleanup();
      if (event.data.ok) {
        resolve(event.data.workbook);
      } else {
        reject(new Error(event.data.error));
      }
    };

    worker.onerror = (event) => {
      cleanup();
      reject(new Error(event.message || 'Failed to parse spreadsheet in worker.'));
    };

    const payload: WorkerParseRequest = {
      id,
      fileName: file.name,
      fileSize: file.size,
      buffer,
    };
    // Transfer the ArrayBuffer zero-copy to the worker.
    worker.postMessage(payload, [buffer]);
  });
}
