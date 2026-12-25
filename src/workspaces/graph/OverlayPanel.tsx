import { Info } from 'lucide-react';
import type { ComputedOverlaySummary, OverlayKey } from '../../engines/graphs/overlays.ts';
import type { GraphOverlaysConfig } from '../../engines/graphs/types.ts';
import { formatStatNumber } from '../../engines/statistics/format.ts';

interface OverlayPanelProps {
  overlays: GraphOverlaysConfig;
  summary: ComputedOverlaySummary;
  onChange: (patch: Partial<GraphOverlaysConfig>) => void;
}

export function OverlayPanel({ overlays, summary, onChange }: OverlayPanelProps) {
  const anyEnabled = Object.entries(overlays).some(
    ([k, v]) => k !== 'percentileValue' && k !== 'decileIndex' && v === true,
  );

  const handleToggle = (key: OverlayKey, checked: boolean) => {
    onChange({ [key]: checked } as Partial<GraphOverlaysConfig>);
  };

  return (
    <div
      className="flex flex-col gap-2 pt-3 border-t"
      style={{ borderColor: 'var(--color-border)' }}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold">Statistical overlays</span>
        {anyEnabled ? (
          <button
            type="button"
            onClick={() =>
              onChange({
                modalClass: false,
                mean: false,
                median: false,
                q1: false,
                q3: false,
                iqr: false,
                percentile: false,
                decile: false,
                cumulativeFrequencies: false,
                total: false,
                classBoundaries: false,
                classMarks: false,
              })
            }
            className="text-[11px] font-semibold cursor-pointer"
            style={{ color: 'var(--color-accent)' }}
          >
            All off
          </button>
        ) : null}
      </div>

      <p className="text-[11px] leading-snug" style={{ color: 'var(--color-muted-text)' }}>
        Values come from the statistics engine, never from pixel positions.
      </p>

      <ul className="flex flex-col gap-1.5">
        {summary.descriptors.map((desc) => {
          const isChecked = Boolean(overlays[desc.key]);
          return (
            <li
              key={desc.key}
              className="flex flex-col gap-0.5 rounded px-1.5 py-1 border"
              style={{
                backgroundColor: isChecked && desc.enabled ? 'var(--color-background)' : 'transparent',
                borderColor:
                  isChecked && desc.enabled ? 'var(--color-primary)' : 'var(--color-border)',
                opacity: desc.enabled ? 1 : 0.72,
              }}
            >
              <label
                className={`flex items-start gap-2 text-xs ${
                  desc.enabled ? 'cursor-pointer' : 'cursor-not-allowed'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isChecked && desc.enabled}
                  disabled={!desc.enabled}
                  onChange={(e) => handleToggle(desc.key, e.target.checked)}
                  className="mt-0.5"
                />
                <span className="flex-1 min-w-0 flex items-center justify-between gap-2">
                  <span className="font-semibold leading-tight">{desc.label}</span>
                  {desc.valueText ? (
                    <span
                      className="text-[11px] font-bold tabular-nums shrink-0"
                      style={{ color: 'var(--color-primary)' }}
                    >
                      {desc.valueText}
                      {desc.isEstimate ? ' (est.)' : ''}
                    </span>
                  ) : null}
                </span>
              </label>

              {/* Inline pickers for Percentile and Decile */}
              {desc.key === 'percentile' ? (
                <div className="flex items-center gap-2 pl-5 pt-0.5 text-[11px]">
                  <label htmlFor="overlay-pct-input" style={{ color: 'var(--color-muted-text)' }}>
                    P value (1–99):
                  </label>
                  <input
                    id="overlay-pct-input"
                    type="number"
                    min={1}
                    max={99}
                    value={overlays.percentileValue}
                    onChange={(e) =>
                      onChange({
                        percentileValue: Math.max(1, Math.min(99, Number(e.target.value) || 90)),
                      })
                    }
                    className="w-14 px-1.5 min-h-[26px] text-[11px] border control-surface tabular-nums"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  />
                </div>
              ) : null}

              {desc.key === 'decile' ? (
                <div className="flex items-center gap-2 pl-5 pt-0.5 text-[11px]">
                  <label htmlFor="overlay-dec-select" style={{ color: 'var(--color-muted-text)' }}>
                    Decile:
                  </label>
                  <select
                    id="overlay-dec-select"
                    value={overlays.decileIndex}
                    onChange={(e) => onChange({ decileIndex: Number(e.target.value) || 5 })}
                    className="px-1.5 min-h-[26px] text-[11px] border control-surface"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                      <option key={d} value={d}>
                        D{d} ({d * 10}th)
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {!desc.enabled && desc.reason ? (
                <p
                  className="pl-5 text-[10.5px] leading-snug flex items-start gap-1"
                  style={{ color: 'var(--color-muted-text)' }}
                >
                  <Info size={11} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{desc.reason}</span>
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>

      {/* Ogive guide readings comparison: "read from graph" vs "calculated" */}
      {summary.ogiveGuides.length > 0 ? (
        <div
          className="mt-1 p-2 border control-surface flex flex-col gap-1.5 text-[11px]"
          style={{
            backgroundColor: 'var(--color-background)',
            borderColor: 'var(--color-primary)',
          }}
        >
          <span className="font-bold">Ogive guide readings</span>
          {summary.ogiveGuides.map((g) => (
            <div key={g.id} className="flex flex-col gap-0.5 border-t pt-1 first:border-t-0 first:pt-0" style={{ borderColor: 'var(--color-border)' }}>
              <span className="font-semibold">
                {g.label} (at cf = {formatStatNumber(g.targetY, 2)})
              </span>
              <span className="tabular-nums" style={{ color: 'var(--color-accent)' }}>
                read from graph: {formatStatNumber(g.readFromGraphX, 2)}
              </span>
              {g.calculatedX !== null ? (
                <span className="tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
                  calculated: {formatStatNumber(g.calculatedX, 2)}
                  {g.differsFromFormula ? ' (smooth curve differs slightly)' : ''}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
