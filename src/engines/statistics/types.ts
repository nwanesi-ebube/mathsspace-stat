import type { DatasetMode, QuartileMethod } from '../../types/index.ts';

export type CellValue = string | number | null;

export interface ValidationIssue {
  row: number;
  col: number;
  kind: 'empty' | 'not-a-number' | 'negative-frequency' | 'fractional-frequency';
  message: string;
}

export interface NumericFrequencyEntry {
  value: number;
  frequency: number;
}

export interface CategoryFrequencyEntry {
  category: string;
  frequency: number;
  relativeFrequency: number;
  percentage: number;
}

export interface PairedEntry {
  x: number;
  y: number;
  row: number;
}

export interface WorkedStatistic {
  id: string;
  label: string;
  symbol?: string;
  value: number | number[] | string | null;
  status: 'ok' | 'no-mode' | 'undefined';
  undefinedReason?: string;
  formula: string;
  substituted: string;
  steps: string[];
  methodName?: string;
  methodNote?: string;
}

export interface DecileEntry {
  index: number; // 1..9
  label: string; // D1..D9
  percentile: number; // 10..90
  stat: WorkedStatistic;
}

export interface NumericSummary {
  count: number;
  total: number;
  min: number | null;
  max: number | null;
  mean: WorkedStatistic;
  median: WorkedStatistic;
  mode: WorkedStatistic;
  range: WorkedStatistic;
  q1: WorkedStatistic;
  q2: WorkedStatistic;
  q3: WorkedStatistic;
  iqr: WorkedStatistic;
  customPercentile: WorkedStatistic;
  deciles: DecileEntry[];
  sortedAscending: number[];
  sortedDescending: number[];
  frequencies: NumericFrequencyEntry[];
  quartileMethod: QuartileMethod;
  quartileMethodLabel: string;
  percentileMethodLabel: string;
  percentileMethodNote?: string;
}

export interface CategorySummary {
  total: number;
  uniqueCount: number;
  mode: WorkedStatistic;
  entries: CategoryFrequencyEntry[];
}

export interface PairedSummary {
  count: number;
  xSummary: NumericSummary;
  ySummary: NumericSummary;
  slope: WorkedStatistic;
  intercept: WorkedStatistic;
  equation: WorkedStatistic;
  pearsonR: WorkedStatistic;
  rSquared: WorkedStatistic;
  sxx: number;
  syy: number;
  sxy: number;
  pairs: PairedEntry[];
}

export interface DatasetAnalysisResult {
  mode: DatasetMode;
  totalRows: number;
  nonEmptyRows: number;
  validRowCount: number;
  invalidRowCount: number;
  issues: ValidationIssue[];
  /** Keyed as `${row}:${col}` for O(1) lookup while rendering virtualised tables. */
  issueMap: Map<string, ValidationIssue>;
  numeric?: NumericSummary;
  category?: CategorySummary;
  paired?: PairedSummary;
}

export interface AnalyseOptions {
  quartileMethod?: QuartileMethod;
  customPercentile?: number;
  /** Decimal places used only when formatting substituted/step displays (never for calculation!). */
  roundingPlaces?: number;
}
