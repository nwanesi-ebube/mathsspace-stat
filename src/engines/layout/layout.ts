import type { StudioId } from '../../types/index.ts';
import type {
  MobileSplitMode,
  QuickToolDefinition,
  QuickToolbarConfig,
  QuickToolbarSetup,
  SplitDirection,
  SplitLayoutPresetId,
  SplitMaximisedPane,
  SplitPaneSlot,
  SplitPresetMeta,
  ToolbarDockEdge,
  ToolbarOrientation,
  ToolbarPosition,
  WorkspaceSplitLayout,
} from './types.ts';

export const SPLIT_MIN_RATIO = 0.15;
export const SPLIT_MAX_RATIO = 0.85;
export const SPLIT_DEFAULT_RATIO = 0.5;
export const SPLIT_KEYBOARD_STEP = 0.02;

export const TOOLBAR_VIEWPORT_MARGIN = 8;
export const MAX_RECENT_TOOLS = 8;
export const MAX_SAVED_SETUPS = 12;

export const SPLIT_PRESETS: readonly SplitPresetMeta[] = [
  {
    id: 'single',
    label: 'Single studio',
    shortLabel: 'Single',
    primaryStudio: 'writing',
    secondaryStudio: 'data',
  },
  {
    id: 'graph-data',
    label: 'Graph + Data',
    shortLabel: 'Graph + Data',
    primaryStudio: 'graph',
    secondaryStudio: 'data',
  },
  {
    id: 'graph-reference',
    label: 'Graph + Reference',
    shortLabel: 'Graph + Ref',
    primaryStudio: 'graph',
    secondaryStudio: 'reference',
  },
  {
    id: 'graph-writing',
    label: 'Graph + Writing',
    shortLabel: 'Graph + Write',
    primaryStudio: 'graph',
    secondaryStudio: 'writing',
  },
  {
    id: 'writing-reference',
    label: 'Writing + Reference',
    shortLabel: 'Write + Ref',
    primaryStudio: 'writing',
    secondaryStudio: 'reference',
  },
] as const;

export const STUDIO_LABELS: Record<StudioId, string> = {
  graph: 'Graph Studio',
  data: 'Data Studio',
  writing: 'Writing Studio',
  reference: 'Reference Studio',
};

export const VALID_STUDIOS = new Set<StudioId>(['graph', 'data', 'writing', 'reference']);
const VALID_PRESETS = new Set<SplitLayoutPresetId>(SPLIT_PRESETS.map((p) => p.id));
const VALID_DIRECTIONS = new Set<SplitDirection>(['horizontal', 'vertical']);
const VALID_MAXIMISED = new Set<SplitMaximisedPane>(['none', 'primary', 'secondary']);
const VALID_MOBILE_MODES = new Set<MobileSplitMode>(['tabs', 'stack']);
const VALID_DOCK_EDGES = new Set<ToolbarDockEdge>(['floating', 'left', 'right', 'top', 'bottom']);
const VALID_ORIENTATIONS = new Set<ToolbarOrientation>(['horizontal', 'vertical']);

export const DEFAULT_WORKSPACE_LAYOUT: WorkspaceSplitLayout = {
  preset: 'single',
  primaryStudio: 'writing',
  secondaryStudio: 'data',
  direction: 'horizontal',
  ratio: SPLIT_DEFAULT_RATIO,
  maximisedPane: 'none',
  mobileMode: 'tabs',
  mobileActiveSlot: 'primary',
};

export function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return SPLIT_DEFAULT_RATIO;
  return Math.max(SPLIT_MIN_RATIO, Math.min(SPLIT_MAX_RATIO, Math.round(ratio * 1000) / 1000));
}

export function getSplitPresetMeta(preset: SplitLayoutPresetId): SplitPresetMeta {
  return SPLIT_PRESETS.find((p) => p.id === preset) ?? SPLIT_PRESETS[0];
}

export function applySplitPreset(
  current: WorkspaceSplitLayout,
  preset: SplitLayoutPresetId,
  activeStudio?: StudioId,
): WorkspaceSplitLayout {
  if (preset === 'single') {
    const keep =
      activeStudio && VALID_STUDIOS.has(activeStudio)
        ? activeStudio
        : current.maximisedPane === 'secondary'
          ? current.secondaryStudio
          : current.primaryStudio;
    return {
      ...current,
      preset: 'single',
      primaryStudio: keep,
      maximisedPane: 'none',
      mobileActiveSlot: 'primary',
    };
  }
  const meta = getSplitPresetMeta(preset);
  return {
    ...current,
    preset,
    primaryStudio: meta.primaryStudio,
    secondaryStudio: meta.secondaryStudio,
    ratio: current.preset === 'single' ? SPLIT_DEFAULT_RATIO : clampSplitRatio(current.ratio),
    maximisedPane: 'none',
    mobileActiveSlot: 'primary',
  };
}

