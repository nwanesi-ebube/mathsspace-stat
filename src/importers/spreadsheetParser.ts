import * as XLSX from 'xlsx';
import {
  MAX_IMPORT_FILE_BYTES,
  type CellRange0Based,
  type ParsedWorkbook,
  type ParsedWorksheet,
  type SpreadsheetFileFormat,
} from './types.ts';

export function detectFileFormat(fileName: string): SpreadsheetFileFormat | null {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) return 'xlsx';
  if (lower.endsWith('.xls')) return 'xls';
  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) return 'csv';
  return null;
}

export function validateImportFile(
  fileName: string,
  fileSize: number,
): { ok: true; format: SpreadsheetFileFormat } | { ok: false; error: string } {
  const format = detectFileFormat(fileName);
  if (!format) {
    return {
      ok: false,
      error: 'Unsupported file type. Choose an XLSX, XLS, or CSV file.',
    };
  }
  if (fileSize > MAX_IMPORT_FILE_BYTES) {
    const mb = (fileSize / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      error: `This file is ${mb} MB, which exceeds the 10 MB import limit. Split the spreadsheet or remove unused sheets and try again.`,
    };
  }
  if (fileSize === 0) {
    return {
      ok: false,
      error: 'This file is empty. Choose a spreadsheet containing data.',
    };
  }
  return { ok: true, format };
}

function normaliseCell(value: unknown): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : '';
  }
  if (typeof value === 'boolean') {
    return value ? 'TRUE' : 'FALSE';
  }
  return String(value);
}

/**
 * Parses an XLSX, XLS, or CSV ArrayBuffer using SheetJS 0.20.3.
 * Pure function safe to run in Web Workers and Node tests alike.
 */
export function parseWorkbookBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  fileSize = buffer.byteLength,
): ParsedWorkbook {
  const check = validateImportFile(fileName, fileSize);
  if (!check.ok) {
    throw new Error(check.error);
  }

  let workbook: XLSX.WorkBook;
  if (check.format === 'csv') {
    const text = new TextDecoder('utf-8').decode(new Uint8Array(buffer));
    // Remove optional UTF-8 BOM
    const cleanText = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    // Detect TSV vs CSV delimiter gently; SheetJS handles comma & tab cleanly.
    const firstLine = cleanText.split(/\r?\n/, 1)[0] ?? '';
    const useTab = fileName.toLowerCase().endsWith('.tsv') || (!firstLine.includes(',') && firstLine.includes('\t'));
    workbook = XLSX.read(cleanText, {
      type: 'string',
      raw: false,
      FS: useTab ? '\t' : ',',
    });
  } else {
    workbook = XLSX.read(new Uint8Array(buffer), {
      type: 'array',
      cellDates: false,
    });
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('No worksheets were found inside this file.');
  }

  const sheets: ParsedWorksheet[] = workbook.SheetNames.map((name) => {
    const ws = workbook.Sheets[name];
    if (!ws) {
      return { name, rows: [], rowCount: 0, colCount: 0 };
    }
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      defval: '',
      blankrows: true,
    });

    let maxCols = 0;
    const rows: (string | number)[][] = matrix.map((rawRow) => {
      const arr = Array.isArray(rawRow) ? rawRow : [];
      if (arr.length > maxCols) maxCols = arr.length;
      return arr.map((cell) => {
        const norm = normaliseCell(cell);
        if (check.format === 'csv' && typeof norm === 'string') {
          const trimmed = norm.trim();
          // Preserve plain numbers (including negative numbers) faithfully as numbers.
          if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(trimmed)) {
            const n = Number(trimmed);
            if (Number.isFinite(n)) return n;
          }
          // Unescape formula-injection leading apostrophe ONLY when it guarded = + - @ text cells.
          if (trimmed.length >= 2 && trimmed[0] === "'" && /^[=+\-@\t\r]/.test(trimmed[1])) {
            return trimmed.slice(1);
          }
        }
        return norm;
      });
    });

    // Pad rows to uniform column count so range slicing & dropdowns stay predictable.
    const padded = rows.map((r) => {
      if (r.length >= maxCols) return r;
      return [...r, ...Array.from({ length: maxCols - r.length }, () => '')];
    });

    return {
      name,
      rows: padded,
      rowCount: padded.length,
      colCount: maxCols,
    };
  });

  return {
    fileName,
    fileSize,
    format: check.format,
    sheets,
  };
}

export function columnIndexToLetter(index: number): string {
  let n = index + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result || 'A';
}

export function formatA1Range(range: CellRange0Based): string {
  return `${columnIndexToLetter(range.startCol)}${range.startRow + 1}:${columnIndexToLetter(range.endCol)}${range.endRow + 1}`;
}

export function parseA1Range(
  raw: string,
  maxRows: number,
  maxCols: number,
): CellRange0Based | null {
  if (maxRows <= 0 || maxCols <= 0) return null;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) {
    return {
      startRow: 0,
      endRow: maxRows - 1,
      startCol: 0,
      endCol: maxCols - 1,
    };
  }
  try {
    const decoded = XLSX.utils.decode_range(trimmed);
    if (
      !Number.isFinite(decoded.s.r) ||
      !Number.isFinite(decoded.s.c) ||
      !Number.isFinite(decoded.e.r) ||
      !Number.isFinite(decoded.e.c)
    ) {
      return null;
    }
    const startRow = Math.max(0, Math.min(maxRows - 1, Math.min(decoded.s.r, decoded.e.r)));
    const endRow = Math.max(startRow, Math.min(maxRows - 1, Math.max(decoded.s.r, decoded.e.r)));
    const startCol = Math.max(0, Math.min(maxCols - 1, Math.min(decoded.s.c, decoded.e.c)));
    const endCol = Math.max(startCol, Math.min(maxCols - 1, Math.max(decoded.s.c, decoded.e.c)));
    return { startRow, endRow, startCol, endCol };
  } catch {
    return null;
  }
}

export function sliceWorksheetRows(
  sheet: ParsedWorksheet,
  range: CellRange0Based,
  hasHeaderRow: boolean,
  removeBlankRows: boolean,
): { headers: string[]; dataRows: string[][] } {
  const sliced: string[][] = [];
  for (let r = range.startRow; r <= range.endRow; r += 1) {
    const src = sheet.rows[r] ?? [];
    const out: string[] = [];
    for (let c = range.startCol; c <= range.endCol; c += 1) {
      const cell = src[c];
      out.push(cell === null || cell === undefined ? '' : String(cell));
    }
    sliced.push(out);
  }

  const colCount = Math.max(0, range.endCol - range.startCol + 1);
  if (sliced.length === 0 || colCount === 0) {
    return { headers: [], dataRows: [] };
  }

  let headers: string[];
  let body: string[][];
  if (hasHeaderRow) {
    headers = sliced[0].map((h, i) =>
      h.trim().length > 0 ? h.trim() : `Column ${columnIndexToLetter(range.startCol + i)}`,
    );
    body = sliced.slice(1);
  } else {
    headers = Array.from(
      { length: colCount },
      (_, i) => `Column ${columnIndexToLetter(range.startCol + i)}`,
    );
    body = sliced;
  }

  const dataRows = removeBlankRows
    ? body.filter((row) => row.some((cell) => cell.trim().length > 0))
    : body;

  return { headers, dataRows };
}
