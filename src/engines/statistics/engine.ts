import type { DatasetMode, QuartileMethod } from '../../types/index.ts';
import {
  formatExactDisplay,
  formatLinearEquation,
  isCellBlank,
  parseNonNegativeIntegerStrict,
  parseNumberStrict,
} from './format.ts';
import {
  QUARTILE_METHOD_LABELS,
  buildCumulativeFrequencies,
  computeMedian,
  computeQuantileExcelInclusive,
  computeQuantileNPlus1,
  computeQuartiles,
} from './quantiles.ts';
import type {
  AnalyseOptions,
  CategoryFrequencyEntry,
  CategorySummary,
  CellValue,
  DatasetAnalysisResult,
  DecileEntry,
  NumericFrequencyEntry,
  NumericSummary,
  PairedEntry,
  PairedSummary,
  ValidationIssue,
  WorkedStatistic,
} from './types.ts';

const MAX_EXPANDED_SORT_ARRAY = 20_000;

function addIssue(
  issues: ValidationIssue[],
  issueMap: Map<string, ValidationIssue>,
  issue: ValidationIssue,
): void {
  issues.push(issue);
  issueMap.set(`${issue.row}:${issue.col}`, issue);
}

/**
 * Computes full ungrouped statistics from sorted (value, frequency) entries.
 * Uses unrounded floating-point precision throughout.
 */
