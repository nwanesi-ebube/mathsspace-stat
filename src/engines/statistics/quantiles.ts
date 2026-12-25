import type { QuartileMethod } from '../../types/index.ts';
import { formatExactDisplay } from './format.ts';
import type { NumericFrequencyEntry, WorkedStatistic } from './types.ts';

export const QUARTILE_METHOD_LABELS: Record<QuartileMethod, string> = {
  'linear-n-plus-1': 'p(n + 1) linear interpolation',
  'median-of-halves': 'Median of halves',
  'excel-inclusive': 'Excel inclusive (QUARTILE.INC)',
};

/**
 * Looks up the 1-based rank value inside sorted weighted frequency entries
 * without expanding frequencies into a giant array.
 * O(log k) via binary search over cumulative frequencies.
 */
export function valueAtRank(
  entries: NumericFrequencyEntry[],
  cumulative: number[],
  oneBasedRank: number,
): number {
  let lo = 0;
  let hi = cumulative.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cumulative[mid] >= oneBasedRank) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  return entries[lo].value;
}

export function buildCumulativeFrequencies(entries: NumericFrequencyEntry[]): {
  cumulative: number[];
  totalCount: number;
} {
  const cumulative = new Array<number>(entries.length);
  let sum = 0;
  for (let i = 0; i < entries.length; i += 1) {
    sum += entries[i].frequency;
    cumulative[i] = sum;
  }
  return { cumulative, totalCount: sum };
}

/**
 * Default method: position = p(n + 1) with linear interpolation.
 * Below position 1 returns smallest value; above position n returns largest value.
 */
export function computeQuantileNPlus1(
  id: string,
  label: string,
  p: number,
  entries: NumericFrequencyEntry[],
  cumulative: number[],
  n: number,
  symbol?: string,
  methodNote?: string,
): WorkedStatistic {
  const methodName = QUARTILE_METHOD_LABELS['linear-n-plus-1'];
  if (n <= 0 || entries.length === 0) {
    return {
      id,
      label,
      symbol,
      value: null,
      status: 'undefined',
      undefinedReason: 'At least one valid data value is required.',
      formula: 'pos = p(n + 1)',
      substituted: `pos = ${formatExactDisplay(p)} × (0 + 1)`,
      steps: ['No valid observations are available.'],
      methodName,
      methodNote,
    };
  }

  const pos = p * (n + 1);
  const minVal = entries[0].value;
  const maxVal = entries[entries.length - 1].value;

  if (pos <= 1) {
    return {
      id,
      label,
      symbol,
      value: minVal,
      status: 'ok',
      formula: 'pos = p(n + 1); if pos ≤ 1, use smallest value',
      substituted: `pos = ${formatExactDisplay(p)} × (${n} + 1) = ${formatExactDisplay(pos)} ≤ 1`,
      steps: [
        `Calculate position: ${formatExactDisplay(p)} × ${n + 1} = ${formatExactDisplay(pos)}.`,
        `Since position is ≤ 1, use the smallest value: ${formatExactDisplay(minVal)}.`,
      ],
      methodName,
      methodNote,
    };
  }

  if (pos >= n) {
    return {
      id,
      label,
      symbol,
      value: maxVal,
      status: 'ok',
      formula: 'pos = p(n + 1); if pos ≥ n, use largest value',
      substituted: `pos = ${formatExactDisplay(p)} × (${n} + 1) = ${formatExactDisplay(pos)} ≥ ${n}`,
      steps: [
        `Calculate position: ${formatExactDisplay(p)} × ${n + 1} = ${formatExactDisplay(pos)}.`,
        `Since position is ≥ n (${n}), use the largest value: ${formatExactDisplay(maxVal)}.`,
      ],
      methodName,
      methodNote,
    };
  }

  const lowerRank = Math.floor(pos);
  const upperRank = Math.ceil(pos);
  const frac = pos - lowerRank;
  const xLow = valueAtRank(entries, cumulative, lowerRank);
  const xHigh = valueAtRank(entries, cumulative, upperRank);
  const value = frac === 0 ? xLow : xLow + frac * (xHigh - xLow);

  const steps: string[] = [
    `Calculate position: pos = ${formatExactDisplay(p)} × (${n} + 1) = ${formatExactDisplay(pos)}.`,
  ];

  if (frac === 0) {
    steps.push(`Value at position ${lowerRank} is ${formatExactDisplay(xLow)}.`);
  } else {
    steps.push(
      `Position lies between rank ${lowerRank} (${formatExactDisplay(xLow)}) and rank ${upperRank} (${formatExactDisplay(xHigh)}).`,
    );
    steps.push(
      `Interpolate: ${formatExactDisplay(xLow)} + ${formatExactDisplay(frac)} × (${formatExactDisplay(xHigh)} − ${formatExactDisplay(xLow)}) = ${formatExactDisplay(value)}.`,
    );
  }

  return {
    id,
    label,
    symbol,
    value,
    status: 'ok',
    formula: 'pos = p(n + 1),  Q = x_k + d(x_{k+1} − x_k)',
    substituted:
      frac === 0
        ? `x_${lowerRank} = ${formatExactDisplay(xLow)}`
        : `${formatExactDisplay(xLow)} + ${formatExactDisplay(frac)} × (${formatExactDisplay(xHigh)} − ${formatExactDisplay(xLow)})`,
    steps,
    methodName,
    methodNote,
  };
}

