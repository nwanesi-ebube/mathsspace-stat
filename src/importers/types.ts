import type { DatasetMode } from '../types/index.ts';

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export type SpreadsheetFileFormat = 'xlsx' | 'xls' | 'csv';

export interface ParsedWorksheet {
  name: string;
  rows: (string | number)[][];
  rowCount: number;
  colCount: number;
}

export interface ParsedWorkbook {
  fileName: string;
  fileSize: number;
  format: SpreadsheetFileFormat;
  sheets: ParsedWorksheet[];
}

export interface CellRange0Based {
  startRow: number;
  endRow: number;
  startCol: number;
  endCol: number;
}

export interface WorkerParseRequest {
  id: number;
  fileName: string;
  fileSize: number;
  buffer: ArrayBuffer;
}

export type WorkerParseResponse =
  | { id: number; ok: true; workbook: ParsedWorkbook }
  | { id: number; ok: false; error: string };

export function getModeColumnLabels(mode: DatasetMode): string[] {
  switch (mode) {
    case 'raw':
      return ['Value'];
    case 'value-frequency':
      return ['Value', 'Frequency'];
    case 'category-frequency':
      return ['Category', 'Frequency'];
    case 'paired':
      return ['x', 'y'];
    case 'grouped':
      return ['Lower limit', 'Upper limit', 'Frequency'];
  }
}
