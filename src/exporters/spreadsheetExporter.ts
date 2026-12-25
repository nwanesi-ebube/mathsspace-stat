import * as XLSX from 'xlsx';
import {
  analyseDataset,
  analyseGroupedDataset,
  formatExactDisplay,
  formatStatNumber,
  isCellBlank,
} from '../engines/statistics/index.ts';
import type { ProjectDataset } from '../types/index.ts';

const NUMERIC_LITERAL_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/**
 * Escapes an RFC 4180 CSV field if it contains delimiters, quotes, or newlines.
 */
function quoteCsvField(text: string): string {
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Protects TEXT cells beginning with =, +, -, @ (or tab/CR) from executing as
 * spreadsheet formulas when opened in Excel / Calc / Sheets.
 * Leaves numeric values (including negative numbers) completely unchanged.
 */
export function sanitiseCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }

  const raw = String(value);
  if (raw.length === 0) return '';

  const trimmed = raw.trim();
  // Plain numeric strings (e.g. "-5", "-12.75", "3.2e4") stay unchanged so negative numbers round-trip cleanly.
  if (NUMERIC_LITERAL_RE.test(trimmed)) {
    return quoteCsvField(trimmed);
  }

  // Formula-injection guard for TEXT cells starting with =, +, -, @, \t, or \r.
  if (/^[=+\-@\t\r]/.test(raw) || /^[=+\-@]/.test(trimmed)) {
    return quoteCsvField(`'${raw}`);
  }

  return quoteCsvField(raw);
}

/**
 * Converts a ProjectDataset into an RFC 4180 UTF-8 CSV string.
 */
export function exportDatasetToCsv(dataset: ProjectDataset): string {
  const lines: string[] = [];
  lines.push(dataset.columns.map((c) => sanitiseCsvCell(c)).join(','));

  for (const row of dataset.rows) {
    // Skip entirely empty placeholder rows at export time.
    if (row.every((c) => isCellBlank(c ?? ''))) continue;
    const cells = dataset.columns.map((_, colIdx) => sanitiseCsvCell(row[colIdx]));
    lines.push(cells.join(','));
  }
  return lines.join('\r\n');
}

function toWorksheetCellValue(raw: string | number | null | undefined): string | number {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : '';
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) return '';
  if (NUMERIC_LITERAL_RE.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) return num;
  }
  return raw;
}

/**
 * Exports a ProjectDataset to an XLSX binary buffer using SheetJS 0.20.3.
 * Preserves numeric types (including negative numbers) faithfully.
 */