export function swapSplitPanels(layout: WorkspaceSplitLayout): WorkspaceSplitLayout {
  if (layout.preset === 'single') return layout;
  const nextMaximised: SplitMaximisedPane =
    layout.maximisedPane === 'primary'
      ? 'secondary'
      : layout.maximisedPane === 'secondary'
        ? 'primary'
        : 'none';
  const nextMobileSlot: SplitPaneSlot =
    layout.mobileActiveSlot === 'primary' ? 'secondary' : 'primary';
  return {
    ...layout,
    primaryStudio: layout.secondaryStudio,
    secondaryStudio: layout.primaryStudio,
    maximisedPane: nextMaximised,
    mobileActiveSlot: nextMobileSlot,
  };
}

export function equaliseSplit(layout: WorkspaceSplitLayout): WorkspaceSplitLayout {
  return {
    ...layout,
    ratio: SPLIT_DEFAULT_RATIO,
    maximisedPane: 'none',
  };
}

export function setSplitDirection(
  layout: WorkspaceSplitLayout,
  direction: SplitDirection,
): WorkspaceSplitLayout {
  return { ...layout, direction };
}

export function maximiseSplitPanel(
  layout: WorkspaceSplitLayout,
  slot: SplitPaneSlot,
): WorkspaceSplitLayout {
  if (layout.preset === 'single') return layout;
  return {
    ...layout,
    maximisedPane: layout.maximisedPane === slot ? 'none' : slot,
    mobileActiveSlot: slot,
  };
}

export function minimiseSplitPanel(
  layout: WorkspaceSplitLayout,
  slot: SplitPaneSlot,
): WorkspaceSplitLayout {
  if (layout.preset === 'single') return layout;
  const other: SplitPaneSlot = slot === 'primary' ? 'secondary' : 'primary';
  return {
    ...layout,
    maximisedPane: other,
    mobileActiveSlot: other,
  };
}

export function restoreSplitPanels(layout: WorkspaceSplitLayout): WorkspaceSplitLayout {
  return {
    ...layout,
    maximisedPane: 'none',
  };
}

export function sanitiseWorkspaceSplitLayout(raw: unknown): WorkspaceSplitLayout {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_WORKSPACE_LAYOUT };
  }
  const input = raw as Record<string, unknown>;
  const preset: SplitLayoutPresetId = VALID_PRESETS.has(input.preset as SplitLayoutPresetId)
    ? (input.preset as SplitLayoutPresetId)
    : DEFAULT_WORKSPACE_LAYOUT.preset;
  const meta = getSplitPresetMeta(preset);
  const primaryStudio: StudioId = VALID_STUDIOS.has(input.primaryStudio as StudioId)
    ? (input.primaryStudio as StudioId)
    : meta.primaryStudio;
  const secondaryStudio: StudioId = VALID_STUDIOS.has(input.secondaryStudio as StudioId)
    ? (input.secondaryStudio as StudioId)
    : meta.secondaryStudio;
  const direction: SplitDirection = VALID_DIRECTIONS.has(input.direction as SplitDirection)
    ? (input.direction as SplitDirection)
    : DEFAULT_WORKSPACE_LAYOUT.direction;
  const ratio =
    typeof input.ratio === 'number' ? clampSplitRatio(input.ratio) : SPLIT_DEFAULT_RATIO;
  const maximisedPane: SplitMaximisedPane = VALID_MAXIMISED.has(
    input.maximisedPane as SplitMaximisedPane,
  )
    ? (input.maximisedPane as SplitMaximisedPane)
    : 'none';
  const mobileMode: MobileSplitMode = VALID_MOBILE_MODES.has(input.mobileMode as MobileSplitMode)
    ? (input.mobileMode as MobileSplitMode)
    : 'tabs';
  const mobileActiveSlot: SplitPaneSlot =
    input.mobileActiveSlot === 'secondary' ? 'secondary' : 'primary';

  // Ensure split presets never accidentally show the exact same studio twice.
  const safeSecondary =
    preset !== 'single' && secondaryStudio === primaryStudio
      ? meta.secondaryStudio !== primaryStudio
        ? meta.secondaryStudio
        : meta.primaryStudio
      : secondaryStudio;

  return {
    preset,
    primaryStudio,
    secondaryStudio: safeSecondary,
    direction,
    ratio,
    maximisedPane: preset === 'single' ? 'none' : maximisedPane,
    mobileMode,
    mobileActiveSlot,
  };
}

