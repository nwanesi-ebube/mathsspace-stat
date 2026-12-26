import { Check, Maximize2, Menu, Minimize2, PanelRight, PanelRightClose } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Logo } from '../components/Logo.tsx';
import { PwaHeaderActions } from '../components/PwaControls.tsx';
import {
  DEFAULT_WORKSPACE_LAYOUT,
  SPLIT_PRESETS,
  applySplitPreset,
  equaliseSplit,
  getShortcutCombo,
  snapToolbarToEdge,
  swapSplitPanels,
  type ToolbarDockEdge,
} from '../engines/layout/index.ts';
import { useSettings } from '../settings/SettingsContext.tsx';
import type { DensityMode, SidebarMode, ThemeMode } from '../types/index.ts';
import { ALL_ROUTES } from './navigation.ts';
import { useProjects } from './ProjectContext.tsx';

type MenuKey = 'file' | 'edit' | 'insert' | 'view' | 'settings';

interface MenuEntry {
  kind: 'action' | 'separator' | 'heading';
  id: string;
  label?: string;
  shortcut?: string;
  checked?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  onSelect?: () => void;
}

interface TopMenuBarProps {
  onOpenMobileDrawer: () => void;
  mobileDrawerOpen: boolean;
}

export function TopMenuBar({ onOpenMobileDrawer, mobileDrawerOpen }: TopMenuBarProps) {
  const {
    settings,
    activeStudioPanel,
    setActiveRoute,
    setActiveStudioPanel,
    setSidebarMode,
    toggleMenuBar,
    togglePropertiesPanel,
    updateQuickToolbar,
    openCustomiseToolbarDialog,
    openShortcutsDialog,
    openExportDialog,
    setThemeMode,
    setDensity,
    requestConfirmation,
    resetAllColours,
    resetPanelLayout,
    resetAllSettings,
    openAboutDialog,
  } = useSettings();

  const {
    activeProject,
    recentProjects,
    deletedProjects,
    openDialog,
    openProject,
    saveNow,
    createManualSnapshot,
    duplicateProject,
    closeProject,
    deleteProject,
    updateActiveProjectLayout,
    saveMathspaceFile,
    openMathspaceFile,
    canvasController,
    dataController,
  } = useProjects();

  const [openMenu, setOpenMenu] = useState<MenuKey | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  };
  const barRef = useRef<HTMLElement>(null);
  const triggerRefs = useRef<Record<MenuKey, HTMLButtonElement | null>>({
    file: null,
    edit: null,
    insert: null,
    view: null,
    settings: null,
  });
  const menuPanelRef = useRef<HTMLDivElement>(null);

  const menuDefinitions = useMemo<Record<MenuKey, { label: string; items: MenuEntry[] }>>(() => {
    const hasActive = Boolean(activeProject);
    const themeOptions: { mode: ThemeMode; label: string }[] = [
      { mode: 'exercise-book', label: 'Exercise Book (Light)' },
      { mode: 'chalkboard', label: 'Chalkboard (Dark)' },
      { mode: 'system', label: 'System' },
    ];
    const sidebarOptions: { mode: SidebarMode; label: string }[] = [
      { mode: 'full', label: 'Sidebar: Full' },
      { mode: 'icons', label: 'Sidebar: Icons only' },
      { mode: 'hidden', label: 'Sidebar: Hidden' },
    ];
    const densityOptions: { mode: DensityMode; label: string }[] = [
      { mode: 'compact', label: 'Density: Compact' },
      { mode: 'comfortable', label: 'Density: Comfortable' },
      { mode: 'spacious', label: 'Density: Spacious' },
    ];

    const recentItems: MenuEntry[] =
      recentProjects.length > 0
        ? [
            { kind: 'separator', id: 'sep-recent' },
            { kind: 'heading', id: 'h-recent', label: 'Open recent' },
            ...recentProjects.map((project) => ({
              kind: 'action' as const,
              id: `recent-${project.id}`,
              label: project.title,
              checked: activeProject?.id === project.id,
              onSelect: () => void openProject(project.id),
            })),
          ]
        : [];

    return {
      file: {
        label: 'File',
        items: [
          {
            kind: 'action',
            id: 'file-new',
            label: 'New project…',
            shortcut: getShortcutCombo(settings.keyboardShortcuts, 'project.new'),
            onSelect: () => openDialog('new'),
          },
          {
            kind: 'action',
            id: 'file-open',
            label: 'Open project…',
            shortcut: getShortcutCombo(settings.keyboardShortcuts, 'project.open'),
            onSelect: () => openDialog('open'),
          },
          ...recentItems,
          { kind: 'separator', id: 'sep-file-actions' },
          {
            kind: 'action',
            id: 'file-save',
            label: 'Save now',
            shortcut: getShortcutCombo(settings.keyboardShortcuts, 'project.save'),
            disabled: !hasActive,
            onSelect: () => void saveNow(),
          },
          {
            kind: 'action',
            id: 'file-save-as',
            label: 'Save As (.mathspace)…',
            disabled: !hasActive,
            onSelect: () => void saveMathspaceFile('save-as'),
          },
          {
            kind: 'action',
            id: 'file-save-copy',
            label: 'Save a copy (.mathspace)…',
            disabled: !hasActive,
            onSelect: () => void saveMathspaceFile('copy'),
          },
          {
            kind: 'action',
            id: 'file-open-mathspace',
            label: 'Open .mathspace file…',
            onSelect: () => void openMathspaceFile('open'),
          },
          {
            kind: 'action',
            id: 'file-import-mathspace',
            label: 'Import .mathspace as new project…',
            onSelect: () => void openMathspaceFile('import'),
          },
          { kind: 'separator', id: 'sep-file-export' },
          {
            kind: 'action',
            id: 'file-export-hub',
            label: 'Export & print…',
            onSelect: () =>
              openExportDialog(
                settings.activeRoute === 'graph' ||
                  settings.activeRoute === 'writing' ||
                  settings.activeRoute === 'reference'
                  ? settings.activeRoute
                  : settings.activeRoute === 'data'
                    ? 'stats'
                    : 'graph',
              ),
          },
          {
            kind: 'action',
            id: 'file-export-graph',
            label: 'Export graph (PDF, PNG, SVG)…',
            disabled: !hasActive,
            onSelect: () => openExportDialog('graph'),
          },
          {
            kind: 'action',
            id: 'file-export-writing',
            label: 'Export writing to PDF…',
            disabled: !hasActive,
            onSelect: () => openExportDialog('writing'),
          },
          {
            kind: 'action',
            id: 'file-export-reference',
            label: 'Export annotated PDF…',
            disabled: !hasActive || (activeProject?.referenceFiles.length ?? 0) === 0,
            onSelect: () => openExportDialog('reference'),
          },
          {
            kind: 'action',
            id: 'file-export-stats',
            label: 'Export statistics report PDF…',
            disabled: !hasActive || (activeProject?.datasets.length ?? 0) === 0,
            onSelect: () => openExportDialog('stats'),
          },
          { kind: 'separator', id: 'sep-file-recovery' },
          {
            kind: 'action',
            id: 'file-snapshot',
            label: 'Save recovery snapshot',
            disabled: !hasActive,
            onSelect: () => void createManualSnapshot(),
          },
          {
            kind: 'action',
            id: 'file-recovery',
            label: 'Recovery snapshots…',
            disabled: !hasActive,
            onSelect: () => openDialog('recovery'),
          },
          ...(dataController
            ? [
                { kind: 'separator' as const, id: 'sep-file-data' },
                {
                  kind: 'action' as const,
                  id: 'file-import-data',
                  label: 'Import spreadsheet (XLSX, XLS, CSV)…',
                  disabled: !hasActive,
                  onSelect: dataController.openImport,
                },
                {
                  kind: 'action' as const,
                  id: 'file-export-csv',
                  label: 'Export dataset as CSV',
                  disabled: !dataController.hasActiveDataset,
                  onSelect: dataController.exportCsv,
                },
                {
                  kind: 'action' as const,
                  id: 'file-export-xlsx',
                  label: 'Export dataset as XLSX',
                  disabled: !dataController.hasActiveDataset,
                  onSelect: dataController.exportXlsx,
                },
                {
                  kind: 'action' as const,
                  id: 'file-print-freq',
                  label: 'Print frequency table…',
                  disabled: !dataController.hasActiveDataset,
                  onSelect: dataController.printFrequencyTable,
                },
              ]
            : []),
          { kind: 'separator', id: 'sep-file-manage' },
          {
            kind: 'action',
            id: 'file-properties',
            label: 'Project properties…',
            disabled: !hasActive,
            onSelect: () => openDialog('properties'),
          },
          {
            kind: 'action',
            id: 'file-rename',
            label: 'Rename project…',
            disabled: !hasActive,
            onSelect: () => openDialog('rename'),
          },
          {
            kind: 'action',
            id: 'file-duplicate',
            label: 'Duplicate project',
            disabled: !hasActive,
            onSelect: () => {
              if (activeProject) {
                void duplicateProject(activeProject.id);
              }
            },
          },
          {
            kind: 'action',
            id: 'file-close',
            label: 'Close project',
            disabled: !hasActive,
            onSelect: () => void closeProject(),
          },
          { kind: 'separator', id: 'sep-file-delete' },
          {
            kind: 'action',
            id: 'file-deleted',
            label:
              deletedProjects.length > 0
                ? `Recently deleted (${deletedProjects.length})…`
                : 'Recently deleted…',
            onSelect: () => openDialog('deleted'),
          },
          {
            kind: 'action',
            id: 'file-delete',
            label: 'Delete project…',
            disabled: !hasActive,
            destructive: true,
            onSelect: () => {
              if (activeProject) {
                void deleteProject(activeProject.id);
              }
            },
          },
        ],
      },
      edit: {
        label: 'Edit',
        items: canvasController
          ? [
              {
                kind: 'action',
                id: 'edit-undo',
                label: 'Undo',
                shortcut: 'Ctrl+Z',
                disabled: !canvasController.canUndo,
                onSelect: canvasController.undo,
              },
              {
                kind: 'action',
                id: 'edit-redo',
                label: 'Redo',
                shortcut: 'Ctrl+Shift+Z',
                disabled: !canvasController.canRedo,
                onSelect: canvasController.redo,
              },
              { kind: 'separator', id: 'sep-edit-selection' },
              {
                kind: 'action',
                id: 'edit-cut',
                label: 'Cut selection',
                shortcut: 'Ctrl+X',
                disabled: !canvasController.hasSelection,
                onSelect: canvasController.cut,
              },
              {
                kind: 'action',
                id: 'edit-copy',
                label: 'Copy selection',
                shortcut: 'Ctrl+C',
                disabled: !canvasController.hasSelection,
                onSelect: canvasController.copy,
              },
              {
                kind: 'action',
                id: 'edit-paste',
                label: 'Paste',
                shortcut: 'Ctrl+V',
                disabled: !canvasController.canPaste,
                onSelect: canvasController.paste,
              },
              {
                kind: 'action',
                id: 'edit-duplicate-sel',
                label: 'Duplicate selection',
                disabled: !canvasController.hasSelection,
                onSelect: canvasController.duplicateSelection,
              },
              {
                kind: 'action',
                id: 'edit-delete-sel',
                label: 'Delete selection',
                shortcut: 'Del',
                disabled: !canvasController.hasSelection,
                destructive: true,
                onSelect: canvasController.deleteSelection,
              },
              { kind: 'separator', id: 'sep-edit-page' },
              {
                kind: 'action',
                id: 'edit-add-page',
                label: 'Add page after current',
                onSelect: canvasController.addPage,
              },
              {
                kind: 'action',
                id: 'edit-clear-page',
                label: `Clear "${canvasController.activePageTitle}"…`,
                destructive: true,
                onSelect: canvasController.clearPage,
              },
            ]
          : [],
      },
      insert: {
        label: 'Insert',
        items: canvasController
          ? [
              {
                kind: 'action',
                id: 'insert-text',
                label: 'Text box',
                onSelect: canvasController.insertText,
              },
              {
                kind: 'action',
                id: 'insert-equation',
                label: 'Equation…',
                onSelect: canvasController.insertEquation,
              },
              {
                kind: 'action',
                id: 'insert-image',
                label: 'Image…',
                onSelect: canvasController.insertImage,
              },
              {
                kind: 'action',
                id: 'insert-table',
                label: 'Table…',
                onSelect: canvasController.insertTable,
              },
              {
                kind: 'action',
                id: 'insert-link',
                label: 'Web link…',
                onSelect: canvasController.insertLink,
              },
              {
                kind: 'action',
                id: 'insert-shape',
                label: 'Shape…',
                onSelect: canvasController.openShapesPicker,
              },
              { kind: 'separator', id: 'sep-insert-tpl' },
              {
                kind: 'action',
                id: 'insert-templates',
                label: 'Page template & size…',
                onSelect: canvasController.toggleTemplatesPanel,
              },
            ]
          : [],
      },
      view: {
        label: 'View',
        items: [
          { kind: 'heading', id: 'h-nav', label: 'Go to' },
          ...ALL_ROUTES.map((route) => ({
            kind: 'action' as const,
            id: `nav-${route.id}`,
            label: route.label,
            checked: settings.activeRoute === route.id,
            onSelect: () => setActiveRoute(route.id),
          })),
          { kind: 'separator', id: 'sep-panels' },
          { kind: 'heading', id: 'h-panels', label: 'Panels' },
          ...sidebarOptions.map((opt) => ({
            kind: 'action' as const,
            id: `sb-${opt.mode}`,
            label: opt.label,
            checked: settings.panels.sidebarMode === opt.mode,
            onSelect: () => setSidebarMode(opt.mode),
          })),
          {
            kind: 'action',
            id: 'toggle-properties',
            label: settings.panels.propertiesPanelOpen
              ? 'Hide properties panel'
              : 'Show properties panel',
            shortcut: getShortcutCombo(settings.keyboardShortcuts, 'panel.properties'),
            onSelect: togglePropertiesPanel,
          },
          {
            kind: 'action',
            id: 'hide-menubar',
            label: 'Hide menu bar',
            shortcut: getShortcutCombo(settings.keyboardShortcuts, 'panel.menu-bar'),
            onSelect: toggleMenuBar,
          },
          { kind: 'separator', id: 'sep-split' },
          { kind: 'heading', id: 'h-split', label: 'Split screen' },
          ...SPLIT_PRESETS.map((preset) => {
            const currentLayout = activeProject?.workspaceLayout ?? DEFAULT_WORKSPACE_LAYOUT;
            return {
              kind: 'action' as const,
              id: `split-${preset.id}`,
              label: preset.label,
              checked: currentLayout.preset === preset.id,
              disabled: !hasActive,
              onSelect: () => {
                const next = applySplitPreset(currentLayout, preset.id, activeStudioPanel);
                updateActiveProjectLayout(next);
                if (preset.id === 'single') {
                  setActiveRoute(next.primaryStudio);
                } else {
                  setActiveStudioPanel(next.primaryStudio);
                  if (settings.activeRoute === 'home' || settings.activeRoute === 'settings') {
                    setActiveRoute(next.primaryStudio);
                  }
                }
              },
            };
          }),
          {
            kind: 'action',
            id: 'split-swap',
            label: 'Swap split panels',
            shortcut: getShortcutCombo(settings.keyboardShortcuts, 'split.swap'),
            disabled: !hasActive || (activeProject?.workspaceLayout?.preset ?? 'single') === 'single',
            onSelect: () => {
              const currentLayout = activeProject?.workspaceLayout ?? DEFAULT_WORKSPACE_LAYOUT;
              updateActiveProjectLayout(swapSplitPanels(currentLayout));
            },
          },
          {
            kind: 'action',
            id: 'split-equalise',
            label: 'Equalise split panels (50/50)',
            shortcut: getShortcutCombo(settings.keyboardShortcuts, 'split.equalise'),
            disabled: !hasActive || (activeProject?.workspaceLayout?.preset ?? 'single') === 'single',
            onSelect: () => {
              const currentLayout = activeProject?.workspaceLayout ?? DEFAULT_WORKSPACE_LAYOUT;
              updateActiveProjectLayout(equaliseSplit(currentLayout));
            },
          },
          { kind: 'separator', id: 'sep-toolbar' },
          { kind: 'heading', id: 'h-toolbar', label: 'Quick toolbar' },
          {
            kind: 'action',
            id: 'tb-toggle',
            label: settings.quickToolbar.visible ? 'Hide quick toolbar' : 'Show quick toolbar',
            shortcut: getShortcutCombo(settings.keyboardShortcuts, 'toolbar.toggle'),
            onSelect: () =>
              updateQuickToolbar((prev) => ({ ...prev, visible: !prev.visible })),
          },
          ...(['floating', 'top', 'bottom', 'left', 'right'] as ToolbarDockEdge[]).map((edge) => ({
            kind: 'action' as const,
            id: `tb-dock-${edge}`,
            label: edge === 'floating' ? 'Toolbar: Floating' : `Toolbar: Dock ${edge}`,
            checked: settings.quickToolbar.dockEdge === edge,
            onSelect: () => updateQuickToolbar((prev) => snapToolbarToEdge(prev, edge)),
          })),
          {
            kind: 'action',
            id: 'tb-customise',
            label: 'Customise quick toolbar…',
            onSelect: openCustomiseToolbarDialog,
          },
          {
            kind: 'action',
            id: 'open-shortcuts',
            label: 'Keyboard shortcuts…',
            shortcut: getShortcutCombo(settings.keyboardShortcuts, 'toolbar.shortcuts'),
            onSelect: openShortcutsDialog,
          },
          { kind: 'separator', id: 'sep-theme' },
          { kind: 'heading', id: 'h-theme', label: 'Theme' },
          ...themeOptions.map((opt) => ({
            kind: 'action' as const,
            id: `theme-${opt.mode}`,
            label: opt.label,
            checked: settings.themeMode === opt.mode,
            onSelect: () => setThemeMode(opt.mode),
          })),
          { kind: 'separator', id: 'sep-density' },
          ...densityOptions.map((opt) => ({
            kind: 'action' as const,
            id: `density-${opt.mode}`,
            label: opt.label,
            checked: settings.density === opt.mode,
            onSelect: () => setDensity(opt.mode),
          })),
        ],
      },
      settings: {
        label: 'Settings',
        items: [
          {
            kind: 'action',
            id: 'open-settings',
            label: 'Open settings',
            checked: settings.activeRoute === 'settings',
            onSelect: () => setActiveRoute('settings'),
          },
          { kind: 'separator', id: 'sep-reset' },
          {
            kind: 'action',
            id: 'reset-layout',
            label: 'Reset panel layout…',
            onSelect: () =>
              requestConfirmation({
                title: 'Reset panel layout?',
                message:
                  'This restores the menu bar, full sidebar, and default properties panel width.',
                confirmLabel: 'Reset layout',
                destructive: false,
                onConfirm: resetPanelLayout,
              }),
          },
          {
            kind: 'action',
            id: 'reset-colours',
            label: 'Reset theme colours…',
            destructive: true,
            onSelect: () =>
              requestConfirmation({
                title: 'Reset theme colours?',
                message:
                  'All custom colour overrides for the active theme will be restored to defaults. You can undo this afterwards.',
                confirmLabel: 'Reset colours',
                destructive: true,
                onConfirm: resetAllColours,
              }),
          },
          {
            kind: 'action',
            id: 'reset-all',
            label: 'Reset all settings…',
            destructive: true,
            onSelect: () =>
              requestConfirmation({
                title: 'Reset all settings?',
                message:
                  'This resets the app name, theme, colours, density, text size, scale, and panel layout. You can undo this afterwards.',
                confirmLabel: 'Reset all',
                destructive: true,
                onConfirm: resetAllSettings,
              }),
          },
          { kind: 'separator', id: 'sep-about' },
          {
            kind: 'action',
            id: 'open-about',
            label: `About ${settings.appName}`,
            onSelect: openAboutDialog,
          },
        ],
      },
    };
  }, [
    activeProject,
    recentProjects,
    deletedProjects.length,
    openDialog,
    openProject,
    saveNow,
    createManualSnapshot,
    duplicateProject,
    closeProject,
    deleteProject,
    canvasController,
    dataController,
    activeStudioPanel,
    updateActiveProjectLayout,
    settings,
    setActiveRoute,
    setActiveStudioPanel,
    setSidebarMode,
    togglePropertiesPanel,
    toggleMenuBar,
    updateQuickToolbar,
    openCustomiseToolbarDialog,
    openShortcutsDialog,
    openExportDialog,
    saveMathspaceFile,
    openMathspaceFile,
    setThemeMode,
    setDensity,
    requestConfirmation,
    resetPanelLayout,
    resetAllColours,
    resetAllSettings,
    openAboutDialog,
  ]);

  useEffect(() => {
    if (!openMenu) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const keyToFocus = openMenu;
        setOpenMenu(null);
        triggerRefs.current[keyToFocus]?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  useEffect(() => {
    if (openMenu && menuPanelRef.current) {
      const firstItem = menuPanelRef.current.querySelector<HTMLButtonElement>(
        '[role="menuitem"]:not([disabled])',
      );
      firstItem?.focus();
    }
  }, [openMenu]);

  const menuKeys: MenuKey[] = canvasController
    ? ['file', 'edit', 'insert', 'view', 'settings']
    : ['file', 'view', 'settings'];

  const handleMenuBarKeyDown = (event: React.KeyboardEvent, key: MenuKey) => {
    const idx = menuKeys.indexOf(key);
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const nextKey = menuKeys[(idx + 1) % menuKeys.length];
      triggerRefs.current[nextKey]?.focus();
      if (openMenu) setOpenMenu(nextKey);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const prevKey = menuKeys[(idx - 1 + menuKeys.length) % menuKeys.length];
      triggerRefs.current[prevKey]?.focus();
      if (openMenu) setOpenMenu(prevKey);
    } else if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setOpenMenu(key);
    }
  };

  const handleMenuListKeyDown = (event: React.KeyboardEvent, key: MenuKey) => {
    const panel = menuPanelRef.current;
    if (!panel) return;
    const items = Array.from(
      panel.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])'),
    );
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      const nextKey = menuKeys[(menuKeys.indexOf(key) + 1) % menuKeys.length];
      setOpenMenu(nextKey);
      triggerRefs.current[nextKey]?.focus();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const prevKey = menuKeys[(menuKeys.indexOf(key) - 1 + menuKeys.length) % menuKeys.length];
      setOpenMenu(prevKey);
      triggerRefs.current[prevKey]?.focus();
    }
  };

  return (
    <header
      ref={barRef}
      className="relative flex items-center justify-between gap-1 sm:gap-2 border-b px-1.5 sm:px-3 shrink-0 min-h-[44px]"
      style={{
        zIndex: 'var(--z-header)',
        backgroundColor: 'var(--color-toolbar)',
        borderColor: 'var(--color-border)',
        color: 'var(--color-text)',
      }}
    >
      <div className="flex items-center gap-0.5 sm:gap-1 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileDrawer}
          aria-label="Open navigation menu"
          aria-expanded={mobileDrawerOpen}
          className="md:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] shrink-0 control-surface app-transition cursor-pointer"
          style={{ color: 'var(--color-text)' }}
        >
          <Menu
            style={{ width: 'var(--toolbar-icon-size)', height: 'var(--toolbar-icon-size)' }}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={() => setActiveRoute('home')}
          aria-label={`Go to ${settings.appName} Home`}
          className="inline-flex items-center gap-2 px-1 sm:px-2 min-h-[44px] shrink-0 control-surface app-transition cursor-pointer"
          style={{ color: 'var(--color-text)' }}
        >
          <Logo size={24} className="shrink-0" />
          <span className="hidden min-[560px]:inline text-sm font-bold whitespace-nowrap truncate max-w-[160px] lg:max-w-[240px]">
            {settings.appName}
          </span>
        </button>

        <nav aria-label="Application menu bar" className="flex items-center">
          <div role="menubar" className="flex items-center">
            {menuKeys.map((key) => {
              const def = menuDefinitions[key];
              const isOpen = openMenu === key;
              return (
                <div key={key} className="relative">
                  <button
                    ref={(el) => {
                      triggerRefs.current[key] = el;
                    }}
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={isOpen}
                    onClick={() => setOpenMenu(isOpen ? null : key)}
                    onMouseEnter={() => {
                      if (openMenu && openMenu !== key) {
                        setOpenMenu(key);
                      }
                    }}
                    onKeyDown={(event) => handleMenuBarKeyDown(event, key)}
                    className="inline-flex items-center justify-center px-2.5 sm:px-3 min-h-[44px] text-sm font-medium control-surface app-transition whitespace-nowrap cursor-pointer"
                    style={{
                      backgroundColor: isOpen ? 'var(--color-hover-surface)' : 'transparent',
                      color: 'var(--color-text)',
                    }}
                  >
                    {def.label}
                  </button>

                  {isOpen ? (
                    <div
                      ref={menuPanelRef}
                      role="menu"
                      aria-label={def.label}
                      onKeyDown={(event) => handleMenuListKeyDown(event, key)}
                      className="fixed sm:absolute left-2 sm:left-0 top-[44px] sm:top-full sm:mt-0.5 min-w-[248px] max-w-[calc(100vw-16px)] max-h-[75dvh] overflow-y-auto border py-1.5 panel-surface"
                      style={{
                        zIndex: 'var(--z-menu)',
                        backgroundColor: 'var(--color-surface)',
                        borderColor: 'var(--color-strong-border)',
                        color: 'var(--color-text)',
                      }}
                    >
                      {def.items.map((item) => {
                        if (item.kind === 'separator') {
                          return (
                            <div
                              key={item.id}
                              role="separator"
                              className="my-1 border-t"
                              style={{ borderColor: 'var(--color-border)' }}
                            />
                          );
                        }
                        if (item.kind === 'heading') {
                          return (
                            <div
                              key={item.id}
                              className="px-3 pt-1.5 pb-1 text-xs font-semibold"
                              style={{ color: 'var(--color-muted-text)' }}
                            >
                              {item.label}
                            </div>
                          );
                        }
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="menuitem"
                            disabled={item.disabled}
                            onClick={() => {
                              setOpenMenu(null);
                              item.onSelect?.();
                            }}
                            className="w-full flex items-center justify-between gap-4 px-3 min-h-[44px] sm:min-h-[36px] text-left text-sm app-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                            style={{
                              color: item.destructive
                                ? 'var(--color-accent)'
                                : 'var(--color-text)',
                            }}
                            onMouseEnter={(e) => {
                              if (!item.disabled) {
                                e.currentTarget.style.backgroundColor =
                                  'var(--color-hover-surface)';
                              }
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.backgroundColor = 'transparent';
                            }}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span className="w-4 h-4 inline-flex items-center justify-center shrink-0">
                                {item.checked ? (
                                  <Check
                                    size={15}
                                    aria-hidden="true"
                                    style={{ color: 'var(--color-primary)' }}
                                  />
                                ) : null}
                              </span>
                              <span className="truncate max-w-[190px]">{item.label}</span>
                            </span>
                            {item.shortcut ? (
                              <span
                                className="text-xs shrink-0 hidden sm:inline tabular-nums"
                                style={{ color: 'var(--color-muted-text)' }}
                              >
                                {item.shortcut}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </nav>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <PwaHeaderActions />
        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
          aria-pressed={isFullscreen}
          title={isFullscreen ? 'Exit full screen' : 'Full screen'}
          className="inline-flex items-center justify-center gap-1.5 px-2 min-h-[44px] min-w-[44px] text-sm font-medium control-surface app-transition cursor-pointer whitespace-nowrap"
          style={{
            backgroundColor: isFullscreen ? 'var(--color-hover-surface)' : 'transparent',
            color: 'var(--color-text)',
          }}
        >
          {isFullscreen ? (
            <Minimize2
              style={{ width: 'var(--toolbar-icon-size)', height: 'var(--toolbar-icon-size)' }}
              aria-hidden="true"
            />
          ) : (
            <Maximize2
              style={{ width: 'var(--toolbar-icon-size)', height: 'var(--toolbar-icon-size)' }}
              aria-hidden="true"
            />
          )}
          <span className="hidden xl:inline">{isFullscreen ? 'Exit full screen' : 'Full screen'}</span>
        </button>
        <button
          type="button"
          onClick={togglePropertiesPanel}
          aria-label={
            settings.panels.propertiesPanelOpen
              ? 'Hide properties panel'
              : 'Show properties panel'
          }
          aria-pressed={settings.panels.propertiesPanelOpen}
          title={
            settings.panels.propertiesPanelOpen
              ? 'Hide properties panel (Ctrl+Alt+P)'
              : 'Show properties panel (Ctrl+Alt+P)'
          }
          className="inline-flex items-center justify-center gap-1.5 px-2 min-h-[44px] min-w-[44px] text-sm font-medium control-surface app-transition cursor-pointer whitespace-nowrap"
          style={{
            backgroundColor: settings.panels.propertiesPanelOpen
              ? 'var(--color-hover-surface)'
              : 'transparent',
            color: 'var(--color-text)',
          }}
        >
          {settings.panels.propertiesPanelOpen ? (
            <PanelRightClose
              style={{ width: 'var(--toolbar-icon-size)', height: 'var(--toolbar-icon-size)' }}
              aria-hidden="true"
            />
          ) : (
            <PanelRight
              style={{ width: 'var(--toolbar-icon-size)', height: 'var(--toolbar-icon-size)' }}
              aria-hidden="true"
            />
          )}
          <span className="hidden lg:inline">Properties</span>
        </button>
      </div>
    </header>
  );
}
