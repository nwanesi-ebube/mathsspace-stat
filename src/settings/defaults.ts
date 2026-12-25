import {
  DEFAULT_PEN_PRESETS,
  DEFAULT_SELECTED_SHAPE,
  ERASER_SIZES,
  clonePenPresets,
} from '../engines/ink/pens.ts';
import { DEFAULT_PIXELS_PER_CM } from '../engines/graphs/compute.ts';
import type { GraphPreset } from '../engines/graphs/types.ts';
import {
  DEFAULT_KEYBOARD_SHORTCUTS,
  DEFAULT_QUICK_TOOLBAR,
  cloneQuickToolbarConfig,
  cloneShortcutBindings,
  sanitiseQuickToolbarConfig,
  sanitiseShortcutBindings,
} from '../engines/layout/index.ts';
import { SHAPE_META_LIST } from '../engines/ink/shapes.ts';
import type {
  AppSettings,
  ColourRole,
  CursorMarker,
  CustomColourOverrides,
  DensityMode,
  EraserMode,
  ExportHistoryEntry,
  ExportHistoryKind,
  InterfaceScale,
  LineStyle,
  PanelState,
  PenId,
  PenPresetConfig,
  ResolvedTheme,
  RouteId,
  ShapeKind,
  SidebarMode,
  TextSizeMode,
  ThemeMode,
  ToolbarIconSize,
} from '../types/index.ts';
import { normaliseHexColour } from './contrast.ts';
import { COLOUR_ROLE_LIST } from './themes.ts';

export const DEFAULT_APP_NAME = 'MathSpace Studio';
export const SETTINGS_STORAGE_KEY = 'mathspace.settings.v1';
export const PROPERTIES_PANEL_MIN_WIDTH = 220;
export const PROPERTIES_PANEL_MAX_WIDTH = 480;
export const PROPERTIES_PANEL_DEFAULT_WIDTH = 280;

export const DEFAULT_PANELS: PanelState = {
  menuBarVisible: true,
  sidebarMode: 'full',
  propertiesPanelOpen: false,
  propertiesPanelWidth: PROPERTIES_PANEL_DEFAULT_WIDTH,
};

export const DEFAULT_SETTINGS: AppSettings = {
  appName: DEFAULT_APP_NAME,
  themeMode: 'exercise-book',
  customColours: {
    'exercise-book': {},
    chalkboard: {},
  },
  density: 'comfortable',
  interfaceScale: 100,
  textSize: 'medium',
  toolbarIconSize: 'medium',
  lowLatencyCanvas: false,
  pixelsPerCm: DEFAULT_PIXELS_PER_CM,
  cursorMarker: 'circle',
  eraserMode: 'partial',
  eraserSize: ERASER_SIZES[1],
  activePenId: 'fountain',
  penPresets: clonePenPresets(DEFAULT_PEN_PRESETS),
  selectedShapeKind: DEFAULT_SELECTED_SHAPE,
  polygonSides: 6,
  toolbarCollapsed: false,
  graphPresets: [],
  quickToolbar: cloneQuickToolbarConfig(DEFAULT_QUICK_TOOLBAR),
  keyboardShortcuts: cloneShortcutBindings(DEFAULT_KEYBOARD_SHORTCUTS),
  exportHistory: [],
  panels: { ...DEFAULT_PANELS },
  activeRoute: 'home',
};

const VALID_ROUTES = new Set<RouteId>([
  'home',
  'graph',
  'data',
  'writing',
  'reference',
  'settings',
]);
const VALID_THEMES = new Set<ThemeMode>(['exercise-book', 'chalkboard', 'system']);
const VALID_DENSITIES = new Set<DensityMode>(['compact', 'comfortable', 'spacious']);
const VALID_SCALES = new Set<InterfaceScale>([90, 100, 110, 120]);
const VALID_TEXT_SIZES = new Set<TextSizeMode>(['small', 'medium', 'large', 'extra-large']);
const VALID_ICON_SIZES = new Set<ToolbarIconSize>(['small', 'medium', 'large']);
const VALID_SIDEBAR_MODES = new Set<SidebarMode>(['full', 'icons', 'hidden']);
const VALID_ROLES = new Set<ColourRole>(COLOUR_ROLE_LIST.map((item) => item.role));
const VALID_CURSOR_MARKERS = new Set<CursorMarker>(['dot', 'circle', 'none']);
const VALID_ERASER_MODES = new Set<EraserMode>(['partial', 'object']);
const VALID_PEN_IDS = new Set<PenId>([
  'fountain',
  'ballpoint',
  'pencil',
  'brush',
  'marker',
  'highlighter',
  'shape-pen',
]);
const VALID_SHAPE_KINDS = new Set<ShapeKind>(SHAPE_META_LIST.map((s) => s.kind));
const VALID_LINE_STYLES = new Set<LineStyle>(['solid', 'dashed']);
const VALID_EXPORT_KINDS = new Set<ExportHistoryKind>([
  'mathspace',
  'graph-pdf',
  'graph-png',
  'graph-svg',
  'writing-pdf',
  'reference-pdf',
  'stats-pdf',
  'csv',
  'xlsx',
]);

