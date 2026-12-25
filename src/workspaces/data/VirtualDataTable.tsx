import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseSpreadsheetText, type ValidationIssue } from '../../engines/statistics/index.ts';
import type { DatasetMode } from '../../types/index.ts';

const ROW_HEIGHT = 38;
const OVERSCAN_ROWS = 10;

export interface ScrollToRowRequest {
  row: number;
  col?: number;
  seq: number;
}

interface VirtualDataTableProps {
  mode: DatasetMode;
  columns: string[];
  rows: (string | number | null)[][];
  issueMap: Map<string, ValidationIssue>;
  scrollToRowRequest: ScrollToRowRequest | null;
  onCellChange: (row: number, col: number, value: string) => void;
  onPasteRows: (startRow: number, startCol: number, pasted: string[][]) => void;
  onDeleteRow: (row: number) => void;
  onAddRows: (count: number) => void;
  onSortColumn: (col: number, direction: 'asc' | 'desc') => void;
}

export function VirtualDataTable({
  mode,
  columns,
  rows,
  issueMap,
  scrollToRowRequest,
  onCellChange,
  onPasteRows,
  onDeleteRow,
  onAddRows,
  onSortColumn,
}: VirtualDataTableProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(420);
  const [pendingFocus, setPendingFocus] = useState<{ row: number; col: number } | null>(null);
  const [highlightedRow, setHighlightedRow] = useState<number | null>(null);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const updateSize = () => {
      setViewportHeight(Math.max(240, el.clientHeight));
    };
    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Scroll to specific row when user clicks a validation issue.
  useEffect(() => {
    if (!scrollToRowRequest) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const clampedRow = Math.max(0, Math.min(rows.length - 1, scrollToRowRequest.row));
    const targetTop = clampedRow * ROW_HEIGHT;
    const viewTop = el.scrollTop;
    const viewBottom = viewTop + el.clientHeight - ROW_HEIGHT;
    if (targetTop < viewTop || targetTop > viewBottom) {
      el.scrollTop = Math.max(0, targetTop - Math.floor(el.clientHeight / 3));
      setScrollTop(el.scrollTop);
    }
    setHighlightedRow(clampedRow);
    setPendingFocus({ row: clampedRow, col: scrollToRowRequest.col ?? 0 });
    const timer = window.setTimeout(() => {
      setHighlightedRow((prev) => (prev === clampedRow ? null : prev));
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [scrollToRowRequest, rows.length]);

  const totalHeight = rows.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN_ROWS);
  const endIndex = Math.min(
    rows.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN_ROWS,
  );

  // Focus queued cell once virtual slice renders it.
  useEffect(() => {
    if (!pendingFocus) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const input = el.querySelector<HTMLInputElement>(
      `input[data-row="${pendingFocus.row}"][data-col="${pendingFocus.col}"]`,
    );
    if (input) {
      input.focus();
      setPendingFocus(null);
    }
  }, [pendingFocus, startIndex, endIndex]);

  const visibleRowIndices = useMemo(() => {
    const indices: number[] = [];
    for (let i = startIndex; i < endIndex; i += 1) {
      indices.push(i);
    }
    return indices;
  }, [startIndex, endIndex]);

  const handleScroll = useCallback((event: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(event.currentTarget.scrollTop);
  }, []);

  const moveFocus = useCallback(
    (targetRow: number, targetCol: number) => {
      if (targetRow < 0) return;
      if (targetRow >= rows.length) {
        onAddRows(1);
      }
      const el = scrollContainerRef.current;
      if (el) {
        const y = targetRow * ROW_HEIGHT;
        if (y < el.scrollTop) {
          el.scrollTop = y;
          setScrollTop(y);
        } else if (y + ROW_HEIGHT > el.scrollTop + el.clientHeight) {
          el.scrollTop = Math.max(0, y + ROW_HEIGHT - el.clientHeight);
          setScrollTop(el.scrollTop);
        }
      }
      setPendingFocus({ row: targetRow, col: targetCol });
    },
    [onAddRows, rows.length],
  );

  const handleCellKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>, rowIdx: number, colIdx: number) => {
      if (event.key === 'Enter' || event.key === 'ArrowDown') {
        event.preventDefault();
        moveFocus(rowIdx + 1, colIdx);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        moveFocus(rowIdx - 1, colIdx);
      }
    },
    [moveFocus],
  );

  const handleCellPaste = useCallback(
    (event: React.ClipboardEvent<HTMLInputElement>, rowIdx: number, colIdx: number) => {
      const text = event.clipboardData.getData('text/plain');
      if (!text) return;
      const looksMulti =
        text.includes('\n') ||
        text.includes('\r') ||
        text.includes('\t') ||
        (mode === 'raw' && (text.includes(',') || text.includes(';')));
      if (!looksMulti) return;

      const parsed = parseSpreadsheetText(text, mode);
      if (parsed.length === 0) return;
      event.preventDefault();
      onPasteRows(rowIdx, colIdx, parsed);
    },
    [mode, onPasteRows],
  );

  const colGridTemplate =
    columns.length === 1
      ? '56px minmax(0, 1fr) 44px'
      : '56px minmax(0, 1fr) minmax(0, 1fr) 44px';

  return (
    <div
      className="flex flex-col border panel-surface overflow-hidden"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderColor: 'var(--color-strong-border)',
      }}
    >
      {/* Sticky header row */}
      <div
        role="row"
        className="grid items-center border-b text-xs font-bold shrink-0"
        style={{
          gridTemplateColumns: colGridTemplate,
          backgroundColor: 'var(--color-sidebar)',
          borderColor: 'var(--color-strong-border)',
          color: 'var(--color-muted-text)',
          minHeight: '40px',
        }}
      >
        <div
          role="columnheader"
          className="px-2 h-full flex items-center justify-center border-r tabular-nums"
          style={{ borderColor: 'var(--color-border)' }}
        >
          #
        </div>
        {columns.map((colName, colIdx) => (
          <div
            key={`${colName}-${colIdx}`}
            role="columnheader"
            className="px-2.5 h-full flex items-center justify-between gap-1 border-r min-w-0"
            style={{ borderColor: 'var(--color-border)', color: 'var(--color-text)' }}
          >
            <span className="truncate">{colName}</span>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => onSortColumn(colIdx, 'asc')}
                aria-label={`Sort ${colName} ascending`}
                title={`Sort ${colName} ascending`}
                className="inline-flex items-center justify-center w-7 h-7 control-surface app-transition cursor-pointer hover:opacity-100 opacity-75"
                style={{ color: 'var(--color-muted-text)' }}
              >
                <ArrowUp size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onSortColumn(colIdx, 'desc')}
                aria-label={`Sort ${colName} descending`}
                title={`Sort ${colName} descending`}
                className="inline-flex items-center justify-center w-7 h-7 control-surface app-transition cursor-pointer hover:opacity-100 opacity-75"
                style={{ color: 'var(--color-muted-text)' }}
              >
                <ArrowDown size={13} aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
        <div role="columnheader" className="sr-only">
          Actions
        </div>
      </div>

      {/* Virtualised scroll body */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        role="grid"
        aria-rowcount={rows.length}
        aria-label="Editable dataset table"
        className="relative overflow-y-auto overflow-x-hidden"
        style={{ height: 'min(480px, 56dvh)', minHeight: '240px' }}
      >
        {rows.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 p-6 text-center text-sm">
            <p style={{ color: 'var(--color-muted-text)' }}>No rows yet.</p>
            <button
              type="button"
              onClick={() => onAddRows(5)}
              className="inline-flex items-center gap-1.5 px-4 min-h-[40px] text-xs font-semibold control-surface cursor-pointer"
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-primary-text)',
              }}
            >
              <Plus size={14} aria-hidden="true" />
              <span>Add 5 rows</span>
            </button>
          </div>
        ) : (
          <div style={{ height: `${totalHeight}px`, position: 'relative' }}>
            {visibleRowIndices.map((rowIdx) => {
              const rowValues = rows[rowIdx] ?? [];
              const isHighlighted = highlightedRow === rowIdx;
              return (
                <div
                  key={rowIdx}
                  role="row"
                  aria-rowindex={rowIdx + 1}
                  className="grid items-stretch border-b absolute left-0 right-0"
                  style={{
                    top: `${rowIdx * ROW_HEIGHT}px`,
                    height: `${ROW_HEIGHT}px`,
                    gridTemplateColumns: colGridTemplate,
                    borderColor: 'var(--color-border)',
                    backgroundColor: isHighlighted
                      ? 'color-mix(in srgb, var(--color-highlight) 30%, var(--color-surface))'
                      : 'var(--color-surface)',
                  }}
                >
                  <div
                    role="rowheader"
                    className="flex items-center justify-center text-xs font-semibold tabular-nums border-r select-none"
                    style={{
                      backgroundColor: 'var(--color-sidebar)',
                      borderColor: 'var(--color-border)',
                      color: 'var(--color-muted-text)',
                    }}
                  >
                    {rowIdx + 1}
                  </div>

                  {columns.map((colName, colIdx) => {
                    const cellRaw = rowValues[colIdx];
                    const cellStr = cellRaw === null || cellRaw === undefined ? '' : String(cellRaw);
                    const issue = issueMap.get(`${rowIdx}:${colIdx}`);
                    const hasIssue = Boolean(issue);
                    return (
                      <div
                        key={colIdx}
                        role="gridcell"
                        className="relative flex items-stretch border-r min-w-0"
                        style={{
                          borderColor: 'var(--color-border)',
                          backgroundColor: hasIssue
                            ? 'color-mix(in srgb, var(--color-accent) 12%, var(--color-surface))'
                            : 'transparent',
                        }}
                      >
                        <input
                          type="text"
                          inputMode={mode === 'category-frequency' && colIdx === 0 ? 'text' : 'decimal'}
                          data-row={rowIdx}
                          data-col={colIdx}
                          value={cellStr}
                          aria-label={`Row ${rowIdx + 1}, ${colName}`}
                          aria-invalid={hasIssue ? 'true' : undefined}
                          title={issue?.message}
                          onChange={(e) => onCellChange(rowIdx, colIdx, e.target.value)}
                          onKeyDown={(e) => handleCellKeyDown(e, rowIdx, colIdx)}
                          onPaste={(e) => handleCellPaste(e, rowIdx, colIdx)}
                          className="w-full h-full px-2.5 text-sm tabular-nums bg-transparent border-0 outline-none focus:ring-2 focus:ring-inset"
                          style={{
                            color: 'var(--color-text)',
                            boxShadow: hasIssue
                              ? 'inset 0 0 0 1.5px var(--color-accent)'
                              : undefined,
                            ['--tw-ring-color' as string]: hasIssue
                              ? 'var(--color-accent)'
                              : 'var(--color-primary)',
                          }}
                        />
                      </div>
                    );
                  })}

                  <div className="flex items-center justify-center">
                    <button
                      type="button"
                      onClick={() => onDeleteRow(rowIdx)}
                      aria-label={`Delete row ${rowIdx + 1}`}
                      title={`Delete row ${rowIdx + 1}`}
                      className="inline-flex items-center justify-center w-8 h-8 control-surface app-transition cursor-pointer opacity-60 hover:opacity-100"
                      style={{ color: 'var(--color-muted-text)' }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer row controls */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t text-xs shrink-0"
        style={{
          backgroundColor: 'var(--color-sidebar)',
          borderColor: 'var(--color-border)',
          color: 'var(--color-muted-text)',
        }}
      >
        <span className="tabular-nums font-medium">
          {rows.length.toLocaleString('en-GB')} {rows.length === 1 ? 'row' : 'rows'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onAddRows(1)}
            className="inline-flex items-center gap-1 px-2.5 min-h-[34px] font-semibold border control-surface app-transition cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <Plus size={13} aria-hidden="true" />
            <span>Add row</span>
          </button>
          <button
            type="button"
            onClick={() => onAddRows(10)}
            className="inline-flex items-center gap-1 px-2.5 min-h-[34px] font-semibold border control-surface app-transition cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <Plus size={13} aria-hidden="true" />
            <span>Add 10</span>
          </button>
        </div>
      </div>
    </div>
  );
}
