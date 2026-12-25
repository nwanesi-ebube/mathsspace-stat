import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Columns2,
  Download,
  Equal,
  EyeOff,
  FilePlus2,
  GripHorizontal,
  GripVertical,
  ImagePlus,
  Keyboard,
  LayoutGrid,
  LineChart,
  Link2,
  Maximize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PanelTop,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Save,
  Shapes,
  Sigma,
  Sliders,
  Star,
  Table2,
  Trash2,
  Type,
  Undo2,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useProjects } from '../../app/ProjectContext.tsx';
import {
  DEFAULT_WORKSPACE_LAYOUT,
  QUICK_TOOLS,
  STUDIO_LABELS,
  applySplitPreset,
  applyToolbarSetup,
  clampToolbarPosition,
  deleteToolbarSetup,
  equaliseSplit,
  getQuickToolById,
  getToolsForStudio,
  moveToolInOrder,
  recordRecentTool,
  saveToolbarSetup,
  setSplitDirection,
  snapToolbarToEdge,
  swapSplitPanels,
  toggleFavouriteTool,
  toggleHiddenTool,
  type QuickToolDefinition,
  type ToolbarDockEdge,
} from '../../engines/layout/index.ts';
import { useSettings } from '../../settings/SettingsContext.tsx';
import { Modal } from '../Modal.tsx';

function ToolIcon({ id, size = 16 }: { id: string; size?: number }) {
  switch (id) {
    case 'writing.undo':
      return <Undo2 size={size} aria-hidden="true" />;
    case 'writing.redo':
      return <Redo2 size={size} aria-hidden="true" />;
    case 'writing.text':
      return <Type size={size} aria-hidden="true" />;
    case 'writing.equation':
      return <Sigma size={size} aria-hidden="true" />;
    case 'writing.shape':
      return <Shapes size={size} aria-hidden="true" />;
    case 'writing.image':
      return <ImagePlus size={size} aria-hidden="true" />;
    case 'writing.table':
      return <Table2 size={size} aria-hidden="true" />;
    case 'writing.link':
      return <Link2 size={size} aria-hidden="true" />;
    case 'writing.templates':
      return <LayoutGrid size={size} aria-hidden="true" />;
    case 'writing.add-page':
      return <FilePlus2 size={size} aria-hidden="true" />;
    case 'data.import':
      return <Upload size={size} aria-hidden="true" />;
    case 'data.export-csv':
    case 'data.export-xlsx':
      return <Download size={size} aria-hidden="true" />;
    case 'data.print':
      return <Printer size={size} aria-hidden="true" />;
    case 'graph.new-graph':
      return <LineChart size={size} aria-hidden="true" />;
    case 'graph.split-data':
    case 'graph.split-writing':
    case 'graph.split-reference':
    case 'reference.split-writing':
    case 'reference.split-graph':
      return <Columns2 size={size} aria-hidden="true" />;
    case 'workspace.save':
      return <Save size={size} aria-hidden="true" />;
    case 'workspace.swap':
      return <ArrowLeftRight size={size} aria-hidden="true" />;
    case 'workspace.equalise':
      return <Equal size={size} aria-hidden="true" />;
    case 'workspace.direction':
      return <Columns2 size={size} aria-hidden="true" />;
    case 'workspace.fullscreen':
      return <Maximize2 size={size} aria-hidden="true" />;
    case 'workspace.shortcuts':
      return <Keyboard size={size} aria-hidden="true" />;
    default:
      return <Sliders size={size} aria-hidden="true" />;
  }
}

interface ContextMenuState {
  toolId: string;
  x: number;
  y: number;
}

const DOCK_OPTIONS: { edge: ToolbarDockEdge; label: string; icon: React.ReactNode }[] = [
  { edge: 'floating', label: 'Float', icon: <GripHorizontal size={13} aria-hidden="true" /> },
  { edge: 'top', label: 'Dock top', icon: <PanelTop size={13} aria-hidden="true" /> },
  { edge: 'bottom', label: 'Dock bottom', icon: <PanelBottom size={13} aria-hidden="true" /> },
  { edge: 'left', label: 'Dock left', icon: <PanelLeft size={13} aria-hidden="true" /> },
  { edge: 'right', label: 'Dock right', icon: <PanelRight size={13} aria-hidden="true" /> },
];