/* -------------------------------------------------------------------------- */
/* Quick Toolbar Catalogue & Pure Helpers                                     */
/* -------------------------------------------------------------------------- */

export const QUICK_TOOLS: readonly QuickToolDefinition[] = [
  // Writing Studio tools
  {
    id: 'writing.undo',
    label: 'Undo',
    shortLabel: 'Undo',
    description: 'Undo the last change on the active page',
    studio: 'writing',
  },
  {
    id: 'writing.redo',
    label: 'Redo',
    shortLabel: 'Redo',
    description: 'Redo the previously undone change',
    studio: 'writing',
  },
  {
    id: 'writing.text',
    label: 'Insert text box',
    shortLabel: 'Text',
    description: 'Add an editable text box to the active page',
    studio: 'writing',
  },
  {
    id: 'writing.equation',
    label: 'Insert equation',
    shortLabel: 'Eqn',
    description: 'Open the visual equation editor',
    studio: 'writing',
  },
  {
    id: 'writing.shape',
    label: 'Insert shape',
    shortLabel: 'Shape',
    description: 'Open the shape picker',
    studio: 'writing',
  },
  {
    id: 'writing.image',
    label: 'Insert image',
    shortLabel: 'Image',
    description: 'Insert an image from this device',
    studio: 'writing',
  },
  {
    id: 'writing.table',
    label: 'Insert table',
    shortLabel: 'Table',
    description: 'Insert an editable table',
    studio: 'writing',
  },
  {
    id: 'writing.link',
    label: 'Insert web link',
    shortLabel: 'Link',
    description: 'Insert a clickable web link',
    studio: 'writing',
  },
  {
    id: 'writing.templates',
    label: 'Page template & size',
    shortLabel: 'Template',
    description: 'Change page template, grid spacing, or size',
    studio: 'writing',
  },
  {
    id: 'writing.add-page',
    label: 'Add page',
    shortLabel: 'New page',
    description: 'Insert a new blank page after the current page',
    studio: 'writing',
  },

  // Data Studio tools
  {
    id: 'data.import',
    label: 'Import spreadsheet',
    shortLabel: 'Import',
    description: 'Import XLSX, XLS or CSV into a dataset',
    studio: 'data',
  },
  {
    id: 'data.export-csv',
    label: 'Export CSV',
    shortLabel: 'CSV',
    description: 'Export the active dataset as a CSV file',
    studio: 'data',
  },
  {
    id: 'data.export-xlsx',
    label: 'Export XLSX',
    shortLabel: 'XLSX',
    description: 'Export the active dataset as an Excel workbook',
    studio: 'data',
  },
  {
    id: 'data.print',
    label: 'Print frequency table',
    shortLabel: 'Print',
    description: 'Open a printable frequency table view',
    studio: 'data',
  },

  // Graph Studio tools (also useful across studios)
  {
    id: 'graph.new-graph',
    label: 'Open Graph Studio',
    shortLabel: 'Graphs',
    description: 'Focus Graph Studio',
    studio: 'graph',
  },
  {
    id: 'graph.split-data',
    label: 'Split with Data',
    shortLabel: '+ Data',
    description: 'View Graph Studio beside Data Studio',
    studio: 'graph',
  },
  {
    id: 'graph.split-writing',
    label: 'Split with Writing',
    shortLabel: '+ Write',
    description: 'View Graph Studio beside Writing Studio',
    studio: 'graph',
  },
  {
    id: 'graph.split-reference',
    label: 'Split with Reference',
    shortLabel: '+ Ref',
    description: 'View Graph Studio beside Reference Studio',
    studio: 'graph',
  },

  // Reference Studio tools
  {
    id: 'reference.split-writing',
    label: 'Split with Writing',
    shortLabel: '+ Write',
    description: 'View PDF beside Writing Studio for fast note-taking',
    studio: 'reference',
  },
  {
    id: 'reference.split-graph',
    label: 'Split with Graph',
    shortLabel: '+ Graph',
    description: 'View PDF beside Graph Studio',
    studio: 'reference',
  },

  // Shared workspace tools
  {
    id: 'workspace.save',
    label: 'Save project',
    shortLabel: 'Save',
    description: 'Save the current project immediately',
    studio: 'workspace',
  },
  {
    id: 'workspace.swap',
    label: 'Swap split panels',
    shortLabel: 'Swap',
    description: 'Swap the left/right or top/bottom panels',
    studio: 'workspace',
  },
  {
    id: 'workspace.equalise',
    label: 'Equalise panels',
    shortLabel: '50/50',
    description: 'Reset the split divider to equal sizes',
    studio: 'workspace',
  },
  {
    id: 'workspace.direction',
    label: 'Toggle split direction',
    shortLabel: 'Rotate',
    description: 'Switch between side-by-side and top-and-bottom',
    studio: 'workspace',
  },
  {
    id: 'workspace.fullscreen',
    label: 'Full screen',
    shortLabel: 'Full',
    description: 'Toggle full-screen workspace view',
    studio: 'workspace',
  },
  {
    id: 'workspace.shortcuts',
    label: 'Keyboard shortcuts',
    shortLabel: 'Keys',
    description: 'View and customise keyboard shortcuts',
    studio: 'workspace',
  },
] as const;

