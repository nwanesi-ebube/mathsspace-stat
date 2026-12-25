import { describe, expect, it } from 'vitest';
import {
  analyseGroupedDataset,
  formatStatNumber,
  groupRawValues,
  parseClassIntervalText,
  parseSpreadsheetText,
  suggestGroupingFromRaw,
} from '../src/engines/statistics/index.ts';

describe('Day 7 DONE WHEN — Grouped data', () => {
  const inclusiveRows = [
    ['1', '10', '3'],
    ['11', '20', '7'],
    ['21', '30', '12'],
    ['31', '40', '10'],
    ['41', '50', '8'],
  ];

  it('computes all statistics for 1-10, 11-20, 21-30, 31-40, 41-50 with f = 3,7,12,10,8', () => {
    const res = analyseGroupedDataset(inclusiveRows, {
      intervalStyle: 'inclusive',
      assumedMean: 25.5,
      customPercentile: 90,
      roundingPlaces: 2,
    });

    expect(res.issues).toEqual([]);
    expect(res.boundaryIssues).toEqual([]);
    expect(res.halfGapUsed).toBe(0.5);
    expect(res.totalFrequency).toBe(40);
    expect(res.sumFx).toBeCloseTo(1150, 10);
    expect(res.meanDirect.value as number).toBeCloseTo(28.75, 10);

    // Assumed mean A = 25.5 gives sum fd = 130 and mean = 28.75
    expect(res.assumedMeanUsed).toBe(25.5);
    expect(res.sumFd).toBeCloseTo(130, 10);
    expect(res.meanAssumed.value as number).toBeCloseTo(28.75, 10);

    // Median, quartiles, IQR, D3, P90, mode
    expect(formatStatNumber(res.median.value as number, 2)).toBe('28.83');
    expect(res.q1.value as number).toBeCloseTo(20.5, 10);
    expect(res.q3.value as number).toBeCloseTo(38.5, 10);
    expect(res.iqr.value as number).toBeCloseTo(18, 10);
    expect(formatStatNumber(res.deciles[2].stat.value as number, 2)).toBe('22.17'); // D3
    expect(res.customPercentile.value as number).toBeCloseTo(45.5, 10); // P90
    expect(formatStatNumber(res.mode.value as number, 2)).toBe('27.64');

    // Boundaries moved outward by half the gap (0.5)
    expect(res.classes[0].lowerBoundary).toBe(0.5);
    expect(res.classes[0].upperBoundary).toBe(10.5);
    expect(res.classes[0].width).toBe(10);
    expect(res.classes[0].classMark).toBe(5.5);

    // Every result has formula, substituted, and steps
    for (const stat of [
      res.meanDirect,
      res.meanAssumed,
      res.median,
      res.q1,
      res.q3,
      res.iqr,
      res.customPercentile,
      res.mode,
      ...res.deciles.map((d) => d.stat),
    ]) {
      expect(stat.formula.length).toBeGreaterThan(0);
      expect(stat.substituted.length).toBeGreaterThan(0);
      expect(stat.steps.length).toBeGreaterThan(0);
    }
  });

  it('gives less-than cumulative 3,10,22,32,40 and greater-than 40,37,30,18,8', () => {
    const res = analyseGroupedDataset(inclusiveRows, { intervalStyle: 'inclusive' });
    expect(res.lessThanCumulative).toEqual([3, 10, 22, 32, 40]);
    expect(res.greaterThanCumulative).toEqual([40, 37, 30, 18, 8]);
  });

  it('handles continuous unequal classes 0-10, 10-20, 20-40, 40-70 with f = 8,12,16,9', () => {
    const contRows = [
      ['0', '10', '8'],
      ['10', '20', '12'],
      ['20', '40', '16'],
      ['40', '70', '9'],
    ];
    const res = analyseGroupedDataset(contRows, {
      intervalStyle: 'continuous',
      roundingPlaces: 3,
    });

    expect(res.issues).toEqual([]);
    expect(res.boundaryIssues).toEqual([]);
    expect(res.hasUnequalWidths).toBe(true);
    expect(res.halfGapUsed).toBe(0);

    // Densities: 0.8, 1.2, 0.8, 0.3
    const densities = res.classes.map((c) => Number(c.frequencyDensity!.toFixed(4)));
    expect(densities).toEqual([0.8, 1.2, 0.8, 0.3]);

    // Modal class chosen by highest frequency density -> 10-20
    expect(res.modalClass?.criterion).toBe('frequency-density');
    expect(res.modalClass?.labels).toEqual(['10–20']);

    // Mean 26.56 (2 d.p.), Median 23.125 exact
    expect(formatStatNumber(res.meanDirect.value as number, 2)).toBe('26.56');
    expect(res.median.value as number).toBeCloseTo(23.125, 10);

    // No mode estimate because right neighbour (20-40, width 20) differs from modal class (10-20, width 10)
    expect(res.mode.status).toBe('undefined');
    expect(res.mode.undefinedReason?.toLowerCase()).toContain('neighbour');
    expect(res.mode.undefinedReason).toContain('20–40');
  });
});