function summariseFromNumericEntries(
  rawEntries: NumericFrequencyEntry[],
  quartileMethod: QuartileMethod,
  customPercentile: number,
  roundingPlaces: number,
  isWeighted: boolean,
): NumericSummary {
  // Merge identical values and keep only positive frequencies for quantile ranks.
  const freqMap = new Map<number, number>();
  for (const e of rawEntries) {
    if (e.frequency > 0) {
      freqMap.set(e.value, (freqMap.get(e.value) ?? 0) + e.frequency);
    }
  }
  const frequencies: NumericFrequencyEntry[] = Array.from(freqMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([value, frequency]) => ({ value, frequency }));

  const { cumulative, totalCount: n } = buildCumulativeFrequencies(frequencies);
  const quartileMethodLabel = QUARTILE_METHOD_LABELS[quartileMethod];
  const useDefaultForPercentiles = quartileMethod === 'median-of-halves';
  const percentileMethod: QuartileMethod = useDefaultForPercentiles
    ? 'linear-n-plus-1'
    : quartileMethod;
  const percentileMethodLabel = QUARTILE_METHOD_LABELS[percentileMethod];
  const percentileMethodNote = useDefaultForPercentiles
    ? `Calculated using ${QUARTILE_METHOD_LABELS['linear-n-plus-1']} (default) because "Median of halves" only defines quartiles.`
    : undefined;

  if (n === 0 || frequencies.length === 0) {
    const undef = (id: string, label: string, formula: string, symbol?: string): WorkedStatistic => ({
      id,
      label,
      symbol,
      value: null,
      status: 'undefined',
      undefinedReason: 'No valid observations with frequency > 0.',
      formula,
      substituted: 'n = 0',
      steps: ['Enter at least one valid observation with a frequency greater than 0.'],
    });
    const clampedP = Math.max(0, Math.min(100, Number.isFinite(customPercentile) ? customPercentile : 90));
    const deciles: DecileEntry[] = Array.from({ length: 9 }, (_, i) => ({
      index: i + 1,
      label: `D${i + 1}`,
      percentile: (i + 1) * 10,
      stat: undef(`d${i + 1}`, `Decile ${i + 1}`, 'pos = p(n + 1)', `D${i + 1}`),
    }));
    return {
      count: 0,
      total: 0,
      min: null,
      max: null,
      mean: undef('mean', 'Mean', 'x̄ = Σx / n', 'x̄'),
      median: undef('median', 'Median', 'Middle ordered value', 'Q₂'),
      mode: undef('mode', 'Mode', 'Most frequent value(s)'),
      range: undef('range', 'Range', 'Range = max − min'),
      q1: undef('q1', 'Lower quartile', 'Q₁', 'Q₁'),
      q2: undef('q2', 'Median (Q₂)', 'Q₂', 'Q₂'),
      q3: undef('q3', 'Upper quartile', 'Q₃', 'Q₃'),
      iqr: undef('iqr', 'Interquartile range', 'IQR = Q₃ − Q₁', 'IQR'),
      customPercentile: undef(
        'custom-percentile',
        `Percentile P${formatExactDisplay(clampedP)}`,
        'pos = p(n + 1)',
        `P${formatExactDisplay(clampedP)}`,
      ),
      deciles,
      sortedAscending: [],
      sortedDescending: [],
      frequencies: [],
      quartileMethod,
      quartileMethodLabel,
      percentileMethodLabel,
      percentileMethodNote,
    };
  }

  let total = 0;
  let maxFreq = 0;
  let minFreq = Infinity;
  for (const e of frequencies) {
    total += e.value * e.frequency;
    if (e.frequency > maxFreq) maxFreq = e.frequency;
    if (e.frequency < minFreq) minFreq = e.frequency;
  }

  const min = frequencies[0].value;
  const max = frequencies[frequencies.length - 1].value;
  const meanVal = total / n;

  const mean: WorkedStatistic = {
    id: 'mean',
    label: 'Mean',
    symbol: 'x̄',
    value: meanVal,
    status: 'ok',
    formula: isWeighted ? 'x̄ = Σ(x · f) / Σf' : 'x̄ = Σx / n',
    substituted: `${formatExactDisplay(total)} / ${n}`,
    steps: [
      isWeighted
        ? `Sum all frequency-weighted values: Σ(x · f) = ${formatExactDisplay(total)}.`
        : `Sum all observations: Σx = ${formatExactDisplay(total)}.`,
      isWeighted ? `Total frequency: Σf = ${n}.` : `Count of observations: n = ${n}.`,
      `Divide total by count: ${formatExactDisplay(total)} / ${n} = ${formatExactDisplay(meanVal)}.`,
    ],
  };

  const median = computeMedian(frequencies, cumulative, n);

  // Mode: "no mode" when more than one distinct value exists and all share the exact same frequency.
  const allEqualFreq = frequencies.length > 1 && maxFreq === minFreq;
  let mode: WorkedStatistic;
  if (allEqualFreq) {
    mode = {
      id: 'mode',
      label: 'Mode',
      value: 'no mode',
      status: 'no-mode',
      formula: 'Value(s) with highest frequency',
      substituted: `All ${frequencies.length} distinct values occur ${maxFreq} ${maxFreq === 1 ? 'time' : 'times'}`,
      steps: [
        `Highest frequency is ${maxFreq}, and lowest frequency is also ${minFreq}.`,
        'Because all different values occur equally often, there is no mode.',
      ],
    };
  } else {
    const modeValues = frequencies.filter((e) => e.frequency === maxFreq).map((e) => e.value);
    const labelSuffix =
      modeValues.length === 1 ? 'unique mode' : modeValues.length === 2 ? 'bimodal' : 'multimodal';
    mode = {
      id: 'mode',
      label: 'Mode',
      value: modeValues,
      status: 'ok',
      formula: 'Value(s) with highest frequency',
      substituted: `max frequency = ${maxFreq}`,
      steps: [
        `Scan distinct value frequencies; highest frequency is ${maxFreq}.`,
        `Values occurring ${maxFreq} ${maxFreq === 1 ? 'time' : 'times'}: ${modeValues.map(formatExactDisplay).join(', ')} (${labelSuffix}).`,
      ],
    };
  }

  const rangeVal = max - min;
  const range: WorkedStatistic = {
    id: 'range',
    label: 'Range',
    value: rangeVal,
    status: 'ok',
    formula: 'Range = max − min',
    substituted: `${formatExactDisplay(max)} − ${formatExactDisplay(min)}`,
    steps: [
      `Smallest observation: ${formatExactDisplay(min)}.`,
      `Largest observation: ${formatExactDisplay(max)}.`,
      `Subtract smallest from largest: ${formatExactDisplay(max)} − ${formatExactDisplay(min)} = ${formatExactDisplay(rangeVal)}.`,
    ],
  };

  const quartiles = computeQuartiles(frequencies, cumulative, n, quartileMethod);

  const clampedP = Math.max(0, Math.min(100, Number.isFinite(customPercentile) ? customPercentile : 90));
  const pFn =
    percentileMethod === 'excel-inclusive' ? computeQuantileExcelInclusive : computeQuantileNPlus1;

  const customPercentileStat = pFn(
    'custom-percentile',
    `Percentile P${formatExactDisplay(clampedP)}`,
    clampedP / 100,
    frequencies,
    cumulative,
    n,
    `P${formatExactDisplay(clampedP)}`,
    percentileMethodNote,
  );

  const deciles: DecileEntry[] = Array.from({ length: 9 }, (_, i) => {
    const idx = i + 1;
    const pct = idx * 10;
    return {
      index: idx,
      label: `D${idx}`,
      percentile: pct,
      stat: pFn(
        `d${idx}`,
        `Decile ${idx}`,
        pct / 100,
        frequencies,
        cumulative,
        n,
        `D${idx}`,
        percentileMethodNote,
      ),
    };
  });

  // Only expand sorted arrays when total count is safely bounded for memory.
  const sortedAscending: number[] = [];
  if (n <= MAX_EXPANDED_SORT_ARRAY) {
    for (const e of frequencies) {
      for (let k = 0; k < e.frequency; k += 1) {
        sortedAscending.push(e.value);
      }
    }
  }
  const sortedDescending = [...sortedAscending].reverse();

  // Keep reference to roundingPlaces solely so signature stays clean (no rounding performed here).
  void roundingPlaces;

  return {
    count: n,
    total,
    min,
    max,
    mean,
    median,
    mode,
    range,
    q1: quartiles.q1,
    q2: quartiles.q2,
    q3: quartiles.q3,
    iqr: quartiles.iqr,
    customPercentile: customPercentileStat,
    deciles,
    sortedAscending,
    sortedDescending,
    frequencies,
    quartileMethod,
    quartileMethodLabel,
    percentileMethodLabel,
    percentileMethodNote,
  };
}