const VALID_TOOL_IDS = new Set(QUICK_TOOLS.map((t) => t.id));

export function getQuickToolById(toolId: string): QuickToolDefinition | undefined {
  return QUICK_TOOLS.find((t) => t.id === toolId);
}

export const DEFAULT_QUICK_TOOLBAR: QuickToolbarConfig = {
  visible: true,
  dockEdge: 'floating',
  orientation: 'horizontal',
  collapsed: false,
  floatingPos: { x: 24, y: 120 },
  favourites: ['workspace.save', 'writing.equation', 'workspace.swap'],
  recentTools: [],
  hiddenTools: [],
  customOrder: {},
  savedSetups: [],
};

export function clampToolbarPosition(
  pos: ToolbarPosition,
  toolbarSize: { width: number; height: number },
  viewportSize: { width: number; height: number },
  margin = TOOLBAR_VIEWPORT_MARGIN,
): ToolbarPosition {
  const safeW = Math.max(44, Number.isFinite(toolbarSize.width) ? toolbarSize.width : 200);
  const safeH = Math.max(44, Number.isFinite(toolbarSize.height) ? toolbarSize.height : 48);
  const vpW = Math.max(120, Number.isFinite(viewportSize.width) ? viewportSize.width : 1024);
  const vpH = Math.max(120, Number.isFinite(viewportSize.height) ? viewportSize.height : 768);

  const maxX = Math.max(margin, vpW - safeW - margin);
  const maxY = Math.max(margin, vpH - safeH - margin);

  const x = Number.isFinite(pos.x) ? pos.x : margin;
  const y = Number.isFinite(pos.y) ? pos.y : margin;

  return {
    x: Math.round(Math.max(margin, Math.min(maxX, x))),
    y: Math.round(Math.max(margin, Math.min(maxY, y))),
  };
}

export function snapToolbarToEdge(
  config: QuickToolbarConfig,
  edge: ToolbarDockEdge,
): QuickToolbarConfig {
  const orientation: ToolbarOrientation =
    edge === 'left' || edge === 'right'
      ? 'vertical'
      : edge === 'top' || edge === 'bottom'
        ? 'horizontal'
        : config.orientation;
  return {
    ...config,
    visible: true,
    dockEdge: edge,
    orientation,
  };
}

export function toggleFavouriteTool(
  config: QuickToolbarConfig,
  toolId: string,
): QuickToolbarConfig {
  if (!VALID_TOOL_IDS.has(toolId)) return config;
  const exists = config.favourites.includes(toolId);
  return {
    ...config,
    favourites: exists
      ? config.favourites.filter((id) => id !== toolId)
      : [...config.favourites, toolId],
  };
}

export function toggleHiddenTool(
  config: QuickToolbarConfig,
  toolId: string,
): QuickToolbarConfig {
  if (!VALID_TOOL_IDS.has(toolId)) return config;
  const exists = config.hiddenTools.includes(toolId);
  return {
    ...config,
    hiddenTools: exists
      ? config.hiddenTools.filter((id) => id !== toolId)
      : [...config.hiddenTools, toolId],
  };
}