export function QuickToolbar({ edgeFilter }: { edgeFilter: ToolbarDockEdge }) {
  const {
    settings,
    activeStudioPanel,
    setActiveRoute,
    updateQuickToolbar,
    openShortcutsDialog,
    openCustomiseToolbarDialog,
    pushToast,
  } = useSettings();
  const {
    activeProject,
    saveNow,
    canvasController,
    dataController,
    updateActiveProjectLayout,
  } = useProjects();

  const config = settings.quickToolbar;
  const toolbarRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  // Render only in the slot matching the current dock edge.
  const shouldRenderHere = config.visible && config.dockEdge === edgeFilter;
  const isFloating = edgeFilter === 'floating';
  const isVertical = isFloating
    ? config.orientation === 'vertical'
    : edgeFilter === 'left' || edgeFilter === 'right';

  const clampCurrentFloatingPos = useCallback(() => {
    if (!isFloating || !toolbarRef.current || typeof window === 'undefined') return;
    const rect = toolbarRef.current.getBoundingClientRect();
    const clamped = clampToolbarPosition(
      config.floatingPos,
      { width: rect.width || 240, height: rect.height || 52 },
      { width: window.innerWidth, height: window.innerHeight },
    );
    if (clamped.x !== config.floatingPos.x || clamped.y !== config.floatingPos.y) {
      updateQuickToolbar((prev) => ({ ...prev, floatingPos: clamped }));
    }
  }, [config.floatingPos, isFloating, updateQuickToolbar]);

  // Keep floating toolbar strictly on screen on mount, resize, rotate, and size changes.
  useLayoutEffect(() => {
    if (!shouldRenderHere || !isFloating) return;
    clampCurrentFloatingPos();
  }, [shouldRenderHere, isFloating, config.collapsed, config.orientation, activeStudioPanel, clampCurrentFloatingPos]);

  useEffect(() => {
    if (!shouldRenderHere || !isFloating) return;
    const onResize = () => clampCurrentFloatingPos();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    const el = toolbarRef.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(onResize);
      observer.observe(el);
    }
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      observer?.disconnect();
    };
  }, [shouldRenderHere, isFloating, clampCurrentFloatingPos]);

  // Close right-click tool settings popover on outside click or Escape.
  useEffect(() => {
    if (!contextMenu) return;
    const onDown = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const executeTool = useCallback(
    (toolId: string) => {
      updateQuickToolbar((prev) => recordRecentTool(prev, toolId));
      const layout = activeProject?.workspaceLayout ?? DEFAULT_WORKSPACE_LAYOUT;

      const applyPresetAndGo = (preset: 'graph-data' | 'graph-writing' | 'graph-reference' | 'writing-reference') => {
        if (activeProject) {
          updateActiveProjectLayout(applySplitPreset(layout, preset, activeStudioPanel));
        }
        if (settings.activeRoute === 'home' || settings.activeRoute === 'settings') {
          setActiveRoute(preset.startsWith('graph') ? 'graph' : 'writing');
        }
      };

      switch (toolId) {
        case 'writing.undo':
          if (canvasController) canvasController.undo();
          else { setActiveRoute('writing'); pushToast('Opened Writing Studio for Undo.'); }
          break;
        case 'writing.redo':
          if (canvasController) canvasController.redo();
          else { setActiveRoute('writing'); pushToast('Opened Writing Studio for Redo.'); }
          break;
        case 'writing.text':
          if (canvasController) canvasController.insertText();
          else { setActiveRoute('writing'); pushToast('Open Writing Studio to insert a text box.'); }
          break;
        case 'writing.equation':
          if (canvasController) canvasController.insertEquation();
          else { setActiveRoute('writing'); pushToast('Open Writing Studio to insert an equation.'); }
          break;
        case 'writing.shape':
          if (canvasController) canvasController.openShapesPicker();
          else { setActiveRoute('writing'); pushToast('Open Writing Studio to insert a shape.'); }
          break;
        case 'writing.image':
          if (canvasController) canvasController.insertImage();
          else { setActiveRoute('writing'); pushToast('Open Writing Studio to insert an image.'); }
          break;
        case 'writing.table':
          if (canvasController) canvasController.insertTable();
          else { setActiveRoute('writing'); pushToast('Open Writing Studio to insert a table.'); }
          break;
        case 'writing.link':
          if (canvasController) canvasController.insertLink();
          else { setActiveRoute('writing'); pushToast('Open Writing Studio to insert a link.'); }
          break;
        case 'writing.templates':
          if (canvasController) canvasController.toggleTemplatesPanel();
          else { setActiveRoute('writing'); pushToast('Open Writing Studio to change templates.'); }
          break;
        case 'writing.add-page':
          if (canvasController) canvasController.addPage();
          else { setActiveRoute('writing'); pushToast('Open Writing Studio to add a page.'); }
          break;
        case 'data.import':
          if (dataController) dataController.openImport();
          else { setActiveRoute('data'); pushToast('Opened Data Studio to import a spreadsheet.'); }
          break;
        case 'data.export-csv':
          if (dataController?.hasActiveDataset) dataController.exportCsv();
          else { setActiveRoute('data'); pushToast('Select a dataset in Data Studio to export CSV.'); }
          break;
        case 'data.export-xlsx':
          if (dataController?.hasActiveDataset) dataController.exportXlsx();
          else { setActiveRoute('data'); pushToast('Select a dataset in Data Studio to export XLSX.'); }
          break;
        case 'data.print':
          if (dataController?.hasActiveDataset) dataController.printFrequencyTable();
          else { setActiveRoute('data'); pushToast('Select a dataset in Data Studio to print.'); }
          break;
        case 'graph.new-graph':
          setActiveRoute('graph');
          break;
        case 'graph.split-data':
          applyPresetAndGo('graph-data');
          break;
        case 'graph.split-writing':
        case 'reference.split-graph':
          applyPresetAndGo(toolId === 'graph.split-writing' ? 'graph-writing' : 'graph-reference');
          break;
        case 'graph.split-reference':
          applyPresetAndGo('graph-reference');
          break;
        case 'reference.split-writing':
          applyPresetAndGo('writing-reference');
          break;
        case 'workspace.save':
          if (activeProject) void saveNow();
          else pushToast('Open or create a project first to save.');
          break;
        case 'workspace.swap':
          if (activeProject && layout.preset !== 'single') {
            updateActiveProjectLayout(swapSplitPanels(layout));
          } else {
            pushToast('Choose a split layout first to swap panels.');
          }
          break;
        case 'workspace.equalise':
          if (activeProject && layout.preset !== 'single') {
            updateActiveProjectLayout(equaliseSplit(layout));
          } else {
            pushToast('Choose a split layout first to equalise panels.');
          }
          break;
        case 'workspace.direction':
          if (activeProject && layout.preset !== 'single') {
            updateActiveProjectLayout(
              setSplitDirection(layout, layout.direction === 'horizontal' ? 'vertical' : 'horizontal'),
            );
          } else {
            pushToast('Choose a split layout first to rotate panels.');
          }
          break;
        case 'workspace.fullscreen':
          if (document.fullscreenElement) {
            void document.exitFullscreen?.().catch(() => undefined);
          } else {
            void document.documentElement.requestFullscreen?.().catch(() => undefined);
          }
          break;
        case 'workspace.shortcuts':
          openShortcutsDialog();
          break;
      }
    },
    [
      activeProject,
      activeStudioPanel,
      canvasController,
      dataController,
      openShortcutsDialog,
      pushToast,
      saveNow,
      setActiveRoute,
      settings.activeRoute,
      updateActiveProjectLayout,
      updateQuickToolbar,
    ],
  );

  const handleDragPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isFloating) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: config.floatingPos.x,
      originY: config.floatingPos.y,
    };
    setDragging(true);
  };

  const handleDragPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !toolbarRef.current) return;
    const rect = toolbarRef.current.getBoundingClientRect();
    const nextPos = clampToolbarPosition(
      {
        x: drag.originX + (event.clientX - drag.startX),
        y: drag.originY + (event.clientY - drag.startY),
      },
      { width: rect.width || 240, height: rect.height || 52 },
      { width: window.innerWidth, height: window.innerHeight },
    );
    updateQuickToolbar((prev) => ({ ...prev, floatingPos: nextPos }));
  };

  const handleDragPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if capture already released.
    }
  };

  const studioTools = useMemo(
    () => getToolsForStudio(activeStudioPanel, config),
    [activeStudioPanel, config],
  );

  const favouriteTools = useMemo(
    () =>
      config.favourites
        .map((id) => getQuickToolById(id))
        .filter((t): t is QuickToolDefinition => Boolean(t)),
    [config.favourites],
  );

  const recentTools = useMemo(
    () =>
      config.recentTools
        .filter((id) => !config.favourites.includes(id))
        .slice(0, 3)
        .map((id) => getQuickToolById(id))
        .filter((t): t is QuickToolDefinition => Boolean(t)),
    [config.favourites, config.recentTools],
  );

  if (!shouldRenderHere) {
    return null;
  }

  const contextTool = contextMenu ? getQuickToolById(contextMenu.toolId) : null;
  const dockBorderClass =
    edgeFilter === 'top'
      ? 'border-b w-full'
      : edgeFilter === 'bottom'
        ? 'border-t w-full'
        : edgeFilter === 'left'
          ? 'border-r h-full'
          : edgeFilter === 'right'
            ? 'border-l h-full'
            : 'border rounded-md shadow-lg';

  const toolbarContent = (
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label={`Quick toolbar — ${STUDIO_LABELS[activeStudioPanel]}`}
      className={`flex ${isVertical ? 'flex-col' : 'flex-row flex-wrap sm:flex-nowrap'} items-center gap-1 p-1.5 ${dockBorderClass} ${
        isFloating ? 'fixed z-40 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-16px)] overflow-auto' : 'shrink-0 overflow-auto'
      }`}
      style={{
        backgroundColor: 'var(--color-toolbar)',
        borderColor: 'var(--color-strong-border)',
        color: 'var(--color-text)',
        left: isFloating ? `${config.floatingPos.x}px` : undefined,
        top: isFloating ? `${config.floatingPos.y}px` : undefined,
      }}
    >
      {/* Drag handle / header */}
      <div
        onPointerDown={handleDragPointerDown}
        onPointerMove={handleDragPointerMove}
        onPointerUp={handleDragPointerUp}
        onPointerCancel={handleDragPointerUp}
        title={isFloating ? 'Drag to move quick toolbar' : 'Quick toolbar (docked)'}
        className={`flex items-center gap-1 px-1 py-0.5 select-none shrink-0 ${
          isFloating ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        } ${isVertical ? 'flex-col' : 'flex-row'}`}
        style={{
          touchAction: isFloating ? 'none' : undefined,
          color: 'var(--color-muted-text)',
        }}
      >
        {isVertical ? (
          <GripVertical size={15} aria-hidden="true" />
        ) : (
          <GripHorizontal size={15} aria-hidden="true" />
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            updateQuickToolbar((prev) => ({ ...prev, collapsed: !prev.collapsed }));
          }}
          title={config.collapsed ? 'Expand quick toolbar' : 'Collapse quick toolbar'}
          aria-label={config.collapsed ? 'Expand quick toolbar' : 'Collapse quick toolbar'}
          className="inline-flex items-center justify-center w-7 h-7 control-surface app-transition cursor-pointer"
          style={{ color: 'var(--color-text)' }}
        >
          {config.collapsed ? (
            isVertical ? <ChevronRight size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />
          ) : isVertical ? (
            <ChevronUp size={14} aria-hidden="true" />
          ) : (
            <ChevronUp size={14} aria-hidden="true" />
          )}
        </button>
      </div>

      {!config.collapsed ? (
        <>
          {/* Favourites */}
          {favouriteTools.length > 0 ? (
            <div
              className={`flex items-center gap-0.5 ${
                isVertical ? 'flex-col border-b pb-1' : 'flex-row border-r pr-1'
              }`}
              style={{ borderColor: 'var(--color-border)' }}
              aria-label="Favourite tools"
            >
              {favouriteTools.map((tool) => (
                <button
                  key={`fav-${tool.id}`}
                  type="button"
                  onClick={() => executeTool(tool.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({ toolId: tool.id, x: e.clientX, y: e.clientY });
                  }}
                  title={`${tool.label} (Favourite — right-click for tool settings)`}
                  aria-label={tool.label}
                  className="inline-flex items-center gap-1 px-2 min-h-[32px] text-xs font-semibold control-surface app-transition cursor-pointer"
                  style={{ color: 'var(--color-primary)' }}
                >
                  <ToolIcon id={tool.id} size={14} />
                  {!isVertical ? <span className="hidden md:inline">{tool.shortLabel}</span> : null}
                </button>
              ))}
            </div>
          ) : null}

          {/* Active studio tools */}
          <div
            className={`flex items-center gap-0.5 ${isVertical ? 'flex-col' : 'flex-row'}`}
            aria-label={`${STUDIO_LABELS[activeStudioPanel]} tools`}
          >
            {studioTools.map((tool) => {
              const isFav = config.favourites.includes(tool.id);
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => executeTool(tool.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({ toolId: tool.id, x: e.clientX, y: e.clientY });
                  }}
                  title={`${tool.label}: ${tool.description} (Right-click to customise)`}
                  aria-label={tool.label}
                  className="relative inline-flex items-center gap-1 px-2 min-h-[32px] text-xs font-medium control-surface app-transition cursor-pointer"
                  style={{ color: 'var(--color-text)' }}
                >
                  <ToolIcon id={tool.id} size={14} />
                  {!isVertical ? <span className="hidden lg:inline">{tool.shortLabel}</span> : null}
                  {isFav ? (
                    <span
                      aria-hidden="true"
                      className="sr-only"
                    >
                      Favourite
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Recent tools */}
          {recentTools.length > 0 && !isVertical ? (
            <div
              className="hidden xl:flex items-center gap-0.5 border-l pl-1"
              style={{ borderColor: 'var(--color-border)' }}
              aria-label="Recent tools"
            >
              <span className="text-[11px] font-semibold px-1" style={{ color: 'var(--color-muted-text)' }}>
                Recent
              </span>
              {recentTools.map((tool) => (
                <button
                  key={`rec-${tool.id}`}
                  type="button"
                  onClick={() => executeTool(tool.id)}
                  title={`Recent: ${tool.label}`}
                  aria-label={`Recent: ${tool.label}`}
                  className="inline-flex items-center justify-center w-8 h-8 control-surface app-transition cursor-pointer"
                  style={{ color: 'var(--color-muted-text)' }}
                >
                  <ToolIcon id={tool.id} size={13} />
                </button>
              ))}
            </div>
          ) : null}

          {/* Customise & hide controls */}
          <div
            className={`flex items-center gap-0.5 ${
              isVertical ? 'flex-col border-t pt-1' : 'flex-row border-l pl-1'
            }`}
            style={{ borderColor: 'var(--color-border)' }}
          >
            {isFloating ? (
              <button
                type="button"
                onClick={() =>
                  updateQuickToolbar((prev) => ({
                    ...prev,
                    orientation: prev.orientation === 'horizontal' ? 'vertical' : 'horizontal',
                  }))
                }
                title={`Switch to ${config.orientation === 'horizontal' ? 'vertical' : 'horizontal'} toolbar`}
                aria-label="Switch toolbar orientation"
                className="inline-flex items-center justify-center w-8 h-8 control-surface app-transition cursor-pointer"
                style={{ color: 'var(--color-text)' }}
              >
                {config.orientation === 'horizontal' ? (
                  <GripVertical size={14} aria-hidden="true" />
                ) : (
                  <GripHorizontal size={14} aria-hidden="true" />
                )}
              </button>
            ) : null}

            <button
              type="button"
              onClick={openCustomiseToolbarDialog}
              title="Customise quick toolbar, favourites & saved setups"
              aria-label="Customise quick toolbar"
              className="inline-flex items-center justify-center w-8 h-8 control-surface app-transition cursor-pointer"
              style={{ color: 'var(--color-text)' }}
            >
              <Sliders size={14} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => updateQuickToolbar((prev) => ({ ...prev, visible: false }))}
              title="Hide quick toolbar (Alt+Shift+T to show again)"
              aria-label="Hide quick toolbar"
              className="inline-flex items-center justify-center w-8 h-8 control-surface app-transition cursor-pointer"
              style={{ color: 'var(--color-muted-text)' }}
            >
              <EyeOff size={14} aria-hidden="true" />
            </button>
          </div>
        </>
      ) : (
        <span className="text-[11px] font-semibold px-1" style={{ color: 'var(--color-muted-text)' }}>
          {isVertical ? 'Tools' : STUDIO_LABELS[activeStudioPanel].replace(' Studio', '')}
        </span>
      )}
    </div>
  );

  return (
    <>
      {toolbarContent}

      {/* Right-click tool settings popover */}
      {contextMenu && contextTool ? (
        <div
          role="menu"
          aria-label={`Tool settings for ${contextTool.label}`}
          onMouseDown={(e) => e.stopPropagation()}
          className="fixed z-50 min-w-[210px] border rounded-md shadow-xl py-1 text-xs"
          style={{
            left: `${Math.min(contextMenu.x, Math.max(8, window.innerWidth - 220))}px`,
            top: `${Math.min(contextMenu.y, Math.max(8, window.innerHeight - 280))}px`,
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        >
          <div
            className="px-3 py-1.5 font-bold border-b"
            style={{ borderColor: 'var(--color-border)' }}
          >
            {contextTool.label}
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              updateQuickToolbar((prev) => toggleFavouriteTool(prev, contextTool.id));
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-left hover:opacity-85 cursor-pointer"
          >
            <Star size={13} aria-hidden="true" />
            <span>
              {config.favourites.includes(contextTool.id)
                ? 'Remove from favourites'
                : 'Add to favourites'}
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              updateQuickToolbar((prev) =>
                moveToolInOrder(prev, activeStudioPanel, contextTool.id, -1),
              );
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-left hover:opacity-85 cursor-pointer"
          >
            <ArrowUp size={13} aria-hidden="true" />
            <span>Move earlier</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              updateQuickToolbar((prev) =>
                moveToolInOrder(prev, activeStudioPanel, contextTool.id, 1),
              );
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-left hover:opacity-85 cursor-pointer"
          >
            <ArrowDown size={13} aria-hidden="true" />
            <span>Move later</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              updateQuickToolbar((prev) => toggleHiddenTool(prev, contextTool.id));
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-left hover:opacity-85 cursor-pointer"
          >
            <EyeOff size={13} aria-hidden="true" />
            <span>Hide this tool</span>
          </button>
          <div className="my-1 border-t" style={{ borderColor: 'var(--color-border)' }} />
          <div className="px-3 py-1 text-[11px] font-semibold" style={{ color: 'var(--color-muted-text)' }}>
            Position toolbar
          </div>
          {DOCK_OPTIONS.map((opt) => (
            <button
              key={opt.edge}
              type="button"
              role="menuitem"
              onClick={() => {
                updateQuickToolbar((prev) => snapToolbarToEdge(prev, opt.edge));
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:opacity-85 cursor-pointer"
              style={{
                color: config.dockEdge === opt.edge ? 'var(--color-primary)' : undefined,
                fontWeight: config.dockEdge === opt.edge ? 700 : 400,
              }}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

export function QuickToolbarCustomiseModal() {
  const {
    settings,
    activeStudioPanel,
    updateQuickToolbar,
    resetQuickToolbar,
    customiseToolbarDialogOpen,
    closeCustomiseToolbarDialog,
    pushToast,
  } = useSettings();
  const [setupName, setSetupName] = useState('');
  const config = settings.quickToolbar;

  return (
    <Modal
      open={customiseToolbarDialogOpen}
      title="Customise quick toolbar"
      onClose={closeCustomiseToolbarDialog}
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <button
            type="button"
            onClick={() => {
              const prevSnapshot = config;
              resetQuickToolbar();
              pushToast('Quick toolbar restored to default.', () => {
                updateQuickToolbar(() => prevSnapshot);
              });
            }}
            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-semibold border control-surface cursor-pointer"
            style={{ borderColor: 'var(--color-strong-border)', color: 'var(--color-text)' }}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>Restore default</span>
          </button>
          <button
            type="button"
            onClick={closeCustomiseToolbarDialog}
            className="inline-flex items-center justify-center px-5 min-h-[40px] text-sm font-semibold control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            Done
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-5 text-sm">
        <div>
          <h3
            className="text-xs font-bold uppercase tracking-wide mb-2"
            style={{ color: 'var(--color-muted-text)' }}
          >
            Position and docking
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {DOCK_OPTIONS.map((opt) => (
              <button
                key={opt.edge}
                type="button"
                onClick={() => updateQuickToolbar((prev) => snapToolbarToEdge(prev, opt.edge))}
                aria-pressed={config.dockEdge === opt.edge}
                className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold border control-surface cursor-pointer"
                style={{
                  backgroundColor:
                    config.dockEdge === opt.edge ? 'var(--color-primary)' : 'transparent',
                  color:
                    config.dockEdge === opt.edge ? 'var(--color-primary-text)' : 'var(--color-text)',
                  borderColor:
                    config.dockEdge === opt.edge ? 'var(--color-primary)' : 'var(--color-border)',
                }}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
          <p className="text-xs mt-1.5" style={{ color: 'var(--color-muted-text)' }}>
            Docked toolbars reserve their own space beside your work instead of covering content.
          </p>
        </div>

        <div>
          <h3
            className="text-xs font-bold uppercase tracking-wide mb-2"
            style={{ color: 'var(--color-muted-text)' }}
          >
            Saved toolbar setups
          </h3>
          <div className="flex flex-wrap gap-2 mb-2">
            <input
              type="text"
              value={setupName}
              onChange={(e) => setSetupName(e.target.value)}
              placeholder="Name this setup (e.g. Exam Marking)"
              className="flex-1 min-w-[180px] px-3 min-h-[38px] text-xs border rounded"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text)',
              }}
            />
            <button
              type="button"
              disabled={!setupName.trim()}
              onClick={() => {
                const id = `setup-${Date.now()}`;
                updateQuickToolbar((prev) => saveToolbarSetup(prev, setupName, id));
                setSetupName('');
                pushToast('Toolbar setup saved.');
              }}
              className="inline-flex items-center gap-1 px-3 min-h-[38px] text-xs font-semibold control-surface cursor-pointer disabled:opacity-45"
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-primary-text)',
              }}
            >
              <Plus size={13} aria-hidden="true" />
              <span>Save setup</span>
            </button>
          </div>
          {config.savedSetups.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
              No saved setups yet. Arrange your tools and favourites, then save them above.
            </p>
          ) : (
            <ul className="divide-y border rounded" style={{ borderColor: 'var(--color-border)' }}>
              {config.savedSetups.map((setup) => (
                <li key={setup.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{setup.name}</div>
                    <div className="text-[11px]" style={{ color: 'var(--color-muted-text)' }}>
                      {setup.dockEdge} · {setup.favourites.length} favourites · {setup.hiddenTools.length} hidden
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQuickToolbar((prev) => applyToolbarSetup(prev, setup.id))}
                      className="px-2.5 min-h-[30px] text-xs font-semibold border control-surface cursor-pointer"
                      style={{ borderColor: 'var(--color-strong-border)' }}
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete setup ${setup.name}`}
                      onClick={() => updateQuickToolbar((prev) => deleteToolbarSetup(prev, setup.id))}
                      className="inline-flex items-center justify-center w-8 h-8 control-surface cursor-pointer"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h3
            className="text-xs font-bold uppercase tracking-wide mb-2"
            style={{ color: 'var(--color-muted-text)' }}
          >
            Tools & favourites ({STUDIO_LABELS[activeStudioPanel]} + shared)
          </h3>
          <ul
            className="divide-y border rounded max-h-[260px] overflow-y-auto"
            style={{ borderColor: 'var(--color-border)' }}
          >
            {QUICK_TOOLS.filter(
              (t) => t.studio === activeStudioPanel || t.studio === 'workspace',
            ).map((tool) => {
              const isFav = config.favourites.includes(tool.id);
              const isHidden = config.hiddenTools.includes(tool.id);
              return (
                <li key={tool.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!isHidden}
                      onChange={() =>
                        updateQuickToolbar((prev) => toggleHiddenTool(prev, tool.id))
                      }
                    />
                    <ToolIcon id={tool.id} size={14} />
                    <span className="text-xs font-medium truncate">{tool.label}</span>
                  </label>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        updateQuickToolbar((prev) =>
                          moveToolInOrder(prev, activeStudioPanel, tool.id, -1),
                        )
                      }
                      aria-label={`Move ${tool.label} up`}
                      className="inline-flex items-center justify-center w-7 h-7 control-surface cursor-pointer"
                    >
                      <ArrowUp size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateQuickToolbar((prev) =>
                          moveToolInOrder(prev, activeStudioPanel, tool.id, 1),
                        )
                      }
                      aria-label={`Move ${tool.label} down`}
                      className="inline-flex items-center justify-center w-7 h-7 control-surface cursor-pointer"
                    >
                      <ArrowDown size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateQuickToolbar((prev) => toggleFavouriteTool(prev, tool.id))
                      }
                      aria-pressed={isFav}
                      aria-label={isFav ? `Unfavourite ${tool.label}` : `Favourite ${tool.label}`}
                      className="inline-flex items-center justify-center w-7 h-7 control-surface cursor-pointer"
                      style={{ color: isFav ? 'var(--color-primary)' : 'var(--color-muted-text)' }}
                    >
                      <Star size={14} fill={isFav ? 'currentColor' : 'none'} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