export function exportDatasetToXlsxBuffer(dataset: ProjectDataset): Uint8Array {
  const sheetRows: (string | number)[][] = [];
  sheetRows.push([...dataset.columns]);

  for (const row of dataset.rows) {
    if (row.every((c) => isCellBlank(c ?? ''))) continue;
    sheetRows.push(dataset.columns.map((_, colIdx) => toWorksheetCellValue(row[colIdx])));
  }

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  // Set clean column widths based on content length.
  ws['!cols'] = dataset.columns.map((col, colIdx) => {
    let maxLen = col.length;
    for (let r = 1; r < sheetRows.length; r += 1) {
      const len = String(sheetRows[r]?.[colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(40, Math.max(10, maxLen + 3)) };
  });

  const wb = XLSX.utils.book_new();
  const safeSheetName = dataset.name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Data';
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Uint8Array(out);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitiseFileStem(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || 'dataset';
}

export function buildExportFileName(datasetName: string, ext: 'csv' | 'xlsx'): string {
  return `${sanitiseFileStem(datasetName)}.${ext}`;
}

/**
 * Generates a self-contained, escaped printable HTML document for the dataset's frequency table.
 * Contains zero external fonts, scripts, or CDN links.
 */
export function buildPrintableFrequencyTableHtml(
  dataset: ProjectDataset,
  roundingPlaces = dataset.roundingPlaces ?? 3,
): string {
  const title = escapeHtml(dataset.name);
  const generated = escapeHtml(new Date().toLocaleDateString('en-GB'));
  let subtitle = '';
  let tableHtml = '';

  if (dataset.mode === 'grouped') {
    const g = analyseGroupedDataset(dataset.rows, {
      intervalStyle: dataset.intervalStyle ?? 'inclusive',
      assumedMean: dataset.assumedMean ?? null,
      customPercentile: dataset.customPercentile ?? 90,
      roundingPlaces,
    });
    subtitle = `Grouped frequency table (${g.intervalStyle === 'inclusive' ? 'inclusive intervals' : 'continuous intervals'}) — estimates based on class boundaries`;
    const fmtOpt = (v: number | null) =>
      v === null ? '—' : escapeHtml(formatStatNumber(v, roundingPlaces));
    const bodyRows = g.classes
      .map(
        (c) => `<tr>
          <td>${escapeHtml(c.label)}</td>
          <td class="num">${fmtOpt(c.lowerBoundary)}</td>
          <td class="num">${fmtOpt(c.upperBoundary)}</td>
          <td class="num">${fmtOpt(c.width)}</td>
          <td class="num">${fmtOpt(c.classMark)}</td>
          <td class="num">${c.frequency}</td>
          <td class="num">${c.cfLessThan}</td>
          <td class="num">${c.cfGreaterThan}</td>
          <td class="num">${fmtOpt(c.fx)}</td>
          <td class="num">${fmtOpt(c.frequencyDensity)}</td>
        </tr>`,
      )
      .join('');
    tableHtml = `<table>
      <thead>
        <tr>
          <th>Class interval</th>
          <th class="num">Lower bnd.</th>
          <th class="num">Upper bnd.</th>
          <th class="num">Width (h)</th>
          <th class="num">Mark (x)</th>
          <th class="num">Freq (f)</th>
          <th class="num">CF (&lt;)</th>
          <th class="num">CF (&gt;)</th>
          <th class="num">f × x</th>
          <th class="num">Density</th>
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
      <tfoot>
        <tr>
          <th colspan="5">Totals</th>
          <th class="num">N = ${g.totalFrequency}</th>
          <th colspan="2" class="num">—</th>
          <th class="num">${fmtOpt(g.sumFx)}</th>
          <th class="num">—</th>
        </tr>
      </tfoot>
    </table>`;
  } else if (dataset.mode === 'category-frequency') {
    const res = analyseDataset(dataset.mode, dataset.rows, { roundingPlaces });
    const cat = res.category!;
    subtitle = 'Category frequency table';
    const bodyRows = cat.entries
      .map(
        (e) => `<tr>
          <td>${escapeHtml(e.category)}</td>
          <td class="num">${e.frequency}</td>
          <td class="num">${escapeHtml(formatStatNumber(e.relativeFrequency, roundingPlaces))}</td>
          <td class="num">${escapeHtml(formatStatNumber(e.percentage, roundingPlaces))}%</td>
        </tr>`,
      )
      .join('');
    tableHtml = `<table>
      <thead>
        <tr>
          <th>Category</th>
          <th class="num">Frequency</th>
          <th class="num">Relative</th>
          <th class="num">Share (%)</th>
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
      <tfoot>
        <tr>
          <th>Total</th>
          <th class="num">${cat.total}</th>
          <th class="num">1</th>
          <th class="num">100%</th>
        </tr>
      </tfoot>
    </table>`;
  } else if (dataset.mode === 'paired') {
    const res = analyseDataset(dataset.mode, dataset.rows, { roundingPlaces });
    const p = res.paired!;
    subtitle = 'Paired observations table (x, y)';
    const bodyRows = p.pairs
      .map(
        (pair, i) => `<tr>
          <td class="num">${i + 1}</td>
          <td class="num">${escapeHtml(formatExactDisplay(pair.x))}</td>
          <td class="num">${escapeHtml(formatExactDisplay(pair.y))}</td>
        </tr>`,
      )
      .join('');
    tableHtml = `<table>
      <thead>
        <tr>
          <th class="num">#</th>
          <th class="num">${escapeHtml(dataset.columns[0] ?? 'x')}</th>
          <th class="num">${escapeHtml(dataset.columns[1] ?? 'y')}</th>
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
    </table>`;
  } else {
    const res = analyseDataset(dataset.mode, dataset.rows, { roundingPlaces });
    const num = res.numeric!;
    subtitle = 'Frequency table';
    let cf = 0;
    const bodyRows = num.frequencies
      .map((e) => {
        cf += e.frequency;
        return `<tr>
          <td class="num">${escapeHtml(formatExactDisplay(e.value))}</td>
          <td class="num">${e.frequency}</td>
          <td class="num">${cf}</td>
          <td class="num">${escapeHtml(formatExactDisplay(e.value * e.frequency))}</td>
        </tr>`;
      })
      .join('');
    tableHtml = `<table>
      <thead>
        <tr>
          <th class="num">Value (x)</th>
          <th class="num">Frequency (f)</th>
          <th class="num">Cumulative (cf)</th>
          <th class="num">f × x</th>
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
      <tfoot>
        <tr>
          <th>Totals</th>
          <th class="num">N = ${num.count}</th>
          <th class="num">—</th>
          <th class="num">${escapeHtml(formatStatNumber(num.total, roundingPlaces))}</th>
        </tr>
      </tfoot>
    </table>`;
  }

  return `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8" />
  <title>${title} — Frequency Table</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #1b2430; margin: 24px; line-height: 1.4; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    p.meta { font-size: 12px; color: #4a5868; margin: 0 0 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
    th, td { border: 1px solid #9eb0c0; padding: 6px 10px; text-align: left; }
    thead th, tfoot th { background: #eff3f6; font-weight: 700; }
    .num { text-align: right; }
    @media print { body { margin: 12mm; } }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p class="meta">${escapeHtml(subtitle)} &middot; Printed ${generated}</p>
  ${tableHtml}
</body>
</html>`;
}

/**
 * Triggers a clean browser file download without opening a popup window.
 */
export function triggerFileDownload(
  content: BlobPart,
  fileName: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Prints the frequency table using a hidden iframe (avoids window.open popup blockers).
 */
export function printFrequencyTable(
  dataset: ProjectDataset,
  roundingPlaces = dataset.roundingPlaces ?? 3,
): void {
  const html = buildPrintableFrequencyTableHtml(dataset, roundingPlaces);
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.srcdoc = html;
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        iframe.remove();
      }, 1000);
    }
  };
  document.body.appendChild(iframe);
}
