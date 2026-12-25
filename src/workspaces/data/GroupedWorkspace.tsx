import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Info,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  analyseGroupedDataset,
  formatExactDisplay,
  formatStatNumber,
  parseSpreadsheetText,
  type GroupedClassRow,
  type WorkedStatistic,
} from '../../engines/statistics/index.ts';
import type { IntervalStyle } from '../../types/index.ts';

interface GroupedWorkspaceProps {
  rows: (string | number | null)[][];
  intervalStyle: IntervalStyle;
  assumedMean: number | null;
  roundingPlaces: number;
  customPercentile: number;
  canGroupFromRaw: boolean;
  onIntervalStyleChange: (style: IntervalStyle) => void;
  onAssumedMeanChange: (value: number | null) => void;
  onRoundingChange: (places: number) => void;
  onCustomPercentileChange: (percentile: number) => void;
  onCellChange: (row: number, col: number, value: string) => void;
  onPasteRows: (startRow: number, startCol: number, pasted: string[][]) => void;
  onAddRows: (count: number) => void;
  onDeleteRow: (row: number) => void;
  onOpenAutoGroup: () => void;
}

function formatWorked(stat: WorkedStatistic, roundingPlaces: number): string {
  if (stat.status === 'undefined') return 'No estimate';
  if (typeof stat.value === 'number') return formatStatNumber(stat.value, roundingPlaces);
  return String(stat.value ?? 'Undefined');
}

interface StatCardProps {
  stat: WorkedStatistic;
  roundingPlaces: number;
  expanded: boolean;
  onToggle: () => void;
}

