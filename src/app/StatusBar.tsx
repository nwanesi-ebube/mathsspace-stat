import {
  AlertTriangle,
  Check,
  PanelLeft,
  PanelRight,
  PanelTop,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { usePwa } from '../pwa/PwaContext.tsx';
import { useSettings } from '../settings/SettingsContext.tsx';
import { THEME_LABELS } from '../settings/themes.ts';
import { getRouteMeta } from './navigation.ts';
import { useProjects } from './ProjectContext.tsx';

function formatShortTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function StatusBar() {
  const {
    settings,
    resolvedTheme,
    toggleMenuBar,
    cycleSidebarMode,
    togglePropertiesPanel,
  } = useSettings();

  const {
    activeProject,
    saveStatus,
    saveError,
    lastSavedAt,
    isOnline,
    retrySave,
  } = useProjects();
  const { needRefresh, applyUpdate } = usePwa();

  const currentRoute = getRouteMeta(settings.activeRoute);
  const sidebarLabel =
    settings.panels.sidebarMode === 'full'
      ? 'Full'
      : settings.panels.sidebarMode === 'icons'
        ? 'Icons'
        : 'Hidden';

  return (
    <footer
      aria-label="Workspace status bar"
      className="flex items-center justify-between gap-2 border-t px-2 sm:px-3 min-h-[44px] sm:min-h-[36px] shrink-0 text-xs"
      style={{
        zIndex: 'var(--z-header)',
        backgroundColor: 'var(--color-toolbar)',
        borderColor: 'var(--color-border)',
        color: 'var(--color-muted-text)',
      }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span
          className="inline-flex items-center gap-1 shrink-0 font-semibold"
          style={{ color: isOnline ? 'var(--color-text)' : 'var(--color-accent)' }}
        >
          {isOnline ? (
            <Wifi size={14} aria-hidden="true" />
          ) : (
            <WifiOff size={14} aria-hidden="true" />
          )}
          <span>{isOnline ? 'Online' : 'Offline'}</span>
        </span>

        {activeProject ? (
          <>
            <span aria-hidden="true">·</span>
            {saveStatus === 'saving' || saveStatus === 'dirty' ? (
              <span className="truncate font-medium" style={{ color: 'var(--color-text)' }}>
                Saving…
              </span>
            ) : saveStatus === 'error' ? (
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <AlertTriangle
                  size={14}
                  aria-hidden="true"
                  className="shrink-0"
                  style={{ color: 'var(--color-accent)' }}
                />
                <span
                  className="font-semibold truncate max-w-[160px] sm:max-w-[260px]"
                  style={{ color: 'var(--color-accent)' }}
                  title={saveError ?? 'Save failed'}
                >
                  Save failed{saveError ? `: ${saveError}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => void retrySave()}
                  className="inline-flex items-center gap-1 px-2 min-h-[28px] font-bold border control-surface cursor-pointer shrink-0"
                  style={{
                    borderColor: 'var(--color-accent)',
                    color: 'var(--color-accent)',
                  }}
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 truncate tabular-nums">
                <Check size={13} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                <span>
                  Saved locally
                  {lastSavedAt ? ` (${formatShortTime(lastSavedAt)})` : ''}
                </span>
              </span>
            )}
          </>
        ) : (
          <>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span className="hidden sm:inline truncate">{currentRoute.label}</span>
          </>
        )}

        <span aria-hidden="true" className="hidden xl:inline">
          ·
        </span>
        <span className="hidden xl:inline whitespace-nowrap">{THEME_LABELS[resolvedTheme]}</span>

        {needRefresh && !settings.panels.menuBarVisible ? (
          <button
            type="button"
            onClick={() => void applyUpdate()}
            className="inline-flex items-center gap-1 px-2 min-h-[26px] text-xs font-semibold control-surface cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            <RefreshCw size={12} aria-hidden="true" />
            <span>New version available</span>
          </button>
        ) : null}
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={toggleMenuBar}
          aria-pressed={settings.panels.menuBarVisible}
          aria-label={settings.panels.menuBarVisible ? 'Hide menu bar' : 'Show menu bar'}
          title={
            settings.panels.menuBarVisible
              ? 'Hide menu bar (Ctrl+Shift+M)'
              : 'Show menu bar (Ctrl+Shift+M)'
          }
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[30px] min-w-[44px] sm:min-w-0 sm:px-2 control-surface app-transition cursor-pointer whitespace-nowrap"
          style={{
            color: settings.panels.menuBarVisible
              ? 'var(--color-text)'
              : 'var(--color-primary)',
            fontWeight: settings.panels.menuBarVisible ? 500 : 700,
          }}
        >
          <PanelTop size={15} aria-hidden="true" />
          <span className="hidden md:inline">
            {settings.panels.menuBarVisible ? 'Menu' : 'Show menu'}
          </span>
        </button>

        <button
          type="button"
          onClick={cycleSidebarMode}
          aria-label={`Cycle sidebar mode (currently ${sidebarLabel})`}
          title={`Cycle sidebar mode: ${sidebarLabel} (Ctrl+Alt+S)`}
          className="hidden md:inline-flex items-center justify-center gap-1.5 min-h-[30px] px-2 control-surface app-transition cursor-pointer whitespace-nowrap"
          style={{
            color:
              settings.panels.sidebarMode === 'hidden'
                ? 'var(--color-primary)'
                : 'var(--color-text)',
            fontWeight: settings.panels.sidebarMode === 'hidden' ? 700 : 500,
          }}
        >
          <PanelLeft size={15} aria-hidden="true" />
          <span>Sidebar: {sidebarLabel}</span>
        </button>

        <button
          type="button"
          onClick={togglePropertiesPanel}
          aria-pressed={settings.panels.propertiesPanelOpen}
          aria-label={
            settings.panels.propertiesPanelOpen
              ? 'Hide properties panel'
              : 'Show properties panel'
          }
          title={
            settings.panels.propertiesPanelOpen
              ? 'Hide properties panel (Ctrl+Alt+P)'
              : 'Show properties panel (Ctrl+Alt+P)'
          }
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[30px] min-w-[44px] sm:min-w-0 sm:px-2 control-surface app-transition cursor-pointer whitespace-nowrap"
          style={{
            color: settings.panels.propertiesPanelOpen
              ? 'var(--color-primary)'
              : 'var(--color-text)',
          }}
        >
          <PanelRight size={15} aria-hidden="true" />
          <span className="hidden md:inline">Properties</span>
        </button>
      </div>
    </footer>
  );
}
