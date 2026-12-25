import type { IntervalStyle } from '../../types/index.ts';
import type { DecileEntry, ValidationIssue, WorkedStatistic } from './types.ts';

export interface GroupedBoundaryIssue {
  row: number;
  kind: 'overlap' | 'gap' | 'open-ended' | 'invalid-order' | 'unsorted';
  message: string;
}

export interface GroupedClassRow {
  row: number;
  label: string;
  lowerLimit: number | null;
  upperLimit: number | null;
  lowerBoundary: number | null;
  upperBoundary: number | null;
  width: number | null;
  classMark: number | null;
  frequency: number;
  cfLessThan: number;
  cfGreaterThan: number;
  fx: number | null;
  d: number | null;
  fd: number | null;
  frequencyDensity: number | null;
  isOpenEnded: boolean;
  isClosed: boolean;
  isValid: boolean;
}

export interface GroupedAnalysisOptions {
  intervalStyle?: IntervalStyle;
  /** Optional user-supplied assumed mean (A). Defaults to the middle class mark when closed. */
  assumedMean?: number | null;
  customPercentile?: number;
  /** Display-only decimal places for formatted substitution steps (never used during calculation). */
  roundingPlaces?: number;
}

export interface GroupedModalClassInfo {
  indices: number[];
  labels: string[];
  criterion: 'frequency' | 'frequency-density';
  criterionLabel: string;
  maxValue: number;
  allEqualWidth: boolean;
}

export interface GroupedSummary {
  intervalStyle: IntervalStyle;
  halfGapUsed: number;
  totalFrequency: number;
  sumFx: number | null;
  sumFd: number | null;
  assumedMeanUsed: number | null;
  hasOpenEnded: boolean;
  hasUnequalWidths: boolean;
  allClosed: boolean;
  classes: GroupedClassRow[];
  validClasses: GroupedClassRow[];
  lessThanCumulative: number[];
  greaterThanCumulative: number[];
  modalClass: GroupedModalClassInfo | null;
  meanDirect: WorkedStatistic;
  meanAssumed: WorkedStatistic;
  median: WorkedStatistic;
  q1: WorkedStatistic;
  q2: WorkedStatistic;
  q3: WorkedStatistic;
  iqr: WorkedStatistic;
  customPercentile: WorkedStatistic;
  deciles: DecileEntry[];
  mode: WorkedStatistic;
  boundaryIssues: GroupedBoundaryIssue[];
  issues: ValidationIssue[];
  issueMap: Map<string, ValidationIssue>;
  validRowCount: number;
  invalidRowCount: number;
  nonEmptyRows: number;
  totalRows: number;
}

export interface RawGroupingSuggestion {
  classCount: number;
  start: number;
  width: number;
  min: number;
  max: number;
  count: number;
  decimalPlaces: number;
}

export interface RawGroupingOptions {
  classCount: number;
  start: number;
  width: number;
  intervalStyle: IntervalStyle;
  decimalPlaces?: number;
}