export function sanitiseAppName(value: unknown): string {
  if (typeof value !== 'string') {
    return DEFAULT_APP_NAME;
  }
  const trimmed = value.trim().slice(0, 60);
  return trimmed.length > 0 ? trimmed : DEFAULT_APP_NAME;
}

export function clampPropertiesWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return PROPERTIES_PANEL_DEFAULT_WIDTH;
  }
  return Math.max(PROPERTIES_PANEL_MIN_WIDTH, Math.min(PROPERTIES_PANEL_MAX_WIDTH, Math.round(width)));
}

function sanitiseColourOverrides(raw: unknown): CustomColourOverrides {
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const result: CustomColourOverrides = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_ROLES.has(key as ColourRole)) continue;
    if (typeof val !== 'string') continue;
    const normalised = normaliseHexColour(val);
    if (normalised) {
      result[key as ColourRole] = normalised;
    }
  }
  return result;
}

function sanitisePenPreset(raw: unknown, fallback: PenPresetConfig): PenPresetConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }
  const p = raw as Record<string, unknown>;
  const colour =
    typeof p.colour === 'string' ? (normaliseHexColour(p.colour) ?? fallback.colour) : fallback.colour;
  const width =
    typeof p.width === 'number' && Number.isFinite(p.width)
      ? Math.max(1, Math.min(48, p.width))
      : fallback.width;
  const opacity =
    typeof p.opacity === 'number' && Number.isFinite(p.opacity)
      ? Math.max(0.1, Math.min(1, p.opacity))
      : fallback.opacity;
  const pressureEnabled =
    typeof p.pressureEnabled === 'boolean' ? p.pressureEnabled : fallback.pressureEnabled;
  const lineStyle: LineStyle = VALID_LINE_STYLES.has(p.lineStyle as LineStyle)
    ? (p.lineStyle as LineStyle)
    : fallback.lineStyle;

  return { colour, width, opacity, pressureEnabled, lineStyle };
}

function sanitisePenPresets(raw: unknown): Record<PenId, PenPresetConfig> {
  const base = clonePenPresets(DEFAULT_PEN_PRESETS);
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const input = raw as Record<string, unknown>;
  for (const id of VALID_PEN_IDS) {
    base[id] = sanitisePenPreset(input[id], DEFAULT_PEN_PRESETS[id]);
  }
  return base;
}

