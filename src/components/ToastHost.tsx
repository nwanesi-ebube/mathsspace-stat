import { RotateCcw, X } from 'lucide-react';
import { useSettings } from '../settings/SettingsContext.tsx';

export function ToastHost() {
  const { toasts, dismissToast } = useSettings();

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      role="region"
      aria-live="polite"
      aria-label="Notifications"
      className="fixed bottom-12 right-4 left-4 sm:left-auto flex flex-col gap-2 pointer-events-none"
      style={{ zIndex: 'var(--z-toast)' }}
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex items-center justify-between gap-3 border px-4 py-2.5 panel-surface sm:min-w-[280px] sm:max-w-md"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        >
          <span className="text-sm font-medium">{toast.message}</span>
          <div className="flex items-center gap-1 shrink-0">
            {toast.onUndo ? (
              <button
                type="button"
                onClick={() => {
                  const undo = toast.onUndo;
                  dismissToast(toast.id);
                  undo?.();
                }}
                className="inline-flex items-center gap-1.5 px-3 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer whitespace-nowrap"
                style={{
                  color: 'var(--color-primary)',
                }}
              >
                <RotateCcw size={15} aria-hidden="true" />
                {toast.undoLabel ?? 'Undo'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] control-surface app-transition cursor-pointer"
              style={{ color: 'var(--color-muted-text)' }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