export function recordRecentTool(
  config: QuickToolbarConfig,
  toolId: string,
): QuickToolbarConfig {
  if (!VALID_TOOL_IDS.has(toolId)) return config;
  const next = [toolId, ...config.recentTools.filter((id) => id !== toolId)].slice(
    0,
    MAX_RECENT_TOOLS,
  );
  return {
    ...config,
    recentTools: next,
  };
}

export function getToolsForStudio(
  studio: StudioId,
  config: QuickToolbarConfig,
): QuickToolDefinition[] {
  const studioTools = QUICK_TOOLS.filter((t) => t.studio === studio);
  const sharedTools = QUICK_TOOLS.filter((t) => t.studio === 'workspace');
  const combined = [...studioTools, ...sharedTools];

  const hiddenSet = new Set(config.hiddenTools);
  const visible = combined.filter((t) => !hiddenSet.has(t.id));

  const order = config.customOrder[studio];
  if (!order || order.length === 0) {
    return visible;
  }
  const indexMap = new Map(order.map((id, idx) => [id, idx]));
  return [...visible].sort((a, b) => {
    const ai = indexMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const bi = indexMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    return ai - bi;
  });
}

export function moveToolInOrder(
  config: QuickToolbarConfig,
  studio: StudioId,
  toolId: string,
  direction: -1 | 1,
): QuickToolbarConfig {
  const baseIds = getToolsForStudio(studio, { ...config, hiddenTools: [] }).map((t) => t.id);
  const idx = baseIds.indexOf(toolId);
  if (idx === -1) return config;
  const target = idx + direction;
  if (target < 0 || target >= baseIds.length) return config;
  const nextOrder = [...baseIds];
  const [item] = nextOrder.splice(idx, 1);
  nextOrder.splice(target, 0, item);
  return {
    ...config,
    customOrder: {
      ...config.customOrder,
      [studio]: nextOrder,
    },
  };
}

export function saveToolbarSetup(
  config: QuickToolbarConfig,
  name: string,
  id: string,
  nowIso = new Date().toISOString(),
): QuickToolbarConfig {
  const trimmed = name.trim().slice(0, 48);
  if (!trimmed) return config;
  const setup: QuickToolbarSetup = {
    id,
    name: trimmed,
    dockEdge: config.dockEdge,
    orientation: config.orientation,
    collapsed: config.collapsed,
    favourites: [...config.favourites],
    hiddenTools: [...config.hiddenTools],
    customOrder: cloneCustomOrder(config.customOrder),
    createdAt: nowIso,
  };
  const rest = config.savedSetups.filter((s) => s.id !== id && s.name !== trimmed);
  return {
    ...config,
    savedSetups: [setup, ...rest].slice(0, MAX_SAVED_SETUPS),
  };
}

export function applyToolbarSetup(
  config: QuickToolbarConfig,
  setupId: string,
): QuickToolbarConfig {
  const setup = config.savedSetups.find((s) => s.id === setupId);
  if (!setup) return config;
  return {
    ...config,
    visible: true,
    dockEdge: setup.dockEdge,
    orientation: setup.orientation,
    collapsed: setup.collapsed,
    favourites: [...setup.favourites],
    hiddenTools: [...setup.hiddenTools],
    customOrder: cloneCustomOrder(setup.customOrder),
  };
}

export function deleteToolbarSetup(
  config: QuickToolbarConfig,
  setupId: string,
): QuickToolbarConfig {
  return {
    ...config,
    savedSetups: config.savedSetups.filter((s) => s.id !== setupId),
  };
}

export function restoreDefaultToolbar(keepSavedSetups = true): QuickToolbarConfig {
  return {
    ...DEFAULT_QUICK_TOOLBAR,
    floatingPos: { ...DEFAULT_QUICK_TOOLBAR.floatingPos },
    favourites: [...DEFAULT_QUICK_TOOLBAR.favourites],
    recentTools: [],
    hiddenTools: [],
    customOrder: {},
    savedSetups: keepSavedSetups ? [] : [],
  };
}

export function cloneCustomOrder(
  order: Partial<Record<StudioId, string[]>>,
): Partial<Record<StudioId, string[]>> {
  const result: Partial<Record<StudioId, string[]>> = {};
  for (const studio of VALID_STUDIOS) {
    const list = order[studio];
    if (Array.isArray(list)) {
      result[studio] = [...list];
    }
  }
  return result;
}