/**
 * Excel inclusive method (PERCENTILE.INC / QUARTILE.INC):
 * pos = 1 + p(n - 1), linearly interpolated.
 */
export function computeQuantileExcelInclusive(
  id: string,
  label: string,
  p: number,
  entries: NumericFrequencyEntry[],
  cumulative: number[],
  n: number,
  symbol?: string,
): WorkedStatistic {
  const methodName = QUARTILE_METHOD_LABELS['excel-inclusive'];
  if (n <= 0 || entries.length === 0) {
    return {
      id,
      label,
      symbol,
      value: null,
      status: 'undefined',
      undefinedReason: 'At least one valid data value is required.',
      formula: 'pos = 1 + p(n − 1)',
      substituted: `pos = 1 + ${formatExactDisplay(p)} × (0 − 1)`,
      steps: ['No valid observations are available.'],
      methodName,
    };
  }

  const clampedP = Math.max(0, Math.min(1, p));
  const pos = 1 + clampedP * (n - 1);
  const lowerRank = Math.floor(pos);
  const upperRank = Math.ceil(pos);
  const frac = pos - lowerRank;
  const xLow = valueAtRank(entries, cumulative, lowerRank);
  const xHigh = valueAtRank(entries, cumulative, upperRank);
  const value = frac === 0 ? xLow : xLow + frac * (xHigh - xLow);

  const steps: string[] = [
    `Calculate position: pos = 1 + ${formatExactDisplay(clampedP)} × (${n} − 1) = ${formatExactDisplay(pos)}.`,
  ];
  if (frac === 0) {
    steps.push(`Value at position ${lowerRank} is ${formatExactDisplay(xLow)}.`);
  } else {
    steps.push(
      `Position lies between rank ${lowerRank} (${formatExactDisplay(xLow)}) and rank ${upperRank} (${formatExactDisplay(xHigh)}).`,
    );
    steps.push(
      `Interpolate: ${formatExactDisplay(xLow)} + ${formatExactDisplay(frac)} × (${formatExactDisplay(xHigh)} − ${formatExactDisplay(xLow)}) = ${formatExactDisplay(value)}.`,
    );
  }

  return {
    id,
    label,
    symbol,
    value,
    status: 'ok',
    formula: 'pos = 1 + p(n − 1),  Q = x_k + d(x_{k+1} − x_k)',
    substituted:
      frac === 0
        ? `x_${lowerRank} = ${formatExactDisplay(xLow)}`
        : `${formatExactDisplay(xLow)} + ${formatExactDisplay(frac)} × (${formatExactDisplay(xHigh)} − ${formatExactDisplay(xLow)})`,
    steps,
    methodName,
  };
}

/**
 * Computes median across a 1-based inclusive rank slice [startRank, endRank].
 * Works in O(log k) without expanding weighted frequencies!
 */
