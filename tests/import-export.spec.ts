import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  analyseDataset,
  analyseGroupedDataset,
} from '../src/engines/statistics/index.ts';
import {
  buildExportFileName,
  buildPrintableFrequencyTableHtml,
  exportDatasetToCsv,
  exportDatasetToXlsxBuffer,
  sanitiseCsvCell,
} from '../src/exporters/spreadsheetExporter.ts';
import {
  detectFileFormat,
  parseA1Range,
  parseWorkbookBuffer,
  sliceWorksheetRows,
  validateImportFile,
} from '../src/importers/spreadsheetParser.ts';
import { MAX_IMPORT_FILE_BYTES } from '../src/importers/types.ts';
import type { ProjectDataset } from '../src/types/index.ts';

function toArrayBuffer(data: Uint8Array | ArrayBuffer): ArrayBuffer {
  if (data instanceof ArrayBuffer) return data;
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy.buffer;
}

function makeDataset(overrides: Partial<ProjectDataset> = {}): ProjectDataset {
  return {
    id: 'ds-test',
    name: 'Test Dataset',
    mode: 'raw',
    columns: ['Value'],
    rows: [['-12.5'], ['-3'], ['0'], ['7.25'], ['14']],
    quartileMethod: 'linear-n-plus-1',
    roundingPlaces: 3,
    customPercentile: 90,
    updatedAt: '2026-12-24T12:00:00.000Z',
    ...overrides,
  };
}

describe('Day 8: Spreadsheet import validation & format detection', () => {
  it('detects supported formats case-insensitively and rejects unsupported extensions', () => {
    expect(detectFileFormat('scores.XLSX')).toBe('xlsx');
    expect(detectFileFormat('macro.xlsm')).toBe('xlsx');
    expect(detectFileFormat('legacy.xls')).toBe('xls');
    expect(detectFileFormat('data.csv')).toBe('csv');
    expect(detectFileFormat('data.tsv')).toBe('csv');
    expect(detectFileFormat('notes.pdf')).toBeNull();
    expect(detectFileFormat('image.png')).toBeNull();
  });

  it('refuses files over 10 MB, empty files, and unsupported file types', () => {
    const overLimit = validateImportFile('big.xlsx', MAX_IMPORT_FILE_BYTES + 1);
    expect(overLimit.ok).toBe(false);
    if (!overLimit.ok) {
      expect(overLimit.error).toContain('10 MB');
    }

    const exactLimit = validateImportFile('ok.xlsx', MAX_IMPORT_FILE_BYTES);
    expect(exactLimit.ok).toBe(true);

    const empty = validateImportFile('empty.csv', 0);
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.error.toLowerCase()).toContain('empty');
    }

    const badExt = validateImportFile('script.exe', 512);
    expect(badExt.ok).toBe(false);
  });
});