export function cloneQuickToolbarConfig(config: QuickToolbarConfig): QuickToolbarConfig {
  return {
    ...config,
    floatingPos: { ...config.floatingPos },
    favourites: [...config.favourites],
    recentTools: [...config.recentTools],
    hiddenTools: [...config.hiddenTools],
    customOrder: cloneCustomOrder(config.customOrder),
    savedSetups: config.savedSetups.map((s) => ({
      ...s,
      favourites: [...s.favourites],
      hiddenTools: [...s.hiddenTools],
      customOrder: cloneCustomOrder(s.customOrder),
    })),
  };
}

function sanitiseToolIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_TOOL_IDS.has(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function sanitiseCustomOrder(raw: unknown): Partial<Record<StudioId, string[]>> {
  if (!raw || typeof raw !== 'object') return {};
  const input = raw as Record<string, unknown>;
  const out: Partial<Record<StudioId, string[]>> = {};
  for (const studio of VALID_STUDIOS) {
    if (Array.isArray(input[studio])) {
      out[studio] = sanitiseToolIdList(input[studio]);
    }
  }
  return out;
}

export function sanitiseQuickToolbarConfig(raw: unknown): QuickToolbarConfig {
  if (!raw || typeof raw !== 'object') {
    return cloneQuickToolbarConfig(DEFAULT_QUICK_TOOLBAR);
  }
  const input = raw as Record<string, unknown>;
  const posRaw =
    input.floatingPos && typeof input.floatingPos === 'object'
      ? (input.floatingPos as Record<string, unknown>)
      : {};
  const dockEdge: ToolbarDockEdge = VALID_DOCK_EDGES.has(input.dockEdge as ToolbarDockEdge)
    ? (input.dockEdge as ToolbarDockEdge)
    : DEFAULT_QUICK_TOOLBAR.dockEdge;
  const orientation: ToolbarOrientation = VALID_ORIENTATIONS.has(
    input.orientation as ToolbarOrientation,
  )
    ? (input.orientation as ToolbarOrientation)
    : DEFAULT_QUICK_TOOLBAR.orientation;
  const savedSetups: QuickToolbarSetup[] = Array.isArray(input.savedSetups)
    ? input.savedSetups
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s) => ({
          id: typeof s.id === 'string' && s.id ? s.id : `setup-${Date.now()}`,
          name: typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 48) : 'Saved setup',
          dockEdge: VALID_DOCK_EDGES.has(s.dockEdge as ToolbarDockEdge)
            ? (s.dockEdge as ToolbarDockEdge)
            : 'floating',
          orientation: VALID_ORIENTATIONS.has(s.orientation as ToolbarOrientation)
            ? (s.orientation as ToolbarOrientation)
            : 'horizontal',
          collapsed: typeof s.collapsed === 'boolean' ? s.collapsed : false,
          favourites: sanitiseToolIdList(s.favourites),
          hiddenTools: sanitiseToolIdList(s.hiddenTools),
          customOrder: sanitiseCustomOrder(s.customOrder),
          createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date().toISOString(),
        }))
        .slice(0, MAX_SAVED_SETUPS)
    : [];

  return {
    visible:
      typeof input.visible === 'boolean' ? input.visible : DEFAULT_QUICK_TOOLBAR.visible,
    dockEdge,
    orientation,
    collapsed:
      typeof input.collapsed === 'boolean' ? input.collapsed : DEFAULT_QUICK_TOOLBAR.collapsed,
    floatingPos: {
      x:
        typeof posRaw.x === 'number' && Number.isFinite(posRaw.x)
          ? posRaw.x
          : DEFAULT_QUICK_TOOLBAR.floatingPos.x,
      y:
        typeof posRaw.y === 'number' && Number.isFinite(posRaw.y)
          ? posRaw.y
          : DEFAULT_QUICK_TOOLBAR.floatingPos.y,
    },
    favourites: Array.isArray(input.favourites)
      ? sanitiseToolIdList(input.favourites)
      : [...DEFAULT_QUICK_TOOLBAR.favourites],
    recentTools: sanitiseToolIdList(input.recentTools).slice(0, MAX_RECENT_TOOLS),
    hiddenTools: sanitiseToolIdList(input.hiddenTools),
    customOrder: sanitiseCustomOrder(input.customOrder),
    savedSetups,
  };
}
