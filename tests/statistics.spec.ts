import { describe, expect, it } from 'vitest';
import {
  QUARTILE_METHOD_LABELS,
  analyseDataset,
  formatLinearEquation,
  formatStatNumber,
  parseSpreadsheetText,
  sortDatasetRows,
} from '../src/engines/statistics/index.ts';

describe('Day 6 DONE WHEN — Ungrouped statistics', () => {
  const sample = [11, 14, 9, 17, 14, 22, 12, 14, 19, 8];
  const rows = sample.map((v) => [String(v)]);

  it('computes exact values for 11,14,9,17,14,22,12,14,19,8 with default p(n+1) method', () => {
    const res = analyseDataset('raw', rows, {
      quartileMethod: 'linear-n-plus-1',
      customPercentile: 90,
      roundingPlaces: 3,
    });

    expect(res.issues).toEqual([]);
    const n = res.numeric!;
    expect(n.count).toBe(10);
    expect(n.total).toBe(140);
    expect(n.mean.value).toBe(14);
    expect(n.median.value).toBe(14);
    expect(n.mode.value).toEqual([14]);
    expect(n.range.value).toBe(14);
    expect(n.q1.value).toBeCloseTo(10.5, 10);
    expect(n.q2.value).toBe(14);
    expect(n.q3.value).toBeCloseTo(17.5, 10);
    expect(n.iqr.value).toBeCloseTo(7, 10);

    const d3 = n.deciles.find((d) => d.label === 'D3')!;
    expect(d3.stat.value).toBeCloseTo(11.3, 10);
    expect(n.customPercentile.value).toBeCloseTo(21.7, 10);

    // Every result includes formula, substituted values, and steps
    for (const stat of [
      n.mean,
      n.median,
      n.mode,
      n.range,
      n.q1,
      n.q2,
      n.q3,
      n.iqr,
      n.customPercentile,
      ...n.deciles.map((d) => d.stat),
    ]) {
      expect(stat.formula.length).toBeGreaterThan(0);
      expect(stat.substituted.length).toBeGreaterThan(0);
      expect(stat.steps.length).toBeGreaterThan(0);
    }

    expect(n.quartileMethodLabel).toBe(QUARTILE_METHOD_LABELS['linear-n-plus-1']);
    expect(n.percentileMethodNote).toBeUndefined();
  });

  it('computes exact least-squares line and Pearson r for (1,2) (2,4) (3,5) (4,4) (5,5)', () => {
    const pairs = [
      ['1', '2'],
      ['2', '4'],
      ['3', '5'],
      ['4', '4'],
      ['5', '5'],
    ];
    const res = analyseDataset('paired', pairs, { roundingPlaces: 3 });
    expect(res.issues).toEqual([]);
    const p = res.paired!;
    expect(p.count).toBe(5);
    expect(p.slope.value as number).toBeCloseTo(0.6, 10);
    expect(p.intercept.value as number).toBeCloseTo(2.2, 10);
    expect(formatLinearEquation(p.slope.value as number, p.intercept.value as number, 3)).toBe(
      'y = 0.6x + 2.2',
    );
    expect(formatStatNumber(p.pearsonR.value as number, 3)).toBe('0.775');
    expect(p.pearsonR.value as number).toBeCloseTo(0.7745966692414834, 10);
    expect(p.equation.value).toBe('y = 0.6x + 2.2');
    expect(p.slope.steps.length).toBeGreaterThan(0);
    expect(p.intercept.steps.length).toBeGreaterThan(0);
    expect(p.pearsonR.steps.length).toBeGreaterThan(0);
  });

  it('shows clear messages for empty, text, negative-frequency, and fractional-frequency entries', () => {
    const res = analyseDataset('value-frequency', [
      ['10', ''],
      ['abc', '2'],
      ['12', '-3'],
      ['14', '1.5'],
      ['-5', '2'], // valid negative observation!
    ]);

    expect(res.validRowCount).toBe(1);
    expect(res.invalidRowCount).toBe(4);
    expect(res.numeric!.count).toBe(2);
    expect(res.numeric!.mean.value).toBe(-5);

    expect(res.issueMap.get('0:1')?.kind).toBe('empty');
    expect(res.issueMap.get('0:1')?.message.toLowerCase()).toContain('empty');

    expect(res.issueMap.get('1:0')?.kind).toBe('not-a-number');
    expect(res.issueMap.get('1:0')?.message.toLowerCase()).toContain('valid number');

    expect(res.issueMap.get('2:1')?.kind).toBe('negative-frequency');
    expect(res.issueMap.get('2:1')?.message.toLowerCase()).toContain('negative');

    expect(res.issueMap.get('3:1')?.kind).toBe('fractional-frequency');
    expect(res.issueMap.get('3:1')?.message.toLowerCase()).toContain('whole number');
  });
});

