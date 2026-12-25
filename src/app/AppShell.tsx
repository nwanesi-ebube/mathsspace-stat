import { Menu, PanelTop } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { AboutDialog } from '../components/AboutDialog.tsx';
import { ActiveProjectBar } from '../components/ActiveProjectBar.tsx';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import {
  QuickToolbar,
  QuickToolbarCustomiseModal,
} from '../components/layout/QuickToolbar.tsx';
import { ShortcutsDialog } from '../components/layout/ShortcutsDialog.tsx';
import { ProjectDialogs } from '../components/ProjectDialogs.tsx';
import {
  ProjectExportDialogs,
  ProjectPropertiesDialog,
} from '../components/ProjectExportDialogs.tsx';
import { ToastHost } from '../components/ToastHost.tsx';
import {
  DEFAULT_WORKSPACE_LAYOUT,
  applySplitPreset,
  equaliseSplit,
  matchShortcutEvent,
  setSplitDirection,
  swapSplitPanels,
} from '../engines/layout/index.ts';
import { useSettings } from '../settings/SettingsContext.tsx';
import { getDesktopBridge } from '../storage/index.ts';
import { useProjects } from './ProjectContext.tsx';
import { PropertiesPanel } from './PropertiesPanel.tsx';
import { Sidebar } from './Sidebar.tsx';
import { StatusBar } from './StatusBar.tsx';
import { TopMenuBar } from './TopMenuBar.tsx';

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    settings,
    activeStudioPanel,
    setActiveRoute,
    setActiveStudioPanel,
    toggleMenuBar,
    cycleSidebarMode,
    togglePropertiesPanel,
    updateQuickToolbar,
    openShortcutsDialog,
    openAboutDialog,
    pushToast,
  } = useSettings();
  const { openDialog, saveNow, saveMathspaceFile, activeProject, updateActiveProjectLayout } =
    useProjects();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Connect Electron desktop application menu accelerators (Ctrl+N, Ctrl+O, Ctrl+S, etc.).
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    return bridge.onMenuAction((action) => {
      switch (action) {
        case 'new-project':
          openDialog('new');
          break;
        case 'open-project':
          openDialog('open');
          break;
        case 'save-project':
          if (activeProject) void saveNow();
          break;
        case 'save-as-project':
          void saveMathspaceFile('save-as');
          break;
        case 'about':
          openAboutDialog();
          break;
      }
    });
  }, [activeProject, openAboutDialog, openDialog, saveMathspaceFile, saveNow]);

  // Global editable keyboard shortcut dispatcher.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditingText = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.tagName === 'MATH-FIELD' ||
            target.isContentEditable),
      );

      const actionId = matchShortcutEvent(settings.keyboardShortcuts, event, isEditingText);
      if (!actionId) return;

      const currentLayout = activeProject?.workspaceLayout ?? DEFAULT_WORKSPACE_LAYOUT;

      const applyPreset = (
        preset: 'single' | 'graph-data' | 'graph-reference' | 'graph-writing' | 'writing-reference',
      ) => {
        if (activeProject) {
          const next = applySplitPreset(currentLayout, preset, activeStudioPanel);
          updateActiveProjectLayout(next);
          if (preset === 'single') {
            setActiveRoute(next.primaryStudio);
          } else {
            setActiveStudioPanel(next.primaryStudio);
            if (settings.activeRoute === 'home' || settings.activeRoute === 'settings') {
              setActiveRoute(next.primaryStudio);
            }
          }
        } else {
          pushToast('Open a project to use split screen layouts.');
        }
      };

      event.preventDefault();
      switch (actionId) {
        case 'project.save':
          if (activeProject) void saveNow();
          break;
        case 'project.open':
          openDialog('open');
          break;
        case 'project.new':
          openDialog('new');
          break;
        case 'nav.home':
          setActiveRoute('home');
          break;
        case 'nav.graph':
          setActiveRoute('graph');
          break;
        case 'nav.data':
          setActiveRoute('data');
          break;
        case 'nav.writing':
          setActiveRoute('writing');
          break;
        case 'nav.reference':
          setActiveRoute('reference');
          break;
        case 'nav.settings':
          setActiveRoute('settings');
          break;
        case 'split.single':
          applyPreset('single');
          break;
        case 'split.graph-data':
          applyPreset('graph-data');
          break;
        case 'split.graph-reference':
          applyPreset('graph-reference');
          break;
        case 'split.graph-writing':
          applyPreset('graph-writing');
          break;
        case 'split.writing-reference':
          applyPreset('writing-reference');
          break;
        case 'split.swap':
          if (activeProject && currentLayout.preset !== 'single') {
            updateActiveProjectLayout(swapSplitPanels(currentLayout));
          }
          break;
        case 'split.equalise':
          if (activeProject && currentLayout.preset !== 'single') {
            updateActiveProjectLayout(equaliseSplit(currentLayout));
          }
          break;
        case 'split.toggle-direction':
          if (activeProject && currentLayout.preset !== 'single') {
            updateActiveProjectLayout(
              setSplitDirection(
                currentLayout,
                currentLayout.direction === 'horizontal' ? 'vertical' : 'horizontal',
              ),
            );
          }
          break;
        case 'split.fullscreen':
          if (document.fullscreenElement) {
            void document.exitFullscreen?.().catch(() => undefined);
          } else {
            void document.documentElement.requestFullscreen?.().catch(() => undefined);
          }
          break;
        case 'toolbar.toggle':
          updateQuickToolbar((prev) => ({ ...prev, visible: !prev.visible }));
          break;
        case 'toolbar.collapse':
          updateQuickToolbar((prev) => ({ ...prev, collapsed: !prev.collapsed }));
          break;
        case 'toolbar.shortcuts':
          openShortcutsDialog();
          break;
        case 'panel.menu-bar':
          toggleMenuBar();
          break;
        case 'panel.sidebar':
          cycleSidebarMode();
          break;
        case 'panel.properties':
          togglePropertiesPanel();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeProject,
    activeStudioPanel,
    cycleSidebarMode,
    openDialog,
    openShortcutsDialog,
    pushToast,
    saveNow,
    setActiveRoute,
    setActiveStudioPanel,
    settings.activeRoute,
    settings.keyboardShortcuts,
    toggleMenuBar,
    togglePropertiesPanel,
    updateActiveProjectLayout,
    updateQuickToolbar,
  ]);

  return (
    <div
      className="h-dvh w-full max-w-full overflow-hidden flex flex-col"
      style={{
        backgroundColor: 'var(--color-background)',
        color: 'var(--color-text)',
      }}
    >
      <a href="#main-workspace" className="skip-link">
        Skip to workspace
      </a>

      {settings.panels.menuBarVisible ? (
        <TopMenuBar
          onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
          mobileDrawerOpen={mobileDrawerOpen}
        />
      ) : (
        <div
          className="flex items-center justify-between gap-2 px-2 border-b shrink-0 min-h-[44px]"
          style={{
            backgroundColor: 'var(--color-toolbar)',
            borderColor: 'var(--color-border)',
          }}
        >
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Open navigation menu"
            className="md:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] control-surface app-transition cursor-pointer"
            style={{ color: 'var(--color-text)' }}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={toggleMenuBar}
            aria-label="Show menu bar"
            className="ml-auto inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-semibold control-surface app-transition cursor-pointer whitespace-nowrap"
            style={{ color: 'var(--color-primary)' }}
          >
            <PanelTop size={15} aria-hidden="true" />
            <span>Show menu bar</span>
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0 w-full max-w-full overflow-hidden">
        <Sidebar
          mobileOpen={mobileDrawerOpen}
          onCloseMobile={() => setMobileDrawerOpen(false)}
        />

        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <ActiveProjectBar />
          {/* Top-docked Quick Toolbar reserves its own layout space */}
          <QuickToolbar edgeFilter="top" />

          <div className="flex-1 min-w-0 min-h-0 flex flex-row overflow-hidden">
            {/* Left-docked Quick Toolbar reserves its own layout space */}
            <QuickToolbar edgeFilter="left" />

            <main
              id="main-workspace"
              tabIndex={-1}
              className="flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col focus:outline-none"
              style={{
                backgroundColor: 'var(--color-background)',
              }}
            >
              {children}
            </main>

            {/* Right-docked Quick Toolbar reserves its own layout space */}
            <QuickToolbar edgeFilter="right" />
          </div>

          {/* Bottom-docked Quick Toolbar reserves its own layout space */}
          <QuickToolbar edgeFilter="bottom" />
        </div>

        <PropertiesPanel />
      </div>

      {/* Floating Quick Toolbar stays fixed above workspace and clamped to viewport */}
      <QuickToolbar edgeFilter="floating" />

      <StatusBar />

      <ProjectDialogs />
      <ProjectExportDialogs />
      <ProjectPropertiesDialog />
      <ConfirmDialog />
      <AboutDialog />
      <ShortcutsDialog />
      <QuickToolbarCustomiseModal />
      <ToastHost />
    </div>
  );
}
