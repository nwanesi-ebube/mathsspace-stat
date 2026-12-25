import { AlertCircle, ChevronDown, ChevronRight, Info } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  QUARTILE_METHOD_LABELS,
  formatExactDisplay,
  formatLinearEquation,
  formatStatNumber,
  type CategorySummary,
  type DatasetAnalysisResult,
  type NumericSummary,
  type PairedSummary,
  type ValidationIssue,
  type WorkedStatistic,
} from '../../engines/statistics/index.ts';
import type { QuartileMethod } from '../../types/index.ts';

interface ResultsPanelProps {
  analysis: DatasetAnalysisResult;
  columns: string[];
  roundingPlaces: number;
  quartileMethod: QuartileMethod;
  customPercentile: number;
  onRoundingChange: (places: number) => void;
  onQuartileMethodChange: (method: QuartileMethod) => void;
  onCustomPercentileChange: (percentile: number) => void;
  onJumpToIssue: (issue: ValidationIssue) => void;
}

const MAX_DISPLAYED_ISSUES = 100;
const MAX_DISPLAYED_FREQ_ROWS = 200;
const MAX_DISPLAYED_SORTED_ITEMS = 500;

function formatWorkedValue(stat: WorkedStatistic, roundingPlaces: number): string {
  if (stat.status === 'undefined') {
    return 'Undefined';
  }
  if (stat.status === 'no-mode' || stat.value === 'no mode') {
    return 'No mode';
  }
  if (Array.isArray(stat.value)) {
    return stat.value.map((v) => formatStatNumber(v, roundingPlaces)).join(', ');
  }
  if (typeof stat.value === 'number') {
    return formatStatNumber(stat.value, roundingPlaces);
  }
  return stat.value ?? 'Undefined';
}

interface StatRowProps {
  stat: WorkedStatistic;
  roundingPlaces: number;
  displayOverride?: string;
  expanded: boolean;
  onToggle: () => void;
}