function summariseCategories(
  rawCategories: { category: string; frequency: number }[],
): CategorySummary {
  const map = new Map<string, number>();
  for (const item of rawCategories) {
    if (item.frequency > 0) {
      map.set(item.category, (map.get(item.category) ?? 0) + item.frequency);
    }
  }

  let total = 0;
  let maxFreq = 0;
  let minFreq = Infinity;
  for (const f of map.values()) {
    total += f;
    if (f > maxFreq) maxFreq = f;
    if (f < minFreq) minFreq = f;
  }

  const entries: CategoryFrequencyEntry[] = Array.from(map.entries()).map(([category, frequency]) => ({
    category,
    frequency,
    relativeFrequency: total > 0 ? frequency / total : 0,
    percentage: total > 0 ? (frequency / total) * 100 : 0,
  }));

  if (entries.length === 0 || total === 0) {
    return {
      total: 0,
      uniqueCount: 0,
      entries: [],
      mode: {
        id: 'mode',
        label: 'Modal category',
        value: null,
        status: 'undefined',
        undefinedReason: 'Enter at least one category with a frequency greater than 0.',
        formula: 'Category with highest frequency',
        substituted: 'Total frequency = 0',
        steps: ['No valid categories are available.'],
      },
    };
  }

  const allEqual = entries.length > 1 && maxFreq === minFreq;
  const mode: WorkedStatistic = allEqual
    ? {
        id: 'mode',
        label: 'Modal category',
        value: 'no mode',
        status: 'no-mode',
        formula: 'Category(ies) with highest frequency',
        substituted: `All ${entries.length} categories have frequency ${maxFreq}`,
        steps: [
          `Every distinct category occurs ${maxFreq} ${maxFreq === 1 ? 'time' : 'times'}.`,
          'Because all categories occur equally often, there is no mode.',
        ],
      }
    : {
        id: 'mode',
        label: 'Modal category',
        value: entries
          .filter((e) => e.frequency === maxFreq)
          .map((e) => e.category)
          .join(', '),
        status: 'ok',
        formula: 'Category(ies) with highest frequency',
        substituted: `max frequency = ${maxFreq}`,
        steps: [
          `Highest frequency is ${maxFreq}.`,
          `Modal category(ies): ${entries
            .filter((e) => e.frequency === maxFreq)
            .map((e) => e.category)
            .join(', ')}.`,
        ],
      };

  return {
    total,
    uniqueCount: entries.length,
    mode,
    entries,
  };
}

