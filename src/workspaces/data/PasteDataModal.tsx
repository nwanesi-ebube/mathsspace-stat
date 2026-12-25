import { ClipboardPaste } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '../../components/Modal.tsx';
import { parseSpreadsheetText } from '../../engines/statistics/index.ts';
import type { DatasetMode } from '../../types/index.ts';

interface PasteDataModalProps {
  open: boolean;
  mode: DatasetMode;
  hasExistingData: boolean;
  onClose: () => void;
  onApply: (rows: string[][], strategy: 'append' | 'replace') => void;
}

const MODE_HINTS: Record<DatasetMode, { format: string; example: string }> = {
  raw: {
    format: 'One number per line, or separated by commas, tabs, semicolons, or spaces.',
    example: '11, 14, 9, 17, 14, 22, 12, 14, 19, 8',
  },
  'value-frequency': {
    format: 'Two columns per line: Value and Frequency (tab, comma, semicolon, or space).',
    example: '10\t3\n12\t5\n14\t2',
  },
  'category-frequency': {
    format: 'Two columns per line: Category and Frequency (tab, comma, semicolon, or space).',
    example: 'Bus\t14\nWalk\t9\nCycle\t6',
  },
  paired: {
    format: 'Two columns per line: x and y (tab, comma, semicolon, or space).',
    example: '1\t2\n2\t4\n3\t5\n4\t4\n5\t5',
  },
  grouped: {
    format: 'Three columns (Lower limit, Upper limit, Frequency) or two columns (e.g. "1-10" and Frequency).',
    example: '1\t10\t3\n11\t20\t7\n21\t30\t12\n31\t40\t10\n41\t50\t8',
  },
};

export function PasteDataModal({
  open,
  mode,
  hasExistingData,
  onClose,
  onApply,
}: PasteDataModalProps) {
  const [text, setText] = useState('');

  useEffect(() => {
    if (open) {
      setText('');
    }
  }, [open]);

  const parsed = useMemo(() => parseSpreadsheetText(text, mode), [text, mode]);
  const hint = MODE_HINTS[mode];

  const handleApply = (strategy: 'append' | 'replace') => {
    if (parsed.length === 0) return;
    onApply(parsed, strategy);
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Paste spreadsheet data"
      onClose={onClose}
      maxWidthClass="max-w-xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            Cancel
          </button>
          {hasExistingData ? (
            <button
              type="button"
              disabled={parsed.length === 0}
              onClick={() => handleApply('append')}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-primary)',
                color: 'var(--color-primary)',
              }}
            >
              Append {parsed.length > 0 ? `${parsed.length.toLocaleString('en-GB')} rows` : 'rows'}
            </button>
          ) : null}
          <button
            type="button"
            disabled={parsed.length === 0}
            onClick={() => handleApply('replace')}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] text-sm font-semibold control-surface app-transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            <ClipboardPaste size={16} aria-hidden="true" />
            <span>
              {hasExistingData ? 'Replace data' : 'Insert data'}
              {parsed.length > 0 ? ` (${parsed.length.toLocaleString('en-GB')})` : ''}
            </span>
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm" style={{ color: 'var(--color-muted-text)' }}>
          {hint.format} Copy directly from Excel, LibreOffice Calc, Google Sheets, or plain text.
        </p>

        <div className="flex items-center justify-between gap-2">
          <label htmlFor="paste-data-textarea" className="text-xs font-bold uppercase tracking-wide">
            Pasted text
          </label>
          <button
            type="button"
            onClick={() => setText(hint.example)}
            className="text-xs font-semibold underline cursor-pointer px-1 py-0.5"
            style={{ color: 'var(--color-primary)' }}
          >
            Fill example
          </button>
        </div>

        <textarea
          id="paste-data-textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          spellCheck={false}
          placeholder={hint.example}
          className="w-full p-3 border text-sm tabular-nums control-surface resize-y"
          style={{
            backgroundColor: 'var(--color-background)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        />

        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border control-surface text-xs"
          style={{
            backgroundColor: 'var(--color-sidebar)',
            borderColor: 'var(--color-border)',
            color: 'var(--color-muted-text)',
          }}
        >
          <span>
            {parsed.length === 0
              ? 'No rows detected yet.'
              : `Detected ${parsed.length.toLocaleString('en-GB')} ${parsed.length === 1 ? 'row' : 'rows'}.`}
          </span>
          {parsed.length > 0 ? (
            <span className="tabular-nums font-semibold" style={{ color: 'var(--color-text)' }}>
              First row: {parsed[0].map((v) => v || '(blank)').join(' | ')}
            </span>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
