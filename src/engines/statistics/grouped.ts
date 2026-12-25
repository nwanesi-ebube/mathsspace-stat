import type { IntervalStyle } from '../../types/index.ts';
import { formatExactDisplay, isCellBlank, parseNonNegativeIntegerStrict, parseNumberStrict } from './format.ts';
import type {
  GroupedAnalysisOptions,
  GroupedBoundaryIssue,
  GroupedClassRow,
  GroupedModalClassInfo,
  GroupedSummary,
  RawGroupingOptions,
  RawGroupingSuggestion,
} from './groupedTypes.ts';
import type { CellValue, DecileEntry, ValidationIssue, WorkedStatistic } from './types.ts';

const EPS = 1e-9;

function nearlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= EPS;
}

function addValidationIssue(
  issues: ValidationIssue[],
  issueMap: Map<string, ValidationIssue>,
  issue: ValidationIssue,
): void {
  issues.push(issue);
  issueMap.set(`${issue.row}:${issue.col}`, issue);
}

/**
 * Counts decimal places represented in a finite number string (ignores trailing zeroes).
 */
export function countDecimalPlaces(value: number): number {
  if (!Number.isFinite(value) || Number.isInteger(value)) return 0;
  const s = value.toString().toLowerCase();
  if (s.includes('e-')) {
    const [coeff, expStr] = s.split('e-');
    const fracLen = coeff.includes('.') ? coeff.split('.')[1].length : 0;
    return fracLen + Number(expStr);
  }
  const dot = s.indexOf('.');
  if (dot === -1) return 0;
  return s.length - dot - 1;
}

export function detectDecimalPlacesFromNumbers(values: number[]): number {
  let maxDp = 0;
  for (const v of values) {
    const dp = countDecimalPlaces(Number(v.toPrecision(12)));
    if (dp > maxDp) maxDp = dp;
    if (maxDp >= 6) break;
  }
  return Math.min(maxDp, 6);
}

/**
 * Parses an open-ended or standard class interval text string such as:
 * - "1-10", "1–10", "1 to 10", "-10 to -1", "-10--1"
 * - "<10", "<= 10", "below 10", "under 10"
 * - "50+", ">50", ">= 50", "above 50", "over 50"
 * Returns { lower, upper } where null marks an open end.
 */
