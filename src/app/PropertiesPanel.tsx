import { X } from 'lucide-react';
import React, { useEffect, useRef } from 'react';
import {
  PROPERTIES_PANEL_MAX_WIDTH,
  PROPERTIES_PANEL_MIN_WIDTH,
} from '../settings/defaults.ts';
import { useSettings } from '../settings/SettingsContext.tsx';
import { THEME_LABELS } from '../settings/themes.ts';
import type { DensityMode, SidebarMode, ThemeMode } from '../types/index.ts';
import { getRouteMeta } from './navigation.ts';

export function PropertiesPanel() {
  const {
    settings,
    resolvedTheme,
    palette,
    setPropertiesPanelOpen,
    setPropertiesPanelWidth,
    setThemeMode,
    setDensity,
    setSidebarMode,
    setActiveRoute,
  } = useSettings();

  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(settings.panels.propertiesPanelWidth);
  const currentRoute = getRouteMeta(settings.activeRoute);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      if (!draggingRef.current) return;
      const delta = startXRef.current - event.clientX;
      setPropertiesPanelWidth(startWidthRef.current + delta);
    };

    const handlePointerUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [setPropertiesPanelWidth]);

  if (!settings.panels.propertiesPanelOpen) {
    return null;
  }

  const handleResizeStart = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    draggingRef.current = true;
    startXRef.current = event.clientX;
    startWidthRef.current = settings.panels.propertiesPanelWidth;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  const handleSeparatorKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 32 : 16;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setPropertiesPanelWidth(settings.panels.propertiesPanelWidth + step);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setPropertiesPanelWidth(settings.panels.propertiesPanelWidth - step);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setPropertiesPanelWidth(PROPERTIES_PANEL_MIN_WIDTH);
    } else if (event.key === 'End') {
      event.preventDefault();
      setPropertiesPanelWidth(PROPERTIES_PANEL_MAX_WIDTH);
    }
  };

  const panelContent = (
    <div className="flex flex-col h-full min-h-0">
      <div
        className="flex items-center justify-between gap-2 border-b px-4 min-h-[44px] shrink-0"
        style={{
          backgroundColor: 'var(--color-toolbar)',
          borderColor: 'var(--color-border)',
        }}
      >
        <h2 className="text-sm font-bold truncate">Properties</h2>
        <button
          type="button"
          onClick={() => setPropertiesPanelOpen(false)}
          aria-label="Close properties panel"
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 control-surface app-transition cursor-pointer"
          style={{ color: 'var(--color-muted-text)' }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-5 text-sm">
        <section>
          <h3 className="text-xs font-semibold mb-2" style={{ color: 'var(--color-muted-text)' }}>
            Active view
          </h3>
          <p className="font-bold">{currentRoute.label}</p>
          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--color-muted-text)' }}>
            {currentRoute.description}
          </p>
        </section>

        <div className="border-t" style={{ borderColor: 'var(--color-border)' }} />

        <section className="flex flex-col gap-3">
          <h3 className="text-xs font-semibold" style={{ color: 'var(--color-muted-text)' }}>
            Quick display
          </h3>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Theme</span>
            <select
              value={settings.themeMode}
              onChange={(event) => setThemeMode(event.target.value as ThemeMode)}
              className="w-full min-h-[44px] px-2.5 text-sm border control-surface cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              <option value="exercise-book">Exercise Book (Light)</option>
              <option value="chalkboard">Chalkboard (Dark)</option>
              <option value="system">System</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Density</span>
            <select
              value={settings.density}
              onChange={(event) => setDensity(event.target.value as DensityMode)}
              className="w-full min-h-[44px] px-2.5 text-sm border control-surface cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              <option value="compact">Compact</option>
              <option value="comfortable">Comfortable</option>
              <option value="spacious">Spacious</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Sidebar</span>
            <select
              value={settings.panels.sidebarMode}
              onChange={(event) => setSidebarMode(event.target.value as SidebarMode)}
              className="w-full min-h-[44px] px-2.5 text-sm border control-surface cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              <option value="full">Full labels</option>
              <option value="icons">Icons only</option>
              <option value="hidden">Hidden</option>
            </select>
          </label>
        </section>

        <div className="border-t" style={{ borderColor: 'var(--color-border)' }} />

        <section>
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-xs font-semibold" style={{ color: 'var(--color-muted-text)' }}>
              Active palette
            </h3>
            <span className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
              {THEME_LABELS[resolvedTheme]}
            </span>
          </div>
          <dl className="divide-y text-xs" style={{ borderColor: 'var(--color-border)' }}>
            {(
              [
                ['Primary', palette.primary],
                ['Accent', palette.accent],
                ['Highlight', palette.highlight],
                ['Grid', palette.grid],
                ['Page', palette.page],
              ] as const
            ).map(([label, hex]) => (
              <div key={label} className="flex items-center justify-between py-2">
                <dt style={{ color: 'var(--color-muted-text)' }}>{label}</dt>
                <dd className="flex items-center gap-2 font-semibold tabular-nums">
                  <span
                    className="inline-block w-3.5 h-3.5 border"
                    style={{
                      backgroundColor: hex,
                      borderColor: 'var(--color-strong-border)',
                      borderRadius: '2px',
                    }}
                    aria-hidden="true"
                  />
                  <span>{hex}</span>
                </dd>
              </div>
            ))}
          </dl>

          <button
            type="button"
            onClick={() => setActiveRoute('settings')}
            className="mt-3 w-full inline-flex items-center justify-center px-3 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            Customise colours
          </button>
        </section>

        <div className="border-t" style={{ borderColor: 'var(--color-border)' }} />

        <section>
          <h3 className="text-xs font-semibold mb-2" style={{ color: 'var(--color-muted-text)' }}>
            Keyboard shortcuts
          </h3>
          <dl className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt style={{ color: 'var(--color-muted-text)' }}>Menu bar</dt>
              <dd className="font-semibold tabular-nums">Ctrl+Shift+M</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt style={{ color: 'var(--color-muted-text)' }}>Cycle sidebar</dt>
              <dd className="font-semibold tabular-nums">Ctrl+Alt+S</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt style={{ color: 'var(--color-muted-text)' }}>Properties</dt>
              <dd className="font-semibold tabular-nums">Ctrl+Alt+P</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop docked and resizable panel */}
      <div className="hidden lg:flex shrink-0 min-h-0 relative" style={{ zIndex: 'var(--z-panel)' }}>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize properties panel"
          aria-valuemin={PROPERTIES_PANEL_MIN_WIDTH}
          aria-valuemax={PROPERTIES_PANEL_MAX_WIDTH}
          aria-valuenow={settings.panels.propertiesPanelWidth}
          tabIndex={0}
          onPointerDown={handleResizeStart}
          onKeyDown={handleSeparatorKeyDown}
          title="Drag or use arrow keys to resize properties panel"
          className="w-2 -ml-1 cursor-col-resize shrink-0 relative group flex items-center justify-center"
        >
          <span
            className="block w-px h-full group-hover:w-[2px] app-transition"
            style={{ backgroundColor: 'var(--color-border)' }}
          />
        </div>
        <aside
          aria-label="Properties panel"
          className="shrink-0 min-h-0 border-l flex flex-col"
          style={{
            width: `${settings.panels.propertiesPanelWidth}px`,
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
            color: 'var(--color-text)',
          }}
        >
          {panelContent}
        </aside>
      </div>

      {/* Tablet / Phone slide-over drawer */}
      <div
        className="lg:hidden fixed inset-0 flex justify-end"
        style={{ zIndex: 'var(--z-drawer)' }}
      >
        <div
          className="fixed inset-0"
          style={{ backgroundColor: 'rgba(10, 16, 22, 0.52)' }}
          onClick={() => setPropertiesPanelOpen(false)}
          aria-hidden="true"
        />
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Properties panel"
          className="relative flex flex-col w-[300px] max-w-[90vw] h-full border-l"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        >
          {panelContent}
        </aside>
      </div>
    </>
  );
}