function WorkedStatRow({
  stat,
  roundingPlaces,
  displayOverride,
  expanded,
  onToggle,
}: StatRowProps) {
  const displayValue = displayOverride ?? formatWorkedValue(stat, roundingPlaces);
  const isUndefined = stat.status === 'undefined';

  return (
    <div
      className="border control-surface overflow-hidden"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderColor: isUndefined
          ? 'color-mix(in srgb, var(--color-accent) 45%, var(--color-border))'
          : 'var(--color-border)',
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left cursor-pointer app-transition hover:opacity-95"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span style={{ color: 'var(--color-muted-text)' }} className="shrink-0">
            {expanded ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
          </span>
          <div className="min-w-0">
            <span className="text-xs font-bold block truncate" style={{ color: 'var(--color-text)' }}>
              {stat.label}
              {stat.symbol ? (
                <span className="ml-1 font-normal" style={{ color: 'var(--color-muted-text)' }}>
                  ({stat.symbol})
                </span>
              ) : null}
            </span>
            {stat.methodNote ? (
              <span className="text-[11px] block truncate" style={{ color: 'var(--color-muted-text)' }}>
                Uses p(n + 1) default
              </span>
            ) : null}
          </div>
        </div>

        <span
          className="text-sm font-bold tabular-nums text-right shrink-0"
          style={{
            color: isUndefined ? 'var(--color-accent)' : 'var(--color-primary)',
          }}
        >
          {displayValue}
        </span>
      </button>

      {expanded ? (
        <div
          className="px-3.5 pb-3 pt-2 border-t text-xs flex flex-col gap-1.5"
          style={{
            backgroundColor: 'var(--color-background)',
            borderColor: 'var(--color-border)',
            color: 'var(--color-text)',
          }}
        >
          {isUndefined && stat.undefinedReason ? (
            <p className="font-semibold" style={{ color: 'var(--color-accent)' }}>
              {stat.undefinedReason}
            </p>
          ) : null}
          <div>
            <span className="font-bold" style={{ color: 'var(--color-muted-text)' }}>
              Formula:{' '}
            </span>
            <span className="tabular-nums">{stat.formula}</span>
          </div>
          <div>
            <span className="font-bold" style={{ color: 'var(--color-muted-text)' }}>
              Substituted:{' '}
            </span>
            <span className="tabular-nums break-words">{stat.substituted}</span>
          </div>
          {stat.methodName ? (
            <div>
              <span className="font-bold" style={{ color: 'var(--color-muted-text)' }}>
                Method:{' '}
              </span>
              <span>{stat.methodName}</span>
            </div>
          ) : null}
          {stat.methodNote ? (
            <p style={{ color: 'var(--color-muted-text)' }}>{stat.methodNote}</p>
          ) : null}
          {stat.steps.length > 0 ? (
            <div>
              <span className="font-bold block mb-0.5" style={{ color: 'var(--color-muted-text)' }}>
                Steps:
              </span>
              <ol className="list-decimal pl-5 flex flex-col gap-0.5 tabular-nums">
                {stat.steps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface NumericSectionProps {
  summary: NumericSummary;
  roundingPlaces: number;
  expandedIds: Set<string>;
  toggleId: (id: string) => void;
  idPrefix: string;
}

function NumericResultsSection({
  summary,
  roundingPlaces,
  expandedIds,
  toggleId,
  idPrefix,
}: NumericSectionProps) {
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [showDeciles, setShowDeciles] = useState(true);
  const [showFrequencies, setShowFrequencies] = useState(true);
  const [showSortedList, setShowSortedList] = useState(false);

  const primaryStats: WorkedStatistic[] = [
    summary.mean,
    summary.median,
    summary.mode,
    summary.range,
    summary.q1,
    summary.q2,
    summary.q3,
    summary.iqr,
    summary.customPercentile,
  ];

  const sortedValues =
    sortDir === 'asc' ? summary.sortedAscending : summary.sortedDescending;

  return (
    <div className="flex flex-col gap-4">
      {/* Headline counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { label: 'Count (n)', value: summary.count.toLocaleString('en-GB') },
          { label: 'Total (Σx)', value: summary.count > 0 ? formatStatNumber(summary.total, roundingPlaces) : '—' },
          { label: 'Minimum', value: summary.min !== null ? formatStatNumber(summary.min, roundingPlaces) : '—' },
          { label: 'Maximum', value: summary.max !== null ? formatStatNumber(summary.max, roundingPlaces) : '—' },
        ].map((card) => (
          <div
            key={card.label}
            className="border px-3 py-2 control-surface"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="text-[11px] font-semibold" style={{ color: 'var(--color-muted-text)' }}>
              {card.label}
            </div>
            <div className="text-base font-bold tabular-nums mt-0.5">{card.value}</div>
          </div>
        ))}
      </div>

      {/* Explicit method label beside results */}
      <div
        className="flex items-start gap-2 px-3 py-2 border control-surface text-xs"
        style={{
          backgroundColor: 'var(--color-sidebar)',
          borderColor: 'var(--color-border)',
          color: 'var(--color-text)',
        }}
      >
        <Info size={14} aria-hidden="true" className="shrink-0 mt-0.5" style={{ color: 'var(--color-primary)' }} />
        <div>
          <span className="font-bold">Quartile method: </span>
          <span>{summary.quartileMethodLabel}</span>
          {summary.percentileMethodNote ? (
            <p className="mt-0.5" style={{ color: 'var(--color-muted-text)' }}>
              {summary.percentileMethodNote}
            </p>
          ) : null}
        </div>
      </div>

      {/* Worked summary statistics */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
        {primaryStats.map((stat) => {
          const fullId = `${idPrefix}:${stat.id}`;
          return (
            <WorkedStatRow
              key={fullId}
              stat={stat}
              roundingPlaces={roundingPlaces}
              expanded={expandedIds.has(fullId)}
              onToggle={() => toggleId(fullId)}
            />
          );
        })}
      </div>

      {/* Deciles D1–D9 */}
      <div
        className="border control-surface overflow-hidden"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
        }}
      >
        <button
          type="button"
          onClick={() => setShowDeciles((v) => !v)}
          aria-expanded={showDeciles}
          className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-bold cursor-pointer"
          style={{ backgroundColor: 'var(--color-sidebar)' }}
        >
          <span className="flex items-center gap-1.5">
            {showDeciles ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
            <span>Deciles (D1 to D9)</span>
          </span>
          <span className="font-normal" style={{ color: 'var(--color-muted-text)' }}>
            {summary.percentileMethodLabel}
          </span>
        </button>

        {showDeciles ? (
          <div className="p-2.5 flex flex-col gap-1.5">
            {summary.deciles.map((d) => {
              const fullId = `${idPrefix}:${d.stat.id}`;
              return (
                <WorkedStatRow
                  key={fullId}
                  stat={d.stat}
                  roundingPlaces={roundingPlaces}
                  expanded={expandedIds.has(fullId)}
                  onToggle={() => toggleId(fullId)}
                />
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Frequency table */}
      {summary.frequencies.length > 0 ? (
        <div
          className="border control-surface overflow-hidden"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <button
            type="button"
            onClick={() => setShowFrequencies((v) => !v)}
            aria-expanded={showFrequencies}
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-bold cursor-pointer"
            style={{ backgroundColor: 'var(--color-sidebar)' }}
          >
            <span className="flex items-center gap-1.5">
              {showFrequencies ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
              <span>Frequency table</span>
            </span>
            <span className="font-normal tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
              {summary.frequencies.length.toLocaleString('en-GB')} distinct values
            </span>
          </button>

          {showFrequencies ? (
            <div className="max-h-64 overflow-y-auto">
              <table className="w-full border-collapse text-xs tabular-nums">
                <thead>
                  <tr
                    className="border-b sticky top-0"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-border)',
                      color: 'var(--color-muted-text)',
                    }}
                  >
                    <th className="px-3 py-1.5 text-left font-bold">Value (x)</th>
                    <th className="px-3 py-1.5 text-right font-bold">Frequency (f)</th>
                    <th className="px-3 py-1.5 text-right font-bold">Cumulative (cf)</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    let cf = 0;
                    const slice = summary.frequencies.slice(0, MAX_DISPLAYED_FREQ_ROWS);
                    return slice.map((entry) => {
                      cf += entry.frequency;
                      return (
                        <tr
                          key={entry.value}
                          className="border-b last:border-b-0"
                          style={{ borderColor: 'var(--color-border)' }}
                        >
                          <td className="px-3 py-1.5 font-medium">
                            {formatExactDisplay(entry.value)}
                          </td>
                          <td className="px-3 py-1.5 text-right">{entry.frequency.toLocaleString('en-GB')}</td>
                          <td className="px-3 py-1.5 text-right" style={{ color: 'var(--color-muted-text)' }}>
                            {cf.toLocaleString('en-GB')}
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
              {summary.frequencies.length > MAX_DISPLAYED_FREQ_ROWS ? (
                <p
                  className="px-3 py-2 text-[11px] border-t"
                  style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-text)' }}
                >
                  Showing first {MAX_DISPLAYED_FREQ_ROWS} of{' '}
                  {summary.frequencies.length.toLocaleString('en-GB')} distinct values. All values
                  are included in calculations.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Ordered values preview */}
      {summary.sortedAscending.length > 0 ? (
        <div
          className="border control-surface overflow-hidden"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2"
            style={{ backgroundColor: 'var(--color-sidebar)' }}
          >
            <button
              type="button"
              onClick={() => setShowSortedList((v) => !v)}
              aria-expanded={showSortedList}
              className="flex items-center gap-1.5 text-xs font-bold cursor-pointer"
            >
              {showSortedList ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
              <span>Ordered values ({summary.sortedAscending.length.toLocaleString('en-GB')})</span>
            </button>
            {showSortedList ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSortDir('asc')}
                  className="px-2 py-1 text-[11px] font-semibold border control-surface cursor-pointer"
                  style={{
                    backgroundColor: sortDir === 'asc' ? 'var(--color-primary)' : 'var(--color-surface)',
                    borderColor: sortDir === 'asc' ? 'var(--color-primary)' : 'var(--color-strong-border)',
                    color: sortDir === 'asc' ? 'var(--color-primary-text)' : 'var(--color-text)',
                  }}
                >
                  Ascending
                </button>
                <button
                  type="button"
                  onClick={() => setSortDir('desc')}
                  className="px-2 py-1 text-[11px] font-semibold border control-surface cursor-pointer"
                  style={{
                    backgroundColor: sortDir === 'desc' ? 'var(--color-primary)' : 'var(--color-surface)',
                    borderColor: sortDir === 'desc' ? 'var(--color-primary)' : 'var(--color-strong-border)',
                    color: sortDir === 'desc' ? 'var(--color-primary-text)' : 'var(--color-text)',
                  }}
                >
                  Descending
                </button>
              </div>
            ) : null}
          </div>
          {showSortedList ? (
            <div className="px-3.5 py-2.5 text-xs tabular-nums leading-relaxed break-words max-h-40 overflow-y-auto">
              {sortedValues
                .slice(0, MAX_DISPLAYED_SORTED_ITEMS)
                .map((v) => formatExactDisplay(v))
                .join(', ')}
              {sortedValues.length > MAX_DISPLAYED_SORTED_ITEMS
                ? ` … (${(sortedValues.length - MAX_DISPLAYED_SORTED_ITEMS).toLocaleString('en-GB')} more)`
                : ''}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface CategorySectionProps {
  summary: CategorySummary;
  roundingPlaces: number;
  expandedIds: Set<string>;
  toggleId: (id: string) => void;
}

function CategoryResultsSection({
  summary,
  roundingPlaces,
  expandedIds,
  toggleId,
}: CategorySectionProps) {
  const [sortBy, setSortBy] = useState<'category' | 'frequency'>('frequency');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const sortedEntries = [...summary.entries].sort((a, b) => {
    const factor = sortDir === 'asc' ? 1 : -1;
    if (sortBy === 'frequency') {
      return (a.frequency - b.frequency) * factor;
    }
    return a.category.localeCompare(b.category, 'en-GB', { numeric: true }) * factor;
  });

  const handleSort = (col: 'category' | 'frequency') => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'frequency' ? 'desc' : 'asc');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <div
          className="border px-3 py-2 control-surface"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <div className="text-[11px] font-semibold" style={{ color: 'var(--color-muted-text)' }}>
            Total frequency
          </div>
          <div className="text-base font-bold tabular-nums mt-0.5">
            {summary.total.toLocaleString('en-GB')}
          </div>
        </div>
        <div
          className="border px-3 py-2 control-surface"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <div className="text-[11px] font-semibold" style={{ color: 'var(--color-muted-text)' }}>
            Distinct categories
          </div>
          <div className="text-base font-bold tabular-nums mt-0.5">
            {summary.uniqueCount.toLocaleString('en-GB')}
          </div>
        </div>
      </div>

      <WorkedStatRow
        stat={summary.mode}
        roundingPlaces={roundingPlaces}
        expanded={expandedIds.has('cat:mode')}
        onToggle={() => toggleId('cat:mode')}
      />

      {sortedEntries.length > 0 ? (
        <div
          className="border control-surface overflow-x-auto"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <table className="w-full border-collapse text-xs tabular-nums min-w-[320px]">
            <thead>
              <tr
                className="border-b"
                style={{
                  backgroundColor: 'var(--color-sidebar)',
                  borderColor: 'var(--color-border)',
                }}
              >
                <th className="px-3 py-2 text-left">
                  <button
                    type="button"
                    onClick={() => handleSort('category')}
                    className="font-bold cursor-pointer hover:underline"
                  >
                    Category {sortBy === 'category' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                  </button>
                </th>
                <th className="px-3 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('frequency')}
                    className="font-bold cursor-pointer hover:underline"
                  >
                    Frequency {sortBy === 'frequency' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                  </button>
                </th>
                <th className="px-3 py-2 text-right font-bold">Relative</th>
                <th className="px-3 py-2 text-right font-bold">Share (%)</th>
              </tr>
            </thead>
            <tbody>
              {sortedEntries.map((entry) => (
                <tr
                  key={entry.category}
                  className="border-b last:border-b-0"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <td className="px-3 py-1.5 font-medium">{entry.category}</td>
                  <td className="px-3 py-1.5 text-right">{entry.frequency.toLocaleString('en-GB')}</td>
                  <td className="px-3 py-1.5 text-right" style={{ color: 'var(--color-muted-text)' }}>
                    {formatStatNumber(entry.relativeFrequency, roundingPlaces)}
                  </td>
                  <td className="px-3 py-1.5 text-right font-semibold">
                    {formatStatNumber(entry.percentage, roundingPlaces)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

interface PairedSectionProps {
  summary: PairedSummary;
  roundingPlaces: number;
  expandedIds: Set<string>;
  toggleId: (id: string) => void;
}

function PairedResultsSection({
  summary,
  roundingPlaces,
  expandedIds,
  toggleId,
}: PairedSectionProps) {
  const [showXSummary, setShowXSummary] = useState(false);
  const [showYSummary, setShowYSummary] = useState(false);

  const equationDisplay =
    summary.slope.status === 'ok' &&
    summary.intercept.status === 'ok' &&
    typeof summary.slope.value === 'number' &&
    typeof summary.intercept.value === 'number'
      ? formatLinearEquation(summary.slope.value, summary.intercept.value, roundingPlaces)
      : 'Undefined';

  return (
    <div className="flex flex-col gap-4">
      {/* Headline paired sums */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { label: 'Pairs (n)', value: summary.count.toLocaleString('en-GB') },
          { label: 'S_xx', value: summary.count >= 2 ? formatStatNumber(summary.sxx, roundingPlaces) : '—' },
          { label: 'S_yy', value: summary.count >= 2 ? formatStatNumber(summary.syy, roundingPlaces) : '—' },
          { label: 'S_xy', value: summary.count >= 2 ? formatStatNumber(summary.sxy, roundingPlaces) : '—' },
        ].map((card) => (
          <div
            key={card.label}
            className="border px-3 py-2 control-surface"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="text-[11px] font-semibold" style={{ color: 'var(--color-muted-text)' }}>
              {card.label}
            </div>
            <div className="text-base font-bold tabular-nums mt-0.5">{card.value}</div>
          </div>
        ))}
      </div>

      {/* Primary regression & correlation results */}
      <div className="flex flex-col gap-2">
        <WorkedStatRow
          stat={summary.equation}
          roundingPlaces={roundingPlaces}
          displayOverride={equationDisplay}
          expanded={expandedIds.has('paired:equation')}
          onToggle={() => toggleId('paired:equation')}
        />
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
          <WorkedStatRow
            stat={summary.slope}
            roundingPlaces={roundingPlaces}
            expanded={expandedIds.has('paired:slope')}
            onToggle={() => toggleId('paired:slope')}
          />
          <WorkedStatRow
            stat={summary.intercept}
            roundingPlaces={roundingPlaces}
            expanded={expandedIds.has('paired:intercept')}
            onToggle={() => toggleId('paired:intercept')}
          />
          <WorkedStatRow
            stat={summary.pearsonR}
            roundingPlaces={roundingPlaces}
            expanded={expandedIds.has('paired:pearson-r')}
            onToggle={() => toggleId('paired:pearson-r')}
          />
          <WorkedStatRow
            stat={summary.rSquared}
            roundingPlaces={roundingPlaces}
            expanded={expandedIds.has('paired:r-squared')}
            onToggle={() => toggleId('paired:r-squared')}
          />
        </div>
      </div>

      {/* Collapsible x summary */}
      <div
        className="border control-surface overflow-hidden"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
        }}
      >
        <button
          type="button"
          onClick={() => setShowXSummary((v) => !v)}
          aria-expanded={showXSummary}
          className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-bold cursor-pointer"
          style={{ backgroundColor: 'var(--color-sidebar)' }}
        >
          <span className="flex items-center gap-1.5">
            {showXSummary ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
            <span>Summary for x</span>
          </span>
          <span className="font-normal tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
            x̄ = {typeof summary.xSummary.mean.value === 'number' ? formatStatNumber(summary.xSummary.mean.value, roundingPlaces) : '—'}
          </span>
        </button>
        {showXSummary ? (
          <div className="p-3">
            <NumericResultsSection
              summary={summary.xSummary}
              roundingPlaces={roundingPlaces}
              expandedIds={expandedIds}
              toggleId={toggleId}
              idPrefix="px"
            />
          </div>
        ) : null}
      </div>

      {/* Collapsible y summary */}
      <div
        className="border control-surface overflow-hidden"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
        }}
      >
        <button
          type="button"
          onClick={() => setShowYSummary((v) => !v)}
          aria-expanded={showYSummary}
          className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-bold cursor-pointer"
          style={{ backgroundColor: 'var(--color-sidebar)' }}
        >
          <span className="flex items-center gap-1.5">
            {showYSummary ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
            <span>Summary for y</span>
          </span>
          <span className="font-normal tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
            ȳ = {typeof summary.ySummary.mean.value === 'number' ? formatStatNumber(summary.ySummary.mean.value, roundingPlaces) : '—'}
          </span>
        </button>
        {showYSummary ? (
          <div className="p-3">
            <NumericResultsSection
              summary={summary.ySummary}
              roundingPlaces={roundingPlaces}
              expandedIds={expandedIds}
              toggleId={toggleId}
              idPrefix="py"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ResultsPanel({
  analysis,
  columns,
  roundingPlaces,
  quartileMethod,
  customPercentile,
  onRoundingChange,
  onQuartileMethodChange,
  onCustomPercentileChange,
  onJumpToIssue,
}: ResultsPanelProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [percentileDraft, setPercentileDraft] = useState<string>(String(customPercentile));

  useEffect(() => {
    setPercentileDraft(String(customPercentile));
  }, [customPercentile]);

  const toggleId = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const getAllExpandableIds = (): string[] => {
    if (analysis.mode === 'category-frequency') {
      return ['cat:mode'];
    }
    if (analysis.mode === 'paired') {
      return ['paired:equation', 'paired:slope', 'paired:intercept', 'paired:pearson-r', 'paired:r-squared'];
    }
    const base = ['mean', 'median', 'mode', 'range', 'q1', 'q2', 'q3', 'iqr', 'custom-percentile'];
    const dec = Array.from({ length: 9 }, (_, i) => `d${i + 1}`);
    return [...base, ...dec].map((id) => `num:${id}`);
  };

  const allIds = getAllExpandableIds();
  const allExpanded = allIds.length > 0 && allIds.every((id) => expandedIds.has(id));

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(allIds));
    }
  };

  const showQuantileControls = analysis.mode !== 'category-frequency';

  return (
    <div className="flex flex-col gap-4 min-w-0">
      {/* Validation issues */}
      {analysis.issues.length > 0 ? (
        <section
          aria-label="Validation issues"
          role="alert"
          className="border control-surface p-3.5 flex flex-col gap-2"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--color-accent) 9%, var(--color-surface))',
            borderColor: 'var(--color-accent)',
          }}
        >
          <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--color-accent)' }}>
            <AlertCircle size={15} aria-hidden="true" />
            <span>
              {analysis.issues.length.toLocaleString('en-GB')}{' '}
              {analysis.issues.length === 1 ? 'validation issue' : 'validation issues'} found (
              {analysis.validRowCount.toLocaleString('en-GB')} valid{' '}
              {analysis.validRowCount === 1 ? 'row' : 'rows'} included)
            </span>
          </div>
          <ul className="flex flex-col gap-1 max-h-40 overflow-y-auto text-xs">
            {analysis.issues.slice(0, MAX_DISPLAYED_ISSUES).map((issue, idx) => (
              <li key={`${issue.row}-${issue.col}-${idx}`}>
                <button
                  type="button"
                  onClick={() => onJumpToIssue(issue)}
                  className="text-left hover:underline cursor-pointer tabular-nums"
                  style={{ color: 'var(--color-text)' }}
                >
                  <span className="font-bold">
                    Row {issue.row + 1}, {columns[issue.col] ?? `Col ${issue.col + 1}`}:
                  </span>{' '}
                  {issue.message}
                </button>
              </li>
            ))}
          </ul>
          {analysis.issues.length > MAX_DISPLAYED_ISSUES ? (
            <p className="text-[11px]" style={{ color: 'var(--color-muted-text)' }}>
              Showing first {MAX_DISPLAYED_ISSUES} of {analysis.issues.length.toLocaleString('en-GB')}{' '}
              issues. Fix highlighted cells in the table.
            </p>
          ) : null}
        </section>
      ) : null}

      {/* Display & method controls */}
      <div
        className="border control-surface p-3 flex flex-wrap items-end gap-3"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="stats-rounding" className="text-[11px] font-bold" style={{ color: 'var(--color-muted-text)' }}>
            Rounding (display only)
          </label>
          <select
            id="stats-rounding"
            value={roundingPlaces}
            onChange={(e) => onRoundingChange(Number(e.target.value))}
            className="min-h-[38px] px-2.5 text-xs font-semibold border control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            {[0, 1, 2, 3, 4, 5, 6].map((dp) => (
              <option key={dp} value={dp}>
                {dp} decimal {dp === 1 ? 'place' : 'places'}
              </option>
            ))}
          </select>
        </div>

        {showQuantileControls ? (
          <>
            <div className="flex flex-col gap-1 min-w-[200px] flex-1">
              <label htmlFor="stats-quartile-method" className="text-[11px] font-bold" style={{ color: 'var(--color-muted-text)' }}>
                Quartile method
              </label>
              <select
                id="stats-quartile-method"
                value={quartileMethod}
                onChange={(e) => onQuartileMethodChange(e.target.value as QuartileMethod)}
                className="min-h-[38px] px-2.5 text-xs font-semibold border control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                {(Object.entries(QUARTILE_METHOD_LABELS) as [QuartileMethod, string][]).map(
                  ([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div className="flex flex-col gap-1 w-28">
              <label htmlFor="stats-custom-percentile" className="text-[11px] font-bold" style={{ color: 'var(--color-muted-text)' }}>
                Percentile (P)
              </label>
              <input
                id="stats-custom-percentile"
                type="number"
                min={0}
                max={100}
                step={1}
                value={percentileDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setPercentileDraft(val);
                  const num = Number(val);
                  if (val.trim() !== '' && Number.isFinite(num) && num >= 0 && num <= 100) {
                    onCustomPercentileChange(num);
                  }
                }}
                onBlur={() => {
                  const num = Number(percentileDraft);
                  if (!Number.isFinite(num) || percentileDraft.trim() === '') {
                    setPercentileDraft(String(customPercentile));
                  } else {
                    const clamped = Math.max(0, Math.min(100, num));
                    onCustomPercentileChange(clamped);
                    setPercentileDraft(String(clamped));
                  }
                }}
                className="min-h-[38px] px-2.5 text-xs font-semibold tabular-nums border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              />
            </div>
          </>
        ) : null}

        <button
          type="button"
          onClick={toggleExpandAll}
          className="inline-flex items-center justify-center px-3 min-h-[38px] text-xs font-semibold border control-surface app-transition cursor-pointer ml-auto whitespace-nowrap"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        >
          {allExpanded ? 'Collapse working' : 'Show all working'}
        </button>
      </div>

      {/* Mode-specific results */}
      {analysis.numeric ? (
        <NumericResultsSection
          summary={analysis.numeric}
          roundingPlaces={roundingPlaces}
          expandedIds={expandedIds}
          toggleId={toggleId}
          idPrefix="num"
        />
      ) : null}

      {analysis.category ? (
        <CategoryResultsSection
          summary={analysis.category}
          roundingPlaces={roundingPlaces}
          expandedIds={expandedIds}
          toggleId={toggleId}
        />
      ) : null}

      {analysis.paired ? (
        <PairedResultsSection
          summary={analysis.paired}
          roundingPlaces={roundingPlaces}
          expandedIds={expandedIds}
          toggleId={toggleId}
        />
      ) : null}
    </div>
  );
}