export function parseClassIntervalText(
  raw: string,
): { lower: number | null; upper: number | null } | null {
  const s = raw.trim().replace(/[–—−]/g, '-');
  if (!s) return null;

  // Open lower end: "< 10", "<= 10", "below 10", "under 10", "less than 10"
  const openLower = s.match(/^(?:<=?|below|under|less\s+than)\s*([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)$/i);
  if (openLower) {
    const upper = Number(openLower[1]);
    return Number.isFinite(upper) ? { lower: null, upper } : null;
  }

  // Open upper end: "50+", ">= 50", "> 50", "above 50", "over 50", "50 and over"
  const openUpperPrefix = s.match(/^(?:>=?|above|over|more\s+than)\s*([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)$/i);
  if (openUpperPrefix) {
    const lower = Number(openUpperPrefix[1]);
    return Number.isFinite(lower) ? { lower, upper: null } : null;
  }
  const openUpperSuffix = s.match(/^([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s*(?:\+|\band\s+(?:over|above|more)\b)$/i);
  if (openUpperSuffix) {
    const lower = Number(openUpperSuffix[1]);
    return Number.isFinite(lower) ? { lower, upper: null } : null;
  }

  // Closed interval with word separator: "10 to <20", "10 to 20", "10 - 20", "-5 to 5", "-10--1"
  const toMatch = s.match(
    /^([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s*(?:to|to\s+below|to\s+under|-\s*)\s*<?\s*([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)$/i,
  );
  if (toMatch) {
    const lower = Number(toMatch[1]);
    const upper = Number(toMatch[2]);
    if (Number.isFinite(lower) && Number.isFinite(upper)) {
      return { lower, upper };
    }
  }

  return null;
}

export function formatIntervalLabel(
  lower: number | null,
  upper: number | null,
  style: IntervalStyle,
): string {
  if (lower === null && upper === null) return 'Open';
  if (lower === null && upper !== null) {
    return style === 'continuous' ? `< ${formatExactDisplay(upper)}` : `≤ ${formatExactDisplay(upper)}`;
  }
  if (lower !== null && upper === null) {
    return style === 'continuous' ? `≥ ${formatExactDisplay(lower)}` : `${formatExactDisplay(lower)}+`;
  }
  if (style === 'continuous') {
    return `${formatExactDisplay(lower!)}–${formatExactDisplay(upper!)}`;
  }
  return `${formatExactDisplay(lower!)}–${formatExactDisplay(upper!)}`;
}

/**
 * Computes the half-gap to expand inclusive class limits outward into boundaries.
 * - Whole numbers with gap 1 (e.g. 1-10, 11-20) -> 0.5
 * - 1 decimal place with gap 0.1 (e.g. 1.0-1.9, 2.0-2.9) -> 0.05
 * Uses the smallest positive gap between consecutive closed classes when present,
 * otherwise infers from the decimal precision of the limits.
 */
function determineInclusiveHalfGap(
  items: { lowerLimit: number | null; upperLimit: number | null }[],
): number {
  let minPositiveGap = Infinity;
  for (let i = 0; i < items.length - 1; i += 1) {
    const currUpper = items[i].upperLimit;
    const nextLower = items[i + 1].lowerLimit;
    if (currUpper !== null && nextLower !== null) {
      const gap = nextLower - currUpper;
      if (gap > EPS && gap < minPositiveGap) {
        minPositiveGap = gap;
      }
    }
  }

  if (Number.isFinite(minPositiveGap)) {
    // Clean binary floating-point noise like 0.09999999999999964 -> 0.1
    const cleanGap = Number(minPositiveGap.toPrecision(10));
    return Number((cleanGap / 2).toPrecision(10));
  }

  // Fallback when there is only 1 class or no positive gaps: infer from decimal precision.
  const limitNums: number[] = [];
  for (const item of items) {
    if (item.lowerLimit !== null) limitNums.push(item.lowerLimit);
    if (item.upperLimit !== null) limitNums.push(item.upperLimit);
  }
  const dp = detectDecimalPlacesFromNumbers(limitNums);
  if (dp === 0) return 0.5;
  return Number((10 ** -dp / 2).toPrecision(10));
}

function roundToPrecision(val: number, dp: number): number {
  const factor = 10 ** dp;
  return Math.round(val * factor) / factor;
}

/**
 * Suggests class count, start, and width for grouping raw numerical data using Sturges' rule.
 */
export function suggestGroupingFromRaw(
  rawValues: number[],
  intervalStyle: IntervalStyle,
): RawGroupingSuggestion | null {
  const values = rawValues.filter((v) => Number.isFinite(v));
  if (values.length === 0) return null;

  let min = values[0];
  let max = values[0];
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] < min) min = values[i];
    if (values[i] > max) max = values[i];
  }

  const n = values.length;
  // Sturges' rule: k = ceil(1 + 3.322 * log10(n))
  const classCount = Math.max(1, Math.min(30, Math.ceil(1 + 3.322 * Math.log10(n))));
  const dp = detectDecimalPlacesFromNumbers(values);
  const step = dp === 0 ? 1 : 10 ** -dp;
  const span = max - min;

  if (intervalStyle === 'inclusive') {
    const rawWidth = span === 0 ? step : (span + step) / classCount;
    const width =
      dp === 0 ? Math.max(1, Math.ceil(rawWidth)) : Math.max(step, roundToPrecision(Math.ceil(rawWidth / step) * step, dp));
    const start = dp === 0 ? Math.floor(min) : roundToPrecision(min, dp);
    return { classCount, start, width, min, max, count: n, decimalPlaces: dp };
  }

  // Continuous style: [start, start + width), ...
  const rawWidth = span === 0 ? (dp === 0 ? 1 : step) : span / classCount;
  const width =
    dp === 0 ? Math.max(1, Math.ceil(rawWidth)) : Math.max(step, roundToPrecision(Math.ceil(rawWidth / step) * step, dp));
  const start = dp === 0 ? Math.floor(min) : roundToPrecision(Math.floor(min / step) * step, dp);
  // Ensure the last class covers max (especially if max sits right on the upper boundary).
  const adjustedCount =
    start + width * classCount <= max + EPS && span > 0
      ? Math.max(classCount, Math.floor((max - start) / width) + 1)
      : classCount;

  return { classCount: adjustedCount, start, width, min, max, count: n, decimalPlaces: dp };
}

/**
 * Groups raw numerical observations into table rows: [lowerLimit, upperLimit, frequency].
 * Guarantees that frequencies total exactly the number of valid observations!
 */
export function groupRawValues(
  rawValues: number[],
  options: RawGroupingOptions,
): string[][] {
  const values = rawValues.filter((v) => Number.isFinite(v));
  if (values.length === 0) return [];

  const { start, width, intervalStyle } = options;
  const dp = options.decimalPlaces ?? detectDecimalPlacesFromNumbers(values);
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 1;
  const safeStart = Number.isFinite(start) ? start : Math.floor(Math.min(...values));
  let classCount = Math.max(1, Math.min(200, Math.round(options.classCount)));

  let min = values[0];
  let max = values[0];
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] < min) min = values[i];
    if (values[i] > max) max = values[i];
  }

  const effectiveStart = Math.min(safeStart, min);
  const step = dp === 0 ? 1 : 10 ** -dp;

  // Expand classCount automatically if user's start/width leaves max outside the final class.
  const requiredUpperSpan = max - effectiveStart;
  if (intervalStyle === 'inclusive') {
    const needed = Math.floor((requiredUpperSpan + EPS) / safeWidth) + 1;
    if (needed > classCount) classCount = Math.min(200, needed);
  } else {
    // In continuous mode [L, U), if max equals U, it joins the higher class.
    const needed = Math.floor((requiredUpperSpan + EPS) / safeWidth) + 1;
    if (needed > classCount) classCount = Math.min(200, needed);
  }

  const counts = new Array<number>(classCount).fill(0);
  for (const v of values) {
    let idx = Math.floor((v - effectiveStart + EPS) / safeWidth);
    if (idx < 0) idx = 0;
    if (idx >= classCount) idx = classCount - 1;
    counts[idx] += 1;
  }

  const rows: string[][] = [];
  for (let i = 0; i < classCount; i += 1) {
    const lower = Number((effectiveStart + i * safeWidth).toFixed(Math.max(dp, 6)));
    const upper =
      intervalStyle === 'inclusive'
        ? Number((effectiveStart + (i + 1) * safeWidth - step).toFixed(Math.max(dp, 6)))
        : Number((effectiveStart + (i + 1) * safeWidth).toFixed(Math.max(dp, 6)));
    rows.push([formatExactDisplay(lower), formatExactDisplay(upper), String(counts[i])]);
  }
  return rows;
}

function makeUndefinedStat(
  id: string,
  label: string,
  formula: string,
  reason: string,
  symbol?: string,
): WorkedStatistic {
  return {
    id,
    label,
    symbol,
    value: null,
    status: 'undefined',
    undefinedReason: reason,
    formula,
    substituted: 'Undefined',
    steps: [reason],
  };
}

function computeGroupedQuantile(
  id: string,
  label: string,
  target: number,
  targetFormulaText: string,
  classes: GroupedClassRow[],
  totalN: number,
  symbol?: string,
): WorkedStatistic {
  const formula = `${symbol ?? label} = L + ((${targetFormulaText} − C) / f) × h`;
  if (totalN <= 0 || classes.length === 0) {
    return makeUndefinedStat(
      id,
      label,
      formula,
      'At least one valid class with frequency above 0 is required.',
      symbol,
    );
  }

  // First class with cumulative frequency >= target AND frequency > 0.
  const targetIdx = classes.findIndex(
    (c) => c.cfLessThan >= target - EPS && c.frequency > 0,
  );
  if (targetIdx === -1) {
    return makeUndefinedStat(
      id,
      label,
      formula,
      'Could not locate a class containing the target cumulative position.',
      symbol,
    );
  }

  const cls = classes[targetIdx];
  if (!cls.isClosed || cls.lowerBoundary === null || cls.width === null) {
    return {
      id,
      label,
      symbol,
      value: null,
      status: 'undefined',
      undefinedReason: `Class "${cls.label}" is open-ended, so ${label.toLowerCase()} cannot be estimated unless you supply the missing limit.`,
      formula,
      substituted: `Target = ${formatExactDisplay(target)} lies in open-ended class "${cls.label}"`,
      steps: [
        `Target position: ${targetFormulaText} = ${formatExactDisplay(target)}.`,
        `First class with cumulative frequency ≥ ${formatExactDisplay(target)} and f > 0 is "${cls.label}".`,
        'That class is open-ended, so its lower boundary (L) and class width (h) are unknown.',
      ],
    };
  }

  const L = cls.lowerBoundary;
  const C = targetIdx === 0 ? 0 : classes[targetIdx - 1].cfLessThan;
  const f = cls.frequency;
  const h = cls.width;
  const value = L + ((target - C) / f) * h;

  return {
    id,
    label,
    symbol,
    value,
    status: 'ok',
    formula,
    substituted: `${formatExactDisplay(L)} + ((${formatExactDisplay(target)} − ${formatExactDisplay(C)}) / ${formatExactDisplay(f)}) × ${formatExactDisplay(h)}`,
    steps: [
      `Calculate target position: ${targetFormulaText} = ${formatExactDisplay(target)}.`,
      `First class with cumulative frequency ≥ ${formatExactDisplay(target)} and f > 0 is "${cls.label}" (cf = ${cls.cfLessThan}).`,
      `Read from that class: L = ${formatExactDisplay(L)}, C = ${C}, f = ${f}, h = ${formatExactDisplay(h)}.`,
      `(${formatExactDisplay(target)} − ${C}) / ${f} = ${formatExactDisplay((target - C) / f)}.`,
      `Multiply by h (${formatExactDisplay(h)}) and add L (${formatExactDisplay(L)}): ${formatExactDisplay(value)}.`,
    ],
  };
}

/**
 * Main pure analysis function for grouped frequency distributions.
 * Rows use 3 columns: [lowerLimit, upperLimit, frequency].
 * Zero React/DOM/browser dependencies. Never rounds during calculation.
 */
export function analyseGroupedDataset(
  rows: CellValue[][],
  options: GroupedAnalysisOptions = {},
): GroupedSummary {
  const intervalStyle: IntervalStyle = options.intervalStyle ?? 'inclusive';
  const customPercentile = Math.max(
    0,
    Math.min(100, Number.isFinite(options.customPercentile) ? (options.customPercentile as number) : 90),
  );

  const issues: ValidationIssue[] = [];
  const issueMap = new Map<string, ValidationIssue>();
  const boundaryIssues: GroupedBoundaryIssue[] = [];

  let nonEmptyRows = 0;
  let validRowCount = 0;
  let invalidRowCount = 0;

  interface ParsedDraft {
    row: number;
    lowerLimit: number | null;
    upperLimit: number | null;
    frequency: number;
    isOpenEnded: boolean;
  }

  const drafts: ParsedDraft[] = [];

  for (let r = 0; r < rows.length; r += 1) {
    const lowerCell = rows[r]?.[0] ?? '';
    const upperCell = rows[r]?.[1] ?? '';
    const freqCell = rows[r]?.[2] ?? '';

    if (isCellBlank(lowerCell) && isCellBlank(upperCell) && isCellBlank(freqCell)) {
      continue;
    }
    nonEmptyRows += 1;

    let rowValid = true;
    let lowerLimit: number | null = null;
    let upperLimit: number | null = null;

    // Support shorthand interval text entered directly into the lower limit cell (e.g. "1-10", "<10", "50+")
    const lowerStr = typeof lowerCell === 'string' ? lowerCell.trim() : String(lowerCell ?? '').trim();
    const shorthand = isCellBlank(upperCell) ? parseClassIntervalText(lowerStr) : null;

    if (shorthand) {
      lowerLimit = shorthand.lower;
      upperLimit = shorthand.upper;
    } else {
      const lowerBlank = isCellBlank(lowerCell);
      const upperBlank = isCellBlank(upperCell);

      if (lowerBlank && upperBlank) {
        rowValid = false;
        addValidationIssue(issues, issueMap, {
          row: r,
          col: 0,
          kind: 'empty',
          message: 'Enter at least a lower or upper limit for this class.',
        });
      } else {
        if (!lowerBlank) {
          const parsedLower = parseNumberStrict(lowerCell);
          if (!parsedLower.ok) {
            rowValid = false;
            addValidationIssue(issues, issueMap, {
              row: r,
              col: 0,
              kind: parsedLower.kind,
              message: parsedLower.message,
            });
          } else {
            lowerLimit = parsedLower.value;
          }
        }
        if (!upperBlank) {
          const parsedUpper = parseNumberStrict(upperCell);
          if (!parsedUpper.ok) {
            rowValid = false;
            addValidationIssue(issues, issueMap, {
              row: r,
              col: 1,
              kind: parsedUpper.kind,
              message: parsedUpper.message,
            });
          } else {
            upperLimit = parsedUpper.value;
          }
        }
      }
    }

    if (lowerLimit !== null && upperLimit !== null) {
      if (intervalStyle === 'continuous' ? upperLimit <= lowerLimit : upperLimit < lowerLimit) {
        rowValid = false;
        addValidationIssue(issues, issueMap, {
          row: r,
          col: 1,
          kind: 'not-a-number',
          message:
            intervalStyle === 'continuous'
              ? `Upper limit (${formatExactDisplay(upperLimit)}) must be greater than lower limit (${formatExactDisplay(lowerLimit)}).`
              : `Upper limit (${formatExactDisplay(upperLimit)}) must be ≥ lower limit (${formatExactDisplay(lowerLimit)}).`,
        });
        boundaryIssues.push({
          row: r,
          kind: 'invalid-order',
          message: `Row ${r + 1}: upper limit must be above lower limit.`,
        });
      }
    }

    const parsedFreq = parseNonNegativeIntegerStrict(freqCell);
    if (!parsedFreq.ok) {
      rowValid = false;
      addValidationIssue(issues, issueMap, {
        row: r,
        col: 2,
        kind: parsedFreq.kind,
        message: parsedFreq.message,
      });
    }

    if (rowValid && parsedFreq.ok) {
      validRowCount += 1;
      drafts.push({
        row: r,
        lowerLimit,
        upperLimit,
        frequency: parsedFreq.value,
        isOpenEnded: lowerLimit === null || upperLimit === null,
      });
    } else {
      invalidRowCount += 1;
    }
  }

  // Flag unsorted class ordering, gaps, overlaps, and open-ended rows.
  const halfGapUsed = intervalStyle === 'inclusive' ? determineInclusiveHalfGap(drafts) : 0;

  for (let i = 0; i < drafts.length; i += 1) {
    const curr = drafts[i];
    if (curr.isOpenEnded) {
      boundaryIssues.push({
        row: curr.row,
        kind: 'open-ended',
        message: `Row ${curr.row + 1} (${formatIntervalLabel(curr.lowerLimit, curr.upperLimit, intervalStyle)}): open-ended class. Supply the missing limit to calculate the mean and class mark.`,
      });
    }
    if (i < drafts.length - 1) {
      const next = drafts[i + 1];
      if (curr.lowerLimit !== null && next.lowerLimit !== null && next.lowerLimit < curr.lowerLimit - EPS) {
        boundaryIssues.push({
          row: next.row,
          kind: 'unsorted',
          message: `Row ${next.row + 1} starts below Row ${curr.row + 1}. Order classes ascending for accurate cumulative frequencies.`,
        });
      } else if (curr.upperLimit !== null && next.lowerLimit !== null) {
        const gap = next.lowerLimit - curr.upperLimit;
        if (intervalStyle === 'continuous') {
          if (gap < -EPS) {
            boundaryIssues.push({
              row: next.row,
              kind: 'overlap',
              message: `Overlap between Row ${curr.row + 1} (upper ${formatExactDisplay(curr.upperLimit)}) and Row ${next.row + 1} (lower ${formatExactDisplay(next.lowerLimit)}).`,
            });
          } else if (gap > EPS) {
            boundaryIssues.push({
              row: next.row,
              kind: 'gap',
              message: `Gap of ${formatExactDisplay(gap)} between Row ${curr.row + 1} (upper ${formatExactDisplay(curr.upperLimit)}) and Row ${next.row + 1} (lower ${formatExactDisplay(next.lowerLimit)}).`,
            });
          }
        } else {
          // Inclusive style: expected gap is 2 * halfGapUsed
          const expectedGap = 2 * halfGapUsed;
          if (gap < -EPS) {
            boundaryIssues.push({
              row: next.row,
              kind: 'overlap',
              message: `Overlap between Row ${curr.row + 1} (upper ${formatExactDisplay(curr.upperLimit)}) and Row ${next.row + 1} (lower ${formatExactDisplay(next.lowerLimit)}).`,
            });
          } else if (gap <= EPS) {
            boundaryIssues.push({
              row: next.row,
              kind: 'overlap',
              message: `Classes touch with zero gap between Row ${curr.row + 1} and Row ${next.row + 1}. Switch to Continuous style or adjust limits.`,
            });
          } else if (gap > expectedGap + EPS) {
            boundaryIssues.push({
              row: next.row,
              kind: 'gap',
              message: `Unusual gap of ${formatExactDisplay(gap)} between Row ${curr.row + 1} (${formatExactDisplay(curr.upperLimit)}) and Row ${next.row + 1} (${formatExactDisplay(next.lowerLimit)}). Expected gap ${formatExactDisplay(expectedGap)}.`,
            });
          }
        }
      }
    }
  }

  const totalFrequency = drafts.reduce((acc, d) => acc + d.frequency, 0);
  const hasOpenEnded = drafts.some((d) => d.isOpenEnded);
  const allClosed = drafts.length > 0 && !hasOpenEnded;

  // Determine default assumed mean A (middle closed class mark, or user override).
  const closedDrafts = drafts.filter((d) => !d.isOpenEnded);
  let assumedMeanUsed: number | null = null;
  if (allClosed && closedDrafts.length > 0) {
    if (options.assumedMean !== undefined && options.assumedMean !== null && Number.isFinite(options.assumedMean)) {
      assumedMeanUsed = options.assumedMean;
    } else {
      const midIdx = Math.floor((closedDrafts.length - 1) / 2);
      const mid = closedDrafts[midIdx];
      const lb = intervalStyle === 'inclusive' ? mid.lowerLimit! - halfGapUsed : mid.lowerLimit!;
      const ub = intervalStyle === 'inclusive' ? mid.upperLimit! + halfGapUsed : mid.upperLimit!;
      assumedMeanUsed = (lb + ub) / 2;
    }
  }

  // Build full computed class rows.
  const classes: GroupedClassRow[] = [];
  let runningLess = 0;
  let sumFxAccum = 0;
  let sumFdAccum = 0;

  for (let i = 0; i < drafts.length; i += 1) {
    const d = drafts[i];
    const lb =
      d.lowerLimit === null
        ? null
        : intervalStyle === 'inclusive'
          ? d.lowerLimit - halfGapUsed
          : d.lowerLimit;
    const ub =
      d.upperLimit === null
        ? null
        : intervalStyle === 'inclusive'
          ? d.upperLimit + halfGapUsed
          : d.upperLimit;
    const isClosed = lb !== null && ub !== null && ub > lb;
    const width = isClosed ? ub! - lb! : null;
    const classMark = isClosed ? (lb! + ub!) / 2 : null;
    const fx = classMark !== null ? d.frequency * classMark : null;
    const dev = classMark !== null && assumedMeanUsed !== null ? classMark - assumedMeanUsed : null;
    const fd = dev !== null ? d.frequency * dev : null;
    const density = width !== null && width > 0 ? d.frequency / width : null;

    if (fx !== null) sumFxAccum += fx;
    if (fd !== null) sumFdAccum += fd;

    runningLess += d.frequency;
    const cfGreater = totalFrequency - (runningLess - d.frequency);

    classes.push({
      row: d.row,
      label: formatIntervalLabel(d.lowerLimit, d.upperLimit, intervalStyle),
      lowerLimit: d.lowerLimit,
      upperLimit: d.upperLimit,
      lowerBoundary: lb,
      upperBoundary: ub,
      width,
      classMark,
      frequency: d.frequency,
      cfLessThan: runningLess,
      cfGreaterThan: cfGreater,
      fx,
      d: dev,
      fd,
      frequencyDensity: density,
      isOpenEnded: d.isOpenEnded,
      isClosed,
      isValid: true,
    });
  }

  const closedWidths = classes
    .filter((c) => c.width !== null)
    .map((c) => c.width as number);
  const firstWidth = closedWidths[0];
  const hasUnequalWidths =
    closedWidths.length > 1 && closedWidths.some((w) => !nearlyEqual(w, firstWidth));

  const lessThanCumulative = classes.map((c) => c.cfLessThan);
  const greaterThanCumulative = classes.map((c) => c.cfGreaterThan);

  const sumFx = allClosed ? sumFxAccum : null;
  const sumFd = allClosed && assumedMeanUsed !== null ? sumFdAccum : null;

  // Mean (direct & assumed mean)
  let meanDirect: WorkedStatistic;
  let meanAssumed: WorkedStatistic;
  if (classes.length === 0 || totalFrequency === 0) {
    meanDirect = makeUndefinedStat(
      'mean-direct',
      'Estimated mean (direct)',
      'x̄ ≈ Σfx / Σf',
      'Enter at least one valid class with frequency above 0.',
      'x̄',
    );
    meanAssumed = makeUndefinedStat(
      'mean-assumed',
      'Estimated mean (assumed mean)',
      'x̄ ≈ A + Σfd / Σf,  d = x − A',
      'Enter at least one valid class with frequency above 0.',
      'x̄',
    );
  } else if (hasOpenEnded || sumFx === null) {
    const reason =
      'Open-ended classes do not have a defined midpoint or width, so the mean cannot be estimated unless you supply the missing limit(s).';
    meanDirect = makeUndefinedStat('mean-direct', 'Estimated mean (direct)', 'x̄ ≈ Σfx / Σf', reason, 'x̄');
    meanAssumed = makeUndefinedStat(
      'mean-assumed',
      'Estimated mean (assumed mean)',
      'x̄ ≈ A + Σfd / Σf,  d = x − A',
      reason,
      'x̄',
    );
  } else {
    const meanVal = sumFx / totalFrequency;
    meanDirect = {
      id: 'mean-direct',
      label: 'Estimated mean (direct)',
      symbol: 'x̄',
      value: meanVal,
      status: 'ok',
      formula: 'x̄ ≈ Σ(f · x) / Σf',
      substituted: `${formatExactDisplay(sumFx)} / ${totalFrequency}`,
      steps: [
        'Use each class mark x = (lower boundary + upper boundary) / 2 as the class midpoint.',
        `Sum all products f × x: Σfx = ${formatExactDisplay(sumFx)}.`,
        `Total frequency: N = Σf = ${totalFrequency}.`,
        `Divide: ${formatExactDisplay(sumFx)} / ${totalFrequency} = ${formatExactDisplay(meanVal)}.`,
      ],
    };

    const A = assumedMeanUsed!;
    const sfd = sumFd!;
    const assumedVal = A + sfd / totalFrequency;
    meanAssumed = {
      id: 'mean-assumed',
      label: 'Estimated mean (assumed mean)',
      symbol: 'x̄',
      value: assumedVal,
      status: 'ok',
      formula: 'x̄ ≈ A + Σ(f · d) / Σf,  where d = x − A',
      substituted: `${formatExactDisplay(A)} + (${formatExactDisplay(sfd)} / ${totalFrequency})`,
      steps: [
        `Assumed mean A = ${formatExactDisplay(A)}.`,
        'Calculate deviation d = x − A and f × d for each class.',
        `Sum deviations: Σfd = ${formatExactDisplay(sfd)}.`,
        `Divide Σfd by N: ${formatExactDisplay(sfd)} / ${totalFrequency} = ${formatExactDisplay(sfd / totalFrequency)}.`,
        `Add A: ${formatExactDisplay(A)} + ${formatExactDisplay(sfd / totalFrequency)} = ${formatExactDisplay(assumedVal)}.`,
      ],
    };
  }

  // Median, Quartiles, IQR, Deciles D1-D9, Custom percentile
  const median = computeGroupedQuantile(
    'median',
    'Estimated median',
    totalFrequency / 2,
    'N / 2',
    classes,
    totalFrequency,
    'Q₂',
  );
  const q1 = computeGroupedQuantile(
    'q1',
    'Estimated lower quartile',
    totalFrequency / 4,
    'N / 4',
    classes,
    totalFrequency,
    'Q₁',
  );
  const q2 = { ...median, id: 'q2', label: 'Estimated median (Q₂)', symbol: 'Q₂' };
  const q3 = computeGroupedQuantile(
    'q3',
    'Estimated upper quartile',
    (3 * totalFrequency) / 4,
    '3N / 4',
    classes,
    totalFrequency,
    'Q₃',
  );

  let iqr: WorkedStatistic;
  if (typeof q1.value === 'number' && typeof q3.value === 'number') {
    const val = q3.value - q1.value;
    iqr = {
      id: 'iqr',
      label: 'Estimated interquartile range',
      symbol: 'IQR',
      value: val,
      status: 'ok',
      formula: 'IQR ≈ Q₃ − Q₁',
      substituted: `${formatExactDisplay(q3.value)} − ${formatExactDisplay(q1.value)}`,
      steps: [
        `Estimated Q₁ = ${formatExactDisplay(q1.value)}, Q₃ = ${formatExactDisplay(q3.value)}.`,
        `Subtract: ${formatExactDisplay(q3.value)} − ${formatExactDisplay(q1.value)} = ${formatExactDisplay(val)}.`,
      ],
    };
  } else {
    iqr = makeUndefinedStat(
      'iqr',
      'Estimated interquartile range',
      'IQR ≈ Q₃ − Q₁',
      'IQR requires both Q₁ and Q₃ to be defined (their classes must be closed).',
      'IQR',
    );
  }

  const customPercentileStat = computeGroupedQuantile(
    'custom-percentile',
    `Estimated percentile P${formatExactDisplay(customPercentile)}`,
    (customPercentile * totalFrequency) / 100,
    `${formatExactDisplay(customPercentile)}N / 100`,
    classes,
    totalFrequency,
    `P${formatExactDisplay(customPercentile)}`,
  );

  const deciles: DecileEntry[] = Array.from({ length: 9 }, (_, i) => {
    const idx = i + 1;
    return {
      index: idx,
      label: `D${idx}`,
      percentile: idx * 10,
      stat: computeGroupedQuantile(
        `d${idx}`,
        `Estimated decile D${idx}`,
        (idx * totalFrequency) / 10,
        `${idx}N / 10`,
        classes,
        totalFrequency,
        `D${idx}`,
      ),
    };
  });

  // Modal class & Mode estimate
  let modalClass: GroupedModalClassInfo | null = null;
  let mode: WorkedStatistic;
  const modeFormula = 'Mode ≈ L + ((f₁ − f₀) / (2f₁ − f₀ − f₂)) × h';

  const positiveClosedClasses = classes
    .map((c, idx) => ({ cls: c, idx }))
    .filter(({ cls }) => cls.frequency > 0);

  if (classes.length === 0 || totalFrequency === 0 || positiveClosedClasses.length === 0) {
    mode = makeUndefinedStat(
      'mode',
      'Estimated mode',
      modeFormula,
      'Enter at least one valid class with frequency above 0.',
    );
  } else if (hasOpenEnded && !hasUnequalWidths) {
    // Open-ended class prevents equal-width frequency comparison across the entire table.
    const maxF = Math.max(...classes.map((c) => c.frequency));
    const maxIndices = classes
      .map((c, idx) => (c.frequency === maxF ? idx : -1))
      .filter((idx) => idx >= 0);
    modalClass = {
      indices: maxIndices,
      labels: maxIndices.map((idx) => classes[idx].label),
      criterion: 'frequency',
      criterionLabel: 'frequency (open-ended widths present)',
      maxValue: maxF,
      allEqualWidth: false,
    };
    mode = makeUndefinedStat(
      'mode',
      'Estimated mode',
      modeFormula,
      'No mode estimate: open-ended classes have unknown width, so equal class widths cannot be confirmed.',
    );
  } else {
    const useDensity = hasUnequalWidths;
    if (useDensity) {
      const closedWithIdx = classes
        .map((c, idx) => ({ cls: c, idx }))
        .filter(({ cls }) => cls.frequencyDensity !== null);
      if (closedWithIdx.length === 0) {
        mode = makeUndefinedStat(
          'mode',
          'Estimated mode',
          modeFormula,
          'No closed classes are available to calculate frequency density.',
        );
      } else {
        const maxD = Math.max(...closedWithIdx.map(({ cls }) => cls.frequencyDensity as number));
        const modalIndices = closedWithIdx
          .filter(({ cls }) => nearlyEqual(cls.frequencyDensity as number, maxD))
          .map(({ idx }) => idx);

        modalClass = {
          indices: modalIndices,
          labels: modalIndices.map((idx) => classes[idx].label),
          criterion: 'frequency-density',
          criterionLabel: 'highest frequency density (unequal class widths)',
          maxValue: maxD,
          allEqualWidth: false,
        };

        if (modalIndices.length !== 1) {
          mode = makeUndefinedStat(
            'mode',
            'Estimated mode',
            modeFormula,
            `No mode estimate: there are ${modalIndices.length} tied modal classes (${modalClass.labels.join(', ')}), not a single modal class.`,
          );
        } else {
          const mIdx = modalIndices[0];
          const mCls = classes[mIdx];
          const leftCls = mIdx > 0 ? classes[mIdx - 1] : null;
          const rightCls = mIdx < classes.length - 1 ? classes[mIdx + 1] : null;
          const leftOk = !leftCls || (leftCls.isClosed && leftCls.width !== null && mCls.width !== null && nearlyEqual(leftCls.width, mCls.width));
          const rightOk = !rightCls || (rightCls.isClosed && rightCls.width !== null && mCls.width !== null && nearlyEqual(rightCls.width, mCls.width));

          if (!mCls.isClosed || !leftOk || !rightOk) {
            const badSides: string[] = [];
            if (!leftOk && leftCls) badSides.push(`"${leftCls.label}" (width ${leftCls.width !== null ? formatExactDisplay(leftCls.width) : 'open'})`);
            if (!rightOk && rightCls) badSides.push(`"${rightCls.label}" (width ${rightCls.width !== null ? formatExactDisplay(rightCls.width) : 'open'})`);
            mode = {
              id: 'mode',
              label: 'Estimated mode',
              value: null,
              status: 'undefined',
              undefinedReason: `No mode estimate: modal class "${mCls.label}" (width ${formatExactDisplay(mCls.width!)}) does not have the same width as its neighbouring class ${badSides.join(' and ')}.`,
              formula: modeFormula,
              substituted: 'Neighbour width mismatch',
              steps: [
                `Class widths are unequal, so modal class is chosen by highest frequency density: "${mCls.label}" (${formatExactDisplay(maxD)}).`,
                `The mode interpolation formula requires the modal class and its immediate neighbours to share the same width.`,
                `Width mismatch with ${badSides.join(' and ')}, so no reliable mode estimate can be given.`,
              ],
            };
          } else {
            const f1 = mCls.frequency;
            const f0 = leftCls ? leftCls.frequency : 0;
            const f2 = rightCls ? rightCls.frequency : 0;
            const denom = 2 * f1 - f0 - f2;
            if (denom <= 0) {
              mode = makeUndefinedStat(
                'mode',
                'Estimated mode',
                modeFormula,
                'No mode estimate: denominator 2f₁ − f₀ − f₂ is zero or negative.',
              );
            } else {
              const L = mCls.lowerBoundary!;
              const h = mCls.width!;
              const val = L + ((f1 - f0) / denom) * h;
              mode = {
                id: 'mode',
                label: 'Estimated mode',
                value: val,
                status: 'ok',
                formula: modeFormula,
                substituted: `${formatExactDisplay(L)} + ((${f1} − ${f0}) / (2×${f1} − ${f0} − ${f2})) × ${formatExactDisplay(h)}`,
                steps: [
                  `Unique modal class is "${mCls.label}" with matching neighbour widths (h = ${formatExactDisplay(h)}).`,
                  `Read L = ${formatExactDisplay(L)}, f₁ = ${f1}, f₀ = ${f0}${leftCls ? '' : ' (no left neighbour)'}, f₂ = ${f2}${rightCls ? '' : ' (no right neighbour)'}.`,
                  `Numerator: ${f1} − ${f0} = ${f1 - f0}; Denominator: ${2 * f1} − ${f0} − ${f2} = ${denom}.`,
                  `Mode ≈ ${formatExactDisplay(L)} + (${f1 - f0} / ${denom}) × ${formatExactDisplay(h)} = ${formatExactDisplay(val)}.`,
                ],
              };
            }
          }
        }
      }
    } else {
      // Equal widths across the table -> highest frequency
      const maxF = Math.max(...classes.map((c) => c.frequency));
      const modalIndices = classes
        .map((c, idx) => (c.frequency === maxF ? idx : -1))
        .filter((idx) => idx >= 0);

      modalClass = {
        indices: modalIndices,
        labels: modalIndices.map((idx) => classes[idx].label),
        criterion: 'frequency',
        criterionLabel: 'highest frequency (equal class widths)',
        maxValue: maxF,
        allEqualWidth: true,
      };

      if (modalIndices.length !== 1) {
        mode = makeUndefinedStat(
          'mode',
          'Estimated mode',
          modeFormula,
          `No mode estimate: there are ${modalIndices.length} tied modal classes (${modalClass.labels.join(', ')}), so the mode is not unique.`,
        );
      } else {
        const mIdx = modalIndices[0];
        const mCls = classes[mIdx];
        const f1 = mCls.frequency;
        const f0 = mIdx > 0 ? classes[mIdx - 1].frequency : 0;
        const f2 = mIdx < classes.length - 1 ? classes[mIdx + 1].frequency : 0;
        const denom = 2 * f1 - f0 - f2;
        if (denom <= 0) {
          mode = makeUndefinedStat(
            'mode',
            'Estimated mode',
            modeFormula,
            'No mode estimate: denominator 2f₁ − f₀ − f₂ is zero or negative.',
          );
        } else {
          const L = mCls.lowerBoundary!;
          const h = mCls.width!;
          const val = L + ((f1 - f0) / denom) * h;
          mode = {
            id: 'mode',
            label: 'Estimated mode',
            value: val,
            status: 'ok',
            formula: modeFormula,
            substituted: `${formatExactDisplay(L)} + ((${f1} − ${f0}) / (2×${f1} − ${f0} − ${f2})) × ${formatExactDisplay(h)}`,
            steps: [
              `All class widths are equal (h = ${formatExactDisplay(h)}). Unique modal class is "${mCls.label}" (f₁ = ${f1}).`,
              `Neighbouring frequencies: f₀ = ${f0}${mIdx > 0 ? '' : ' (no lower class)'}, f₂ = ${f2}${mIdx < classes.length - 1 ? '' : ' (no upper class)'}.`,
              `Numerator: ${f1} − ${f0} = ${f1 - f0}; Denominator: ${2 * f1} − ${f0} − ${f2} = ${denom}.`,
              `Mode ≈ ${formatExactDisplay(L)} + (${f1 - f0} / ${denom}) × ${formatExactDisplay(h)} = ${formatExactDisplay(val)}.`,
            ],
          };
        }
      }
    }
  }

  return {
    intervalStyle,
    halfGapUsed,
    totalFrequency,
    sumFx,
    sumFd,
    assumedMeanUsed,
    hasOpenEnded,
    hasUnequalWidths,
    allClosed,
    classes,
    validClasses: classes,
    lessThanCumulative,
    greaterThanCumulative,
    modalClass,
    meanDirect,
    meanAssumed,
    median,
    q1,
    q2,
    q3,
    iqr,
    customPercentile: customPercentileStat,
    deciles,
    mode,
    boundaryIssues,
    issues,
    issueMap,
    validRowCount,
    invalidRowCount,
    nonEmptyRows,
    totalRows: rows.length,
  };
}