describe('Inclusive decimals, overlaps/gaps, open-ended classes, and mode rules', () => {
  it('moves 1-decimal-place inclusive limits outward by 0.05', () => {
    const res = analyseGroupedDataset(
      [
        ['1.0', '1.9', '4'],
        ['2.0', '2.9', '6'],
        ['3.0', '3.9', '5'],
      ],
      { intervalStyle: 'inclusive' },
    );
    expect(res.boundaryIssues).toEqual([]);
    expect(res.halfGapUsed).toBeCloseTo(0.05, 10);
    expect(res.classes[0].lowerBoundary).toBeCloseTo(0.95, 10);
    expect(res.classes[0].upperBoundary).toBeCloseTo(1.95, 10);
    expect(res.classes[0].width).toBeCloseTo(1.0, 10);
  });

  it('flags overlaps and gaps clearly', () => {
    const overlap = analyseGroupedDataset(
      [
        ['0', '15', '4'],
        ['10', '20', '6'],
      ],
      { intervalStyle: 'continuous' },
    );
    expect(overlap.boundaryIssues.some((b) => b.kind === 'overlap')).toBe(true);

    const gap = analyseGroupedDataset(
      [
        ['0', '10', '4'],
        ['15', '25', '6'],
      ],
      { intervalStyle: 'continuous' },
    );
    expect(gap.boundaryIssues.some((b) => b.kind === 'gap')).toBe(true);
  });

  it('blocks mean on open-ended classes, keeps quantiles whose class is closed, and blocks open-ended quantile classes', () => {
    const res = analyseGroupedDataset(
      [
        ['', '10', '2'], // open lower
        ['10', '20', '10'], // closed — median (N/2 = 7) lies here
        ['20', '30', '2'],
      ],
      { intervalStyle: 'continuous' },
    );
    expect(res.hasOpenEnded).toBe(true);
    expect(res.meanDirect.status).toBe('undefined');
    expect(res.meanAssumed.status).toBe('undefined');
    // Median is inside closed class 10-20 -> valid estimate!
    expect(res.median.status).toBe('ok');
    expect(res.median.value as number).toBeCloseTo(15, 10);
    // D1 target = 1.4 lies inside open-ended class <10 -> undefined
    expect(res.deciles[0].stat.status).toBe('undefined');
    expect(res.deciles[0].stat.undefinedReason?.toLowerCase()).toContain('open-ended');
  });

  it('treats missing neighbour as frequency 0 for first/last modal class with equal widths', () => {
    const res = analyseGroupedDataset(
      [
        ['0', '10', '12'],
        ['10', '20', '6'],
        ['20', '30', '2'],
      ],
      { intervalStyle: 'continuous' },
    );
    // f1=12, f0=0, f2=6, L=0, h=10 -> 0 + (12 / (24 - 0 - 6)) * 10 = 120/18 = 6.666...
    expect(res.mode.status).toBe('ok');
    expect(res.mode.value as number).toBeCloseTo(20 / 3, 10);
  });

  it('explains why there is no mode estimate for tied modal classes', () => {
    const res = analyseGroupedDataset(
      [
        ['0', '10', '8'],
        ['10', '20', '8'],
        ['20', '30', '4'],
      ],
      { intervalStyle: 'continuous' },
    );
    expect(res.mode.status).toBe('undefined');
    expect(res.mode.undefinedReason?.toLowerCase()).toContain('tied');
  });
});

describe('Automatic grouping of raw data (Sturges rule) & parsing', () => {
  it('suggests class count using Sturges rule and preserves total observation count', () => {
    const raw = [1, 5, 10, 10, 15, 20, 20, 25, 30, 35, 40, 40, 45, 50];
    const contSuggestion = suggestGroupingFromRaw(raw, 'continuous')!;
    expect(contSuggestion.classCount).toBeGreaterThanOrEqual(Math.ceil(1 + 3.322 * Math.log10(raw.length)));

    const groupedCont = groupRawValues(raw, {
      classCount: contSuggestion.classCount,
      start: 0,
      width: 10,
      intervalStyle: 'continuous',
    });
    const sumCont = groupedCont.reduce((acc, r) => acc + Number(r[2]), 0);
    expect(sumCont).toBe(raw.length);
    // Continuous boundary test: value 10 joins [10, 20), NOT [0, 10)
    expect(groupedCont[0]).toEqual(['0', '10', '2']); // values: 1, 5
    expect(groupedCont[1]).toEqual(['10', '20', '3']); // values: 10, 10, 15

    const groupedInc = groupRawValues(raw, {
      classCount: 5,
      start: 1,
      width: 10,
      intervalStyle: 'inclusive',
    });
    const sumInc = groupedInc.reduce((acc, r) => acc + Number(r[2]), 0);
    expect(sumInc).toBe(raw.length);
    expect(groupedInc[0][0]).toBe('1');
    expect(groupedInc[0][1]).toBe('10');
  });

  it('parses interval shorthand strings and grouped spreadsheet pastes', () => {
    expect(parseClassIntervalText('1-10')).toEqual({ lower: 1, upper: 10 });
    expect(parseClassIntervalText('10 to <20')).toEqual({ lower: 10, upper: 20 });
    expect(parseClassIntervalText('<10')).toEqual({ lower: null, upper: 10 });
    expect(parseClassIntervalText('50+')).toEqual({ lower: 50, upper: null });
    expect(parseClassIntervalText('-10 to -1')).toEqual({ lower: -10, upper: -1 });

    expect(parseSpreadsheetText('1-10\t3\n11-20\t7', 'grouped')).toEqual([
      ['1', '10', '3'],
      ['11', '20', '7'],
    ]);
    expect(parseSpreadsheetText('1,10,3\n11,20,7', 'grouped')).toEqual([
      ['1', '10', '3'],
      ['11', '20', '7'],
    ]);
  });
});
