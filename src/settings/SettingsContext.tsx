import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { GraphPreset } from '../engines/graphs/types.ts';
import {
  DEFAULT_KEYBOARD_SHORTCUTS,
  cloneShortcutBindings,
  normaliseShortcutCombo,
  restoreDefaultToolbar,
  isReservedBrowserShortcut,
  type QuickToolbarConfig,
  type ShortcutActionId,
} from '../engines/layout/index.ts';
import { getStorageAdapter } from '../storage/index.ts';
import type {
  AppSettings,
  ColourRole,
  ConfirmDialogOptions,
  CursorMarker,
  DensityMode,
  EraserMode,
  ExportHistoryEntry,
  ExportHistoryKind,
  InterfaceScale,
  PenId,
  PenPresetConfig,
  ResolvedTheme,
  RouteId,
  ShapeKind,
  SidebarMode,
  StudioId,
  TextSizeMode,
  ThemeMode,
  ThemePalette,
  ToastMessage,
  ToolbarIconSize,
} from '../types/index.ts';
import { applySettingsToDocument } from './applySettings.ts';
import { normaliseHexColour } from './contrast.ts';
import {
  DEFAULT_PANELS,
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  clampPropertiesWidth,
  cloneSettings,
  resolveSystemTheme,
  resolveThemeMode,
  sanitiseAppName,
  sanitiseSettings,
} from './defaults.ts';
import { resolvePalette } from './themes.ts';