export function medianOfRankRange(
  entries: NumericFrequencyEntry[],
  cumulative: number[],
  startRank: number,
  endRank: number,
): { value: number; midLowRank: number; midHighRank: number; xLow: number; xHigh: number } {
  const count = endRank - startRank + 1;
  const midOffset = (count - 1) / 2;
  const midLowRank = startRank + Math.floor(midOffset);
  const midHighRank = startRank + Math.ceil(midOffset);
  const xLow = valueAtRank(entries, cumulative, midLowRank);
  const xHigh = valueAtRank(entries, cumulative, midHighRank);
  const value = midLowRank === midHighRank ? xLow : (xLow + xHigh) / 2;
  return { value, midLowRank, midHighRank, xLow, xHigh };
}

export function computeMedian(
  entries: NumericFrequencyEntry[],
  cumulative: number[],
  n: number,
): WorkedStatistic {
  if (n <= 0 || entries.length === 0) {
    return {
      id: 'median',
      label: 'Median',
      symbol: 'Q₂',
      value: null,
      status: 'undefined',
      undefinedReason: 'At least one valid data value is required.',
      formula: 'Median = middle value of ordered data (average of two middle values if n is even)',
      substituted: 'n = 0',
      steps: ['No valid observations are available.'],
    };
  }
  const m = medianOfRankRange(entries, cumulative, 1, n);
  const isOdd = n % 2 === 1;
  return {
    id: 'median',
    label: 'Median',
    symbol: 'Q₂',
    value: m.value,
    status: 'ok',
    formula: isOdd ? 'Median = x_((n + 1) / 2)' : 'Median = (x_(n / 2) + x_(n / 2 + 1)) / 2',
    substituted: isOdd
      ? `x_${m.midLowRank} = ${formatExactDisplay(m.value)}`
      : `(${formatExactDisplay(m.xLow)} + ${formatExactDisplay(m.xHigh)}) / 2`,
    steps: isOdd
      ? [
          `Ordered dataset has n = ${n} (odd).`,
          `Middle position is (${n} + 1) / 2 = ${m.midLowRank}.`,
          `Value at position ${m.midLowRank} is ${formatExactDisplay(m.value)}.`,
        ]
      : [
          `Ordered dataset has n = ${n} (even).`,
          `Two middle positions are ${m.midLowRank} and ${m.midHighRank}.`,
          `Average (${formatExactDisplay(m.xLow)} + ${formatExactDisplay(m.xHigh)}) / 2 = ${formatExactDisplay(m.value)}.`,
        ],
  };
}

