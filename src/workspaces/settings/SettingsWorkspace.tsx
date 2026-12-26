import { RotateCcw, Settings as SettingsIcon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { ColourPickerField } from '../../components/ColourPickerField.tsx';
import { useProjects } from '../../app/ProjectContext.tsx';
import { Logo } from '../../components/Logo.tsx';
import { OfflineSettingsSection } from '../../components/PwaControls.tsx';
import { evaluateColourContrast } from '../../settings/contrast.ts';
import { DEFAULT_APP_NAME } from '../../settings/defaults.ts';
import { useSettings } from '../../settings/SettingsContext.tsx';
import { BASE_PALETTES, COLOUR_ROLE_LIST, THEME_LABELS } from '../../settings/themes.ts';
import { formatBytes } from '../../storage/index.ts';
import type {
  DensityMode,
  InterfaceScale,
  SidebarMode,
  TextSizeMode,
  ThemeMode,
  ToolbarIconSize,
} from '../../types/index.ts';

type SettingsTab = 'general' | 'appearance' | 'colours' | 'layout' | 'offline' | 'about';

const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'colours', label: 'Colours' },
  { id: 'layout', label: 'Layout & Type' },
  { id: 'offline', label: 'Offline' },
  { id: 'about', label: 'About' },
];

export function SettingsWorkspace() {
  const {
    settings,
    resolvedTheme,
    palette,
    setAppName,
    setThemeMode,
    setCustomColour,
    resetCustomColour,
    resetAllColours,
    setDensity,
    setInterfaceScale,
    setTextSize,
    setToolbarIconSize,
    setLowLatencyCanvas,
    setMenuBarVisible,
    setSidebarMode,
    setPropertiesPanelOpen,
    resetPanelLayout,
    resetAllSettings,
    requestConfirmation,
  } = useSettings();
  const { storageUsage, requestPersistentStorage } = useProjects();

  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [nameDraft, setNameDraft] = useState(settings.appName);
  const [nameError, setNameError] = useState<string | null>(null);
  const appNameInputId = useId();

  useEffect(() => {
    setNameDraft(settings.appName);
  }, [settings.appName]);

  const activeOverrides = settings.customColours[resolvedTheme];
  const hasAnyColourOverride = Object.keys(activeOverrides).length > 0;
  const basePalette = BASE_PALETTES[resolvedTheme];

  const handleNameChange = (value: string) => {
    setNameDraft(value);
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      setNameError('App name cannot be blank.');
      return;
    }
    setNameError(null);
    setAppName(trimmed);
  };

  const handleNameBlur = () => {
    if (nameDraft.trim().length === 0) {
      setNameDraft(settings.appName);
      setNameError(null);
    }
  };

  const confirmResetColours = () => {
    requestConfirmation({
      title: 'Reset theme colours?',
      message: `All custom colour overrides for ${THEME_LABELS[resolvedTheme]} will revert to the theme defaults. You can undo this afterwards.`,
      confirmLabel: 'Reset colours',
      destructive: true,
      onConfirm: resetAllColours,
    });
  };

  const confirmResetLayout = () => {
    requestConfirmation({
      title: 'Reset panel layout?',
      message:
        'This restores the menu bar, full sidebar, and default properties panel width. You can undo this afterwards.',
      confirmLabel: 'Reset layout',
      destructive: false,
      onConfirm: resetPanelLayout,
    });
  };

  const confirmResetAll = () => {
    requestConfirmation({
      title: 'Reset all settings?',
      message:
        'This resets the app name, theme, colours, density, text size, interface scale, icon size, and panel layout. You can undo this afterwards.',
      confirmLabel: 'Reset all settings',
      destructive: true,
      onConfirm: resetAllSettings,
    });
  };

  return (
    <div
      className="w-full max-w-[960px] mx-auto flex flex-col gap-6"
      style={{ padding: 'var(--density-panel-pad)' }}
    >
      <header className="pb-4 border-b" style={{ borderColor: 'var(--color-border)' }}>
        <h1 className="text-xl font-bold tracking-tight flex items-center gap-2.5">
          <SettingsIcon size={22} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
          <span>Settings</span>
        </h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--color-muted-text)' }}>
          Customise {settings.appName}. Every change saves automatically on this device.
        </p>
      </header>

      {/* Horizontal accessible tabs */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex flex-wrap gap-1 border-b pb-1"
        style={{ borderColor: 'var(--color-border)' }}
      >
        {SETTINGS_TABS.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className="px-3.5 min-h-[44px] text-sm font-semibold control-surface app-transition whitespace-nowrap cursor-pointer border"
              style={{
                backgroundColor: selected ? 'var(--color-primary)' : 'transparent',
                color: selected ? 'var(--color-primary-text)' : 'var(--color-text)',
                borderColor: selected ? 'var(--color-primary)' : 'transparent',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* GENERAL */}
      {activeTab === 'general' ? (
        <section
          aria-label="General settings"
          className="border p-5 panel-surface flex flex-col gap-5"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <div className="flex flex-col gap-2 max-w-md">
            <label htmlFor={appNameInputId} className="text-sm font-bold">
              App name
            </label>
            <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
              Updates the menu bar, sidebar drawer, Home screen, About dialogue, status bar, and
              browser tab title immediately.
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <input
                id={appNameInputId}
                type="text"
                maxLength={60}
                value={nameDraft}
                onChange={(event) => handleNameChange(event.target.value)}
                onBlur={handleNameBlur}
                aria-invalid={Boolean(nameError)}
                className="flex-1 min-w-[200px] min-h-[44px] px-3 text-sm border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: nameError ? 'var(--color-accent)' : 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              />
              <button
                type="button"
                onClick={() => setAppName(DEFAULT_APP_NAME)}
                disabled={settings.appName === DEFAULT_APP_NAME}
                className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] text-xs font-semibold border control-surface app-transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Default</span>
              </button>
            </div>
            {nameError ? (
              <p className="text-xs font-semibold" style={{ color: 'var(--color-accent)' }}>
                {nameError}
              </p>
            ) : null}
          </div>

          <div
            className="pt-4 border-t flex flex-wrap items-center justify-between gap-3"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <div>
              <p className="text-sm font-bold">Reset everything</p>
              <p className="text-xs mt-0.5" style={{ color: 'var(--color-muted-text)' }}>
                Restore app name, theme, colours, typography, and panel layout to defaults.
              </p>
            </div>
            <button
              type="button"
              onClick={confirmResetAll}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-sm font-semibold control-surface app-transition cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--color-accent)',
                color: 'var(--color-accent-text)',
              }}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>Reset all settings</span>
            </button>
          </div>
        </section>
      ) : null}

      {/* APPEARANCE */}
      {activeTab === 'appearance' ? (
        <section
          aria-label="Appearance settings"
          className="border p-5 panel-surface flex flex-col gap-6"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <div>
            <h2 className="text-sm font-bold mb-1">Theme</h2>
            <p className="text-xs mb-3" style={{ color: 'var(--color-muted-text)' }}>
              Currently active: <strong>{THEME_LABELS[resolvedTheme]}</strong>
              {settings.themeMode === 'system' ? ' (following your operating system)' : ''}.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    mode: 'exercise-book',
                    title: 'Exercise Book',
                    desc: 'Crisp light paper with calm blue ink and teal-green drafting grid.',
                    bg: '#F7F9FB',
                    surface: '#FFFFFF',
                    fg: '#1B2430',
                    primary: '#1F4E8C',
                    primaryFg: '#FFFFFF',
                  },
                  {
                    mode: 'chalkboard',
                    title: 'Chalkboard',
                    desc: 'Low-glare green slate with pale text and dark ink on primary buttons.',
                    bg: '#18231F',
                    surface: '#22312B',
                    fg: '#ECF1EA',
                    primary: '#8FC1FF',
                    primaryFg: '#111B24',
                  },
                  {
                    mode: 'system',
                    title: 'System',
                    desc: 'Switches automatically between Exercise Book and Chalkboard.',
                    bg: palette.background,
                    surface: palette.surface,
                    fg: palette.text,
                    primary: palette.primary,
                    primaryFg: palette.primaryText,
                  },
                ] as {
                  mode: ThemeMode;
                  title: string;
                  desc: string;
                  bg: string;
                  surface: string;
                  fg: string;
                  primary: string;
                  primaryFg: string;
                }[]
              ).map((option) => {
                const selected = settings.themeMode === option.mode;
                return (
                  <button
                    key={option.mode}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setThemeMode(option.mode)}
                    className="flex flex-col items-start text-left p-4 min-h-[120px] border control-surface app-transition cursor-pointer"
                    style={{
                      backgroundColor: option.surface,
                      color: option.fg,
                      borderColor: selected ? 'var(--color-primary)' : 'var(--color-border)',
                      boxShadow: selected ? '0 0 0 1px var(--color-primary)' : 'none',
                    }}
                  >
                    <span className="text-sm font-bold">{option.title}</span>
                    <span className="text-xs mt-1.5 leading-relaxed opacity-85">{option.desc}</span>
                    <span
                      className="mt-auto pt-3 inline-flex items-center px-2.5 py-1 text-xs font-bold"
                      style={{
                        backgroundColor: option.primary,
                        color: option.primaryFg,
                        borderRadius: 'var(--radius-control)',
                      }}
                    >
                      {selected ? 'Selected' : 'Preview button'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live token specimen */}
          <div className="pt-4 border-t" style={{ borderColor: 'var(--color-border)' }}>
            <h2 className="text-sm font-bold mb-3">Contrast preview</h2>
            <div
              className="border p-4 panel-surface exercise-grid-surface flex flex-wrap items-center gap-3"
              style={{ borderColor: 'var(--color-strong-border)' }}
            >
              <span
                className="inline-flex items-center px-4 min-h-[40px] text-sm font-bold control-surface"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-text)',
                }}
              >
                Primary action
              </span>
              <span
                className="inline-flex items-center px-4 min-h-[40px] text-sm font-bold control-surface"
                style={{
                  backgroundColor: 'var(--color-accent)',
                  color: 'var(--color-accent-text)',
                }}
              >
                Accent marker
              </span>
              <span
                className="inline-flex items-center px-3 min-h-[40px] text-sm font-bold control-surface"
                style={{
                  backgroundColor: 'var(--color-highlight)',
                  color: 'var(--color-highlight-text)',
                }}
              >
                Highlight sample
              </span>
              <span
                className="inline-flex items-center px-3 min-h-[40px] text-sm border control-surface tabular-nums"
                style={{
                  backgroundColor: 'var(--color-page)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                y = 2x² − 3x + 1
              </span>
            </div>
          </div>
        </section>
      ) : null}

      {/* COLOURS */}
      {activeTab === 'colours' ? (
        <section
          aria-label="Custom colour pickers"
          className="border p-5 panel-surface flex flex-col gap-4"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b" style={{ borderColor: 'var(--color-border)' }}>
            <div>
              <h2 className="text-sm font-bold">
                Custom colours for {THEME_LABELS[resolvedTheme]}
              </h2>
              <p className="text-xs mt-1 max-w-prose" style={{ color: 'var(--color-muted-text)' }}>
                Each theme keeps its own overrides. Warnings appear when contrast falls below
                WCAG 2.2 AA readability targets (4.5:1 for text and controls, 1.3:1 for subtle
                drafting grids).
              </p>
            </div>
            <button
              type="button"
              onClick={confirmResetColours}
              disabled={!hasAnyColourOverride}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] text-xs font-semibold border control-surface app-transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Reset all colours</span>
            </button>
          </div>

          <div>
            {COLOUR_ROLE_LIST.map((meta) => {
              const currentHex = palette[meta.role];
              const defaultHex = basePalette[meta.role];
              const isCustomised = Boolean(activeOverrides[meta.role]);
              const contrast = evaluateColourContrast(meta.role, palette);
              return (
                <ColourPickerField
                  key={meta.role}
                  role={meta.role}
                  label={meta.label}
                  description={meta.description}
                  value={currentHex}
                  defaultValue={defaultHex}
                  isCustomised={isCustomised}
                  contrast={contrast}
                  onChange={setCustomColour}
                  onReset={resetCustomColour}
                />
              );
            })}
          </div>
        </section>
      ) : null}

      {/* LAYOUT & TYPE */}
      {activeTab === 'layout' ? (
        <section
          aria-label="Layout and typography settings"
          className="border p-5 panel-surface flex flex-col gap-6"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <SegmentedGroup<DensityMode>
            label="Density"
            description="Controls padding and row heights across panels and tables."
            value={settings.density}
            options={[
              { value: 'compact', label: 'Compact' },
              { value: 'comfortable', label: 'Comfortable' },
              { value: 'spacious', label: 'Spacious' },
            ]}
            onChange={setDensity}
          />

          <SegmentedGroup<InterfaceScale>
            label="Interface scale"
            description="Scales the entire workspace proportionally."
            value={settings.interfaceScale}
            options={[
              { value: 90, label: '90%' },
              { value: 100, label: '100%' },
              { value: 110, label: '110%' },
              { value: 120, label: '120%' },
            ]}
            onChange={setInterfaceScale}
          />

          <SegmentedGroup<TextSizeMode>
            label="Text size"
            description="Base reading size for Atkinson Hyperlegible."
            value={settings.textSize}
            options={[
              { value: 'small', label: 'Small' },
              { value: 'medium', label: 'Medium' },
              { value: 'large', label: 'Large' },
              { value: 'extra-large', label: 'Extra large' },
            ]}
            onChange={setTextSize}
          />

          <SegmentedGroup<ToolbarIconSize>
            label="Toolbar icon size"
            description="Adjusts icons in the menu bar and sidebar."
            value={settings.toolbarIconSize}
            options={[
              { value: 'small', label: 'Small' },
              { value: 'medium', label: 'Medium' },
              { value: 'large', label: 'Large' },
            ]}
            onChange={setToolbarIconSize}
          />

          <div
            className="pt-4 border-t flex flex-wrap items-center justify-between gap-3"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <div className="min-w-0 max-w-md">
              <h2 className="text-sm font-bold">Low-latency canvas (experimental)</h2>
              <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--color-muted-text)' }}>
                Uses desynchronised rendering on the live ink layer to reduce stylus delay on
                supported browsers. Turn off if you notice visual flicker.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.lowLatencyCanvas}
              onClick={() => setLowLatencyCanvas(!settings.lowLatencyCanvas)}
              className="px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: settings.lowLatencyCanvas
                  ? 'var(--color-primary)'
                  : 'var(--color-surface)',
                color: settings.lowLatencyCanvas
                  ? 'var(--color-primary-text)'
                  : 'var(--color-text)',
                borderColor: settings.lowLatencyCanvas
                  ? 'var(--color-primary)'
                  : 'var(--color-strong-border)',
              }}
            >
              {settings.lowLatencyCanvas ? 'On' : 'Off'}
            </button>
          </div>

          <div
            className="pt-4 border-t flex flex-col gap-4"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold">Panel visibility</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--color-muted-text)' }}>
                  Changes apply immediately and persist across reloads.
                </p>
              </div>
              <button
                type="button"
                onClick={confirmResetLayout}
                className="inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-semibold border control-surface app-transition cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Reset panel layout</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={settings.panels.menuBarVisible}
                onClick={() => setMenuBarVisible(!settings.panels.menuBarVisible)}
                className="px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer"
                style={{
                  backgroundColor: settings.panels.menuBarVisible
                    ? 'var(--color-primary)'
                    : 'var(--color-surface)',
                  color: settings.panels.menuBarVisible
                    ? 'var(--color-primary-text)'
                    : 'var(--color-text)',
                  borderColor: settings.panels.menuBarVisible
                    ? 'var(--color-primary)'
                    : 'var(--color-strong-border)',
                }}
              >
                Menu bar: {settings.panels.menuBarVisible ? 'Shown' : 'Hidden'}
              </button>

              <button
                type="button"
                aria-pressed={settings.panels.propertiesPanelOpen}
                onClick={() => setPropertiesPanelOpen(!settings.panels.propertiesPanelOpen)}
                className="px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition cursor-pointer"
                style={{
                  backgroundColor: settings.panels.propertiesPanelOpen
                    ? 'var(--color-primary)'
                    : 'var(--color-surface)',
                  color: settings.panels.propertiesPanelOpen
                    ? 'var(--color-primary-text)'
                    : 'var(--color-text)',
                  borderColor: settings.panels.propertiesPanelOpen
                    ? 'var(--color-primary)'
                    : 'var(--color-strong-border)',
                }}
              >
                Properties panel: {settings.panels.propertiesPanelOpen ? 'Shown' : 'Hidden'}
              </button>
            </div>

            <SegmentedGroup<SidebarMode>
              label="Sidebar display"
              description="Full labels, compact icon rail with tooltips, or hidden."
              value={settings.panels.sidebarMode}
              options={[
                { value: 'full', label: 'Full' },
                { value: 'icons', label: 'Icons only' },
                { value: 'hidden', label: 'Hidden' },
              ]}
              onChange={setSidebarMode}
            />
          </div>
        </section>
      ) : null}

      {/* ABOUT */}
      {activeTab === 'about' ? (
        <section
          aria-label="About"
          className="border p-5 panel-surface flex flex-col gap-5"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <div className="flex items-start gap-4">
            <Logo size={52} className="shrink-0" />
            <div>
              <h2 className="text-lg font-bold">{settings.appName}</h2>
              <p className="mt-1 text-sm max-w-prose" style={{ color: 'var(--color-muted-text)' }}>
                An offline-first mathematics workspace for teachers and students, bringing together
                Graph Studio, Data Studio, Writing Studio, and Reference Studio in one codebase for
                web, PWA, and Windows desktop.
              </p>
            </div>
          </div>

          <dl
            className="divide-y border-t border-b text-sm"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 py-3">
              <dt style={{ color: 'var(--color-muted-text)' }}>Build stage</dt>
              <dd className="font-semibold tabular-nums">Days 1–18 of 18 (Tested &amp; Polished)</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-3">
              <dt style={{ color: 'var(--color-muted-text)' }}>Active theme</dt>
              <dd className="font-semibold">{THEME_LABELS[resolvedTheme]}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-3">
              <dt style={{ color: 'var(--color-muted-text)' }}>Local storage used</dt>
              <dd className="font-semibold tabular-nums">
                {formatBytes(storageUsage.usageBytes)}
                {storageUsage.quotaBytes !== null
                  ? ` of ${formatBytes(storageUsage.quotaBytes)}`
                  : ''}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-3">
              <dt style={{ color: 'var(--color-muted-text)' }}>Persistent storage</dt>
              <dd className="flex items-center gap-3 font-semibold">
                <span>
                  {storageUsage.persisted === true
                    ? 'Granted'
                    : storageUsage.persisted === false
                      ? 'Best-effort'
                      : 'Unavailable'}
                </span>
                {storageUsage.supported && storageUsage.persisted === false ? (
                  <button
                    type="button"
                    onClick={() => void requestPersistentStorage()}
                    className="px-3 min-h-[36px] text-xs font-semibold border control-surface cursor-pointer"
                    style={{
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-primary)',
                    }}
                  >
                    Request
                  </button>
                ) : null}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-3">
              <dt style={{ color: 'var(--color-muted-text)' }}>Bundled font</dt>
              <dd className="font-semibold">Atkinson Hyperlegible (local package)</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-3">
              <dt style={{ color: 'var(--color-muted-text)' }}>Interface spelling</dt>
              <dd className="font-semibold">British English</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-3">
              <dt style={{ color: 'var(--color-muted-text)' }}>External network requests</dt>
              <dd className="font-semibold">None — client side only</dd>
            </div>
          </dl>
        </section>
      ) : null}

      {activeTab === 'offline' ? <OfflineSettingsSection /> : null}
    </div>
  );
}

interface SegmentedGroupProps<T extends string | number> {
  label: string;
  description: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}

function SegmentedGroup<T extends string | number>({
  label,
  description,
  value,
  options,
  onChange,
}: SegmentedGroupProps<T>) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-bold">{label}</legend>
      <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
        {description}
      </p>
      <div className="flex flex-wrap gap-2 mt-1">
        {options.map((opt) => {
          const selected = opt.value === value;
          return (
            <button
              key={String(opt.value)}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(opt.value)}
              className="px-4 min-h-[44px] text-sm font-semibold border control-surface app-transition whitespace-nowrap cursor-pointer tabular-nums"
              style={{
                backgroundColor: selected ? 'var(--color-primary)' : 'var(--color-surface)',
                color: selected ? 'var(--color-primary-text)' : 'var(--color-text)',
                borderColor: selected ? 'var(--color-primary)' : 'var(--color-strong-border)',
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
