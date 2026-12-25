import { RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  SHORTCUT_DEFINITIONS,
  findShortcutConflict,
  getShortcutCombo,
  getShortcutReasonIfInvalid,
  parseComboFromKeyFields,
  type ShortcutActionId,
  type ShortcutCategory,
} from '../../engines/layout/index.ts';
import { useSettings } from '../../settings/SettingsContext.tsx';
import { Modal } from '../Modal.tsx';

const CATEGORIES: readonly ShortcutCategory[] = [
  'Project',
  'Navigation',
  'Split Screen',
  'Toolbar & Panels',
];

export function ShortcutsDialog() {
  const {
    settings,
    shortcutsDialogOpen,
    closeShortcutsDialog,
    setKeyboardShortcut,
    resetKeyboardShortcut,
    resetAllKeyboardShortcuts,
    pushToast,
  } = useSettings();

  const [capturingActionId, setCapturingActionId] = useState<ShortcutActionId | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!shortcutsDialogOpen) {
      setCapturingActionId(null);
      setFeedback(null);
      return;
    }
    if (!capturingActionId) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === 'Escape') {
        setCapturingActionId(null);
        setFeedback(null);
        return;
      }

      const combo = parseComboFromKeyFields(event);
      if (!combo) {
        setFeedback('Include Ctrl, Alt, or a function key (for example Alt+Shift+R).');
        return;
      }

      const invalidReason = getShortcutReasonIfInvalid(combo);
      if (invalidReason) {
        setFeedback(invalidReason);
        return;
      }

      const conflict = findShortcutConflict(settings.keyboardShortcuts, capturingActionId, combo);
      if (conflict) {
        setFeedback(`${combo} is already used by "${conflict.label}". Choose a different combination.`);
        return;
      }

      const ok = setKeyboardShortcut(capturingActionId, combo);
      if (ok) {
        setCapturingActionId(null);
        setFeedback(null);
      } else {
        setFeedback('That shortcut could not be saved.');
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [capturingActionId, setKeyboardShortcut, settings.keyboardShortcuts, shortcutsDialogOpen]);

  return (
    <Modal
      open={shortcutsDialogOpen}
      title="Keyboard shortcuts"
      onClose={closeShortcutsDialog}
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <button
            type="button"
            onClick={() => {
              resetAllKeyboardShortcuts();
              setFeedback(null);
              pushToast('All keyboard shortcuts restored to defaults.');
            }}
            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-semibold border control-surface cursor-pointer"
            style={{ borderColor: 'var(--color-strong-border)', color: 'var(--color-text)' }}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>Reset all defaults</span>
          </button>
          <button
            type="button"
            onClick={closeShortcutsDialog}
            className="inline-flex items-center justify-center px-5 min-h-[40px] text-sm font-semibold control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            Done
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
          Click any shortcut button and press your new key combination. Browser-reserved
          combinations (such as Ctrl+T, Ctrl+W, Ctrl+N, Ctrl+R, or F5) are automatically blocked.
          Press Esc to cancel recording.
        </p>

        {feedback ? (
          <div
            role="alert"
            className="px-3 py-2 text-xs font-semibold border rounded"
            style={{
              borderColor: 'var(--color-accent)',
              color: 'var(--color-accent)',
              backgroundColor: 'var(--color-hover-surface)',
            }}
          >
            {feedback}
          </div>
        ) : null}

        <div className="flex flex-col gap-4 max-h-[55dvh] overflow-y-auto pr-1">
          {CATEGORIES.map((category) => {
            const defs = SHORTCUT_DEFINITIONS.filter((d) => d.category === category);
            return (
              <section key={category}>
                <h3
                  className="text-xs font-bold uppercase tracking-wide mb-1.5"
                  style={{ color: 'var(--color-muted-text)' }}
                >
                  {category}
                </h3>
                <ul
                  className="divide-y border rounded"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  {defs.map((def) => {
                    const currentCombo = getShortcutCombo(settings.keyboardShortcuts, def.actionId);
                    const isCapturing = capturingActionId === def.actionId;
                    const isDefault = currentCombo === def.defaultCombo;
                    return (
                      <li
                        key={def.actionId}
                        className="flex items-center justify-between gap-3 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold">{def.label}</div>
                          <div
                            className="text-[11px]"
                            style={{ color: 'var(--color-muted-text)' }}
                          >
                            {def.description}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setFeedback(null);
                              setCapturingActionId(isCapturing ? null : def.actionId);
                            }}
                            className="px-2.5 min-h-[32px] min-w-[96px] text-xs font-semibold border rounded control-surface cursor-pointer tabular-nums"
                            style={{
                              backgroundColor: isCapturing
                                ? 'var(--color-primary)'
                                : 'var(--color-background)',
                              color: isCapturing
                                ? 'var(--color-primary-text)'
                                : 'var(--color-text)',
                              borderColor: isCapturing
                                ? 'var(--color-primary)'
                                : 'var(--color-strong-border)',
                            }}
                          >
                            {isCapturing ? 'Press keys…' : currentCombo || 'Unassigned'}
                          </button>
                          {!isDefault ? (
                            <button
                              type="button"
                              onClick={() => {
                                resetKeyboardShortcut(def.actionId);
                                setFeedback(null);
                              }}
                              title={`Reset to ${def.defaultCombo}`}
                              aria-label={`Reset shortcut for ${def.label}`}
                              className="inline-flex items-center justify-center w-8 h-8 control-surface cursor-pointer"
                              style={{ color: 'var(--color-muted-text)' }}
                            >
                              <RotateCcw size={13} aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