function summarisePaired(
  pairs: PairedEntry[],
  quartileMethod: QuartileMethod,
  customPercentile: number,
  roundingPlaces: number,
): PairedSummary {
  const xSummary = summariseFromNumericEntries(
    pairs.map((p) => ({ value: p.x, frequency: 1 })),
    quartileMethod,
    customPercentile,
    roundingPlaces,
    false,
  );
  const ySummary = summariseFromNumericEntries(
    pairs.map((p) => ({ value: p.y, frequency: 1 })),
    quartileMethod,
    customPercentile,
    roundingPlaces,
    false,
  );

  const n = pairs.length;
  if (n < 2) {
    const reason = 'At least 2 valid (x, y) pairs are needed for regression and correlation.';
    const undef = (id: string, label: string, formula: string, symbol?: string): WorkedStatistic => ({
      id,
      label,
      symbol,
      value: null,
      status: 'undefined',
      undefinedReason: reason,
      formula,
      substituted: `n = ${n}`,
      steps: [reason],
    });
    return {
      count: n,
      xSummary,
      ySummary,
      slope: undef('slope', 'Slope (m)', 'm = S_xy / S_xx', 'm'),
      intercept: undef('intercept', 'Intercept (c)', 'c = ȳ − m·x̄', 'c'),
      equation: undef('equation', 'Least-squares line', 'y = mx + c'),
      pearsonR: undef('pearson-r', 'Pearson correlation', 'r = S_xy / √(S_xx · S_yy)', 'r'),
      rSquared: undef('r-squared', 'Coefficient of determination', 'R² = r²', 'R²'),
      sxx: 0,
      syy: 0,
      sxy: 0,
      pairs,
    };
  }

  const meanX = xSummary.mean.value as number;
  const meanY = ySummary.mean.value as number;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pairs) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  const zeroXSpread = sxx === 0;
  const zeroYSpread = syy === 0;

  let slope: WorkedStatistic;
  let intercept: WorkedStatistic;
  let equation: WorkedStatistic;

  if (zeroXSpread) {
    const reason = 'All x values are identical (S_xx = 0), so division by zero makes the slope undefined (vertical line).';
    slope = {
      id: 'slope',
      label: 'Slope (m)',
      symbol: 'm',
      value: null,
      status: 'undefined',
      undefinedReason: reason,
      formula: 'm = S_xy / S_xx',
      substituted: `${formatExactDisplay(sxy)} / 0`,
      steps: [reason],
    };
    intercept = {
      id: 'intercept',
      label: 'Intercept (c)',
      symbol: 'c',
      value: null,
      status: 'undefined',
      undefinedReason: reason,
      formula: 'c = ȳ − m·x̄',
      substituted: 'Undefined (m is undefined)',
      steps: [reason],
    };
    equation = {
      id: 'equation',
      label: 'Least-squares line',
      value: null,
      status: 'undefined',
      undefinedReason: reason,
      formula: 'y = mx + c',
      substituted: 'Vertical line (no finite slope)',
      steps: [reason],
    };
  } else {
    const m = sxy / sxx;
    const c = meanY - m * meanX;
    slope = {
      id: 'slope',
      label: 'Slope (m)',
      symbol: 'm',
      value: m,
      status: 'ok',
      formula: 'm = S_xy / S_xx  where S_xy = Σ(x − x̄)(y − ȳ), S_xx = Σ(x − x̄)²',
      substituted: `${formatExactDisplay(sxy)} / ${formatExactDisplay(sxx)}`,
      steps: [
        `x̄ = ${formatExactDisplay(meanX)}, ȳ = ${formatExactDisplay(meanY)}.`,
        `S_xx = Σ(x − x̄)² = ${formatExactDisplay(sxx)}.`,
        `S_xy = Σ(x − x̄)(y − ȳ) = ${formatExactDisplay(sxy)}.`,
        `m = ${formatExactDisplay(sxy)} / ${formatExactDisplay(sxx)} = ${formatExactDisplay(m)}.`,
      ],
    };
    intercept = {
      id: 'intercept',
      label: 'Intercept (c)',
      symbol: 'c',
      value: c,
      status: 'ok',
      formula: 'c = ȳ − m·x̄',
      substituted: `${formatExactDisplay(meanY)} − (${formatExactDisplay(m)} × ${formatExactDisplay(meanX)})`,
      steps: [
        `Substitute ȳ = ${formatExactDisplay(meanY)}, m = ${formatExactDisplay(m)}, x̄ = ${formatExactDisplay(meanX)}.`,
        `c = ${formatExactDisplay(meanY)} − ${formatExactDisplay(m * meanX)} = ${formatExactDisplay(c)}.`,
      ],
    };
    equation = {
      id: 'equation',
      label: 'Least-squares line',
      value: formatLinearEquation(m, c, roundingPlaces),
      status: 'ok',
      formula: 'y = mx + c',
      substituted: `m = ${formatExactDisplay(m)}, c = ${formatExactDisplay(c)}`,
      steps: [
        `Combine slope m = ${formatExactDisplay(m)} and intercept c = ${formatExactDisplay(c)}.`,
        `Line of best fit: y = ${formatExactDisplay(m)}x ${c >= 0 ? '+' : '−'} ${formatExactDisplay(Math.abs(c))}.`,
      ],
    };
  }

  let pearsonR: WorkedStatistic;
  let rSquared: WorkedStatistic;
  if (zeroXSpread || zeroYSpread) {
    const reason = zeroXSpread
      ? 'All x values are identical (S_xx = 0), so Pearson r is undefined.'
      : 'All y values are identical (S_yy = 0), so Pearson r is undefined.';
    pearsonR = {
      id: 'pearson-r',
      label: 'Pearson correlation',
      symbol: 'r',
      value: null,
      status: 'undefined',
      undefinedReason: reason,
      formula: 'r = S_xy / √(S_xx · S_yy)',
      substituted: `${formatExactDisplay(sxy)} / √(${formatExactDisplay(sxx)} × ${formatExactDisplay(syy)})`,
      steps: [reason],
    };
    rSquared = {
      id: 'r-squared',
      label: 'Coefficient of determination',
      symbol: 'R²',
      value: null,
      status: 'undefined',
      undefinedReason: reason,
      formula: 'R² = r²',
      substituted: 'Undefined (r is undefined)',
      steps: [reason],
    };
  } else {
    const denom = Math.sqrt(sxx * syy);
    const r = Math.max(-1, Math.min(1, sxy / denom));
    const r2 = r * r;
    pearsonR = {
      id: 'pearson-r',
      label: 'Pearson correlation',
      symbol: 'r',
      value: r,
      status: 'ok',
      formula: 'r = S_xy / √(S_xx · S_yy)',
      substituted: `${formatExactDisplay(sxy)} / √(${formatExactDisplay(sxx)} × ${formatExactDisplay(syy)})`,
      steps: [
        `S_xx = ${formatExactDisplay(sxx)}, S_yy = ${formatExactDisplay(syy)}, S_xy = ${formatExactDisplay(sxy)}.`,
        `Denominator = √(${formatExactDisplay(sxx * syy)}) = ${formatExactDisplay(denom)}.`,
        `r = ${formatExactDisplay(sxy)} / ${formatExactDisplay(denom)} = ${formatExactDisplay(r)}.`,
      ],
    };
    rSquared = {
      id: 'r-squared',
      label: 'Coefficient of determination',
      symbol: 'R²',
      value: r2,
      status: 'ok',
      formula: 'R² = r²',
      substituted: `(${formatExactDisplay(r)})²`,
      steps: [`Square r: (${formatExactDisplay(r)})² = ${formatExactDisplay(r2)}.`],
    };
  }

  return {
    count: n,
    xSummary,
    ySummary,
    slope,
    intercept,
    equation,
    pearsonR,
    rSquared,
    sxx,
    syy,
    sxy,
    pairs,
  };
}

