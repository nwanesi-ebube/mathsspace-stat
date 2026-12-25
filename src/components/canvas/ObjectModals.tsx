import React, { useEffect, useId, useState } from 'react';
import { Modal } from '../Modal.tsx';

export function normaliseLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isSafeLinkUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function resizeCells(prev: string[][], rows: number, cols: number): string[][] {
  const next: string[][] = [];
  for (let r = 0; r < rows; r += 1) {
    const row: string[] = [];
    for (let c = 0; c < cols; c += 1) {
      row.push(prev[r]?.[c] ?? '');
    }
    next.push(row);
  }
  return next;
}

export interface TableEditorModalProps {
  open: boolean;
  initialRows?: number;
  initialCols?: number;
  initialCells?: string[][];
  initialFontSize?: number;
  initialColour?: string;
  isDarkTheme: boolean;
  isEditing?: boolean;
  onClose: () => void;
  onSave: (result: {
    rows: number;
    cols: number;
    cells: string[][];
    fontSize: number;
    colour: string;
  }) => void;
}

export function TableEditorModal({
  open,
  initialRows = 3,
  initialCols = 3,
  initialCells,
  initialFontSize = 14,
  initialColour,
  isDarkTheme,
  isEditing = false,
  onClose,
  onSave,
}: TableEditorModalProps) {
  const [rows, setRows] = useState(initialRows);
  const [cols, setCols] = useState(initialCols);
  const [cells, setCells] = useState<string[][]>(() =>
    resizeCells(initialCells ?? [], initialRows, initialCols),
  );
  const [fontSize, setFontSize] = useState(initialFontSize);
  const [colour, setColour] = useState(initialColour ?? (isDarkTheme ? '#ECF1EA' : '#1B2430'));

  const rowsId = useId();
  const colsId = useId();
  const sizeId = useId();

  useEffect(() => {
    if (!open) return;
    setRows(initialRows);
    setCols(initialCols);
    setCells(resizeCells(initialCells ?? [], initialRows, initialCols));
    setFontSize(initialFontSize);
    setColour(initialColour ?? (isDarkTheme ? '#ECF1EA' : '#1B2430'));
  }, [open, initialRows, initialCols, initialCells, initialFontSize, initialColour, isDarkTheme]);

  if (!open) return null;

  const updateDimensions = (nextRows: number, nextCols: number) => {
    const r = Math.max(1, Math.min(10, Math.round(nextRows) || 1));
    const c = Math.max(1, Math.min(8, Math.round(nextCols) || 1));
    setRows(r);
    setCols(c);
    setCells((prev) => resizeCells(prev, r, c));
  };

  const updateCell = (r: number, c: number, value: string) => {
    setCells((prev) => prev.map((row, ri) => (ri === r ? row.map((v, ci) => (ci === c ? value : v)) : row)));
  };

  return (
    <Modal
      open
      title={isEditing ? 'Edit table' : 'Insert table'}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold border control-surface cursor-pointer"
            style={{
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave({ rows, cols, cells, fontSize, colour })}
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            {isEditing ? 'Save table' : 'Insert table'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label htmlFor={rowsId} className="flex items-center gap-1.5 font-semibold">
            <span>Rows</span>
            <input
              id={rowsId}
              type="number"
              min={1}
              max={10}
              value={rows}
              onChange={(e) => updateDimensions(Number(e.target.value), cols)}
              className="w-16 min-h-[34px] px-2 border control-surface tabular-nums"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            />
          </label>

          <label htmlFor={colsId} className="flex items-center gap-1.5 font-semibold">
            <span>Columns</span>
            <input
              id={colsId}
              type="number"
              min={1}
              max={8}
              value={cols}
              onChange={(e) => updateDimensions(rows, Number(e.target.value))}
              className="w-16 min-h-[34px] px-2 border control-surface tabular-nums"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            />
          </label>

          <label htmlFor={sizeId} className="flex items-center gap-1.5 font-semibold">
            <span>Text size</span>
            <select
              id={sizeId}
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="min-h-[34px] px-2 border control-surface"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              {[12, 14, 16, 18, 20].map((sz) => (
                <option key={sz} value={sz}>
                  {sz} px
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 font-semibold">
            <span>Colour</span>
            <input
              type="color"
              aria-label="Table text colour"
              value={colour}
              onChange={(e) => setColour(e.target.value)}
              className="w-7 h-7 cursor-pointer"
            />
          </label>
        </div>

        <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
          The first row is styled as the header row. Leave cells blank to fill them in on the page later.
        </p>

        <div className="overflow-x-auto max-h-[280px] border control-surface" style={{ borderColor: 'var(--color-border)' }}>
          <table className="w-full border-collapse text-xs">
            <tbody>
              {cells.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td
                      key={c}
                      className="border p-0.5"
                      style={{
                        borderColor: 'var(--color-border)',
                        backgroundColor: r === 0 ? 'var(--color-sidebar)' : 'var(--color-surface)',
                      }}
                    >
                      <input
                        type="text"
                        aria-label={`Row ${r + 1}, Column ${c + 1}`}
                        placeholder={r === 0 ? `Heading ${c + 1}` : ''}
                        value={cell}
                        onChange={(e) => updateCell(r, c, e.target.value)}
                        className="w-full min-w-[78px] px-2 min-h-[34px] bg-transparent focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
                        style={{
                          color: 'var(--color-text)',
                          fontWeight: r === 0 ? 700 : 400,
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}

export interface LinkEditorModalProps {
  open: boolean;
  initialLabel?: string;
  initialUrl?: string;
  initialColour?: string;
  isDarkTheme: boolean;
  isEditing?: boolean;
  onClose: () => void;
  onSave: (result: { label: string; url: string; colour: string }) => void;
}

export function LinkEditorModal({
  open,
  initialLabel = '',
  initialUrl = '',
  initialColour,
  isDarkTheme,
  isEditing = false,
  onClose,
  onSave,
}: LinkEditorModalProps) {
  const defaultColour = initialColour ?? (isDarkTheme ? '#8FC1FF' : '#1F4E8C');
  const [label, setLabel] = useState(initialLabel);
  const [url, setUrl] = useState(initialUrl);
  const [colour, setColour] = useState(defaultColour);
  const [error, setError] = useState<string | null>(null);

  const labelId = useId();
  const urlId = useId();

  useEffect(() => {
    if (!open) return;
    setLabel(initialLabel);
    setUrl(initialUrl);
    setColour(initialColour ?? (isDarkTheme ? '#8FC1FF' : '#1F4E8C'));
    setError(null);
  }, [open, initialLabel, initialUrl, initialColour, isDarkTheme]);

  if (!open) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const safeUrl = normaliseLinkUrl(url);
    if (!safeUrl) {
      setError('Enter a valid web address starting with https:// or http://.');
      return;
    }
    const finalLabel = label.trim() || safeUrl;
    onSave({ label: finalLabel, url: safeUrl, colour });
  };

  return (
    <Modal
      open
      title={isEditing ? 'Edit web link' : 'Insert web link'}
      onClose={onClose}
      maxWidthClass="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold border control-surface cursor-pointer"
            style={{
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="link-editor-form"
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            {isEditing ? 'Save link' : 'Insert link'}
          </button>
        </>
      }
    >
      <form id="link-editor-form" onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={labelId} className="text-sm font-bold">
            Display text
          </label>
          <input
            id={labelId}
            type="text"
            maxLength={140}
            placeholder="e.g. BBC Bitesize Algebra"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full min-h-[42px] px-3 text-sm border control-surface"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={urlId} className="text-sm font-bold">
            Web address (URL)
          </label>
          <input
            id={urlId}
            type="text"
            placeholder="https://example.org"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              if (error) setError(null);
            }}
            className="w-full min-h-[42px] px-3 text-sm border control-surface"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: error ? 'var(--color-accent)' : 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          />
          {error ? (
            <p className="text-xs font-semibold" style={{ color: 'var(--color-accent)' }}>
              {error}
            </p>
          ) : (
            <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
              Links never open automatically — only when clicked.
            </p>
          )}
        </div>

        <label className="flex items-center gap-2 text-sm font-bold">
          <span>Link colour</span>
          <input
            type="color"
            aria-label="Link colour"
            value={colour}
            onChange={(e) => setColour(e.target.value)}
            className="w-8 h-8 cursor-pointer"
          />
        </label>
      </form>
    </Modal>
  );
}