interface SettingsContextValue {
  settings: AppSettings;
  resolvedTheme: ResolvedTheme;
  palette: ThemePalette;
  setAppName: (name: string) => void;
  setThemeMode: (mode: ThemeMode) => void;
  setCustomColour: (role: ColourRole, hex: string) => void;
  resetCustomColour: (role: ColourRole) => void;
  resetAllColours: () => void;
  setDensity: (density: DensityMode) => void;
  setInterfaceScale: (scale: InterfaceScale) => void;
  setTextSize: (size: TextSizeMode) => void;
  setToolbarIconSize: (size: ToolbarIconSize) => void;
  setLowLatencyCanvas: (enabled: boolean) => void;
  setPixelsPerCm: (pxPerCm: number) => void;
  setActivePenId: (penId: PenId) => void;
  updatePenPreset: (penId: PenId, patch: Partial<PenPresetConfig>) => void;
  setCursorMarker: (marker: CursorMarker) => void;
  setEraserMode: (mode: EraserMode) => void;
  setEraserSize: (size: number) => void;
  setSelectedShapeKind: (kind: ShapeKind) => void;
  setPolygonSides: (sides: number) => void;
  setToolbarCollapsed: (collapsed: boolean) => void;
  saveGraphPreset: (preset: GraphPreset) => void;
  deleteGraphPreset: (presetId: string) => void;
  activeStudioPanel: StudioId;
  setActiveStudioPanel: (studio: StudioId) => void;
  updateQuickToolbar: (updater: (prev: QuickToolbarConfig) => QuickToolbarConfig) => void;
  resetQuickToolbar: () => void;
  setKeyboardShortcut: (actionId: ShortcutActionId, combo: string) => boolean;
  resetKeyboardShortcut: (actionId: ShortcutActionId) => void;
  resetAllKeyboardShortcuts: () => void;
  shortcutsDialogOpen: boolean;
  openShortcutsDialog: () => void;
  closeShortcutsDialog: () => void;
  customiseToolbarDialogOpen: boolean;
  openCustomiseToolbarDialog: () => void;
  closeCustomiseToolbarDialog: () => void;
  recordExportHistory: (entry: {
    name: string;
    type: ExportHistoryKind;
    projectId?: string;
    sizeBytes?: number;
  }) => void;
  clearExportHistory: () => void;
  exportDialogOpen: boolean;
  exportDialogTab: 'graph' | 'writing' | 'reference' | 'stats' | 'mathspace';
  openExportDialog: (tab?: 'graph' | 'writing' | 'reference' | 'stats' | 'mathspace') => void;
  closeExportDialog: () => void;
  setMenuBarVisible: (visible: boolean) => void;
  toggleMenuBar: () => void;
  setSidebarMode: (mode: SidebarMode) => void;
  cycleSidebarMode: () => void;
  setPropertiesPanelOpen: (open: boolean) => void;
  togglePropertiesPanel: () => void;
  setPropertiesPanelWidth: (width: number) => void;
  resetPanelLayout: () => void;
  resetAllSettings: () => void;
  setActiveRoute: (route: RouteId) => void;
  requestConfirmation: (options: ConfirmDialogOptions) => void;
  confirmDialog: ConfirmDialogOptions | null;
  closeConfirmDialog: () => void;
  toasts: ToastMessage[];
  pushToast: (message: string, onUndo?: () => void, durationMs?: number) => void;
  dismissToast: (id: string) => void;
  openAboutDialog: () => void;
  aboutDialogOpen: boolean;
  closeAboutDialog: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

function loadInitialSettings(): AppSettings {
  const adapter = getStorageAdapter();
  const raw = adapter.getItemSync?.(SETTINGS_STORAGE_KEY) ?? null;
  if (!raw) {
    return cloneSettings(DEFAULT_SETTINGS);
  }
  try {
    return sanitiseSettings(JSON.parse(raw));
  } catch {
    return cloneSettings(DEFAULT_SETTINGS);
  }
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(resolveSystemTheme);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogOptions | null>(null);
  const [aboutDialogOpen, setAboutDialogOpen] = useState(false);
  const [shortcutsDialogOpen, setShortcutsDialogOpen] = useState(false);
  const [customiseToolbarDialogOpen, setCustomiseToolbarDialogOpen] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportDialogTab, setExportDialogTab] = useState<
    'graph' | 'writing' | 'reference' | 'stats' | 'mathspace'
  >('graph');
  const [activeStudioPanel, setActiveStudioPanelState] = useState<StudioId>(() => {
    const route = settings.activeRoute;
    if (route === 'graph' || route === 'data' || route === 'writing' || route === 'reference') {
      return route;
    }
    return 'writing';
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimerRefs = useRef<Map<string, number>>(new Map());

  const resolvedTheme = useMemo(
    () => resolveThemeMode(settings.themeMode, systemTheme),
    [settings.themeMode, systemTheme],
  );

  const palette = useMemo(
    () => resolvePalette(resolvedTheme, settings.customColours[resolvedTheme]),
    [resolvedTheme, settings.customColours],
  );

  // Listen for OS colour-scheme changes when "System" theme is selected.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => setSystemTheme(mq.matches ? 'chalkboard' : 'exercise-book');
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Persist settings via the single StorageAdapter interface.
  useEffect(() => {
    const adapter = getStorageAdapter();
    const serialised = JSON.stringify(settings);
    if (adapter.setItemSync) {
      adapter.setItemSync(SETTINGS_STORAGE_KEY, serialised);
    } else {
      void adapter.setItem(SETTINGS_STORAGE_KEY, serialised);
    }
  }, [settings]);

  // Apply CSS variables, classes, scale, and title to the document.
  useEffect(() => {
    applySettingsToDocument(settings, resolvedTheme, palette);
  }, [settings, resolvedTheme, palette]);

  // Clean up toast timers on unmount.
  useEffect(() => {
    const timers = toastTimerRefs.current;
    return () => {
      for (const id of timers.values()) {
        window.clearTimeout(id);
      }
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const existing = toastTimerRefs.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      toastTimerRefs.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, onUndo?: () => void, durationMs = 7000) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const entry: ToastMessage = {
        id,
        message,
        undoLabel: onUndo ? 'Undo' : undefined,
        onUndo,
      };
      setToasts((prev) => [...prev.slice(-2), entry]);
      const timer = window.setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      toastTimerRefs.current.set(id, timer);
    },
    [dismissToast],
  );

  const setAppName = useCallback((name: string) => {
    setSettings((prev) => ({ ...prev, appName: sanitiseAppName(name) }));
  }, []);

  const setThemeMode = useCallback((themeMode: ThemeMode) => {
    setSettings((prev) => ({ ...prev, themeMode }));
  }, []);

  const setCustomColour = useCallback(
    (role: ColourRole, hex: string) => {
      const valid = normaliseHexColour(hex);
      if (!valid) return;
      setSettings((prev) => {
        const target = resolveThemeMode(prev.themeMode, systemTheme);
        return {
          ...prev,
          customColours: {
            ...prev.customColours,
            [target]: {
              ...prev.customColours[target],
              [role]: valid,
            },
          },
        };
      });
    },
    [systemTheme],
  );

  const resetCustomColour = useCallback(
    (role: ColourRole) => {
      setSettings((prev) => {
        const target = resolveThemeMode(prev.themeMode, systemTheme);
        const currentThemeOverrides = { ...prev.customColours[target] };
        delete currentThemeOverrides[role];
        return {
          ...prev,
          customColours: {
            ...prev.customColours,
            [target]: currentThemeOverrides,
          },
        };
      });
    },
    [systemTheme],
  );

  const resetAllColours = useCallback(() => {
    setSettings((prev) => {
      const snapshot = cloneSettings(prev);
      const target = resolveThemeMode(prev.themeMode, systemTheme);
      pushToast('Colours reset to theme defaults.', () => {
        setSettings((current) => ({
          ...current,
          customColours: {
            ...current.customColours,
            [target]: snapshot.customColours[target],
          },
        }));
      });
      return {
        ...prev,
        customColours: {
          ...prev.customColours,
          [target]: {},
        },
      };
    });
  }, [pushToast, systemTheme]);

  const setDensity = useCallback((density: DensityMode) => {
    setSettings((prev) => ({ ...prev, density }));
  }, []);

  const setInterfaceScale = useCallback((interfaceScale: InterfaceScale) => {
    setSettings((prev) => ({ ...prev, interfaceScale }));
  }, []);

  const setTextSize = useCallback((textSize: TextSizeMode) => {
    setSettings((prev) => ({ ...prev, textSize }));
  }, []);

  const setToolbarIconSize = useCallback((toolbarIconSize: ToolbarIconSize) => {
    setSettings((prev) => ({ ...prev, toolbarIconSize }));
  }, []);

  const setLowLatencyCanvas = useCallback((lowLatencyCanvas: boolean) => {
    setSettings((prev) => ({ ...prev, lowLatencyCanvas }));
  }, []);

  const setPixelsPerCm = useCallback((pxPerCm: number) => {
    if (!Number.isFinite(pxPerCm)) return;
    const clamped = Math.max(15, Math.min(120, pxPerCm));
    setSettings((prev) => ({ ...prev, pixelsPerCm: clamped }));
  }, []);

  const setActivePenId = useCallback((activePenId: PenId) => {
    setSettings((prev) => ({ ...prev, activePenId }));
  }, []);

  const updatePenPreset = useCallback((penId: PenId, patch: Partial<PenPresetConfig>) => {
    setSettings((prev) => {
      const current = prev.penPresets[penId];
      const next: PenPresetConfig = {
        ...current,
        ...patch,
      };
      if (typeof next.width === 'number') {
        next.width = Math.max(1, Math.min(48, next.width));
      }
      if (typeof next.opacity === 'number') {
        next.opacity = Math.max(0.1, Math.min(1, next.opacity));
      }
      return {
        ...prev,
        penPresets: {
          ...prev.penPresets,
          [penId]: next,
        },
      };
    });
  }, []);

  const setCursorMarker = useCallback((cursorMarker: CursorMarker) => {
    setSettings((prev) => ({ ...prev, cursorMarker }));
  }, []);

  const setEraserMode = useCallback((eraserMode: EraserMode) => {
    setSettings((prev) => ({ ...prev, eraserMode }));
  }, []);

  const setEraserSize = useCallback((eraserSize: number) => {
    const clamped = Math.max(4, Math.min(80, Math.round(eraserSize)));
    setSettings((prev) => ({ ...prev, eraserSize: clamped }));
  }, []);

  const setSelectedShapeKind = useCallback((selectedShapeKind: ShapeKind) => {
    setSettings((prev) => ({ ...prev, selectedShapeKind }));
  }, []);

  const setPolygonSides = useCallback((polygonSides: number) => {
    const clamped = Math.max(3, Math.min(10, Math.round(polygonSides)));
    setSettings((prev) => ({ ...prev, polygonSides: clamped }));
  }, []);

  const setToolbarCollapsed = useCallback((toolbarCollapsed: boolean) => {
    setSettings((prev) => ({ ...prev, toolbarCollapsed }));
  }, []);

  const setMenuBarVisible = useCallback((menuBarVisible: boolean) => {
    setSettings((prev) => ({
      ...prev,
      panels: { ...prev.panels, menuBarVisible },
    }));
  }, []);

  const toggleMenuBar = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      panels: { ...prev.panels, menuBarVisible: !prev.panels.menuBarVisible },
    }));
  }, []);

  const setSidebarMode = useCallback((sidebarMode: SidebarMode) => {
    setSettings((prev) => ({
      ...prev,
      panels: { ...prev.panels, sidebarMode },
    }));
  }, []);

  const cycleSidebarMode = useCallback(() => {
    setSettings((prev) => {
      const order: SidebarMode[] = ['full', 'icons', 'hidden'];
      const next = order[(order.indexOf(prev.panels.sidebarMode) + 1) % order.length];
      return {
        ...prev,
        panels: { ...prev.panels, sidebarMode: next },
      };
    });
  }, []);

  const setPropertiesPanelOpen = useCallback((propertiesPanelOpen: boolean) => {
    setSettings((prev) => ({
      ...prev,
      panels: { ...prev.panels, propertiesPanelOpen },
    }));
  }, []);

  const togglePropertiesPanel = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      panels: { ...prev.panels, propertiesPanelOpen: !prev.panels.propertiesPanelOpen },
    }));
  }, []);

  const setPropertiesPanelWidth = useCallback((width: number) => {
    setSettings((prev) => ({
      ...prev,
      panels: { ...prev.panels, propertiesPanelWidth: clampPropertiesWidth(width) },
    }));
  }, []);

  const resetPanelLayout = useCallback(() => {
    setSettings((prev) => {
      const snapshot = { ...prev.panels };
      pushToast('Panel layout reset to defaults.', () => {
        setSettings((current) => ({
          ...current,
          panels: snapshot,
        }));
      });
      return {
        ...prev,
        panels: { ...DEFAULT_PANELS },
      };
    });
  }, [pushToast]);

  const resetAllSettings = useCallback(() => {
    setSettings((prev) => {
      const snapshot = cloneSettings(prev);
      pushToast('All settings reset to defaults.', () => {
        setSettings(snapshot);
      });
      return {
        ...cloneSettings(DEFAULT_SETTINGS),
        activeRoute: prev.activeRoute,
      };
    });
  }, [pushToast]);

  const setActiveStudioPanel = useCallback((studio: StudioId) => {
    setActiveStudioPanelState(studio);
  }, []);

  const setActiveRoute = useCallback((activeRoute: RouteId) => {
    setSettings((prev) => ({ ...prev, activeRoute }));
    if (
      activeRoute === 'graph' ||
      activeRoute === 'data' ||
      activeRoute === 'writing' ||
      activeRoute === 'reference'
    ) {
      setActiveStudioPanelState(activeRoute);
    }
  }, []);

  const updateQuickToolbar = useCallback(
    (updater: (prev: QuickToolbarConfig) => QuickToolbarConfig) => {
      setSettings((prev) => ({
        ...prev,
        quickToolbar: updater(prev.quickToolbar),
      }));
    },
    [],
  );

  const resetQuickToolbar = useCallback(() => {
    setSettings((prev) => {
      const savedSetups = prev.quickToolbar.savedSetups;
      return {
        ...prev,
        quickToolbar: {
          ...restoreDefaultToolbar(true),
          savedSetups,
        },
      };
    });
  }, []);

  const setKeyboardShortcut = useCallback(
    (actionId: ShortcutActionId, combo: string): boolean => {
      if (combo !== '') {
        const normalised = normaliseShortcutCombo(combo);
        if (!normalised || isReservedBrowserShortcut(normalised)) {
          return false;
        }
        setSettings((prev) => ({
          ...prev,
          keyboardShortcuts: prev.keyboardShortcuts.map((b) =>
            b.actionId === actionId ? { ...b, combo: normalised } : b,
          ),
        }));
        return true;
      }
      setSettings((prev) => ({
        ...prev,
        keyboardShortcuts: prev.keyboardShortcuts.map((b) =>
          b.actionId === actionId ? { ...b, combo: '' } : b,
        ),
      }));
      return true;
    },
    [],
  );

  const resetKeyboardShortcut = useCallback((actionId: ShortcutActionId) => {
    const def = DEFAULT_KEYBOARD_SHORTCUTS.find((b) => b.actionId === actionId);
    if (!def) return;
    setSettings((prev) => ({
      ...prev,
      keyboardShortcuts: prev.keyboardShortcuts.map((b) =>
        b.actionId === actionId ? { ...b, combo: def.combo } : b,
      ),
    }));
  }, []);

  const resetAllKeyboardShortcuts = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      keyboardShortcuts: cloneShortcutBindings(DEFAULT_KEYBOARD_SHORTCUTS),
    }));
  }, []);

  const openShortcutsDialog = useCallback(() => setShortcutsDialogOpen(true), []);
  const closeShortcutsDialog = useCallback(() => setShortcutsDialogOpen(false), []);
  const openCustomiseToolbarDialog = useCallback(() => setCustomiseToolbarDialogOpen(true), []);
  const closeCustomiseToolbarDialog = useCallback(() => setCustomiseToolbarDialogOpen(false), []);

  const recordExportHistory = useCallback(
    (input: {
      name: string;
      type: ExportHistoryKind;
      projectId?: string;
      sizeBytes?: number;
    }) => {
      const entry: ExportHistoryEntry = {
        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: input.name.trim().slice(0, 120) || 'Export',
        type: input.type,
        createdAt: new Date().toISOString(),
        projectId: input.projectId,
        sizeBytes: input.sizeBytes,
      };
      setSettings((prev) => ({
        ...prev,
        exportHistory: [entry, ...prev.exportHistory].slice(0, 50),
      }));
    },
    [],
  );

  const clearExportHistory = useCallback(() => {
    setSettings((prev) => {
      const snapshot = prev.exportHistory;
      pushToast('Export history cleared.', () => {
        setSettings((curr) => ({ ...curr, exportHistory: snapshot }));
      });
      return { ...prev, exportHistory: [] };
    });
  }, [pushToast]);

  const openExportDialog = useCallback(
    (tab: 'graph' | 'writing' | 'reference' | 'stats' | 'mathspace' = 'graph') => {
      setExportDialogTab(tab);
      setExportDialogOpen(true);
    },
    [],
  );
  const closeExportDialog = useCallback(() => setExportDialogOpen(false), []);

  const requestConfirmation = useCallback((options: ConfirmDialogOptions) => {
    setConfirmDialog(options);
  }, []);

  const closeConfirmDialog = useCallback(() => {
    setConfirmDialog(null);
  }, []);

  const saveGraphPreset = useCallback((preset: GraphPreset) => {
    setSettings((prev) => {
      const existing = prev.graphPresets.filter((p) => p.id !== preset.id);
      return {
        ...prev,
        graphPresets: [preset, ...existing].slice(0, 40),
      };
    });
  }, []);

  const deleteGraphPreset = useCallback((presetId: string) => {
    setSettings((prev) => ({
      ...prev,
      graphPresets: prev.graphPresets.filter((p) => p.id !== presetId),
    }));
  }, []);

  const openAboutDialog = useCallback(() => {
    setAboutDialogOpen(true);
  }, []);

  const closeAboutDialog = useCallback(() => {
    setAboutDialogOpen(false);
  }, []);

  const value = useMemo<SettingsContextValue>(
    () => ({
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
      setPixelsPerCm,
      setActivePenId,
      updatePenPreset,
      setCursorMarker,
      setEraserMode,
      setEraserSize,
      setSelectedShapeKind,
      setPolygonSides,
      setToolbarCollapsed,
      saveGraphPreset,
      deleteGraphPreset,
      activeStudioPanel,
      setActiveStudioPanel,
      updateQuickToolbar,
      resetQuickToolbar,
      setKeyboardShortcut,
      resetKeyboardShortcut,
      resetAllKeyboardShortcuts,
      shortcutsDialogOpen,
      openShortcutsDialog,
      closeShortcutsDialog,
      customiseToolbarDialogOpen,
      openCustomiseToolbarDialog,
      closeCustomiseToolbarDialog,
      recordExportHistory,
      clearExportHistory,
      exportDialogOpen,
      exportDialogTab,
      openExportDialog,
      closeExportDialog,
      setMenuBarVisible,
      toggleMenuBar,
      setSidebarMode,
      cycleSidebarMode,
      setPropertiesPanelOpen,
      togglePropertiesPanel,
      setPropertiesPanelWidth,
      resetPanelLayout,
      resetAllSettings,
      setActiveRoute,
      requestConfirmation,
      confirmDialog,
      closeConfirmDialog,
      toasts,
      pushToast,
      dismissToast,
      openAboutDialog,
      aboutDialogOpen,
      closeAboutDialog,
    }),
    [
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
      setPixelsPerCm,
      setActivePenId,
      updatePenPreset,
      setCursorMarker,
      setEraserMode,
      setEraserSize,
      setSelectedShapeKind,
      setPolygonSides,
      setToolbarCollapsed,
      saveGraphPreset,
      deleteGraphPreset,
      activeStudioPanel,
      setActiveStudioPanel,
      updateQuickToolbar,
      resetQuickToolbar,
      setKeyboardShortcut,
      resetKeyboardShortcut,
      resetAllKeyboardShortcuts,
      shortcutsDialogOpen,
      openShortcutsDialog,
      closeShortcutsDialog,
      customiseToolbarDialogOpen,
      openCustomiseToolbarDialog,
      closeCustomiseToolbarDialog,
      recordExportHistory,
      clearExportHistory,
      exportDialogOpen,
      exportDialogTab,
      openExportDialog,
      closeExportDialog,
      setMenuBarVisible,
      toggleMenuBar,
      setSidebarMode,
      cycleSidebarMode,
      setPropertiesPanelOpen,
      togglePropertiesPanel,
      setPropertiesPanelWidth,
      resetPanelLayout,
      resetAllSettings,
      setActiveRoute,
      requestConfirmation,
      confirmDialog,
      closeConfirmDialog,
      toasts,
      pushToast,
      dismissToast,
      openAboutDialog,
      aboutDialogOpen,
      closeAboutDialog,
    ],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings must be used inside SettingsProvider');
  }
  return ctx;
}
