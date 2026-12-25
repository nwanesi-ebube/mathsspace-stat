import type { DatasetMode } from '../../types/index.ts';
import type { CellValue } from './types.ts';

/**
 * Formats a calculated floating-point number strictly for display.
 * Never alters stored calculation values.
 * Removes insignificant trailing zeroes (e.g. 14.000 -> "14", 10.500 -> "10.5")
 * and avoids "-0".
 */
export function formatStatNumber(value: number, decimalPlaces = 3): string {
  if (!Number.isFinite(value)) {
    return 'Undefined';
  }
  const places = Math.max(0, Math.min(10, Math.round(decimalPlaces)));
  const factor = 10 ** places;
  const rounded = Math.round((value + Number.EPSILON * Math.sign(value || 1)) * factor) / factor;
  const safe = Object.is(rounded, -0) || Math.abs(rounded) === 0 ? 0 : rounded;
  if (places === 0) {
    return String(Math.round(safe));
  }
  const fixed = safe.toFixed(places);
  return fixed.replace(/\.?0+$/, '');
}

/**
 * Formats a number with full-ish display precision for formula substitution steps
 * while avoiding floating-point noise like 14.000000000000002.
 */
export function formatExactDisplay(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (Math.abs(value) === 0) return '0';
  const cleaned = Number(value.toPrecision(12));
  return Object.is(cleaned, -0) ? '0' : String(cleaned);
}

/**
 * Formats a numeric linear equation cleanly, e.g. y = 0.6x + 2.2 or y = -2x - 1.5
 */
export function formatLinearEquation(slope: number, intercept: number, decimalPlaces = 3): string {
  const mStr = formatStatNumber(slope, decimalPlaces);
  const cRounded = Number(formatStatNumber(intercept, decimalPlaces));
  if (cRounded === 0) {
    return `y = ${mStr}x`;
  }
  const sign = cRounded > 0 ? '+' : '-';
  const absCStr = formatStatNumber(Math.abs(intercept), decimalPlaces);
  return `y = ${mStr}x ${sign} ${absCStr}`;
}

export function isCellBlank(raw: CellValue): boolean {
  if (raw === null || raw === undefined) return true;
  if (typeof raw === 'string') return raw.trim().length === 0;
  return false;
}

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; kind: 'empty' | 'not-a-number' | 'negative-frequency' | 'fractional-frequency'; message: string };

/**
 * Strict observation parser.
 * Allows negative numbers, decimals, and scientific notation.
 * Rejects empty values, plain text, commas-as-garbage, Infinity, and NaN.
 */
export function parseNumberStrict(raw: CellValue): ParseResult<number> {
  if (isCellBlank(raw) || raw === null || raw === undefined) {
    return { ok: false, kind: 'empty', message: 'Empty cell — enter a number.' };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return { ok: false, kind: 'not-a-number', message: 'Value must be a finite number.' };
    }
    return { ok: true, value: raw };
  }
  const trimmed = raw.trim();
  // Support standard decimal, negative, positive, and scientific notation.
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(trimmed)) {
    return {
      ok: false,
      kind: 'not-a-number',
      message: `Enter a valid number (found "${trimmed.slice(0, 24)}").`,
    };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return {
      ok: false,
      kind: 'not-a-number',
      message: `Number is out of range ("${trimmed.slice(0, 24)}").`,
    };
  }
  return { ok: true, value: num };
}

/**
 * Strict frequency parser.
 * Rejects empty cells, text, negative frequencies, and fractional frequencies.
 * Zero (0) is allowed as a valid non-negative integer count.
 */