/**
 * Main pure entry point for Day 6 ungrouped statistical analysis.
 * Completely independent of React, DOM, or browser APIs.
 */
export function analyseDataset(
  mode: DatasetMode,
  rows: CellValue[][],
  options: AnalyseOptions = {},
): DatasetAnalysisResult {
  const quartileMethod: QuartileMethod = options.quartileMethod ?? 'linear-n-plus-1';
  const customPercentile = options.customPercentile ?? 90;
  const roundingPlaces = options.roundingPlaces ?? 3;

  const issues: ValidationIssue[] = [];
  const issueMap = new Map<string, ValidationIssue>();

  let nonEmptyRows = 0;
  let validRowCount = 0;
  let invalidRowCount = 0;

  if (mode === 'raw') {
    const entries: NumericFrequencyEntry[] = [];
    for (let r = 0; r < rows.length; r += 1) {
      const cell = rows[r]?.[0] ?? '';
      if (isCellBlank(cell)) {
        continue;
      }
      nonEmptyRows += 1;
      const parsed = parseNumberStrict(cell);
      if (!parsed.ok) {
        invalidRowCount += 1;
        addIssue(issues, issueMap, { row: r, col: 0, kind: parsed.kind, message: parsed.message });
      } else {
        validRowCount += 1;
        entries.push({ value: parsed.value, frequency: 1 });
      }
    }

    return {
      mode,
      totalRows: rows.length,
      nonEmptyRows,
      validRowCount,
      invalidRowCount,
      issues,
      issueMap,
      numeric: summariseFromNumericEntries(
        entries,
        quartileMethod,
        customPercentile,
        roundingPlaces,
        false,
      ),
    };
  }

  if (mode === 'value-frequency') {
    const entries: NumericFrequencyEntry[] = [];
    for (let r = 0; r < rows.length; r += 1) {
      const valCell = rows[r]?.[0] ?? '';
      const freqCell = rows[r]?.[1] ?? '';
      if (isCellBlank(valCell) && isCellBlank(freqCell)) {
        continue;
      }
      nonEmptyRows += 1;
      const parsedVal = parseNumberStrict(valCell);
      const parsedFreq = parseNonNegativeIntegerStrict(freqCell);
      let rowValid = true;
      if (!parsedVal.ok) {
        rowValid = false;
        addIssue(issues, issueMap, {
          row: r,
          col: 0,
          kind: parsedVal.kind,
          message: parsedVal.message,
        });
      }
      if (!parsedFreq.ok) {
        rowValid = false;
        addIssue(issues, issueMap, {
          row: r,
          col: 1,
          kind: parsedFreq.kind,
          message: parsedFreq.message,
        });
      }
      if (rowValid && parsedVal.ok && parsedFreq.ok) {
        validRowCount += 1;
        entries.push({ value: parsedVal.value, frequency: parsedFreq.value });
      } else {
        invalidRowCount += 1;
      }
    }

    return {
      mode,
      totalRows: rows.length,
      nonEmptyRows,
      validRowCount,
      invalidRowCount,
      issues,
      issueMap,
      numeric: summariseFromNumericEntries(
        entries,
        quartileMethod,
        customPercentile,
        roundingPlaces,
        true,
      ),
    };
  }

  if (mode === 'category-frequency') {
    const entries: { category: string; frequency: number }[] = [];
    for (let r = 0; r < rows.length; r += 1) {
      const catCell = rows[r]?.[0] ?? '';
      const freqCell = rows[r]?.[1] ?? '';
      if (isCellBlank(catCell) && isCellBlank(freqCell)) {
        continue;
      }
      nonEmptyRows += 1;
      const catText = typeof catCell === 'string' ? catCell.trim() : String(catCell ?? '').trim();
      const parsedFreq = parseNonNegativeIntegerStrict(freqCell);
      let rowValid = true;
      if (!catText) {
        rowValid = false;
        addIssue(issues, issueMap, {
          row: r,
          col: 0,
          kind: 'empty',
          message: 'Empty category — enter a label.',
        });
      }
      if (!parsedFreq.ok) {
        rowValid = false;
        addIssue(issues, issueMap, {
          row: r,
          col: 1,
          kind: parsedFreq.kind,
          message: parsedFreq.message,
        });
      }
      if (rowValid && parsedFreq.ok) {
        validRowCount += 1;
        entries.push({ category: catText, frequency: parsedFreq.value });
      } else {
        invalidRowCount += 1;
      }
    }

    return {
      mode,
      totalRows: rows.length,
      nonEmptyRows,
      validRowCount,
      invalidRowCount,
      issues,
      issueMap,
      category: summariseCategories(entries),
    };
  }

  if (mode === 'grouped') {
    return {
      mode,
      totalRows: rows.length,
      nonEmptyRows: rows.filter((r) => !r.every(isCellBlank)).length,
      validRowCount: 0,
      invalidRowCount: 0,
      issues: [],
      issueMap,
    };
  }

  // Paired (x, y)
  const pairs: PairedEntry[] = [];
  for (let r = 0; r < rows.length; r += 1) {
    const xCell = rows[r]?.[0] ?? '';
    const yCell = rows[r]?.[1] ?? '';
    if (isCellBlank(xCell) && isCellBlank(yCell)) {
      continue;
    }
    nonEmptyRows += 1;
    const parsedX = parseNumberStrict(xCell);
    const parsedY = parseNumberStrict(yCell);
    let rowValid = true;
    if (!parsedX.ok) {
      rowValid = false;
      addIssue(issues, issueMap, {
        row: r,
        col: 0,
        kind: parsedX.kind,
        message: parsedX.message,
      });
    }
    if (!parsedY.ok) {
      rowValid = false;
      addIssue(issues, issueMap, {
        row: r,
        col: 1,
        kind: parsedY.kind,
        message: parsedY.message,
      });
    }
    if (rowValid && parsedX.ok && parsedY.ok) {
      validRowCount += 1;
      pairs.push({ x: parsedX.value, y: parsedY.value, row: r });
    } else {
      invalidRowCount += 1;
    }
  }

  return {
    mode,
    totalRows: rows.length,
    nonEmptyRows,
    validRowCount,
    invalidRowCount,
    issues,
    issueMap,
    paired: summarisePaired(pairs, quartileMethod, customPercentile, roundingPlaces),
  };
}