describe('Day 8: Two-sheet XLSX, legacy XLS, and CSV parsing', () => {
  it('parses a two-sheet XLSX workbook accurately, including slicing, header row, and blank removal', () => {
    const wb = XLSX.utils.book_new();
    const sheet1 = XLSX.utils.aoa_to_sheet([
      ['Score', 'Notes'],
      [-15, 'cold'],
      ['', ''],
      [0, 'freezing'],
      [22.5, 'warm'],
    ]);
    const sheet2 = XLSX.utils.aoa_to_sheet([
      ['Category', 'Frequency'],
      ['Bus', 12],
      ['Walk', 19],
      ['Cycle', 7],
    ]);
    XLSX.utils.book_append_sheet(wb, sheet1, 'Temperatures');
    XLSX.utils.book_append_sheet(wb, sheet2, 'Travel');

    const raw = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    const parsed = parseWorkbookBuffer(toArrayBuffer(raw), 'multi-sheet.xlsx');

    expect(parsed.format).toBe('xlsx');
    expect(parsed.sheets.map((s) => s.name)).toEqual(['Temperatures', 'Travel']);

    const tempSheet = parsed.sheets[0];
    const fullRange = parseA1Range('', tempSheet.rowCount, tempSheet.colCount)!;
    const sliced = sliceWorksheetRows(tempSheet, fullRange, true, true);
    expect(sliced.headers).toEqual(['Score', 'Notes']);
    expect(sliced.dataRows).toEqual([
      ['-15', 'cold'],
      ['0', 'freezing'],
      ['22.5', 'warm'],
    ]);

    const subRange = parseA1Range('A2:A5', tempSheet.rowCount, tempSheet.colCount)!;
    const slicedNoHeader = sliceWorksheetRows(tempSheet, subRange, false, true);
    expect(slicedNoHeader.headers).toEqual(['Column A']);
    expect(slicedNoHeader.dataRows).toEqual([['-15'], ['0'], ['22.5']]);

    const travelSheet = parsed.sheets[1];
    const travelRange = parseA1Range('A1:B4', travelSheet.rowCount, travelSheet.colCount)!;
    const travelSliced = sliceWorksheetRows(travelSheet, travelRange, true, true);
    expect(travelSliced.headers).toEqual(['Category', 'Frequency']);
    expect(travelSliced.dataRows).toEqual([
      ['Bus', '12'],
      ['Walk', '19'],
      ['Cycle', '7'],
    ]);
  });

  it('parses a legacy BIFF8 XLS workbook including negative numbers', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['x', 'y'],
      [-10, -2.5],
      [0, 3],
      [8, 11.75],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Legacy');

    const raw = XLSX.write(wb, { bookType: 'biff8', type: 'array' }) as ArrayBuffer;
    const parsed = parseWorkbookBuffer(toArrayBuffer(raw), 'old-report.xls');

    expect(parsed.format).toBe('xls');
    expect(parsed.sheets).toHaveLength(1);
    expect(parsed.sheets[0].name).toBe('Legacy');
    expect(parsed.sheets[0].rows).toEqual([
      ['x', 'y'],
      [-10, -2.5],
      [0, 3],
      [8, 11.75],
    ]);
  });

  it('parses UTF-8 CSV (with BOM), TSV, negative numbers, and unescapes guarded text cells', () => {
    const csv = '\uFEFFLabel,Value\r\n"\'=SUM(A1:A2)",-12.5\r\n"+cmd",0\r\n"@alert",42.25\r\n"-note",-3\r\n';
    const csvBuf = new TextEncoder().encode(csv);
    const parsedCsv = parseWorkbookBuffer(toArrayBuffer(csvBuf), 'sample.csv');

    expect(parsedCsv.format).toBe('csv');
    expect(parsedCsv.sheets[0].rows).toEqual([
      ['Label', 'Value'],
      ['=SUM(A1:A2)', -12.5],
      ['+cmd', 0],
      ['@alert', 42.25],
      ['-note', -3],
    ]);

    const tsv = 'Value\tFreq\n-4\t3\n5\t7\n';
    const tsvBuf = new TextEncoder().encode(tsv);
    const parsedTsv = parseWorkbookBuffer(toArrayBuffer(tsvBuf), 'table.tsv');
    expect(parsedTsv.sheets[0].rows).toEqual([
      ['Value', 'Freq'],
      [-4, 3],
      [5, 7],
    ]);
  });
});