export function parseNonNegativeIntegerStrict(raw: CellValue): ParseResult<number> {
  const numRes = parseNumberStrict(raw);
  if (!numRes.ok) {
    if (numRes.kind === 'empty') {
      return { ok: false, kind: 'empty', message: 'Empty frequency — enter a whole number (0 or more).' };
    }
    return {
      ok: false,
      kind: 'not-a-number',
      message: numRes.message.replace('number', 'whole-number frequency'),
    };
  }
  if (numRes.value < 0) {
    return {
      ok: false,
      kind: 'negative-frequency',
      message: `Frequency cannot be negative (found ${formatExactDisplay(numRes.value)}).`,
    };
  }
  if (!Number.isInteger(numRes.value)) {
    return {
      ok: false,
      kind: 'fractional-frequency',
      message: `Frequency must be a whole number (found ${formatExactDisplay(numRes.value)}).`,
    };
  }
  return { ok: true, value: numRes.value };
}

/**
 * Parses pasted spreadsheet text (TSV from Excel/Sheets, CSV, semicolon-separated,
 * or comma/space-separated single lists for raw mode) into table rows.
 */
export function parseSpreadsheetText(text: string, mode: DatasetMode): string[][] {
  const normalised = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalised) return [];

  const rawLines = normalised
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (mode === 'raw') {
    // Allow pasting a single row like "11, 14, 9, 17" OR a column from Excel OR mixed delimiters.
    const values: string[] = [];
    for (const line of rawLines) {
      if (line.includes('\t')) {
        for (const part of line.split('\t')) {
          const t = part.trim();
          if (t) values.push(t);
        }
      } else if (line.includes(',')) {
        for (const part of line.split(',')) {
          const t = part.trim();
          if (t) values.push(t);
        }
      } else if (line.includes(';')) {
        for (const part of line.split(';')) {
          const t = part.trim();
          if (t) values.push(t);
        }
      } else if (/\s+/.test(line)) {
        for (const part of line.split(/\s+/)) {
          const t = part.trim();
          if (t) values.push(t);
        }
      } else {
        values.push(line);
      }
    }
    return values.map((v) => [v]);
  }

  // Grouped mode: supports 3 columns (lower, upper, freq) or 2 columns ("1-10", freq).
  if (mode === 'grouped') {
    const rows: string[][] = [];
    for (const line of rawLines) {
      let parts: string[];
      if (line.includes('\t')) {
        parts = line.split('\t');
      } else if (line.includes(',')) {
        parts = line.split(',');
      } else if (line.includes(';')) {
        parts = line.split(';');
      } else {
        parts = line.split(/\s+/);
      }
      const cleaned = parts.map((p) => p.trim());
      if (cleaned.length >= 3) {
        rows.push([cleaned[0] ?? '', cleaned[1] ?? '', cleaned[2] ?? '']);
      } else if (cleaned.length === 2) {
        // Check if first column is an interval like "1-10" or "10–20" or "<10" or "50+"
        const interval = cleaned[0].replace(/[–—−]/g, '-');
        const rangeMatch = interval.match(/^([+-]?\d*\.?\d+)\s*-\s*([+-]?\d*\.?\d+)$/);
        if (rangeMatch) {
          rows.push([rangeMatch[1], rangeMatch[2], cleaned[1]]);
        } else if (/^(?:<=?|below|under)\s*[+-]?\d*\.?\d+$/i.test(interval)) {
          rows.push([cleaned[0], '', cleaned[1]]);
        } else if (/^(?:>=?|above|over)?\s*[+-]?\d*\.?\d+\+?$/i.test(interval)) {
          rows.push([cleaned[0], '', cleaned[1]]);
        } else {
          rows.push([cleaned[0], cleaned[1], '']);
        }
      } else {
        rows.push([cleaned[0] ?? '', '', '']);
      }
    }
    return rows;
  }

  // Two-column modes: value-frequency, category-frequency, paired.
  const rows: string[][] = [];
  for (const line of rawLines) {
    let parts: string[];
    if (line.includes('\t')) {
      parts = line.split('\t');
    } else if (line.includes(',')) {
      parts = line.split(',');
    } else if (line.includes(';')) {
      parts = line.split(';');
    } else {
      parts = line.split(/\s+/);
    }
    const cleaned = parts.map((p) => p.trim());
    rows.push([cleaned[0] ?? '', cleaned[1] ?? '']);
  }
  return rows;
}
