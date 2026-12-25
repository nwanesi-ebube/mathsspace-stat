import { Minus, Plus, RotateCcw, Ruler } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Modal } from '../../components/Modal.tsx';
import { DEFAULT_PIXELS_PER_CM } from '../../engines/graphs/compute.ts';

interface ScaleCalibrationModalProps {
  open: boolean;
  pixelsPerCm: number;
  onSave: (nextPxPerCm: number) => void;
  onClose: () => void;
}

export function ScaleCalibrationModal({
  open,
  pixelsPerCm,
  onSave,
  onClose,
}: ScaleCalibrationModalProps) {
  const [draft, setDraft] = useState(pixelsPerCm);

  useEffect(() => {
    if (open) {
      setDraft(pixelsPerCm);
    }
  }, [open, pixelsPerCm]);

  const barWidthPx = Math.round(draft * 10);

  return (
    <Modal
      open={open}
      title="Calibrate screen centimetres"
      onClose={onClose}
      maxWidthClass="max-w-xl"
      footer={
        <>
          <button
            type="button"
            onClick={() => setDraft(DEFAULT_PIXELS_PER_CM)}
            className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] text-xs font-semibold border control-surface cursor-pointer mr-auto"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Reset (96 dpi)</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 min-h-[40px] text-sm font-semibold border control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="px-4 min-h-[40px] text-sm font-semibold control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            Save calibration
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed" style={{ color: 'var(--color-muted-text)' }}>
          Screen centimetres are approximate because displays vary in pixel density. Hold a real
          ruler against your screen and adjust the slider until the line below measures{' '}
          <strong style={{ color: 'var(--color-text)' }}>exactly 10 cm</strong>.
        </p>

        <div
          className="border p-4 panel-surface overflow-x-auto"
          style={{
            backgroundColor: 'var(--color-graph-background)',
            borderColor: 'var(--color-strong-border)',
          }}
        >
          <div className="flex items-center gap-2 text-xs font-bold mb-2">
            <Ruler size={14} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <span>10 cm reference bar</span>
          </div>
          <div
            style={{
              width: `${barWidthPx}px`,
              maxWidth: 'none',
            }}
          >
            <div
              className="h-3 border-l-2 border-r-2 border-b-2 relative"
              style={{
                borderColor: 'var(--color-primary)',
              }}
            >
              {Array.from({ length: 9 }, (_, i) => (
                <span
                  key={i}
                  className="absolute bottom-0 w-px"
                  style={{
                    left: `${(i + 1) * 10}%`,
                    height: i === 4 ? '10px' : '6px',
                    backgroundColor: 'var(--color-primary)',
                  }}
                />
              ))}
            </div>
            <div className="flex justify-between text-[11px] font-semibold mt-1 tabular-nums">
              <span>0</span>
              <span>5 cm</span>
              <span>10 cm</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Decrease pixels per centimetre"
            onClick={() => setDraft((v) => Math.max(20, +(v - 0.5).toFixed(2)))}
            className="w-10 h-10 flex items-center justify-center border control-surface cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <Minus size={15} aria-hidden="true" />
          </button>
          <input
            type="range"
            min={20}
            max={90}
            step={0.1}
            value={draft}
            aria-label="Pixels per centimetre"
            onChange={(e) => setDraft(Number(e.target.value))}
            className="flex-1 cursor-pointer"
          />
          <button
            type="button"
            aria-label="Increase pixels per centimetre"
            onClick={() => setDraft((v) => Math.min(90, +(v + 0.5).toFixed(2)))}
            className="w-10 h-10 flex items-center justify-center border control-surface cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <Plus size={15} aria-hidden="true" />
          </button>
        </div>

        <p className="text-xs tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
          Current setting: <strong>{draft.toFixed(1)} px/cm</strong> (10 cm = {barWidthPx} px)
        </p>
      </div>
    </Modal>
  );
}
