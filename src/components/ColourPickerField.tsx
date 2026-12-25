import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { normaliseHexColour } from '../settings/contrast.ts';
import type { ColourRole, ContrastCheckResult } from '../types/index.ts';

interface ColourPickerFieldProps {
  role: ColourRole;
  label: string;
  description: string;
  value: string;
  defaultValue: string;
  isCustomised: boolean;
  contrast: ContrastCheckResult;
  onChange: (role: ColourRole, hex: string) => void;
  onReset: (role: ColourRole) => void;
}

export function ColourPickerField({
  role,
  label,
  description,
  value,
  defaultValue,
  isCustomised,
  contrast,
  onChange,
  onReset,
}: ColourPickerFieldProps) {
  const inputId = useId();
  const hexId = useId();
  const [hexDraft, setHexDraft] = useState(value);
  const [hexError, setHexError] = useState<string | null>(null);

  useEffect(() => {
    setHexDraft(value);
    setHexError(null);
  }, [value]);

  const handleHexChange = (next: string) => {
    setHexDraft(next);
    const normalised = normaliseHexColour(next);
    if (normalised) {
      setHexError(null);
      onChange(role, normalised);
    } else {
      setHexError('Enter a 3 or 6 digit hex code, e.g. #1F4E8C.');
    }
  };

  return (
    <div
      className="py-4 border-b flex flex-col gap-2"
      style={{ borderColor: 'var(--color-border)' }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2">
            <label htmlFor={inputId} className="text-sm font-bold">
              {label}
            </label>
            <span className="text-xs tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
              {contrast.ratio.toFixed(2)}:1 vs {contrast.comparedAgainstLabel}
            </span>
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--color-muted-text)' }}>
            {description}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            id={inputId}
            type="color"
            value={value}
            onChange={(event) => onChange(role, event.target.value)}
            aria-label={`Choose ${label} colour`}
            className="w-11 h-11 shrink-0"
          />
          <input
            id={hexId}
            type="text"
            value={hexDraft}
            onChange={(event) => handleHexChange(event.target.value)}
            onBlur={() => {
              if (!normaliseHexColour(hexDraft)) {
                setHexDraft(value);
                setHexError(null);
              }
            }}
            aria-label={`${label} hex value`}
            aria-invalid={Boolean(hexError)}
            spellCheck={false}
            className="w-[104px] min-h-[44px] px-2.5 text-sm tabular-nums uppercase border control-surface"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: hexError ? 'var(--color-accent)' : 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          />
          <button
            type="button"
            onClick={() => onReset(role)}
            disabled={!isCustomised}
            aria-label={`Reset ${label} colour to ${defaultValue}`}
            title={isCustomised ? `Reset to ${defaultValue}` : 'Using theme default'}
            className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] text-xs font-semibold border control-surface app-transition whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {hexError ? (
        <p className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--color-accent)' }}>
          <AlertTriangle size={14} aria-hidden="true" />
          <span>{hexError}</span>
        </p>
      ) : null}

      {contrast.isLowContrast ? (
        <p
          role="status"
          className="text-xs font-semibold flex items-start gap-1.5"
          style={{ color: 'var(--color-accent)' }}
        >
          <AlertTriangle size={14} aria-hidden="true" className="shrink-0 mt-0.5" />
          <span>
            Low contrast ({contrast.ratio.toFixed(2)}:1 against {contrast.comparedAgainstLabel};
            recommended at least {contrast.minRatio.toFixed(1)}:1). Consider choosing a clearer
            shade or resetting this colour.
          </span>
        </p>
      ) : null}
    </div>
  );
}