function GroupedStatCard({ stat, roundingPlaces, expanded, onToggle }: StatCardProps) {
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
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left cursor-pointer app-transition"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span style={{ color: 'var(--color-muted-text)' }} className="shrink-0">
            {expanded ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
          </span>
          <div className="min-w-0">
            <span className="text-xs font-bold block truncate">
              {stat.label}
              {stat.symbol ? (
                <span className="ml-1 font-normal" style={{ color: 'var(--color-muted-text)' }}>
                  ({stat.symbol})
                </span>
              ) : null}
            </span>
            {isUndefined && stat.undefinedReason ? (
              <span className="text-[11px] block truncate" style={{ color: 'var(--color-accent)' }}>
                {stat.undefinedReason}
              </span>
            ) : null}
          </div>
        </div>
        <span
          className="text-sm font-bold tabular-nums shrink-0"
          style={{ color: isUndefined ? 'var(--color-accent)' : 'var(--color-primary)' }}
        >
          {formatWorked(stat, roundingPlaces)}
        </span>
      </button>

      {expanded ? (
        <div
          className="px-3.5 pb-3 pt-2 border-t text-xs flex flex-col gap-1.5"
          style={{
            backgroundColor: 'var(--color-background)',
            borderColor: 'var(--color-border)',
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
          <ol className="list-decimal pl-5 flex flex-col gap-0.5 tabular-nums mt-0.5">
            {stat.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

export function GroupedWorkspace({
  rows,
  intervalStyle,
  assumedMean,
  roundingPlaces,
  customPercentile,
  canGroupFromRaw,
  onIntervalStyleChange,
  onAssumedMeanChange,
  onRoundingChange,
  onCustomPercentileChange,
  onCellChange,
  onPasteRows,
  onAddRows,
  onDeleteRow,
  onOpenAutoGroup,
}: GroupedWorkspaceProps) {
  const tableRef = useRef<HTMLTableElement>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [showDeciles, setShowDeciles] = useState(true);
  const [assumedDraft, setAssumedDraft] = useState<string>(
    assumedMean !== null ? String(assumedMean) : '',
  );
  const [percentileDraft, setPercentileDraft] = useState<string>(String(customPercentile));

  useEffect(() => {
    setAssumedDraft(assumedMean !== null ? String(assumedMean) : '');
  }, [assumedMean]);

  useEffect(() => {
    setPercentileDraft(String(customPercentile));
  }, [customPercentile]);

  const summary = useMemo(
    () =>
      analyseGroupedDataset(rows, {
        intervalStyle,
        assumedMean,
        customPercentile,
        roundingPlaces,
      }),
    [rows, intervalStyle, assumedMean, customPercentile, roundingPlaces],
  );

  // Map row index -> computed class row for O(1) lookup while rendering table.
  const classByRow = useMemo(() => {
    const map = new Map<number, GroupedClassRow>();
    for (const c of summary.classes) {
      map.set(c.row, c);
    }
    return map;
  }, [summary.classes]);

  const boundaryIssueRows = useMemo(() => {
    const set = new Set<number>();
    for (const b of summary.boundaryIssues) {
      set.add(b.row);
    }
    return set;
  }, [summary.boundaryIssues]);

  const toggleId = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allExpandableIds = [
    'mean-direct',
    'mean-assumed',
    'median',
    'mode',
    'q1',
    'q3',
    'iqr',
    'custom-percentile',
    ...Array.from({ length: 9 }, (_, i) => `d${i + 1}`),
  ];
  const allExpanded = allExpandableIds.every((id) => expandedIds.has(id));

  const toggleExpandAll = () => {
    if (allExpanded) setExpandedIds(new Set());
    else setExpandedIds(new Set(allExpandableIds));
  };

  const focusCell = useCallback((rowIdx: number, colIdx = 0) => {
    const input = tableRef.current?.querySelector<HTMLInputElement>(
      `input[data-grow="${rowIdx}"][data-gcol="${colIdx}"]`,
    );
    input?.focus();
    input?.scrollIntoView({ block: 'nearest' });
  }, []);

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number,
  ) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (rowIdx + 1 >= rows.length) {
        onAddRows(1);
      } else {
        focusCell(rowIdx + 1, colIdx);
      }
    } else if (e.key === 'ArrowUp' && rowIdx > 0) {
      e.preventDefault();
      focusCell(rowIdx - 1, colIdx);
    }
  };

  const handleCellPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number,
  ) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    if (!text.includes('\n') && !text.includes('\r') && !text.includes('\t')) return;
    const parsed = parseSpreadsheetText(text, 'grouped');
    if (parsed.length === 0) return;
    e.preventDefault();
    onPasteRows(rowIdx, colIdx, parsed);
  };

  const fmtOpt = (val: number | null | undefined): string =>
    val === null || val === undefined ? '—' : formatStatNumber(val, roundingPlaces);

  return (
    <div className="flex flex-col gap-4 min-w-0">
      {/* Grouped controls bar */}
      <div
        className="border control-surface p-3 flex flex-wrap items-end gap-3"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="grouped-interval-style" className="text-[11px] font-bold" style={{ color: 'var(--color-muted-text)' }}>
            Interval style
          </label>
          <select
            id="grouped-interval-style"
            value={intervalStyle}
            onChange={(e) => onIntervalStyleChange(e.target.value as IntervalStyle)}
            className="min-h-[38px] px-2.5 text-xs font-semibold border control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <option value="inclusive">Inclusive (11–20, 21–30)</option>
            <option value="continuous">Continuous (10 to &lt;20)</option>
          </select>
        </div>

        <div className="flex flex-col gap-1 w-36">
          <label htmlFor="grouped-assumed-mean" className="text-[11px] font-bold" style={{ color: 'var(--color-muted-text)' }}>
            Assumed mean (A)
          </label>
          <div className="flex items-center gap-1">
            <input
              id="grouped-assumed-mean"
              type="text"
              inputMode="decimal"
              value={assumedDraft}
              placeholder={
                summary.assumedMeanUsed !== null
                  ? formatExactDisplay(summary.assumedMeanUsed)
                  : 'Auto'
              }
              onChange={(e) => {
                const raw = e.target.value;
                setAssumedDraft(raw);
                if (raw.trim() === '') {
                  onAssumedMeanChange(null);
                  return;
                }
                const num = Number(raw);
                if (Number.isFinite(num)) {
                  onAssumedMeanChange(num);
                }
              }}
              className="w-full min-h-[38px] px-2 text-xs font-semibold tabular-nums border control-surface"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            />
            {assumedMean !== null ? (
              <button
                type="button"
                onClick={() => {
                  setAssumedDraft('');
                  onAssumedMeanChange(null);
                }}
                title="Reset A to middle class mark"
                className="px-2 min-h-[38px] text-[11px] font-semibold border control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-muted-text)',
                }}
              >
                Auto
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="grouped-rounding" className="text-[11px] font-bold" style={{ color: 'var(--color-muted-text)' }}>
            Rounding (display only)
          </label>
          <select
            id="grouped-rounding"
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

        <div className="flex flex-col gap-1 w-24">
          <label htmlFor="grouped-percentile" className="text-[11px] font-bold" style={{ color: 'var(--color-muted-text)' }}>
            Percentile (P)
          </label>
          <input
            id="grouped-percentile"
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
            className="min-h-[38px] px-2 text-xs font-semibold tabular-nums border control-surface"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          />
        </div>

        {canGroupFromRaw ? (
          <button
            type="button"
            onClick={onOpenAutoGroup}
            className="inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-primary)',
              color: 'var(--color-primary)',
            }}
          >
            <Layers size={14} aria-hidden="true" />
            <span>Group from raw data</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={toggleExpandAll}
          className="inline-flex items-center justify-center px-3 min-h-[38px] text-xs font-semibold border control-surface cursor-pointer ml-auto whitespace-nowrap"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        >
          {allExpanded ? 'Collapse working' : 'Show all working'}
        </button>
      </div>

      {/* Estimates & interval style notice */}
      <div
        className="flex items-start gap-2 px-3.5 py-2.5 border control-surface text-xs"
        style={{
          backgroundColor: 'var(--color-sidebar)',
          borderColor: 'var(--color-border)',
        }}
      >
        <Info size={15} aria-hidden="true" className="shrink-0 mt-0.5" style={{ color: 'var(--color-primary)' }} />
        <div>
          <span className="font-bold">Grouped results are estimates. </span>
          {intervalStyle === 'inclusive' ? (
            <span style={{ color: 'var(--color-muted-text)' }}>
              Inclusive intervals move limits outward by half the gap (
              <strong style={{ color: 'var(--color-text)' }}>
                ±{formatExactDisplay(summary.halfGapUsed)}
              </strong>
              ) to form continuous boundaries.
            </span>
          ) : (
            <span style={{ color: 'var(--color-muted-text)' }}>
              Continuous intervals keep boundaries equal to limits; a value on a boundary joins the
              higher class.
            </span>
          )}
        </div>
      </div>

      {/* Cell validation issues */}
      {summary.issues.length > 0 ? (
        <section
          role="alert"
          aria-label="Validation issues"
          className="border control-surface p-3 flex flex-col gap-1.5 text-xs"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--color-accent) 9%, var(--color-surface))',
            borderColor: 'var(--color-accent)',
          }}
        >
          <div className="flex items-center gap-1.5 font-bold" style={{ color: 'var(--color-accent)' }}>
            <AlertCircle size={14} aria-hidden="true" />
            <span>{summary.issues.length} cell validation {summary.issues.length === 1 ? 'issue' : 'issues'}</span>
          </div>
          <ul className="flex flex-col gap-0.5 max-h-32 overflow-y-auto">
            {summary.issues.map((issue, idx) => (
              <li key={idx}>
                <button
                  type="button"
                  onClick={() => focusCell(issue.row, issue.col)}
                  className="hover:underline text-left cursor-pointer tabular-nums"
                >
                  <strong>Row {issue.row + 1}:</strong> {issue.message}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Boundary warnings (overlaps, gaps, open-ended, unsorted) */}
      {summary.boundaryIssues.length > 0 ? (
        <section
          aria-label="Class boundary notices"
          className="border control-surface p-3 flex flex-col gap-1.5 text-xs"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--color-highlight) 22%, var(--color-surface))',
            borderColor: 'var(--color-strong-border)',
          }}
        >
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle size={14} aria-hidden="true" style={{ color: 'var(--color-accent)' }} />
            <span>Class boundary notices ({summary.boundaryIssues.length})</span>
          </div>
          <ul className="flex flex-col gap-0.5 max-h-32 overflow-y-auto">
            {summary.boundaryIssues.map((b, idx) => (
              <li key={idx}>
                <button
                  type="button"
                  onClick={() => focusCell(b.row, 0)}
                  className="hover:underline text-left cursor-pointer"
                >
                  {b.message}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Full grouped frequency table */}
      <section
        aria-label="Grouped frequency table"
        className="border panel-surface overflow-hidden"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-strong-border)',
        }}
      >
        <div className="overflow-x-auto">
          <table ref={tableRef} className="w-full border-collapse text-xs tabular-nums min-w-[1060px]">
            <thead>
              <tr
                className="border-b"
                style={{
                  backgroundColor: 'var(--color-sidebar)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-muted-text)',
                }}
              >
                <th className="px-2 py-2 border-r text-center w-9">#</th>
                <th className="px-2.5 py-2 border-r text-left font-bold" style={{ color: 'var(--color-text)' }}>
                  Class interval
                </th>
                <th className="px-2 py-2 border-r text-left font-bold w-24" style={{ color: 'var(--color-text)' }}>
                  Lower limit
                </th>
                <th className="px-2 py-2 border-r text-left font-bold w-24" style={{ color: 'var(--color-text)' }}>
                  Upper limit
                </th>
                <th className="px-2 py-2 border-r text-right font-bold">Lower bnd.</th>
                <th className="px-2 py-2 border-r text-right font-bold">Upper bnd.</th>
                <th className="px-2 py-2 border-r text-right font-bold">Width (h)</th>
                <th className="px-2 py-2 border-r text-right font-bold">Mark (x)</th>
                <th className="px-2 py-2 border-r text-left font-bold w-20" style={{ color: 'var(--color-text)' }}>
                  Freq (f)
                </th>
                <th className="px-2 py-2 border-r text-right font-bold">CF (&lt;)</th>
                <th className="px-2 py-2 border-r text-right font-bold">CF (&gt;)</th>
                <th className="px-2 py-2 border-r text-right font-bold">f × x</th>
                <th className="px-2 py-2 border-r text-right font-bold">d = x − A</th>
                <th className="px-2 py-2 border-r text-right font-bold">f × d</th>
                <th className="px-2 py-2 border-r text-right font-bold">Density (f/h)</th>
                <th className="px-1.5 py-2 w-10">
                  <span className="sr-only">Delete</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIdx) => {
                const lowerVal = row[0] === null || row[0] === undefined ? '' : String(row[0]);
                const upperVal = row[1] === null || row[1] === undefined ? '' : String(row[1]);
                const freqVal = row[2] === null || row[2] === undefined ? '' : String(row[2]);
                const computed = classByRow.get(rowIdx);
                const hasBoundaryWarn = boundaryIssueRows.has(rowIdx);
                const lowerIssue = summary.issueMap.get(`${rowIdx}:0`);
                const upperIssue = summary.issueMap.get(`${rowIdx}:1`);
                const freqIssue = summary.issueMap.get(`${rowIdx}:2`);

                return (
                  <tr
                    key={rowIdx}
                    className="border-b"
                    style={{
                      borderColor: 'var(--color-border)',
                      backgroundColor: hasBoundaryWarn
                        ? 'color-mix(in srgb, var(--color-highlight) 12%, var(--color-surface))'
                        : 'var(--color-surface)',
                    }}
                  >
                    <th
                      scope="row"
                      className="px-2 border-r text-center font-semibold"
                      style={{
                        backgroundColor: 'var(--color-sidebar)',
                        borderColor: 'var(--color-border)',
                        color: 'var(--color-muted-text)',
                      }}
                    >
                      {rowIdx + 1}
                    </th>
                    <td className="px-2.5 py-1.5 border-r font-semibold whitespace-nowrap" style={{ borderColor: 'var(--color-border)' }}>
                      {computed?.label ?? '—'}
                    </td>

                    {/* Lower limit */}
                    <td
                      className="p-0 border-r"
                      style={{
                        borderColor: 'var(--color-border)',
                        backgroundColor: lowerIssue
                          ? 'color-mix(in srgb, var(--color-accent) 12%, var(--color-surface))'
                          : undefined,
                      }}
                    >
                      <input
                        type="text"
                        inputMode="decimal"
                        data-grow={rowIdx}
                        data-gcol={0}
                        value={lowerVal}
                        placeholder="open"
                        aria-label={`Row ${rowIdx + 1}, Lower limit`}
                        aria-invalid={lowerIssue ? 'true' : undefined}
                        title={lowerIssue?.message ?? 'Leave blank for open-ended lower class, or type e.g. 1-10'}
                        onChange={(e) => onCellChange(rowIdx, 0, e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIdx, 0)}
                        onPaste={(e) => handleCellPaste(e, rowIdx, 0)}
                        className="w-full h-9 px-2 bg-transparent border-0 outline-none tabular-nums"
                        style={{
                          color: 'var(--color-text)',
                          boxShadow: lowerIssue ? 'inset 0 0 0 1.5px var(--color-accent)' : undefined,
                        }}
                      />
                    </td>

                    {/* Upper limit */}
                    <td
                      className="p-0 border-r"
                      style={{
                        borderColor: 'var(--color-border)',
                        backgroundColor: upperIssue
                          ? 'color-mix(in srgb, var(--color-accent) 12%, var(--color-surface))'
                          : undefined,
                      }}
                    >
                      <input
                        type="text"
                        inputMode="decimal"
                        data-grow={rowIdx}
                        data-gcol={1}
                        value={upperVal}
                        placeholder="open"
                        aria-label={`Row ${rowIdx + 1}, Upper limit`}
                        aria-invalid={upperIssue ? 'true' : undefined}
                        title={upperIssue?.message ?? 'Leave blank for open-ended upper class'}
                        onChange={(e) => onCellChange(rowIdx, 1, e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIdx, 1)}
                        onPaste={(e) => handleCellPaste(e, rowIdx, 1)}
                        className="w-full h-9 px-2 bg-transparent border-0 outline-none tabular-nums"
                        style={{
                          color: 'var(--color-text)',
                          boxShadow: upperIssue ? 'inset 0 0 0 1.5px var(--color-accent)' : undefined,
                        }}
                      />
                    </td>

                    <td className="px-2 py-1.5 border-r text-right" style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-text)' }}>
                      {fmtOpt(computed?.lowerBoundary)}
                    </td>
                    <td className="px-2 py-1.5 border-r text-right" style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-text)' }}>
                      {fmtOpt(computed?.upperBoundary)}
                    </td>
                    <td className="px-2 py-1.5 border-r text-right" style={{ borderColor: 'var(--color-border)' }}>
                      {fmtOpt(computed?.width)}
                    </td>
                    <td className="px-2 py-1.5 border-r text-right font-medium" style={{ borderColor: 'var(--color-border)' }}>
                      {fmtOpt(computed?.classMark)}
                    </td>

                    {/* Frequency */}
                    <td
                      className="p-0 border-r"
                      style={{
                        borderColor: 'var(--color-border)',
                        backgroundColor: freqIssue
                          ? 'color-mix(in srgb, var(--color-accent) 12%, var(--color-surface))'
                          : undefined,
                      }}
                    >
                      <input
                        type="text"
                        inputMode="numeric"
                        data-grow={rowIdx}
                        data-gcol={2}
                        value={freqVal}
                        aria-label={`Row ${rowIdx + 1}, Frequency`}
                        aria-invalid={freqIssue ? 'true' : undefined}
                        title={freqIssue?.message}
                        onChange={(e) => onCellChange(rowIdx, 2, e.target.value)}
                        onKeyDown={(e) => handleCellKeyDown(e, rowIdx, 2)}
                        onPaste={(e) => handleCellPaste(e, rowIdx, 2)}
                        className="w-full h-9 px-2 bg-transparent border-0 outline-none tabular-nums font-semibold"
                        style={{
                          color: 'var(--color-text)',
                          boxShadow: freqIssue ? 'inset 0 0 0 1.5px var(--color-accent)' : undefined,
                        }}
                      />
                    </td>

                    <td className="px-2 py-1.5 border-r text-right font-semibold" style={{ borderColor: 'var(--color-border)' }}>
                      {computed ? computed.cfLessThan.toLocaleString('en-GB') : '—'}
                    </td>
                    <td className="px-2 py-1.5 border-r text-right font-semibold" style={{ borderColor: 'var(--color-border)' }}>
                      {computed ? computed.cfGreaterThan.toLocaleString('en-GB') : '—'}
                    </td>
                    <td className="px-2 py-1.5 border-r text-right" style={{ borderColor: 'var(--color-border)' }}>
                      {fmtOpt(computed?.fx)}
                    </td>
                    <td className="px-2 py-1.5 border-r text-right" style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-text)' }}>
                      {fmtOpt(computed?.d)}
                    </td>
                    <td className="px-2 py-1.5 border-r text-right" style={{ borderColor: 'var(--color-border)' }}>
                      {fmtOpt(computed?.fd)}
                    </td>
                    <td className="px-2 py-1.5 border-r text-right font-medium" style={{ borderColor: 'var(--color-border)' }}>
                      {fmtOpt(computed?.frequencyDensity)}
                    </td>

                    <td className="px-1 text-center">
                      <button
                        type="button"
                        onClick={() => onDeleteRow(rowIdx)}
                        aria-label={`Delete class row ${rowIdx + 1}`}
                        className="inline-flex items-center justify-center w-7 h-7 control-surface opacity-60 hover:opacity-100 cursor-pointer"
                        style={{ color: 'var(--color-muted-text)' }}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}

              {/* Totals row */}
              <tr
                className="font-bold border-t"
                style={{
                  backgroundColor: 'var(--color-sidebar)',
                  borderColor: 'var(--color-strong-border)',
                }}
              >
                <td colSpan={8} className="px-2.5 py-2 border-r text-right" style={{ borderColor: 'var(--color-border)' }}>
                  Totals
                </td>
                <td className="px-2 py-2 border-r" style={{ borderColor: 'var(--color-border)' }}>
                  N = {summary.totalFrequency.toLocaleString('en-GB')}
                </td>
                <td colSpan={2} className="px-2 py-2 border-r text-center" style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-text)' }}>
                  —
                </td>
                <td className="px-2 py-2 border-r text-right" style={{ borderColor: 'var(--color-border)' }}>
                  {summary.sumFx !== null ? formatStatNumber(summary.sumFx, roundingPlaces) : '—'}
                </td>
                <td className="px-2 py-2 border-r text-right" style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-text)' }}>
                  —
                </td>
                <td className="px-2 py-2 border-r text-right" style={{ borderColor: 'var(--color-border)' }}>
                  {summary.sumFd !== null ? formatStatNumber(summary.sumFd, roundingPlaces) : '—'}
                </td>
                <td colSpan={2} className="px-2 py-2 text-center" style={{ color: 'var(--color-muted-text)' }}>
                  —
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t text-xs"
          style={{
            backgroundColor: 'var(--color-sidebar)',
            borderColor: 'var(--color-border)',
            color: 'var(--color-muted-text)',
          }}
        >
          <span>
            Leave a lower or upper limit blank for an open-ended class. Type a shorthand like{' '}
            <strong>1-10</strong> in Lower limit to fill both ends.
          </span>
          <button
            type="button"
            onClick={() => onAddRows(1)}
            className="inline-flex items-center gap-1 px-3 min-h-[34px] font-semibold border control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <Plus size={13} aria-hidden="true" />
            <span>Add class</span>
          </button>
        </div>
      </section>

      {/* Headline summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {[
          { label: 'Total frequency (N)', value: summary.totalFrequency.toLocaleString('en-GB') },
          { label: 'Σ(f × x)', value: summary.sumFx !== null ? formatStatNumber(summary.sumFx, roundingPlaces) : 'Open-ended' },
          {
            label: `Σ(f × d)  [A = ${summary.assumedMeanUsed !== null ? formatStatNumber(summary.assumedMeanUsed, roundingPlaces) : '—'}]`,
            value: summary.sumFd !== null ? formatStatNumber(summary.sumFd, roundingPlaces) : 'Open-ended',
          },
          {
            label: 'Modal class',
            value: summary.modalClass ? summary.modalClass.labels.join(', ') : '—',
            sub: summary.modalClass?.criterionLabel,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="border px-3 py-2.5 control-surface"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="text-[11px] font-semibold" style={{ color: 'var(--color-muted-text)' }}>
              {card.label}
            </div>
            <div className="text-base font-bold tabular-nums mt-0.5 truncate">{card.value}</div>
            {card.sub ? (
              <div className="text-[11px] mt-0.5" style={{ color: 'var(--color-muted-text)' }}>
                By {card.sub}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {/* Less-than & greater-than cumulative summary */}
      {summary.classes.length > 0 ? (
        <div
          className="border control-surface p-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <div>
            <span className="font-bold block mb-1" style={{ color: 'var(--color-muted-text)' }}>
              Less-than cumulative frequency (cf &lt;)
            </span>
            <p className="tabular-nums font-semibold">
              {summary.lessThanCumulative.map((n) => n.toLocaleString('en-GB')).join(', ')}
            </p>
          </div>
          <div>
            <span className="font-bold block mb-1" style={{ color: 'var(--color-muted-text)' }}>
              Greater-than cumulative frequency (cf &gt;)
            </span>
            <p className="tabular-nums font-semibold">
              {summary.greaterThanCumulative.map((n) => n.toLocaleString('en-GB')).join(', ')}
            </p>
          </div>
        </div>
      ) : null}

      {/* Worked estimates grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
        {[
          summary.meanDirect,
          summary.meanAssumed,
          summary.median,
          summary.mode,
          summary.q1,
          summary.q3,
          summary.iqr,
          summary.customPercentile,
        ].map((stat) => (
          <GroupedStatCard
            key={stat.id}
            stat={stat}
            roundingPlaces={roundingPlaces}
            expanded={expandedIds.has(stat.id)}
            onToggle={() => toggleId(stat.id)}
          />
        ))}
      </div>

      {/* Estimated Deciles D1-D9 */}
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
            <span>Estimated deciles (D1 to D9)</span>
          </span>
          <span className="font-normal" style={{ color: 'var(--color-muted-text)' }}>
            kN / 10 linear class interpolation
          </span>
        </button>

        {showDeciles ? (
          <div className="p-2.5 grid grid-cols-1 lg:grid-cols-2 gap-1.5">
            {summary.deciles.map((d) => (
              <GroupedStatCard
                key={d.stat.id}
                stat={d.stat}
                roundingPlaces={roundingPlaces}
                expanded={expandedIds.has(d.stat.id)}
                onToggle={() => toggleId(d.stat.id)}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