export function computeQuartiles(
  entries: NumericFrequencyEntry[],
  cumulative: number[],
  n: number,
  method: QuartileMethod,
): { q1: WorkedStatistic; q2: WorkedStatistic; q3: WorkedStatistic; iqr: WorkedStatistic } {
  const methodName = QUARTILE_METHOD_LABELS[method];

  if (method === 'median-of-halves') {
    const q2 = { ...computeMedian(entries, cumulative, n), id: 'q2', label: 'Median (Q₂)', methodName };
    if (n < 2) {
      const reason = 'Median of halves needs at least 2 observations to form lower and upper halves.';
      const undef = (id: string, label: string, symbol: string): WorkedStatistic => ({
        id,
        label,
        symbol,
        value: null,
        status: 'undefined',
        undefinedReason: reason,
        formula: id === 'iqr' ? 'IQR = Q₃ − Q₁' : `${symbol} = median of ${id === 'q1' ? 'lower' : 'upper'} half`,
        substituted: `n = ${n}`,
        steps: [reason],
        methodName,
      });
      return {
        q1: undef('q1', 'Lower quartile', 'Q₁'),
        q2,
        q3: undef('q3', 'Upper quartile', 'Q₃'),
        iqr: undef('iqr', 'Interquartile range', 'IQR'),
      };
    }

    const halfCount = Math.floor(n / 2);
    const lowerStart = 1;
    const lowerEnd = halfCount;
    const upperStart = n % 2 === 0 ? halfCount + 1 : halfCount + 2;
    const upperEnd = n;

    const lower = medianOfRankRange(entries, cumulative, lowerStart, lowerEnd);
    const upper = medianOfRankRange(entries, cumulative, upperStart, upperEnd);

    const q1: WorkedStatistic = {
      id: 'q1',
      label: 'Lower quartile',
      symbol: 'Q₁',
      value: lower.value,
      status: 'ok',
      formula: 'Q₁ = median of lower half',
      substituted:
        lower.midLowRank === lower.midHighRank
          ? `x_${lower.midLowRank} = ${formatExactDisplay(lower.value)}`
          : `(${formatExactDisplay(lower.xLow)} + ${formatExactDisplay(lower.xHigh)}) / 2`,
      steps: [
        n % 2 === 0
          ? `Even n = ${n}: lower half is ranks ${lowerStart} to ${lowerEnd}.`
          : `Odd n = ${n}: exclude the median (rank ${halfCount + 1}); lower half is ranks ${lowerStart} to ${lowerEnd}.`,
        lower.midLowRank === lower.midHighRank
          ? `Median of lower half is rank ${lower.midLowRank} = ${formatExactDisplay(lower.value)}.`
          : `Median of lower half is (${formatExactDisplay(lower.xLow)} + ${formatExactDisplay(lower.xHigh)}) / 2 = ${formatExactDisplay(lower.value)}.`,
      ],
      methodName,
    };

    const q3: WorkedStatistic = {
      id: 'q3',
      label: 'Upper quartile',
      symbol: 'Q₃',
      value: upper.value,
      status: 'ok',
      formula: 'Q₃ = median of upper half',
      substituted:
        upper.midLowRank === upper.midHighRank
          ? `x_${upper.midLowRank} = ${formatExactDisplay(upper.value)}`
          : `(${formatExactDisplay(upper.xLow)} + ${formatExactDisplay(upper.xHigh)}) / 2`,
      steps: [
        n % 2 === 0
          ? `Even n = ${n}: upper half is ranks ${upperStart} to ${upperEnd}.`
          : `Odd n = ${n}: exclude the median (rank ${halfCount + 1}); upper half is ranks ${upperStart} to ${upperEnd}.`,
        upper.midLowRank === upper.midHighRank
          ? `Median of upper half is rank ${upper.midLowRank} = ${formatExactDisplay(upper.value)}.`
          : `Median of upper half is (${formatExactDisplay(upper.xLow)} + ${formatExactDisplay(upper.xHigh)}) / 2 = ${formatExactDisplay(upper.value)}.`,
      ],
      methodName,
    };

    const iqrVal = upper.value - lower.value;
    const iqr: WorkedStatistic = {
      id: 'iqr',
      label: 'Interquartile range',
      symbol: 'IQR',
      value: iqrVal,
      status: 'ok',
      formula: 'IQR = Q₃ − Q₁',
      substituted: `${formatExactDisplay(upper.value)} − ${formatExactDisplay(lower.value)}`,
      steps: [
        `Subtract Q₁ from Q₃: ${formatExactDisplay(upper.value)} − ${formatExactDisplay(lower.value)} = ${formatExactDisplay(iqrVal)}.`,
      ],
      methodName,
    };

    return { q1, q2, q3, iqr };
  }

  const fn =
    method === 'excel-inclusive' ? computeQuantileExcelInclusive : computeQuantileNPlus1;

  const q1 = fn('q1', 'Lower quartile', 0.25, entries, cumulative, n, 'Q₁');
  const q2 = fn('q2', 'Median (Q₂)', 0.5, entries, cumulative, n, 'Q₂');
  const q3 = fn('q3', 'Upper quartile', 0.75, entries, cumulative, n, 'Q₃');

  let iqr: WorkedStatistic;
  if (typeof q1.value === 'number' && typeof q3.value === 'number') {
    const val = q3.value - q1.value;
    iqr = {
      id: 'iqr',
      label: 'Interquartile range',
      symbol: 'IQR',
      value: val,
      status: 'ok',
      formula: 'IQR = Q₃ − Q₁',
      substituted: `${formatExactDisplay(q3.value)} − ${formatExactDisplay(q1.value)}`,
      steps: [
        `Subtract Q₁ from Q₃: ${formatExactDisplay(q3.value)} − ${formatExactDisplay(q1.value)} = ${formatExactDisplay(val)}.`,
      ],
      methodName,
    };
  } else {
    iqr = {
      id: 'iqr',
      label: 'Interquartile range',
      symbol: 'IQR',
      value: null,
      status: 'undefined',
      undefinedReason: 'IQR requires valid Q₁ and Q₃ values.',
      formula: 'IQR = Q₃ − Q₁',
      substituted: 'Undefined',
      steps: ['Cannot compute IQR without valid quartiles.'],
      methodName,
    };
  }

  return { q1, q2, q3, iqr };
}