export function sanitiseSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object') {
    return cloneSettings(DEFAULT_SETTINGS);
  }

  const input = raw as Record<string, unknown>;
  const customRaw =
    input.customColours && typeof input.customColours === 'object'
      ? (input.customColours as Record<string, unknown>)
      : {};
  const panelsRaw =
    input.panels && typeof input.panels === 'object'
      ? (input.panels as Record<string, unknown>)
      : {};

  const themeMode: ThemeMode = VALID_THEMES.has(input.themeMode as ThemeMode)
    ? (input.themeMode as ThemeMode)
    : DEFAULT_SETTINGS.themeMode;

  const density: DensityMode = VALID_DENSITIES.has(input.density as DensityMode)
    ? (input.density as DensityMode)
    : DEFAULT_SETTINGS.density;

  const interfaceScale: InterfaceScale = VALID_SCALES.has(input.interfaceScale as InterfaceScale)
    ? (input.interfaceScale as InterfaceScale)
    : DEFAULT_SETTINGS.interfaceScale;

  const textSize: TextSizeMode = VALID_TEXT_SIZES.has(input.textSize as TextSizeMode)
    ? (input.textSize as TextSizeMode)
    : DEFAULT_SETTINGS.textSize;

  const toolbarIconSize: ToolbarIconSize = VALID_ICON_SIZES.has(
    input.toolbarIconSize as ToolbarIconSize,
  )
    ? (input.toolbarIconSize as ToolbarIconSize)
    : DEFAULT_SETTINGS.toolbarIconSize;

  const sidebarMode: SidebarMode = VALID_SIDEBAR_MODES.has(panelsRaw.sidebarMode as SidebarMode)
    ? (panelsRaw.sidebarMode as SidebarMode)
    : DEFAULT_PANELS.sidebarMode;

  const activeRoute: RouteId = VALID_ROUTES.has(input.activeRoute as RouteId)
    ? (input.activeRoute as RouteId)
    : DEFAULT_SETTINGS.activeRoute;

  const cursorMarker: CursorMarker = VALID_CURSOR_MARKERS.has(input.cursorMarker as CursorMarker)
    ? (input.cursorMarker as CursorMarker)
    : DEFAULT_SETTINGS.cursorMarker;

  const eraserMode: EraserMode = VALID_ERASER_MODES.has(input.eraserMode as EraserMode)
    ? (input.eraserMode as EraserMode)
    : DEFAULT_SETTINGS.eraserMode;

  const eraserSize =
    typeof input.eraserSize === 'number' && Number.isFinite(input.eraserSize)
      ? Math.max(4, Math.min(80, Math.round(input.eraserSize)))
      : DEFAULT_SETTINGS.eraserSize;

  const activePenId: PenId = VALID_PEN_IDS.has(input.activePenId as PenId)
    ? (input.activePenId as PenId)
    : DEFAULT_SETTINGS.activePenId;

  const selectedShapeKind: ShapeKind = VALID_SHAPE_KINDS.has(input.selectedShapeKind as ShapeKind)
    ? (input.selectedShapeKind as ShapeKind)
    : DEFAULT_SETTINGS.selectedShapeKind;

  const polygonSides =
    typeof input.polygonSides === 'number' && Number.isFinite(input.polygonSides)
      ? Math.max(3, Math.min(10, Math.round(input.polygonSides)))
      : DEFAULT_SETTINGS.polygonSides;

  return {
    appName: sanitiseAppName(input.appName),
    themeMode,
    customColours: {
      'exercise-book': sanitiseColourOverrides(customRaw['exercise-book']),
      chalkboard: sanitiseColourOverrides(customRaw.chalkboard),
    },
    density,
    interfaceScale,
    textSize,
    toolbarIconSize,
    lowLatencyCanvas:
      typeof input.lowLatencyCanvas === 'boolean'
        ? input.lowLatencyCanvas
        : DEFAULT_SETTINGS.lowLatencyCanvas,
    pixelsPerCm:
      typeof input.pixelsPerCm === 'number' && Number.isFinite(input.pixelsPerCm)
        ? Math.max(15, Math.min(120, input.pixelsPerCm))
        : DEFAULT_SETTINGS.pixelsPerCm,
    cursorMarker,
    eraserMode,
    eraserSize,
    activePenId,
    penPresets: sanitisePenPresets(input.penPresets),
    selectedShapeKind,
    polygonSides,
    toolbarCollapsed:
      typeof input.toolbarCollapsed === 'boolean'
        ? input.toolbarCollapsed
        : DEFAULT_SETTINGS.toolbarCollapsed,
    graphPresets: Array.isArray(input.graphPresets)
      ? (input.graphPresets.filter(
          (p): p is GraphPreset =>
            Boolean(
              p &&
                typeof p === 'object' &&
                typeof (p as GraphPreset).id === 'string' &&
                typeof (p as GraphPreset).name === 'string',
            ),
        ) as GraphPreset[]).slice(0, 40)
      : [],
    quickToolbar: sanitiseQuickToolbarConfig(input.quickToolbar),
    keyboardShortcuts: sanitiseShortcutBindings(input.keyboardShortcuts),
    exportHistory: Array.isArray(input.exportHistory)
      ? (input.exportHistory
          .filter((entry): entry is Record<string, unknown> =>
            Boolean(entry && typeof entry === 'object'),
          )
          .map((e) => ({
            id: typeof e.id === 'string' && e.id ? e.id : `exp-${Date.now()}`,
            name: typeof e.name === 'string' && e.name.trim() ? e.name.trim().slice(0, 120) : 'Export',
            type: VALID_EXPORT_KINDS.has(e.type as ExportHistoryKind)
              ? (e.type as ExportHistoryKind)
              : 'graph-pdf',
            createdAt: typeof e.createdAt === 'string' ? e.createdAt : new Date().toISOString(),
            projectId: typeof e.projectId === 'string' ? e.projectId : undefined,
            sizeBytes:
              typeof e.sizeBytes === 'number' && Number.isFinite(e.sizeBytes) && e.sizeBytes >= 0
                ? Math.round(e.sizeBytes)
                : undefined,
          })) as ExportHistoryEntry[]).slice(0, 50)
      : [],
    panels: {
      menuBarVisible:
        typeof panelsRaw.menuBarVisible === 'boolean'
          ? panelsRaw.menuBarVisible
          : DEFAULT_PANELS.menuBarVisible,
      sidebarMode,
      propertiesPanelOpen:
        typeof panelsRaw.propertiesPanelOpen === 'boolean'
          ? panelsRaw.propertiesPanelOpen
          : DEFAULT_PANELS.propertiesPanelOpen,
      propertiesPanelWidth: clampPropertiesWidth(
        typeof panelsRaw.propertiesPanelWidth === 'number'
          ? panelsRaw.propertiesPanelWidth
          : DEFAULT_PANELS.propertiesPanelWidth,
      ),
    },
    activeRoute,
  };
}

export function resolveSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'exercise-book';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'chalkboard'
    : 'exercise-book';
}

export function resolveThemeMode(
  mode: ThemeMode,
  systemTheme: ResolvedTheme,
): ResolvedTheme {
  if (mode === 'system') {
    return systemTheme;
  }
  return mode;
}

export function cloneSettings(settings: AppSettings): AppSettings {
  return {
    ...settings,
    customColours: {
      'exercise-book': { ...settings.customColours['exercise-book'] },
      chalkboard: { ...settings.customColours.chalkboard },
    },
    penPresets: clonePenPresets(settings.penPresets),
    graphPresets: settings.graphPresets.map((p) => ({ ...p })),
    quickToolbar: cloneQuickToolbarConfig(settings.quickToolbar),
    keyboardShortcuts: cloneShortcutBindings(settings.keyboardShortcuts),
    exportHistory: settings.exportHistory.map((e) => ({ ...e })),
    panels: { ...settings.panels },
  };
}
