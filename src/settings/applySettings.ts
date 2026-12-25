import type {
  AppSettings,
  DensityMode,
  ResolvedTheme,
  TextSizeMode,
  ThemePalette,
  ToolbarIconSize,
} from '../types/index.ts';

const DENSITY_CONTROL_PAD_Y: Record<DensityMode, string> = {
  compact: '4px',
  comfortable: '8px',
  spacious: '12px',
};

const DENSITY_PANEL_PAD: Record<DensityMode, string> = {
  compact: '12px',
  comfortable: '20px',
  spacious: '28px',
};

const DENSITY_GAP: Record<DensityMode, string> = {
  compact: '8px',
  comfortable: '16px',
  spacious: '24px',
};

const DENSITY_ROW_HEIGHT: Record<DensityMode, string> = {
  compact: '32px',
  comfortable: '40px',
  spacious: '48px',
};

const TEXT_SIZE_BASE: Record<TextSizeMode, string> = {
  small: '13px',
  medium: '15px',
  large: '17px',
  'extra-large': '19px',
};

const ICON_SIZE_PX: Record<ToolbarIconSize, string> = {
  small: '16px',
  medium: '20px',
  large: '24px',
};

export function applySettingsToDocument(
  settings: AppSettings,
  resolvedTheme: ResolvedTheme,
  palette: ThemePalette,
): void {
  if (typeof document === 'undefined') {
    return;
  }

  const root = document.documentElement;
  root.classList.toggle('dark', resolvedTheme === 'chalkboard');
  root.dataset.theme = resolvedTheme;
  root.dataset.density = settings.density;

  // Palette tokens
  root.style.setProperty('--color-background', palette.background);
  root.style.setProperty('--color-surface', palette.surface);
  root.style.setProperty('--color-text', palette.text);
  root.style.setProperty('--color-muted-text', palette.mutedText);
  root.style.setProperty('--color-primary', palette.primary);
  root.style.setProperty('--color-primary-text', palette.primaryText);
  root.style.setProperty('--color-secondary', palette.secondary);
  root.style.setProperty('--color-accent', palette.accent);
  root.style.setProperty('--color-accent-text', palette.accentText);
  root.style.setProperty('--color-highlight', palette.highlight);
  root.style.setProperty('--color-highlight-text', palette.highlightText);
  root.style.setProperty('--color-sidebar', palette.sidebar);
  root.style.setProperty('--color-toolbar', palette.toolbar);
  root.style.setProperty('--color-graph-bg', palette.graphBackground);
  root.style.setProperty('--color-grid', palette.grid);
  root.style.setProperty('--color-page', palette.page);
  root.style.setProperty('--color-border', palette.border);
  root.style.setProperty('--color-strong-border', palette.strongBorder);
  root.style.setProperty('--color-hover-surface', palette.hoverSurface);

  // Density tokens
  root.style.setProperty('--density-control-py', DENSITY_CONTROL_PAD_Y[settings.density]);
  root.style.setProperty('--density-panel-pad', DENSITY_PANEL_PAD[settings.density]);
  root.style.setProperty('--density-gap', DENSITY_GAP[settings.density]);
  root.style.setProperty('--density-row-height', DENSITY_ROW_HEIGHT[settings.density]);

  // Scale & type tokens
  const scaleFactor = settings.interfaceScale / 100;
  root.style.setProperty('--ui-scale', String(scaleFactor));
  root.style.setProperty('--font-size-base', TEXT_SIZE_BASE[settings.textSize]);
  root.style.setProperty('--toolbar-icon-size', ICON_SIZE_PX[settings.toolbarIconSize]);

  // Update root font-size proportionally for clean rem scaling without CSS transform bugs
  const numericBase = Number.parseFloat(TEXT_SIZE_BASE[settings.textSize]);
  const scaledPx = Math.round(numericBase * scaleFactor * 100) / 100;
  root.style.fontSize = `${scaledPx}px`;

  // Sync document title and meta tags so editable app name appears everywhere
  document.title = settings.appName;
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) {
    ogTitle.setAttribute('content', settings.appName);
  }
}
