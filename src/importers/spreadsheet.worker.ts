import { parseWorkbookBuffer } from './spreadsheetParser.ts';
import type { WorkerParseRequest, WorkerParseResponse } from './types.ts';

self.onmessage = (event: MessageEvent<WorkerParseRequest>) => {
  const { id, fileName, fileSize, buffer } = event.data;
  try {
    const workbook = parseWorkbookBuffer(buffer, fileName, fileSize);
    const response: WorkerParseResponse = { id, ok: true, workbook };
    self.postMessage(response);
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Unable to read this spreadsheet file.';
    const response: WorkerParseResponse = { id, ok: false, error: message };
    self.postMessage(response);
  }
};
