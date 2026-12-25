import { useEffect, useId, useState } from 'react';
import { useSettings } from '../settings/SettingsContext.tsx';
import { Modal } from './Modal.tsx';

export function ConfirmDialog() {
  const { confirmDialog, closeConfirmDialog } = useSettings();
  const [matchInput, setMatchInput] = useState('');
  const matchInputId = useId();

  useEffect(() => {
    setMatchInput('');
  }, [confirmDialog]);

  if (!confirmDialog) {
    return null;
  }

  const requiredText = confirmDialog.requireMatchText?.trim() ?? '';
  const requiresMatch = requiredText.length > 0;
  const isMatchValid = !requiresMatch || matchInput.trim() === requiredText;

  const handleConfirm = () => {
    if (!isMatchValid) return;
    const action = confirmDialog.onConfirm;
    closeConfirmDialog();
    action();
  };

  return (
    <Modal
      open
      title={confirmDialog.title}
      onClose={closeConfirmDialog}
      maxWidthClass="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={closeConfirmDialog}
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            {confirmDialog.cancelLabel ?? 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!isMatchValid}
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold border border-transparent control-surface app-transition cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
            style={{
              backgroundColor: confirmDialog.destructive
                ? 'var(--color-accent)'
                : 'var(--color-primary)',
              color: confirmDialog.destructive
                ? 'var(--color-accent-text)'
                : 'var(--color-primary-text)',
            }}
          >
            {confirmDialog.confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ color: 'var(--color-text)' }}>{confirmDialog.message}</p>

      {requiresMatch ? (
        <div className="mt-4 flex flex-col gap-1.5">
          <label htmlFor={matchInputId} className="text-xs font-bold">
            {confirmDialog.requireMatchLabel ?? `Type "${requiredText}" to confirm`}
          </label>
          <input
            id={matchInputId}
            type="text"
            value={matchInput}
            onChange={(event) => setMatchInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && isMatchValid) {
                event.preventDefault();
                handleConfirm();
              }
            }}
            placeholder={requiredText}
            className="w-full min-h-[44px] px-3 text-sm border control-surface"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          />
        </div>
      ) : null}
    </Modal>
  );
}