describe('Day 8: CSV formula protection & round-trip export/import', () => {
  it('protects text cells starting with =, +, -, or @ while leaving numbers untouched', () => {
    // Text starting with dangerous formula prefixes gets a leading apostrophe
    expect(sanitiseCsvCell('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)");
    expect(sanitiseCsvCell('+1+2')).toBe("'+1+2");
    expect(sanitiseCsvCell('-bad')).toBe("'-bad");
    expect(sanitiseCsvCell('@mention')).toBe("'@mention");
    expect(sanitiseCsvCell('=1,2')).toBe('"\'=1,2"');

    // Numeric values and numeric strings (including negatives and scientific notation) stay untouched
    expect(sanitiseCsvCell(-5)).toBe('-5');
    expect(sanitiseCsvCell('-12.75')).toBe('-12.75');
    expect(sanitiseCsvCell('+42')).toBe('+42');
    expect(sanitiseCsvCell('0')).toBe('0');
    expect(sanitiseCsvCell('3.2e-4')).toBe('3.2e-4');
    expect(sanitiseCsvCell(null)).toBe('');
  });

  it('round-trips a dataset through CSV export and re-import with identical values (including negatives & guarded text)', () => {
    const dataset = makeDataset({
      name: 'Mixed Round Trip',
      mode: 'category-frequency',
      columns: ['Category', 'Frequency'],
      rows: [
        ['=FormulaLabel', '4'],
        ['+PlusLabel', '6'],
        ['-MinusLabel', '2'],
        ['@AtLabel', '3'],
        ['Normal', '5'],
      ],
    });

    const csvText = exportDatasetToCsv(dataset);
    // Verify exported CSV actually contains the leading apostrophe guards
    expect(csvText).toContain("'=FormulaLabel,4");
    expect(csvText).toContain("'+PlusLabel,6");
    expect(csvText).toContain("'-MinusLabel,2");
    expect(csvText).toContain("'@AtLabel,3");

    const reimported = parseWorkbookBuffer(
      toArrayBuffer(new TextEncoder().encode(csvText)),
      buildExportFileName(dataset.name, 'csv'),
    );
    expect(reimported.sheets[0].rows).toEqual([
      ['Category', 'Frequency'],
      ['=FormulaLabel', 4],
      ['+PlusLabel', 6],
      ['-MinusLabel', 2],
      ['@AtLabel', 3],
      ['Normal', 5],
    ]);

    // Raw dataset with negative numbers round-trips cleanly with exact numbers
    const negDataset = makeDataset();
    const negCsv = exportDatasetToCsv(negDataset);
    expect(negCsv).toContain('-12.5');
    expect(negCsv).not.toContain("'-12.5");
    const negBack = parseWorkbookBuffer(
      toArrayBuffer(new TextEncoder().encode(negCsv)),
      'negatives.csv',
    );
    expect(negBack.sheets[0].rows).toEqual([
      ['Value'],
      [-12.5],
      [-3],
      [0],
      [7.25],
      [14],
    ]);
  });

  it('round-trips a dataset through XLSX export and re-import preserving negative numbers', () => {
    const dataset = makeDataset({
      name: 'Paired / Lab: Test?',
      mode: 'paired',
      columns: ['x', 'y'],
      rows: [
        ['-12.5', '-4'],
        ['-3', '0'],
        ['0', '2.5'],
        ['7.25', '11'],
        ['14', '-1.25'],
      ],
    });

    const xlsxBytes = exportDatasetToXlsxBuffer(dataset);
    const reimported = parseWorkbookBuffer(
      toArrayBuffer(xlsxBytes),
      buildExportFileName(dataset.name, 'xlsx'),
    );
    expect(reimported.sheets[0].rows).toEqual([
      ['x', 'y'],
      [-12.5, -4],
      [-3, 0],
      [0, 2.5],
      [7.25, 11],
      [14, -1.25],
    ]);
  });
});

describe('Day 8: Bad cell detection & correction before import + printable frequency table', () => {
  it('flags an invalid cell in imported data and passes cleanly once corrected', () => {
    const rawRows = [['-5'], ['abc'], ['10']];
    const before = analyseDataset('raw', rawRows);
    expect(before.issues.length).toBeGreaterThan(0);
    expect(before.issues[0].row).toBe(1);

    const fixedRows = rawRows.map((r, i) => (i === 1 ? ['2.5'] : r));
    const after = analyseDataset('raw', fixedRows);
    expect(after.issues).toHaveLength(0);
    expect(after.numeric?.count).toBe(3);
    expect(after.numeric?.mean?.value).toBeCloseTo(2.5, 8);

    const groupedBad = analyseGroupedDataset(
      [
        ['1', '10', '4'],
        ['11', '20', '-2'],
      ],
      { intervalStyle: 'inclusive' },
    );
    expect(groupedBad.issues.some((i) => i.row === 1)).toBe(true);
    const groupedFixed = analyseGroupedDataset(
      [
        ['1', '10', '4'],
        ['11', '20', '6'],
      ],
      { intervalStyle: 'inclusive' },
    );
    expect(groupedFixed.issues).toHaveLength(0);
    expect(groupedFixed.totalFrequency).toBe(10);
  });

  it('builds escaped printable HTML frequency tables for all modes with zero external URLs', () => {
    const datasets: ProjectDataset[] = [
      makeDataset({ name: 'Scores <script>alert(1)</script>' }),
      makeDataset({
        name: 'Categories',
        mode: 'category-frequency',
        columns: ['Item', 'Frequency'],
        rows: [
          ['<b>Red</b>', '3'],
          ['Blue', '7'],
        ],
      }),
      makeDataset({
        name: 'Pairs',
        mode: 'paired',
        columns: ['x', 'y'],
        rows: [
          ['-2', '4'],
          ['3', '9'],
        ],
      }),
      makeDataset({
        name: 'Grouped Marks',
        mode: 'grouped',
        intervalStyle: 'inclusive',
        columns: ['Lower', 'Upper', 'Frequency'],
        rows: [
          ['1', '10', '5'],
          ['11', '20', '8'],
        ],
      }),
    ];

    for (const ds of datasets) {
      const html = buildPrintableFrequencyTableHtml(ds, 2);
      expect(html).toContain('<!doctype html>');
      expect(html).toContain('<table');
      expect(html).not.toContain('<script>alert(1)</script>');
      expect(html).not.toContain('<b>Red</b>');
      expect(html).not.toMatch(/https?:\/\//i);
    }

    const catHtml = buildPrintableFrequencyTableHtml(datasets[1], 2);
    expect(catHtml).toContain('&lt;b&gt;Red&lt;/b&gt;');
    expect(catHtml).toContain('70%');

    const groupedHtml = buildPrintableFrequencyTableHtml(datasets[3], 2);
    expect(groupedHtml).toContain('N = 13');
    expect(groupedHtml).toContain('estimates based on class boundaries');
  });
});
