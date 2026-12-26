import { AlertCircle, CheckCircle2, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../../components/Modal.tsx';
import {
  analyseDataset,
  analyseGroupedDataset,
  type ValidationIssue,
} from '../../engines/statistics/index.ts';
import {
  formatA1Range,
  getModeColumnLabels,
  parseA1Range,
  parseSpreadsheetFile,
  sliceWorksheetRows,
  type ParsedWorkbook,
} from '../../importers/index.ts';
import { getDesktopBridge } from '../../storage/desktopAdapter.ts';
import { openFileWithFallback } from '../../storage/fileAccess.ts';
import type { DatasetMode } from '../../types/index.ts';

interface ImportSpreadsheetModalProps {
  open: boolean;
  initialFile?: File | null;
  activeDatasetName?: string | null;
  defaultMode: DatasetMode;
  onClose: () => void;
  onConfirmImport: (payload: {
    mode: DatasetMode;
    columns: string[];
    rows: string[][];
    destination: 'new' | 'replace';
    datasetName: string;
  }) => void;
}

const MODE_OPTIONS: { value: DatasetMode; label: string }[] = [
  { value: 'raw', label: 'Raw list' },
  { value: 'value-frequency', label: 'Value & frequency' },
  { value: 'category-frequency', label: 'Category & frequency' },
  { value: 'paired', label: 'Paired (x, y)' },
  { value: 'grouped', label: 'Grouped data' },
];

const MAX_PREVIEW_ROWS = 100;

function stripFileExtension(fileName: string): string {
  return fileName.replace(/\.(xlsx|xlsm|xls|csv|tsv)$/i, '').trim() || 'Imported data';
}

export function ImportSpreadsheetModal({
  open,
  initialFile,
  activeDatasetName,
  defaultMode,
  onClose,
  onConfirmImport,
}: ImportSpreadsheetModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [rangeText, setRangeText] = useState('');
  const [hasHeaderRow, setHasHeaderRow] = useState(true);
  const [removeBlankRows, setRemoveBlankRows] = useState(true);
  const [targetMode, setTargetMode] = useState<DatasetMode>(defaultMode);
  const [columnMapping, setColumnMapping] = useState<number[]>([]);
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [destination, setDestination] = useState<'new' | 'replace'>('new');
  const [newDatasetName, setNewDatasetName] = useState('Imported data');

  const resetState = useCallback(() => {
    setIsParsing(false);
    setParseError(null);
    setDragActive(false);
    setWorkbook(null);
    setSheetIndex(0);
    setRangeText('');
    setHasHeaderRow(true);
    setRemoveBlankRows(true);
    setTargetMode(defaultMode);
    setColumnMapping([]);
    setPreviewRows([]);
    setDestination('new');
    setNewDatasetName('Imported data');
  }, [defaultMode]);

  const loadFile = useCallback(async (file: File) => {
    setParseError(null);
    setIsParsing(true);
    try {
      const parsed = await parseSpreadsheetFile(file);
      setWorkbook(parsed);
      setSheetIndex(0);
      const firstSheet = parsed.sheets[0];
      if (firstSheet && firstSheet.rowCount > 0 && firstSheet.colCount > 0) {
        setRangeText(
          formatA1Range({
            startRow: 0,
            endRow: firstSheet.rowCount - 1,
            startCol: 0,
            endCol: firstSheet.colCount - 1,
          }),
        );
      } else {
        setRangeText('');
      }
      // Heuristic: if first row looks like text labels, assume header row.
      const firstRow = firstSheet?.rows[0] ?? [];
      const firstRowHasText = firstRow.some((cell) => {
        if (typeof cell !== 'string') return false;
        const t = cell.trim();
        return t.length > 0 && !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t);
      });
      setHasHeaderRow(firstRowHasText);
      setNewDatasetName(stripFileExtension(file.name).slice(0, 80));
      setDestination('new');
    } catch (err) {
      setParseError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not read this spreadsheet file.',
      );
      setWorkbook(null);
    } finally {
      setIsParsing(false);
    }
  }, []);

  const triggerChooseFile = useCallback(() => {
    if (getDesktopBridge()) {
      void openFileWithFallback({
        description: 'Spreadsheets (XLSX, XLS, CSV)',
        extensions: ['.xlsx', '.xlsm', '.xls', '.csv', '.tsv'],
        accept: '.xlsx,.xlsm,.xls,.csv,.tsv',
      }).then((picked) => {
        if (!picked) return;
        const copy = new Uint8Array(picked.bytes.byteLength);
        copy.set(picked.bytes);
        const file = new File([copy], picked.name);
        void loadFile(file);
      });
      return;
    }
    fileInputRef.current?.click();
  }, [loadFile]);

  useEffect(() => {
    if (!open) {
      resetState();
      return;
    }
    if (initialFile) {
      void loadFile(initialFile);
    }
  }, [open, initialFile, loadFile, resetState]);

  const activeSheet = workbook?.sheets[sheetIndex] ?? null;

  const parsedRange = useMemo(() => {
    if (!activeSheet) return null;
    return parseA1Range(rangeText, activeSheet.rowCount, activeSheet.colCount);
  }, [activeSheet, rangeText]);

  const rangeInvalid = Boolean(activeSheet && rangeText.trim() !== '' && parsedRange === null);

  const sliced = useMemo(() => {
    if (!activeSheet || !parsedRange) {
      return { headers: [] as string[], dataRows: [] as string[][] };
    }
    return sliceWorksheetRows(activeSheet, parsedRange, hasHeaderRow, removeBlankRows);
  }, [activeSheet, parsedRange, hasHeaderRow, removeBlankRows]);

  const modeLabels = useMemo(() => getModeColumnLabels(targetMode), [targetMode]);

  // Reset sensible default column mapping whenever headers or target mode change.
  useEffect(() => {
    if (sliced.headers.length === 0) {
      setColumnMapping([]);
      return;
    }
    setColumnMapping((prev) => {
      const next = modeLabels.map((_, idx) => {
        const existing = prev[idx];
        if (existing !== undefined && existing >= 0 && existing < sliced.headers.length) {
          return existing;
        }
        return idx < sliced.headers.length ? idx : 0;
      });
      return next;
    });
  }, [modeLabels, sliced.headers.length]);

  // Rebuild editable previewRows whenever source slice or column mapping changes.
  useEffect(() => {
    if (sliced.dataRows.length === 0 || modeLabels.length === 0) {
      setPreviewRows([]);
      return;
    }
    const mapped = sliced.dataRows.map((row) =>
      modeLabels.map((_, idx) => {
        const colIdx = columnMapping[idx] ?? idx;
        return row[colIdx] ?? '';
      }),
    );
    setPreviewRows(mapped);
  }, [sliced.dataRows, modeLabels, columnMapping]);

  // Live validation across ALL rows (even beyond MAX_PREVIEW_ROWS).
  const validation = useMemo(() => {
    if (previewRows.length === 0) {
      return { issues: [] as ValidationIssue[], issueMap: new Map<string, ValidationIssue>() };
    }
    if (targetMode === 'grouped') {
      const res = analyseGroupedDataset(previewRows, { intervalStyle: 'inclusive' });
      return { issues: res.issues, issueMap: res.issueMap };
    }
    const res = analyseDataset(targetMode, previewRows);
    return { issues: res.issues, issueMap: res.issueMap };
  }, [previewRows, targetMode]);

  const handleSheetChange = (nextIdx: number) => {
    setSheetIndex(nextIdx);
    const nextSheet = workbook?.sheets[nextIdx];
    if (nextSheet && nextSheet.rowCount > 0 && nextSheet.colCount > 0) {
      setRangeText(
        formatA1Range({
          startRow: 0,
          endRow: nextSheet.rowCount - 1,
          startCol: 0,
          endCol: nextSheet.colCount - 1,
        }),
      );
      if (workbook && workbook.sheets.length > 1) {
        setNewDatasetName(`${stripFileExtension(workbook.fileName)} - ${nextSheet.name}`.slice(0, 80));
      }
    } else {
      setRangeText('');
    }
  };

  const handlePreviewCellChange = (rowIdx: number, colIdx: number, value: string) => {
    setPreviewRows((prev) => {
      const next = prev.map((r, i) => (i === rowIdx ? [...r] : r));
      if (next[rowIdx]) {
        next[rowIdx][colIdx] = value;
      }
      return next;
    });
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void loadFile(file);
    }
  };

  const handleConfirm = () => {
    if (previewRows.length === 0) return;
    onConfirmImport({
      mode: targetMode,
      columns: [...modeLabels],
      rows: previewRows.map((r) => [...r]),
      destination: activeDatasetName ? destination : 'new',
      datasetName: newDatasetName.trim() || 'Imported data',
    });
    onClose();
  };

  const firstIssue = validation.issues[0];

  return (
    <Modal
      open={open}
      title="Import spreadsheet (XLSX, XLS, CSV)"
      onClose={onClose}
      maxWidthClass="max-w-4xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center px-4 min-h-[42px] text-sm font-semibold border control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            Cancel
          </button>
          {workbook ? (
            <button
              type="button"
              disabled={previewRows.length === 0 || rangeInvalid}
              onClick={handleConfirm}
              className="inline-flex items-center justify-center gap-1.5 px-5 min-h-[42px] text-sm font-semibold control-surface disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-primary-text)',
              }}
            >
              <Upload size={15} aria-hidden="true" />
              <span>
                Import {previewRows.length.toLocaleString('en-GB')}{' '}
                {previewRows.length === 1 ? 'row' : 'rows'}
              </span>
            </button>
          ) : null}
        </>
      }
    >
      {/* Hidden native file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xlsm,.xls,.csv,.tsv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void loadFile(file);
          }
          e.target.value = '';
        }}
      />

      {!workbook ? (
        <div className="flex flex-col gap-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className="border-2 border-dashed panel-surface p-8 flex flex-col items-center justify-center text-center gap-3 app-transition"
            style={{
              borderColor: dragActive ? 'var(--color-primary)' : 'var(--color-strong-border)',
              backgroundColor: dragActive
                ? 'color-mix(in srgb, var(--color-primary) 8%, var(--color-surface))'
                : 'var(--color-background)',
            }}
          >
            {isParsing ? (
              <>
                <Loader2 size={32} className="animate-spin" style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                <p className="text-sm font-semibold">Reading spreadsheet in background…</p>
              </>
            ) : (
              <>
                <FileSpreadsheet size={36} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold">Drop an XLSX, XLS, or CSV file here</p>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-muted-text)' }}>
                    Parsed offline in a Web Worker. Maximum file size: 10 MB.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={triggerChooseFile}
                  className="inline-flex items-center gap-2 px-5 min-h-[42px] text-sm font-semibold control-surface cursor-pointer mt-1"
                  style={{
                    backgroundColor: 'var(--color-primary)',
                    color: 'var(--color-primary-text)',
                  }}
                >
                  <Upload size={15} aria-hidden="true" />
                  <span>Choose file…</span>
                </button>
              </>
            )}
          </div>

          {parseError ? (
            <div
              role="alert"
              className="flex items-start gap-2 border control-surface p-3 text-xs font-semibold"
              style={{
                borderColor: 'var(--color-accent)',
                backgroundColor: 'color-mix(in srgb, var(--color-accent) 10%, var(--color-surface))',
                color: 'var(--color-accent)',
              }}
            >
              <AlertCircle size={15} aria-hidden="true" className="shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {/* File summary bar */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border control-surface text-xs"
            style={{
              backgroundColor: 'var(--color-sidebar)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <FileSpreadsheet size={16} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
              <span className="font-bold truncate">{workbook.fileName}</span>
              <span style={{ color: 'var(--color-muted-text)' }}>
                ({workbook.format.toUpperCase()} · {workbook.sheets.length}{' '}
                {workbook.sheets.length === 1 ? 'sheet' : 'sheets'})
              </span>
            </div>
            <button
              type="button"
              onClick={triggerChooseFile}
              className="text-xs font-semibold underline cursor-pointer"
              style={{ color: 'var(--color-primary)' }}
            >
              Choose another file
            </button>
          </div>

          {/* Worksheet, range, header, mode controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="import-sheet" className="text-xs font-bold">
                Worksheet
              </label>
              <select
                id="import-sheet"
                value={sheetIndex}
                onChange={(e) => handleSheetChange(Number(e.target.value))}
                className="min-h-[38px] px-2.5 text-xs font-semibold border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                {workbook.sheets.map((s, idx) => (
                  <option key={`${s.name}-${idx}`} value={idx}>
                    {s.name} ({s.rowCount}×{s.colCount})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="import-range" className="text-xs font-bold">
                Cell range
              </label>
              <input
                id="import-range"
                type="text"
                value={rangeText}
                placeholder="e.g. A1:C20"
                onChange={(e) => setRangeText(e.target.value)}
                aria-invalid={rangeInvalid ? 'true' : undefined}
                className="min-h-[38px] px-2.5 text-xs font-semibold tabular-nums border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: rangeInvalid ? 'var(--color-accent)' : 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="import-mode" className="text-xs font-bold">
                Target data mode
              </label>
              <select
                id="import-mode"
                value={targetMode}
                onChange={(e) => setTargetMode(e.target.value as DatasetMode)}
                className="min-h-[38px] px-2.5 text-xs font-semibold border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                {MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col justify-end gap-1.5 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasHeaderRow}
                  onChange={(e) => setHasHeaderRow(e.target.checked)}
                />
                <span className="font-semibold">First row is header</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={removeBlankRows}
                  onChange={(e) => setRemoveBlankRows(e.target.checked)}
                />
                <span className="font-semibold">Remove blank rows</span>
              </label>
            </div>
          </div>

          {rangeInvalid ? (
            <p className="text-xs font-semibold" style={{ color: 'var(--color-accent)' }}>
              Enter a valid range such as A1:C20, or leave blank to include the whole sheet.
            </p>
          ) : null}

          {/* Column mapping */}
          {sliced.headers.length > 0 ? (
            <div className="flex flex-wrap items-end gap-3">
              {modeLabels.map((label, idx) => (
                <div key={label} className="flex flex-col gap-1 min-w-[150px]">
                  <label htmlFor={`import-map-${idx}`} className="text-xs font-bold">
                    Column for {label}
                  </label>
                  <select
                    id={`import-map-${idx}`}
                    value={columnMapping[idx] ?? 0}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setColumnMapping((prev) => {
                        const next = [...prev];
                        next[idx] = val;
                        return next;
                      });
                    }}
                    className="min-h-[38px] px-2.5 text-xs font-semibold border control-surface"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  >
                    {sliced.headers.map((header, hIdx) => (
                      <option key={`${header}-${hIdx}`} value={hIdx}>
                        {header}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          ) : null}

          {/* Validation status */}
          {previewRows.length > 0 ? (
            validation.issues.length > 0 ? (
              <div
                role="alert"
                className="flex items-start gap-2 border control-surface px-3 py-2 text-xs"
                style={{
                  borderColor: 'var(--color-accent)',
                  backgroundColor: 'color-mix(in srgb, var(--color-accent) 10%, var(--color-surface))',
                }}
              >
                <AlertCircle size={15} aria-hidden="true" className="shrink-0 mt-0.5" style={{ color: 'var(--color-accent)' }} />
                <div>
                  <span className="font-bold" style={{ color: 'var(--color-accent)' }}>
                    {validation.issues.length}{' '}
                    {validation.issues.length === 1 ? 'cell needs attention' : 'cells need attention'}
                    .
                  </span>{' '}
                  <span>
                    Edit highlighted cells below to fix them before importing
                    {firstIssue ? ` (first: row ${firstIssue.row + 1} — ${firstIssue.message})` : ''}.
                  </span>
                </div>
              </div>
            ) : (
              <div
                className="flex items-center gap-2 border control-surface px-3 py-2 text-xs font-semibold"
                style={{
                  borderColor: 'var(--color-border)',
                  backgroundColor: 'var(--color-sidebar)',
                }}
              >
                <CheckCircle2 size={15} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                <span>
                  All {previewRows.length.toLocaleString('en-GB')} rows look valid and ready to
                  import.
                </span>
              </div>
            )
          ) : null}

          {/* Editable preview table */}
          {previewRows.length > 0 ? (
            <div
              className="border control-surface overflow-hidden"
              style={{ borderColor: 'var(--color-strong-border)' }}
            >
              <div className="max-h-64 overflow-auto">
                <table className="w-full border-collapse text-xs tabular-nums">
                  <thead>
                    <tr
                      className="border-b sticky top-0"
                      style={{
                        backgroundColor: 'var(--color-sidebar)',
                        borderColor: 'var(--color-strong-border)',
                      }}
                    >
                      <th className="px-2 py-1.5 border-r w-10 text-center">#</th>
                      {modeLabels.map((lbl) => (
                        <th
                          key={lbl}
                          className="px-2.5 py-1.5 border-r last:border-r-0 text-left font-bold"
                        >
                          {lbl}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.slice(0, MAX_PREVIEW_ROWS).map((row, rowIdx) => (
                      <tr
                        key={rowIdx}
                        className="border-b last:border-b-0"
                        style={{ borderColor: 'var(--color-border)' }}
                      >
                        <td
                          className="px-2 py-1 border-r text-center font-semibold"
                          style={{
                            backgroundColor: 'var(--color-sidebar)',
                            borderColor: 'var(--color-border)',
                            color: 'var(--color-muted-text)',
                          }}
                        >
                          {rowIdx + 1}
                        </td>
                        {modeLabels.map((lbl, colIdx) => {
                          const issue = validation.issueMap.get(`${rowIdx}:${colIdx}`);
                          return (
                            <td
                              key={colIdx}
                              className="p-0 border-r last:border-r-0"
                              style={{
                                borderColor: 'var(--color-border)',
                                backgroundColor: issue
                                  ? 'color-mix(in srgb, var(--color-accent) 14%, var(--color-surface))'
                                  : undefined,
                              }}
                            >
                              <input
                                type="text"
                                value={row[colIdx] ?? ''}
                                aria-label={`Preview row ${rowIdx + 1}, ${lbl}`}
                                aria-invalid={issue ? 'true' : undefined}
                                title={issue?.message}
                                onChange={(e) => handlePreviewCellChange(rowIdx, colIdx, e.target.value)}
                                className="w-full h-8 px-2 bg-transparent border-0 outline-none tabular-nums"
                                style={{
                                  color: 'var(--color-text)',
                                  boxShadow: issue
                                    ? 'inset 0 0 0 1.5px var(--color-accent)'
                                    : undefined,
                                }}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {previewRows.length > MAX_PREVIEW_ROWS ? (
                <p
                  className="px-3 py-1.5 text-[11px] border-t"
                  style={{
                    backgroundColor: 'var(--color-sidebar)',
                    borderColor: 'var(--color-border)',
                    color: 'var(--color-muted-text)',
                  }}
                >
                  Showing first {MAX_PREVIEW_ROWS} of {previewRows.length.toLocaleString('en-GB')}{' '}
                  rows. All rows are included on import.
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Destination choice — never overwrite silently */}
          <fieldset
            className="border control-surface p-3 flex flex-col gap-2 text-xs"
            style={{
              backgroundColor: 'var(--color-sidebar)',
              borderColor: 'var(--color-border)',
            }}
          >
            <legend className="px-1 font-bold">Where should this data go?</legend>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="import-destination"
                checked={destination === 'new'}
                onChange={() => setDestination('new')}
              />
              <span className="font-semibold">Add as a new dataset</span>
            </label>
            {destination === 'new' ? (
              <input
                type="text"
                value={newDatasetName}
                maxLength={80}
                aria-label="New dataset name"
                onChange={(e) => setNewDatasetName(e.target.value)}
                className="ml-6 max-w-xs min-h-[36px] px-2.5 text-xs border control-surface"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              />
            ) : null}
            {activeDatasetName ? (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="import-destination"
                  checked={destination === 'replace'}
                  onChange={() => setDestination('replace')}
                />
                <span className="font-semibold">
                  Replace current dataset &ldquo;{activeDatasetName}&rdquo;
                </span>
              </label>
            ) : null}
          </fieldset>
        </div>
      )}
    </Modal>
  );
}