describe('Quartile methods & boundary clamping', () => {
  const sample = [11, 14, 9, 17, 14, 22, 12, 14, 19, 8].map((v) => [String(v)]);

  it('supports median of halves and notes fallback to p(n+1) for percentiles/deciles', () => {
    const res = analyseDataset('raw', sample, {
      quartileMethod: 'median-of-halves',
      customPercentile: 90,
    });
    const n = res.numeric!;
    // Sorted: [8, 9, 11, 12, 14, | 14, 14, 17, 19, 22]
    expect(n.q1.value).toBe(11);
    expect(n.q2.value).toBe(14);
    expect(n.q3.value).toBe(17);
    expect(n.iqr.value).toBe(6);
    expect(n.quartileMethodLabel).toBe('Median of halves');
    expect(n.percentileMethodNote).toContain('p(n + 1) linear interpolation');
    expect(n.customPercentile.methodNote).toContain('default');
    expect(n.deciles[2].stat.value).toBeCloseTo(11.3, 10);
    expect(n.customPercentile.value).toBeCloseTo(21.7, 10);
  });

  it('handles odd n in median of halves by excluding the middle value', () => {
    const res = analyseDataset(
      'raw',
      [1, 3, 5, 7, 9, 11, 13].map((v) => [String(v)]),
      { quartileMethod: 'median-of-halves' },
    );
    const n = res.numeric!;
    expect(n.q1.value).toBe(3);
    expect(n.q2.value).toBe(7);
    expect(n.q3.value).toBe(11);
  });

  it('supports Excel inclusive (QUARTILE.INC)', () => {
    const res = analyseDataset('raw', sample, { quartileMethod: 'excel-inclusive' });
    const n = res.numeric!;
    // pos Q1 = 1 + 0.25*9 = 3.25 -> between rank 3 (11) and 4 (12) => 11.25
    // pos Q3 = 1 + 0.75*9 = 7.75 -> between rank 7 (14) and 8 (17) => 16.25
    expect(n.q1.value).toBeCloseTo(11.25, 10);
    expect(n.q3.value).toBeCloseTo(16.25, 10);
    expect(n.iqr.value).toBeCloseTo(5, 10);
    expect(n.quartileMethodLabel).toBe('Excel inclusive (QUARTILE.INC)');
  });

  it('clamps p(n+1) below position 1 to min and above n to max', () => {
    const res = analyseDataset(
      'raw',
      [5, 10, 20].map((v) => [String(v)]),
      { quartileMethod: 'linear-n-plus-1', customPercentile: 95 },
    );
    expect(res.numeric!.deciles[0].stat.value).toBe(5); // D1: pos = 0.4 <= 1 -> min
    expect(res.numeric!.customPercentile.value).toBe(20); // P95: pos = 3.8 >= 3 -> max
  });
});

