import { useSettings } from '../settings/SettingsContext.tsx';
import { THEME_LABELS } from '../settings/themes.ts';
import { Logo } from './Logo.tsx';
import { Modal } from './Modal.tsx';

export function AboutDialog() {
  const { settings, resolvedTheme, aboutDialogOpen, closeAboutDialog } = useSettings();

  return (
    <Modal
      open={aboutDialogOpen}
      title={`About ${settings.appName}`}
      onClose={closeAboutDialog}
      maxWidthClass="max-w-md"
      footer={
        <button
          type="button"
          onClick={closeAboutDialog}
          className="inline-flex items-center justify-center px-5 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer"
          style={{
            backgroundColor: 'var(--color-primary)',
            color: 'var(--color-primary-text)',
          }}
        >
          Close
        </button>
      }
    >
      <div className="flex items-start gap-4">
        <Logo size={48} className="shrink-0" />
        <div>
          <p className="text-base font-bold">{settings.appName}</p>
          <p className="mt-1" style={{ color: 'var(--color-muted-text)' }}>
            An offline-first mathematics workspace for teachers and students.
          </p>
        </div>
      </div>

      <dl
        className="mt-5 divide-y border-t border-b text-sm"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt style={{ color: 'var(--color-muted-text)' }}>Current stage</dt>
          <dd className="font-semibold tabular-nums">Days 1–18 of 18 (Complete)</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt style={{ color: 'var(--color-muted-text)' }}>Active theme</dt>
          <dd className="font-semibold">{THEME_LABELS[resolvedTheme]}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt style={{ color: 'var(--color-muted-text)' }}>Typography</dt>
          <dd className="font-semibold">Atkinson Hyperlegible (bundled)</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt style={{ color: 'var(--color-muted-text)' }}>Storage</dt>
          <dd className="font-semibold">Local device only</dd>
        </div>
        <div className="flex items-center justify-between gap-4 py-2.5">
          <dt style={{ color: 'var(--color-muted-text)' }}>Network requests</dt>
          <dd className="font-semibold">None required</dd>
        </div>
      </dl>
    </Modal>
  );
}
