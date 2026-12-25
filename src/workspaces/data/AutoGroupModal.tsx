import { Layers, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '../../components/Modal.tsx';
import {
  formatExactDisplay,
  groupRawValues,
  parseNumberStrict,
  suggestGroupingFromRaw,
} from '../../engines/statistics/index.ts';
import type { IntervalStyle, ProjectDataset } from '../../types/index.ts';

interface AutoGroupModalProps {
  open: boolean;
  datasets: ProjectDataset[];
  initialSourceDatasetId?: string | null;
  initialIntervalStyle?: IntervalStyle;
  allowReplaceCurrent?: boolean;
  onClose: () => void;
  onCreateGroupedDataset: (
    name: string,
    intervalStyle: IntervalStyle,
    rows: string[][],
    target: 'new' | 'replace',
  ) => void;
}

function extractRawNumbers(dataset: ProjectDataset | undefined): number[] {
  if (!dataset) return [];
  const values: number[] = [];
  if (dataset.mode === 'raw') {
    for (const row of dataset.rows) {
      const parsed = parseNumberStrict(row?.[0] ?? '');
      if (parsed.ok) values.push(parsed.value);
    }
  } else if (dataset.mode === 'value-frequency') {
    for (const row of dataset.rows) {
      const v = parseNumberStrict(row?.[0] ?? '');
      const f = parseNumberStrict(row?.[1] ?? '');
      if (v.ok && f.ok && f.value > 0 && Number.isInteger(f.value)) {
        const safeCount = Math.min(f.value, 50_000 - values.length);
        for (let i = 0; i < safeCount; i += 1) {
          values.push(v.value);
        }
      }
    }
  }
  return values;
}

export function AutoGroupModal({
  open,
  datasets,
  initialSourceDatasetId,
  initialIntervalStyle = 'inclusive',
  allowReplaceCurrent = false,
  onClose,
  onCreateGroupedDataset,
}: AutoGroupModalProps) {
  const sourceCandidates = useMemo(
    () => datasets.filter((d) => d.mode === 'raw' || d.mode === 'value-frequency'),
    [datasets],
  );

  const [sourceId, setSourceId] = useState<string>('');
  const [intervalStyle, setIntervalStyle] = useState<IntervalStyle>(initialIntervalStyle);
  const [classCountStr, setClassCountStr] = useState('5');
  const [startStr, setStartStr] = useState('0');
  const [widthStr, setWidthStr] = useState('10');
  const [targetName, setTargetName] = useState('Grouped data');

  const sourceDataset = useMemo(
    () => sourceCandidates.find((d) => d.id === sourceId) ?? sourceCandidates[0],
    [sourceCandidates, sourceId],
  );

  const rawValues = useMemo(() => extractRawNumbers(sourceDataset), [sourceDataset]);

  const suggestion = useMemo(
    () => suggestGroupingFromRaw(rawValues, intervalStyle),
    [rawValues, intervalStyle],
  );

  // Initialise source selection and Sturges suggestion when opened.
  useEffect(() => {
    if (!open) return;
    const defaultSrc =
      (initialSourceDatasetId && sourceCandidates.find((d) => d.id === initialSourceDatasetId)) ||
      sourceCandidates[0];
    setSourceId(defaultSrc?.id ?? '');
    setIntervalStyle(initialIntervalStyle);
    setTargetName(defaultSrc ? `${defaultSrc.name} (grouped)`.slice(0, 80) : 'Grouped data');
  }, [open, initialSourceDatasetId, initialIntervalStyle, sourceCandidates]);

  // Apply Sturges suggestion whenever source dataset or interval style changes while open.
  useEffect(() => {
    if (!open || !suggestion) return;
    setClassCountStr(String(suggestion.classCount));
    setStartStr(String(suggestion.start));
    setWidthStr(String(suggestion.width));
  }, [open, suggestion]);

  const classCount = Number(classCountStr);
  const start = Number(startStr);
  const width = Number(widthStr);
  const paramsValid =
    rawValues.length > 0 &&
    Number.isFinite(classCount) &&
    classCount >= 1 &&
    classCount <= 200 &&
    Number.isFinite(start) &&
    Number.isFinite(width) &&
    width > 0;

  const previewRows = useMemo(() => {
    if (!paramsValid || !suggestion) return [];
    return groupRawValues(rawValues, {
      classCount,
      start,
      width,
      intervalStyle,
      decimalPlaces: suggestion.decimalPlaces,
    });
  }, [paramsValid, suggestion, rawValues, classCount, start, width, intervalStyle]);

  const totalPreviewFreq = useMemo(
    () => previewRows.reduce((acc, r) => acc + Number(r[2] || 0), 0),
    [previewRows],
  );

  const resetToSturges = () => {
    if (!suggestion) return;
    setClassCountStr(String(suggestion.classCount));
    setStartStr(String(suggestion.start));
    setWidthStr(String(suggestion.width));
  };

  const handleApply = (target: 'new' | 'replace') => {
    if (!paramsValid || previewRows.length === 0) return;
    onCreateGroupedDataset(
      targetName.trim() || 'Grouped data',
      intervalStyle,
      previewRows,
      target,
    );
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Group raw data automatically"
      onClose={onClose}
      maxWidthClass="max-w-2xl"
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
          {allowReplaceCurrent ? (
            <button
              type="button"
              disabled={!paramsValid || previewRows.length === 0}
              onClick={() => handleApply('replace')}
              className="inline-flex items-center justify-center px-4 min-h-[42px] text-sm font-semibold border control-surface disabled:opacity-45 cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-primary)',
                color: 'var(--color-primary)',
              }}
            >
              Replace current table
            </button>
          ) : null}
          <button
            type="button"
            disabled={!paramsValid || previewRows.length === 0}
            onClick={() => handleApply('new')}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[42px] text-sm font-semibold control-surface disabled:opacity-45 cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            <Layers size={15} aria-hidden="true" />
            <span>Create grouped dataset</span>
          </button>
        </>
      }
    >
      {sourceCandidates.length === 0 ? (
        <p className="text-sm" style={{ color: 'var(--color-muted-text)' }}>
          Add a Raw list or Value &amp; frequency dataset first, then return here to group it into
          classes automatically.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="autogroup-source" className="text-xs font-bold">
                Source dataset
              </label>
              <select
                id="autogroup-source"
                value={sourceDataset?.id ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSourceId(nextId);
                  const found = sourceCandidates.find((d) => d.id === nextId);
                  if (found) setTargetName(`${found.name} (grouped)`.slice(0, 80));
                }}
                className="min-h-[40px] px-2.5 text-sm border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                {sourceCandidates.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.mode === 'raw' ? 'Raw list' : 'Value & frequency'})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="autogroup-name" className="text-xs font-bold">
                New dataset name
              </label>
              <input
                id="autogroup-name"
                type="text"
                value={targetName}
                maxLength={80}
                onChange={(e) => setTargetName(e.target.value)}
                className="min-h-[40px] px-2.5 text-sm border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              />
            </div>
          </div>

          {rawValues.length === 0 ? (
            <p className="text-sm font-semibold" style={{ color: 'var(--color-accent)' }}>
              The selected dataset has no valid numbers to group yet.
            </p>
          ) : (
            <>
              <div
                className="px-3 py-2 border control-surface text-xs flex flex-wrap items-center justify-between gap-2"
                style={{
                  backgroundColor: 'var(--color-sidebar)',
                  borderColor: 'var(--color-border)',
                }}
              >
                <span className="tabular-nums">
                  Found <strong>{rawValues.length.toLocaleString('en-GB')}</strong> valid observations
                  {suggestion ? (
                    <>
                      {' '}
                      (min <strong>{formatExactDisplay(suggestion.min)}</strong>, max{' '}
                      <strong>{formatExactDisplay(suggestion.max)}</strong>). Sturges&apos; rule
                      suggests <strong>{suggestion.classCount}</strong> classes.
                    </>
                  ) : null}
                </span>
                <button
                  type="button"
                  onClick={resetToSturges}
                  className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
                  style={{ color: 'var(--color-primary)' }}
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>Reset suggestion</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="autogroup-style" className="text-xs font-bold">
                    Interval style
                  </label>
                  <select
                    id="autogroup-style"
                    value={intervalStyle}
                    onChange={(e) => setIntervalStyle(e.target.value as IntervalStyle)}
                    className="min-h-[40px] px-2 text-xs font-semibold border control-surface"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  >
                    <option value="inclusive">Inclusive (1–10, 11–20)</option>
                    <option value="continuous">Continuous (10 to &lt;20)</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="autogroup-count" className="text-xs font-bold">
                    Class count
                  </label>
                  <input
                    id="autogroup-count"
                    type="number"
                    min={1}
                    max={200}
                    step={1}
                    value={classCountStr}
                    onChange={(e) => setClassCountStr(e.target.value)}
                    className="min-h-[40px] px-2.5 text-sm tabular-nums border control-surface"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="autogroup-start" className="text-xs font-bold">
                    Start value
                  </label>
                  <input
                    id="autogroup-start"
                    type="number"
                    step="any"
                    value={startStr}
                    onChange={(e) => setStartStr(e.target.value)}
                    className="min-h-[40px] px-2.5 text-sm tabular-nums border control-surface"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="autogroup-width" className="text-xs font-bold">
                    Class width
                  </label>
                  <input
                    id="autogroup-width"
                    type="number"
                    min={0.0001}
                    step="any"
                    value={widthStr}
                    onChange={(e) => setWidthStr(e.target.value)}
                    className="min-h-[40px] px-2.5 text-sm tabular-nums border control-surface"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  />
                </div>
              </div>

              {intervalStyle === 'continuous' ? (
                <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
                  In continuous mode, a value sitting directly on a boundary joins the higher class.
                </p>
              ) : (
                <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
                  Inclusive classes are spaced without overlap; boundaries expand outward by half
                  the gap automatically.
                </p>
              )}

              {previewRows.length > 0 ? (
                <div
                  className="border control-surface overflow-hidden"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <div className="max-h-56 overflow-y-auto">
                    <table className="w-full border-collapse text-xs tabular-nums">
                      <thead>
                        <tr
                          className="border-b sticky top-0"
                          style={{
                            backgroundColor: 'var(--color-sidebar)',
                            borderColor: 'var(--color-border)',
                          }}
                        >
                          <th className="px-3 py-1.5 text-left font-bold">Lower limit</th>
                          <th className="px-3 py-1.5 text-left font-bold">Upper limit</th>
                          <th className="px-3 py-1.5 text-right font-bold">Frequency (f)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewRows.map((row, idx) => (
                          <tr
                            key={idx}
                            className="border-b last:border-b-0"
                            style={{ borderColor: 'var(--color-border)' }}
                          >
                            <td className="px-3 py-1.5">{row[0]}</td>
                            <td className="px-3 py-1.5">{row[1]}</td>
                            <td className="px-3 py-1.5 text-right font-semibold">{row[2]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div
                    className="px-3 py-2 border-t text-xs font-semibold tabular-nums flex items-center justify-between"
                    style={{
                      backgroundColor: 'var(--color-sidebar)',
                      borderColor: 'var(--color-border)',
                    }}
                  >
                    <span>Classes generated: {previewRows.length}</span>
                    <span>
                      Total frequency: {totalPreviewFreq.toLocaleString('en-GB')} of{' '}
                      {rawValues.length.toLocaleString('en-GB')}
                    </span>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