/**
 * Returns a new sorted copy of rows without mutating the original array.
 * Blank rows always move to the bottom so they stay out of the way.
 */
export function sortDatasetRows(
  mode: DatasetMode,
  rows: CellValue[][],
  direction: 'asc' | 'desc',
  sortColumn = 0,
): CellValue[][] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const aAllBlank = a.every(isCellBlank);
    const bAllBlank = b.every(isCellBlank);
    if (aAllBlank && bAllBlank) return 0;
    if (aAllBlank) return 1;
    if (bAllBlank) return -1;

    const colIdx = Math.min(sortColumn, Math.max(0, a.length - 1));
    const av = a[colIdx] ?? '';
    const bv = b[colIdx] ?? '';
    const aBlank = isCellBlank(av);
    const bBlank = isCellBlank(bv);
    if (aBlank && bBlank) return 0;
    if (aBlank) return 1;
    if (bBlank) return -1;

    if (mode === 'category-frequency' && colIdx === 0) {
      return String(av).localeCompare(String(bv), 'en-GB', { numeric: true }) * factor;
    }
    const na = parseNumberStrict(av);
    const nb = parseNumberStrict(bv);
    if (na.ok && nb.ok) {
      return (na.value - nb.value) * factor;
    }
    if (na.ok) return -1;
    if (nb.ok) return 1;
    return String(av).localeCompare(String(bv), 'en-GB', { numeric: true }) * factor;
  });
}