describe('Mode, rounding, frequency equivalence, categories, and undefined results', () => {
  it('returns "no mode" when all distinct values occur equally often', () => {
    const res = analyseDataset('raw', [['2'], ['4'], ['6'], ['8']]);
    expect(res.numeric!.mode.status).toBe('no-mode');
    expect(res.numeric!.mode.value).toBe('no mode');

    const res2 = analyseDataset('raw', [['2'], ['2'], ['4'], ['4']]);
    expect(res2.numeric!.mode.status).toBe('no-mode');
    expect(res2.numeric!.mode.value).toBe('no mode');
  });

  it('returns bimodal values when two values share the highest frequency', () => {
    const res = analyseDataset('raw', [['1'], ['2'], ['2'], ['3'], ['3'], ['4']]);
    expect(res.numeric!.mode.status).toBe('ok');
    expect(res.numeric!.mode.value).toEqual([2, 3]);
  });

  it('never rounds during intermediate calculations', () => {
    const res = analyseDataset('raw', [['1'], ['1'], ['2']], { roundingPlaces: 0 });
    expect(res.numeric!.mean.value).toBeCloseTo(4 / 3, 12);
    expect(formatStatNumber(res.numeric!.mean.value as number, 0)).toBe('1');
    expect(formatStatNumber(res.numeric!.mean.value as number, 2)).toBe('1.33');
    expect(formatStatNumber(res.numeric!.mean.value as number, 5)).toBe('1.33333');
  });

  it('produces identical results for value-frequency and expanded raw list', () => {
    const vf = analyseDataset('value-frequency', [
      ['8', '1'],
      ['9', '1'],
      ['11', '1'],
      ['12', '1'],
      ['14', '3'],
      ['17', '1'],
      ['19', '1'],
      ['22', '1'],
      ['99', '0'], // zero frequency ignored safely
    ]);
    expect(vf.issues).toEqual([]);
    expect(vf.numeric!.count).toBe(10);
    expect(vf.numeric!.mean.value).toBe(14);
    expect(vf.numeric!.q1.value).toBeCloseTo(10.5, 10);
    expect(vf.numeric!.q3.value).toBeCloseTo(17.5, 10);
    expect(vf.numeric!.customPercentile.value).toBeCloseTo(21.7, 10);
  });

  it('handles huge frequencies without expanding giant arrays', () => {
    const res = analyseDataset('value-frequency', [
      ['10', '1000000'],
      ['20', '1000000'],
    ]);
    expect(res.numeric!.count).toBe(2_000_000);
    expect(res.numeric!.mean.value).toBe(15);
    expect(res.numeric!.median.value).toBe(15);
    expect(res.numeric!.sortedAscending).toEqual([]);
  });

  it('summarises category-frequency tables and handles equal-frequency "no mode"', () => {
    const res = analyseDataset('category-frequency', [
      ['Bus', '15'],
      ['Walk', '10'],
      ['Cycle', '5'],
    ]);
    expect(res.issues).toEqual([]);
    expect(res.category!.total).toBe(30);
    expect(res.category!.uniqueCount).toBe(3);
    expect(res.category!.mode.value).toBe('Bus');
    const bus = res.category!.entries.find((e) => e.category === 'Bus')!;
    expect(bus.percentage).toBeCloseTo(50, 10);

    const equal = analyseDataset('category-frequency', [
      ['Red', '4'],
      ['Blue', '4'],
    ]);
    expect(equal.category!.mode.status).toBe('no-mode');
    expect(equal.category!.mode.value).toBe('no mode');
  });

  it('explains undefined results for empty datasets and zero-spread paired data', () => {
    const empty = analyseDataset('raw', [[''], ['   ']]);
    expect(empty.numeric!.mean.status).toBe('undefined');
    expect(empty.numeric!.mean.undefinedReason).toBeTruthy();

    const vertical = analyseDataset('paired', [
      ['3', '1'],
      ['3', '5'],
    ]);
    expect(vertical.paired!.slope.status).toBe('undefined');
    expect(vertical.paired!.slope.undefinedReason).toContain('S_xx = 0');
    expect(vertical.paired!.pearsonR.status).toBe('undefined');

    const horizontal = analyseDataset('paired', [
      ['1', '4'],
      ['5', '4'],
    ]);
    expect(horizontal.paired!.slope.value).toBe(0);
    expect(horizontal.paired!.intercept.value).toBe(4);
    expect(horizontal.paired!.pearsonR.status).toBe('undefined');
    expect(horizontal.paired!.pearsonR.undefinedReason).toContain('S_yy = 0');
  });
});

describe('Spreadsheet parsing, sorting, and 10,000-row performance', () => {
  it('parses comma lists, TSV, CSV, and paired paste formats', () => {
    expect(parseSpreadsheetText('11, 14, 9, 17', 'raw')).toEqual([
      ['11'],
      ['14'],
      ['9'],
      ['17'],
    ]);
    expect(parseSpreadsheetText('1\t2\n2\t4\n3\t5', 'paired')).toEqual([
      ['1', '2'],
      ['2', '4'],
      ['3', '5'],
    ]);
    expect(parseSpreadsheetText('Bus,12\nWalk,8', 'category-frequency')).toEqual([
      ['Bus', '12'],
      ['Walk', '8'],
    ]);
  });

  it('sorts numeric rows asc/desc with negatives and keeps blank rows at the bottom', () => {
    const rows = [['10'], [''], ['-5'], ['2'], ['']];
    expect(sortDatasetRows('raw', rows, 'asc')).toEqual([
      ['-5'],
      ['2'],
      ['10'],
      [''],
      [''],
    ]);
    expect(sortDatasetRows('raw', rows, 'desc')).toEqual([
      ['10'],
      ['2'],
      ['-5'],
      [''],
      [''],
    ]);
  });

  it('analyses 10,000 rows quickly', () => {
    const bigRows = Array.from({ length: 10_000 }, (_, i) => [String((i * 37) % 1000 - 250)]);
    const start = performance.now();
    const res = analyseDataset('raw', bigRows);
    const elapsed = performance.now() - start;

    expect(res.numeric!.count).toBe(10_000);
    expect(res.issues).toEqual([]);
    expect(elapsed).toBeLessThan(500);
  });
});
