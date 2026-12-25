import {
  AlertTriangle,
  BookmarkPlus,
  Crosshair,
  FolderOpen,
  LineChart,
  Link2,
  Link2Off,
  Lock,
  Maximize2,
  Minimize2,
  Move,
  Plus,
  RefreshCw,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  Trash2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useProjects } from '../../app/ProjectContext.tsx';
import { Modal } from '../../components/Modal.tsx';
import {
  applyGraphPresetToConfig,
  clampGraphZoom,
  computeFitGraphView,
  computeZoomAroundAnchor,
  computeZoomToRect,
  createDefaultAxesConfig,
  createDefaultLabelOffsets,
  createDefaultVisualStyle,
  extractGraphPresetFromConfig,
  moveAxisIntersection,
  resetAxesConfig,
} from '../../engines/graphs/annotations.ts';
import {
  computeGraphFromDataset,
  computeGraphFromManualItems,
  createDefaultGraphConfig,
  createFrozenSnapshot,
  getPaperDimensionsMm,
  isFrozenGraphOutOfDate,
  snapshotToDataset,
  validateDatasetForGraph,
} from '../../engines/graphs/compute.ts';
import { computeOverlaySummary } from '../../engines/graphs/overlays.ts';
import {
  GRAPH_TYPE_META,
  SCALE_PRESETS,
  type AxisScaleConfig,
  type GraphAnnotation,
  type GraphDataPoint,
  type GraphLinkMode,
  type GraphOverlaysConfig,
  type GraphPageConfig,
  type GraphPaperOrientation,
  type GraphPaperPreset,
  type GraphPlotMode,
  type GraphToolId,
  type GraphType,
  type GridLineStyle,
  type HandLineEndpoint,
  type ManualPlotItem,
  type OgiveCurveStyle,
  type PictogramSymbol,
  type ScalePreset,
} from '../../engines/graphs/types.ts';
import {
  duplicatePage,
  getActivePages,
  movePage,
  permanentlyDeletePage,
  renamePage,
  reorderPages,
  restoreDeletedPage,
  softDeletePage,
} from '../../engines/ink/pages.ts';
import { formatStatNumber } from '../../engines/statistics/format.ts';
import { useSettings } from '../../settings/SettingsContext.tsx';
import { createDefaultGraphPage, generateId } from '../../storage/projectModel.ts';
import type { ProjectCanvasPage } from '../../types/index.ts';
import { GraphAnnotationToolbar } from './GraphAnnotationToolbar.tsx';
import { GraphPageBar } from './GraphPageBar.tsx';
import { OverlayPanel } from './OverlayPanel.tsx';
import { ScaleCalibrationModal } from './ScaleCalibrationModal.tsx';
import { SpecialChartsSvg } from './SpecialChartsSvg.tsx';
import {
  StatisticalGraphSvg,
  type SelectableGraphLabel,
} from './StatisticalGraphSvg.tsx';

export function GraphStudio() {
  const {
    activeProject,
    openDialog,
    updateActiveProjectGraphPages,
  } = useProjects();
  const {
    settings,
    palette,
    requestConfirmation,
    pushToast,
    setPixelsPerCm,
    setActiveRoute,
    saveGraphPreset,
    deleteGraphPreset,
  } = useSettings();

  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [fitMode, setFitMode] = useState<'fit' | 'calibrated'>('fit');
  const [calibrateOpen, setCalibrateOpen] = useState(false);

  // Day 11 navigation, annotation, selection, preset, and fullscreen state
  const [activeTool, setActiveTool] = useState<GraphToolId>('pointer');
  const [annColour, setAnnColour] = useState('#1F4E8C');
  const [annThickness, setAnnThickness] = useState(2.5);
  const [annOpacity, setAnnOpacity] = useState(1);
  const [selectedAnnotationIds, setSelectedAnnotationIds] = useState<string[]>([]);
  const [selectedLabel, setSelectedLabel] = useState<SelectableGraphLabel | null>(null);
  const [cursorDataCoord, setCursorDataCoord] = useState<GraphDataPoint | null>(null);
  const [viewTransformMap, setViewTransformMap] = useState<
    Record<string, { zoom: number; panX: number; panY: number }>
  >({});
  const [annUndoMap, setAnnUndoMap] = useState<Record<string, GraphAnnotation[][]>>({});
  const [annRedoMap, setAnnRedoMap] = useState<Record<string, GraphAnnotation[][]>>({});
  const [textModal, setTextModal] = useState<{
    mode: 'create' | 'edit';
    kind: 'text' | 'label';
    point: GraphDataPoint;
    annotationId?: string;
    value: string;
  } | null>(null);
  const [presetNameDraft, setPresetNameDraft] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [panActive, setPanActive] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLElement>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    distance: number;
    zoom: number;
    panX: number;
    panY: number;
    midX: number;
    midY: number;
  } | null>(null);
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  const graphPages = useMemo<ProjectCanvasPage[]>(() => {
    if (!activeProject) return [];
    const list = activeProject.graphPages ?? [];
    if (list.length > 0) return list;
    return [createDefaultGraphPage('Graph 1', 0)];
  }, [activeProject]);

  const activePages = useMemo(() => getActivePages(graphPages), [graphPages]);
  const activePage = useMemo(
    () =>
      activePages.find((p) => p.id === activeProject?.activeGraphPageId) ??
      activePages[0] ??
      null,
    [activePages, activeProject?.activeGraphPageId],
  );

  const datasets = activeProject?.datasets ?? [];
  const config = useMemo<GraphPageConfig>(
    () => activePage?.graphConfig ?? createDefaultGraphConfig(),
    [activePage?.graphConfig],
  );
  const axesCfg = config.axes ?? createDefaultAxesConfig();
  const visualStyle = config.style ?? createDefaultVisualStyle();
  const labelOffsets = config.labelOffsets ?? createDefaultLabelOffsets();
  const annotations = config.annotations ?? [];
  const annotationsVisible = config.annotationsVisible ?? true;
  const selectedAnnotations = useMemo(
    () => annotations.filter((a) => selectedAnnotationIds.includes(a.id)),
    [annotations, selectedAnnotationIds],
  );

  const activePageKey = activePage?.id ?? '__default__';
  const view = viewTransformMap[activePageKey] ?? { zoom: 1, panX: 0, panY: 0 };
  const setPageView = useCallback(
    (
      updater:
        | { zoom: number; panX: number; panY: number }
        | ((prev: { zoom: number; panX: number; panY: number }) => {
            zoom: number;
            panX: number;
            panY: number;
          }),
    ) => {
      setViewTransformMap((prevMap) => {
        const current = prevMap[activePageKey] ?? { zoom: 1, panX: 0, panY: 0 };
        const next = typeof updater === 'function' ? updater(current) : updater;
        return {
          ...prevMap,
          [activePageKey]: {
            zoom: clampGraphZoom(next.zoom),
            panX: Number.isFinite(next.panX) ? next.panX : 0,
            panY: Number.isFinite(next.panY) ? next.panY : 0,
          },
        };
      });
    },
    [activePageKey],
  );

  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  const baseSvgSize = useMemo(() => {
    const dims = getPaperDimensionsMm(
      config.paper.preset,
      config.paper.orientation,
      config.paper.widthMm,
      config.paper.heightMm,
    );
    const pxPerCm = Math.max(15, Math.min(120, settings.pixelsPerCm));
    return {
      width: (dims.widthMm / 10) * pxPerCm,
      height: (dims.heightMm / 10) * pxPerCm,
    };
  }, [config.paper, settings.pixelsPerCm]);

  // Clear stale selection when switching pages.
  useEffect(() => {
    setSelectedAnnotationIds([]);
    setSelectedLabel(null);
    setCursorDataCoord(null);
  }, [activePageKey]);

  // Keep latest pages in ref so undo callbacks never reference stale state.
  const pagesRef = useRef(graphPages);
  useEffect(() => {
    pagesRef.current = graphPages;
  }, [graphPages]);

  const commitPageConfig = useCallback(
    (pageId: string, updater: (prev: GraphPageConfig) => GraphPageConfig) => {
      const nextPages = pagesRef.current.map((p) => {
        if (p.id !== pageId) return p;
        const prevCfg = p.graphConfig ?? createDefaultGraphConfig();
        return {
          ...p,
          graphConfig: updater(prevCfg),
          updatedAt: new Date().toISOString(),
        };
      });
      updateActiveProjectGraphPages(nextPages, pageId);
    },
    [updateActiveProjectGraphPages],
  );

  const liveDataset = useMemo(
    () =>
      config.datasetId ? datasets.find((d) => d.id === config.datasetId) ?? null : null,
    [config.datasetId, datasets],
  );

  // Effective dataset to plot: live for Linked, snapshot for Frozen (if present).
  const effectiveDataset = useMemo(() => {
    if (config.mode !== 'auto') return null;
    if (config.linkMode === 'frozen' && config.frozenSnapshot) {
      return snapshotToDataset(config.frozenSnapshot, config.datasetId ?? 'frozen');
    }
    return liveDataset;
  }, [config.datasetId, config.frozenSnapshot, config.linkMode, config.mode, liveDataset]);

  const frozenOutOfDate = useMemo(
    () => isFrozenGraphOutOfDate(config, liveDataset),
    [config, liveDataset],
  );

  const isSpecialChart =
    config.graphType === 'pie' ||
    config.graphType === 'pictogram' ||
    config.graphType === 'scatter' ||
    config.graphType === 'box-plot';

  const series = useMemo(() => {
    if (config.mode === 'manual' && !isSpecialChart) {
      return computeGraphFromManualItems(config.manualItems, config.graphType);
    }
    return computeGraphFromDataset(effectiveDataset, config.graphType, {
      pictogramUnitsPerSymbol: config.pictogram.unitsPerSymbol,
    });
  }, [
    config.graphType,
    config.manualItems,
    config.mode,
    config.pictogram.unitsPerSymbol,
    effectiveDataset,
    isSpecialChart,
  ]);

  const overlaySummary = useMemo(
    () =>
      computeOverlaySummary(
        config.mode === 'auto' || isSpecialChart ? effectiveDataset : null,
        config.graphType,
        config.overlays,
        config.ogiveStyle,
        series,
      ),
    [config.graphType, config.mode, config.ogiveStyle, config.overlays, effectiveDataset, isSpecialChart, series],
  );

  const liveValidation = useMemo(
    () => validateDatasetForGraph(liveDataset, config.graphType),
    [config.graphType, liveDataset],
  );

  // Page management handlers — clearing or deleting a page NEVER touches project.datasets.
  const handleSelectPage = (pageId: string) => {
    updateActiveProjectGraphPages(pagesRef.current, pageId);
  };

  const handleAddPage = () => {
    const active = getActivePages(pagesRef.current);
    const deleted = pagesRef.current.filter((p) => p.deletedAt !== null);
    const afterIdx = activePage
      ? Math.max(0, active.findIndex((p) => p.id === activePage.id) + 1)
      : active.length;
    let num = active.length + 1;
    const titles = new Set(active.map((p) => p.title.toLowerCase()));
    while (titles.has(`graph ${num}`)) num += 1;

    const newPage = createDefaultGraphPage(`Graph ${num}`, afterIdx, {
      datasetId: config.datasetId ?? datasets[0]?.id ?? null,
      graphType: config.graphType,
    });
    const nextActive = [
      ...active.slice(0, afterIdx),
      newPage,
      ...active.slice(afterIdx),
    ].map((p, i) => ({ ...p, order: i }));
    updateActiveProjectGraphPages([...nextActive, ...deleted], newPage.id);
    pushToast(`Added "${newPage.title}".`);
  };

  const handleRenamePage = (pageId: string, nextTitle: string) => {
    updateActiveProjectGraphPages(renamePage(pagesRef.current, pageId, nextTitle), pageId);
  };

  const handleDuplicatePage = (pageId: string) => {
    const res = duplicatePage(pagesRef.current, pageId);
    if (res.duplicated) {
      updateActiveProjectGraphPages(res.pages, res.duplicated.id);
      pushToast(`Duplicated "${res.duplicated.title}".`);
    }
  };

  const handleMovePage = (pageId: string, direction: 'left' | 'right') => {
    updateActiveProjectGraphPages(movePage(pagesRef.current, pageId, direction), activePage?.id);
  };

  const handleReorderPages = (draggedId: string, targetId: string) => {
    updateActiveProjectGraphPages(reorderPages(pagesRef.current, draggedId, targetId), activePage?.id);
  };

  const handleClearPage = (page: ProjectCanvasPage) => {
    const previousCfg = JSON.parse(
      JSON.stringify(page.graphConfig ?? createDefaultGraphConfig()),
    ) as GraphPageConfig;
    requestConfirmation({
      title: `Clear "${page.title}"?`,
      message:
        'This empties the plotted graph settings and manual points on this page. Your dataset in Data Studio is never deleted.',
      confirmLabel: 'Clear graph',
      destructive: true,
      requireMatchText: page.title,
      requireMatchLabel: 'Type the page name to confirm',
      onConfirm: () => {
        const nextPages = pagesRef.current.map((p) =>
          p.id === page.id
            ? {
                ...p,
                graphConfig: createDefaultGraphConfig({
                  datasetId: null,
                  mode: previousCfg.mode,
                  graphType: previousCfg.graphType,
                }),
                updatedAt: new Date().toISOString(),
              }
            : p,
        );
        updateActiveProjectGraphPages(nextPages, page.id);
        pushToast(`Cleared "${page.title}".`, () => {
          const restored = pagesRef.current.map((p) =>
            p.id === page.id ? { ...p, graphConfig: previousCfg } : p,
          );
          updateActiveProjectGraphPages(restored, page.id);
        });
      },
    });
  };

  const handleDeletePage = (page: ProjectCanvasPage) => {
    const active = getActivePages(pagesRef.current);
    if (active.length <= 1) {
      requestConfirmation({
        title: 'Cannot delete the only graph page',
        message:
          'At least one graph page must remain. You can clear this graph instead — your dataset will stay untouched.',
        confirmLabel: 'Clear graph instead',
        destructive: true,
        onConfirm: () => handleClearPage(page),
      });
      return;
    }

    requestConfirmation({
      title: `Delete "${page.title}"?`,
      message:
        'This moves the graph page to Recently deleted. Your dataset in Data Studio will not be affected.',
      confirmLabel: 'Delete page',
      destructive: true,
      onConfirm: () => {
        const res = softDeletePage(pagesRef.current, page.id);
        if (res.deletedPage) {
          updateActiveProjectGraphPages(res.pages, res.nextActiveId);
          pushToast(
            `Page deleted: "${res.deletedPage.title}".`,
            () => {
              const restored = restoreDeletedPage(pagesRef.current, page.id);
              if (restored.restoredPage) {
                updateActiveProjectGraphPages(restored.pages, restored.restoredPage.id);
              }
            },
            10000,
          );
        }
      },
    });
  };

  const handleRestorePage = (pageId: string) => {
    const res = restoreDeletedPage(pagesRef.current, pageId);
    if (res.restoredPage) {
      updateActiveProjectGraphPages(res.pages, res.restoredPage.id);
      pushToast(`Restored "${res.restoredPage.title}".`);
    }
  };

  const handlePermanentlyDeletePage = (pageId: string) => {
    const target = pagesRef.current.find((p) => p.id === pageId);
    requestConfirmation({
      title: `Delete "${target?.title ?? 'page'}" permanently?`,
      message: 'This removes the graph page permanently. Your datasets are never deleted.',
      confirmLabel: 'Delete permanently',
      destructive: true,
      onConfirm: () => {
        updateActiveProjectGraphPages(
          permanentlyDeletePage(pagesRef.current, pageId),
          activePage?.id,
        );
      },
    });
  };

  // Switch between Linked and Frozen data mode cleanly.
  const handleLinkModeChange = (nextLink: GraphLinkMode) => {
    if (!activePage) return;
    commitPageConfig(activePage.id, (prev) => {
      if (nextLink === 'frozen') {
        const ds = datasets.find((d) => d.id === prev.datasetId) ?? null;
        return {
          ...prev,
          linkMode: 'frozen',
          frozenSnapshot: ds ? createFrozenSnapshot(ds) : prev.frozenSnapshot,
        };
      }
      return {
        ...prev,
        linkMode: 'linked',
        frozenSnapshot: null,
      };
    });
  };

  const handleUpdateFrozenGraph = () => {
    if (!activePage || !liveDataset) return;
    commitPageConfig(activePage.id, (prev) => ({
      ...prev,
      frozenSnapshot: createFrozenSnapshot(liveDataset),
    }));
    pushToast(`Updated frozen graph from "${liveDataset.name}".`);
  };

  const handlePlotGraph = () => {
    if (!activePage) return;
    if (!liveDataset) {
      pushToast('Choose a dataset before plotting.');
      return;
    }
    if (!liveValidation.ok) {
      pushToast(liveValidation.reason ?? 'This dataset cannot be plotted as the selected graph type.');
      return;
    }
    commitPageConfig(activePage.id, (prev) => ({
      ...prev,
      mode: 'auto',
      frozenSnapshot:
        prev.linkMode === 'frozen' ? createFrozenSnapshot(liveDataset) : null,
    }));
    pushToast(`Plotted ${GRAPH_TYPE_META.find((g) => g.id === config.graphType)?.label ?? 'graph'}.`);
  };

  const handleScaleChange = (axis: 'xScale' | 'yScale', patch: Partial<AxisScaleConfig>) => {
    if (!activePage) return;
    commitPageConfig(activePage.id, (prev) => ({
      ...prev,
      [axis]: {
        ...prev[axis],
        ...patch,
      },
    }));
  };

  const handleManualItemsChange = useCallback(
    (nextItems: ManualPlotItem[]) => {
      if (!activePage) return;
      commitPageConfig(activePage.id, (prev) => ({
        ...prev,
        manualItems: nextItems,
      }));
    },
    [activePage, commitPageConfig],
  );

  const handleAnnotationsChange = useCallback(
    (nextAnns: GraphAnnotation[], commitHistory = true) => {
      if (!activePage) return;
      if (commitHistory) {
        const prevSnapshot = [...(activePage.graphConfig?.annotations ?? [])];
        setAnnUndoMap((prev) => ({
          ...prev,
          [activePage.id]: [...(prev[activePage.id] ?? []).slice(-39), prevSnapshot],
        }));
        setAnnRedoMap((prev) => ({ ...prev, [activePage.id]: [] }));
      }
      commitPageConfig(activePage.id, (prev) => ({
        ...prev,
        annotations: nextAnns,
      }));
    },
    [activePage, commitPageConfig],
  );

  const handleUndoAnnotations = useCallback(() => {
    if (!activePage) return;
    const stack = annUndoMap[activePage.id] ?? [];
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    const current = [...(activePage.graphConfig?.annotations ?? [])];
    setAnnUndoMap((prev) => ({ ...prev, [activePage.id]: stack.slice(0, -1) }));
    setAnnRedoMap((prev) => ({
      ...prev,
      [activePage.id]: [...(prev[activePage.id] ?? []).slice(-39), current],
    }));
    commitPageConfig(activePage.id, (prev) => ({
      ...prev,
      annotations: previous,
    }));
    setSelectedAnnotationIds([]);
  }, [activePage, annUndoMap, commitPageConfig]);

  const handleRedoAnnotations = useCallback(() => {
    if (!activePage) return;
    const stack = annRedoMap[activePage.id] ?? [];
    if (stack.length === 0) return;
    const next = stack[stack.length - 1];
    const current = [...(activePage.graphConfig?.annotations ?? [])];
    setAnnRedoMap((prev) => ({ ...prev, [activePage.id]: stack.slice(0, -1) }));
    setAnnUndoMap((prev) => ({
      ...prev,
      [activePage.id]: [...(prev[activePage.id] ?? []).slice(-39), current],
    }));
    commitPageConfig(activePage.id, (prev) => ({
      ...prev,
      annotations: next,
    }));
    setSelectedAnnotationIds([]);
  }, [activePage, annRedoMap, commitPageConfig]);

  const handleClearAnnotations = useCallback(() => {
    if (!activePage) return;
    const current = [...(activePage.graphConfig?.annotations ?? [])];
    if (current.length === 0) return;
    requestConfirmation({
      title: 'Clear all annotations?',
      message:
        'This removes only the annotation layer on this graph page. Your dataset, scales, plotted points, and overlays stay untouched. You can undo this.',
      confirmLabel: 'Clear annotations',
      destructive: true,
      onConfirm: () => {
        setAnnUndoMap((prev) => ({
          ...prev,
          [activePage.id]: [...(prev[activePage.id] ?? []).slice(-39), current],
        }));
        setAnnRedoMap((prev) => ({ ...prev, [activePage.id]: [] }));
        commitPageConfig(activePage.id, (prev) => ({
          ...prev,
          annotations: [],
        }));
        setSelectedAnnotationIds([]);
        pushToast(
          'Annotations cleared.',
          () => {
            commitPageConfig(activePage.id, (prev) => ({
              ...prev,
              annotations: current,
            }));
          },
          10000,
        );
      },
    });
  }, [activePage, commitPageConfig, pushToast, requestConfirmation]);

  const handleDeleteSelectedAnnotations = useCallback(() => {
    if (!activePage || selectedAnnotationIds.length === 0) return;
    const idSet = new Set(selectedAnnotationIds);
    const current = [...(activePage.graphConfig?.annotations ?? [])];
    const next = current.filter((a) => !idSet.has(a.id));
    if (next.length === current.length) return;
    handleAnnotationsChange(next, true);
    setSelectedAnnotationIds([]);
    pushToast(
      `Deleted ${current.length - next.length} annotation${current.length - next.length === 1 ? '' : 's'}.`,
      () => {
        commitPageConfig(activePage.id, (prev) => ({
          ...prev,
          annotations: current,
        }));
      },
      8000,
    );
  }, [activePage, commitPageConfig, handleAnnotationsChange, pushToast, selectedAnnotationIds]);

  const handleZoomByFactor = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      const vp = viewportRef.current;
      if (!vp || clientX === undefined || clientY === undefined) {
        setPageView((prev) => computeZoomAroundAnchor(prev, factor, 0, 0));
        return;
      }
      const rect = vp.getBoundingClientRect();
      const anchorX = clientX - (rect.left + rect.width / 2);
      const anchorY = clientY - (rect.top + rect.height / 2);
      setPageView((prev) => computeZoomAroundAnchor(prev, factor, anchorX, anchorY));
    },
    [setPageView],
  );

  const handleFitView = useCallback(
    (mode: 'fit-screen' | 'fit-width' | 'fit-page' | 'actual-size' | 'reset' | 'centre') => {
      const vp = viewportRef.current;
      const vw = vp?.clientWidth ?? 900;
      const vh = vp?.clientHeight ?? 620;
      if (mode === 'actual-size') {
        setFitMode('calibrated');
      }
      setPageView((prev) =>
        computeFitGraphView(baseSvgSize.width, baseSvgSize.height, vw, vh, mode, prev.zoom),
      );
    },
    [baseSvgSize.height, baseSvgSize.width, setPageView],
  );

  const handleZoomToRect = useCallback(
    (rect: { x: number; y: number; width: number; height: number }) => {
      const vp = viewportRef.current;
      const vw = vp?.clientWidth ?? 900;
      const vh = vp?.clientHeight ?? 620;
      setPageView(
        computeZoomToRect(rect, baseSvgSize.width, baseSvgSize.height, vw, vh),
      );
    },
    [baseSvgSize.height, baseSvgSize.width, setPageView],
  );

  const handleToggleFullscreen = useCallback(async () => {
    const node = rootRef.current;
    if (!node) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else if (node.requestFullscreen) {
        await node.requestFullscreen();
        setIsFullscreen(true);
      } else {
        setIsFullscreen((v) => !v);
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Non-passive wheel listener so zooming never accidentally scrolls the page.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.deltaY && !e.deltaX) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      handleZoomByFactor(factor, e.clientX, e.clientY);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [handleZoomByFactor]);

  // Two-finger pinch zoom & drag-to-pan on the viewport wrapper.
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      pinchStartRef.current = {
        distance: Math.max(10, dist),
        zoom: viewRef.current.zoom,
        panX: viewRef.current.panX,
        panY: viewRef.current.panY,
        midX,
        midY,
      };
      panDragRef.current = null;
      return;
    }

    if (activeTool === 'pan' || e.button === 1) {
      e.preventDefault();
      panDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startPanX: viewRef.current.panX,
        startPanY: viewRef.current.panY,
      };
      setPanActive(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pinchStartRef.current && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const start = pinchStartRef.current;
      const vp = viewportRef.current;
      const rect = vp?.getBoundingClientRect();
      const anchorX = rect ? start.midX - (rect.left + rect.width / 2) : 0;
      const anchorY = rect ? start.midY - (rect.top + rect.height / 2) : 0;
      const nextView = computeZoomAroundAnchor(
        { zoom: start.zoom, panX: start.panX, panY: start.panY },
        dist / start.distance,
        anchorX,
        anchorY,
      );
      setPageView({
        zoom: nextView.zoom,
        panX: nextView.panX + (midX - start.midX),
        panY: nextView.panY + (midY - start.midY),
      });
      return;
    }

    if (panDragRef.current && panDragRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - panDragRef.current.startX;
      const dy = e.clientY - panDragRef.current.startY;
      setPageView((prev) => ({
        ...prev,
        panX: panDragRef.current!.startPanX + dx,
        panY: panDragRef.current!.startPanY + dy,
      }));
    }
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (panDragRef.current && panDragRef.current.pointerId === e.pointerId) {
      panDragRef.current = null;
      setPanActive(false);
    }
  };

  const handleSavePreset = () => {
    const trimmed = presetNameDraft.trim();
    if (!trimmed) {
      pushToast('Enter a name for the preset first.');
      return;
    }
    const preset = extractGraphPresetFromConfig(generateId('preset'), trimmed, config);
    saveGraphPreset(preset);
    setPresetNameDraft('');
    pushToast(`Saved preset "${preset.name}".`);
  };

  const handleApplyPreset = (presetId: string) => {
    if (!activePage) return;
    const preset = settings.graphPresets.find((p) => p.id === presetId);
    if (!preset) return;
    commitPageConfig(activePage.id, (prev) => applyGraphPresetToConfig(prev, preset));
    pushToast(`Applied preset "${preset.name}".`);
  };

  const handleDeletePreset = (presetId: string) => {
    const preset = settings.graphPresets.find((p) => p.id === presetId);
    if (!preset) return;
    deleteGraphPreset(presetId);
    pushToast(
      `Deleted preset "${preset.name}".`,
      () => saveGraphPreset(preset),
      8000,
    );
  };

  const handleSubmitTextModal = () => {
    if (!textModal || !activePage) return;
    const trimmed = textModal.value.trim();
    if (!trimmed) {
      setTextModal(null);
      return;
    }
    if (textModal.mode === 'create') {
      const nextAnn: GraphAnnotation = {
        id: generateId('ann'),
        kind: textModal.kind,
        points: [textModal.point],
        colour: annColour,
        thickness: annThickness,
        opacity: annOpacity,
        text: trimmed,
        labelOffset:
          textModal.kind === 'label'
            ? {
                x: (config.xScale.end - config.xScale.start || 10) * 0.06,
                y: (config.yScale.end - config.yScale.start || 10) * 0.08,
              }
            : undefined,
        createdAt: new Date().toISOString(),
      };
      handleAnnotationsChange([...annotations, nextAnn], true);
      setSelectedAnnotationIds([nextAnn.id]);
    } else if (textModal.annotationId) {
      handleAnnotationsChange(
        annotations.map((a) => (a.id === textModal.annotationId ? { ...a, text: trimmed } : a)),
        true,
      );
    }
    setTextModal(null);
  };

  // Keyboard shortcuts: PageUp/PageDown, Delete selected, Ctrl+Z/Y annotations, Escape.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        handleRedoAnnotations();
      } else {
        handleUndoAnnotations();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      handleRedoAnnotations();
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selectedAnnotationIds.length > 0) {
        e.preventDefault();
        handleDeleteSelectedAnnotations();
      }
      return;
    }
    if (e.key === 'Escape') {
      setSelectedAnnotationIds([]);
      setSelectedLabel(null);
      if (activeTool !== 'pointer') setActiveTool('pointer');
      return;
    }
    if (e.key === 'PageDown' || e.key === 'PageUp') {
      if (activePages.length <= 1 || !activePage) return;
      e.preventDefault();
      const idx = activePages.findIndex((p) => p.id === activePage.id);
      const nextIdx =
        e.key === 'PageDown'
          ? Math.min(activePages.length - 1, idx + 1)
          : Math.max(0, idx - 1);
      handleSelectPage(activePages[nextIdx].id);
    }
  };

  if (!activeProject) {
    return (
      <div
        className="flex-1 flex flex-col items-center justify-center w-full max-w-lg mx-auto text-center gap-4"
        style={{ padding: 'var(--density-panel-pad)' }}
      >
        <div
          className="w-14 h-14 flex items-center justify-center panel-surface border"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-primary)',
          }}
        >
          <LineChart size={28} aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight">Graph Studio</h1>
          <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--color-muted-text)' }}>
            Open or create a project to plot bar charts, histograms, frequency polygons, cumulative
            frequency curves, and line graphs.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
          <button
            type="button"
            onClick={() => openDialog('new')}
            className="inline-flex items-center gap-2 px-5 min-h-[44px] text-sm font-semibold control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            <Plus size={16} aria-hidden="true" />
            <span>New project</span>
          </button>
          <button
            type="button"
            onClick={() => openDialog('open')}
            className="inline-flex items-center gap-2 px-5 min-h-[44px] text-sm font-semibold border control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <FolderOpen size={16} aria-hidden="true" />
            <span>Open project</span>
          </button>
        </div>
      </div>
    );
  }

  const canUndoAnn = activePage ? (annUndoMap[activePage.id]?.length ?? 0) > 0 : false;
  const canRedoAnn = activePage ? (annRedoMap[activePage.id]?.length ?? 0) > 0 : false;
  const isAxisGraph = config.graphType !== 'pie' && config.graphType !== 'pictogram';

  return (
    <div
      ref={rootRef}
      className={`flex-1 flex flex-col w-full min-h-0 min-w-0 ${
        isFullscreen ? 'fixed inset-0 z-50' : ''
      }`}
      style={{ backgroundColor: 'var(--color-background)' }}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
    >
      {/* Toolbar */}
      <header
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b"
        style={{
          backgroundColor: 'var(--color-toolbar)',
          borderColor: 'var(--color-border)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <LineChart size={20} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
          <h1 className="text-base font-bold tracking-tight whitespace-nowrap">Graph Studio</h1>
          {activePage ? (
            <span className="text-xs truncate hidden sm:inline" style={{ color: 'var(--color-muted-text)' }}>
              — {activePage.title}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Auto / Manual switch */}
          <div
            className="inline-flex border control-surface overflow-hidden"
            style={{ borderColor: 'var(--color-strong-border)' }}
            role="group"
            aria-label="Plotting mode"
          >
            {(['auto', 'manual'] as GraphPlotMode[]).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={config.mode === m}
                onClick={() =>
                  activePage &&
                  commitPageConfig(activePage.id, (prev) => ({
                    ...prev,
                    mode: m,
                  }))
                }
                className="px-3 min-h-[36px] text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: config.mode === m ? 'var(--color-primary)' : 'var(--color-surface)',
                  color: config.mode === m ? 'var(--color-primary-text)' : 'var(--color-text)',
                }}
              >
                {m === 'auto' ? 'Auto' : 'Manual'}
              </button>
            ))}
          </div>

          {config.mode === 'auto' ? (
            <button
              type="button"
              onClick={() =>
                handleLinkModeChange(config.linkMode === 'linked' ? 'frozen' : 'linked')
              }
              className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor:
                  config.linkMode === 'frozen' ? 'var(--color-accent)' : 'var(--color-strong-border)',
                color: config.linkMode === 'frozen' ? 'var(--color-accent)' : 'var(--color-text)',
              }}
              title={
                config.linkMode === 'linked'
                  ? 'Linked: updates automatically when data changes'
                  : 'Frozen copy: stays unchanged until you update it'
              }
            >
              {config.linkMode === 'linked' ? (
                <>
                  <Link2 size={14} aria-hidden="true" />
                  <span>Linked</span>
                </>
              ) : (
                <>
                  <Link2Off size={14} aria-hidden="true" />
                  <span>Frozen copy</span>
                </>
              )}
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setFitMode((m) => (m === 'fit' ? 'calibrated' : 'fit'))}
            className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <Maximize2 size={13} aria-hidden="true" />
            <span>{fitMode === 'fit' ? 'Fit view' : 'True cm'}</span>
          </button>

          <button
            type="button"
            onClick={() => setCalibrateOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <Ruler size={13} aria-hidden="true" />
            <span className="hidden md:inline">Calibrate cm</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
            title={isFullscreen ? 'Exit full screen' : 'Full screen'}
          >
            {isFullscreen ? (
              <Minimize2 size={13} aria-hidden="true" />
            ) : (
              <Maximize2 size={13} aria-hidden="true" />
            )}
            <span className="hidden md:inline">{isFullscreen ? 'Exit' : 'Full screen'}</span>
          </button>

          <button
            type="button"
            onClick={() => setInspectorOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: inspectorOpen ? 'var(--color-primary)' : 'var(--color-surface)',
              borderColor: inspectorOpen ? 'var(--color-primary)' : 'var(--color-strong-border)',
              color: inspectorOpen ? 'var(--color-primary-text)' : 'var(--color-text)',
            }}
          >
            <SlidersHorizontal size={13} aria-hidden="true" />
            <span>{inspectorOpen ? 'Hide controls' : 'Controls'}</span>
          </button>
        </div>
      </header>

      {/* Graph annotation toolbar (axis-based graphs) */}
      {isAxisGraph ? (
        <GraphAnnotationToolbar
          activeTool={activeTool}
          onToolChange={setActiveTool}
          colour={annColour}
          onColourChange={setAnnColour}
          thickness={annThickness}
          onThicknessChange={setAnnThickness}
          opacity={annOpacity}
          onOpacityChange={setAnnOpacity}
          annotationsVisible={annotationsVisible}
          onToggleVisible={() =>
            activePage &&
            commitPageConfig(activePage.id, (prev) => ({
              ...prev,
              annotationsVisible: !(prev.annotationsVisible ?? true),
            }))
          }
          annotationCount={annotations.length}
          canUndo={canUndoAnn}
          canRedo={canRedoAnn}
          onUndo={handleUndoAnnotations}
          onRedo={handleRedoAnnotations}
          onClearAnnotations={handleClearAnnotations}
        />
      ) : null}

      {/* Navigation & zoom strip + live coordinate readout */}
      <div
        className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 border-b text-[11px]"
        style={{
          backgroundColor: 'var(--color-toolbar)',
          borderColor: 'var(--color-border)',
        }}
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => handleZoomByFactor(1 / 1.25)}
            className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            <ZoomOut size={13} />
          </button>
          <button
            type="button"
            onClick={() => handleFitView('reset')}
            title="Reset zoom to 100%"
            className="px-2 h-7 min-w-[54px] font-bold border control-surface tabular-nums cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            {Math.round(view.zoom * 100)}%
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => handleZoomByFactor(1.25)}
            className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            <ZoomIn size={13} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1 pl-2 ml-1 border-l" style={{ borderColor: 'var(--color-border)' }}>
          {(
            [
              ['reset', 'Reset'],
              ['fit-screen', 'Fit screen'],
              ['fit-width', 'Fit width'],
              ['fit-page', 'Fit page'],
              ['actual-size', 'Actual size'],
              ['centre', 'Centre'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => handleFitView(mode)}
              className="px-2 h-7 font-semibold border control-surface cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text)',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {isAxisGraph ? (
          <div className="ml-auto flex items-center gap-2 tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
            <span className="inline-flex items-center gap-1">
              <Crosshair size={12} aria-hidden="true" />
              {cursorDataCoord
                ? `(${formatStatNumber(cursorDataCoord.x, 2)}, ${formatStatNumber(cursorDataCoord.y, 2)})`
                : 'Move pointer over plot'}
            </span>
          </div>
        ) : (
          <span className="ml-auto italic" style={{ color: 'var(--color-muted-text)' }}>
            Annotations apply to axis-based graphs
          </span>
        )}
      </div>

      {/* Main split workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 min-w-0 overflow-hidden">
        {/* Controls inspector */}
        {inspectorOpen && activePage ? (
          <aside
            aria-label="Graph controls"
            className="w-full lg:w-[300px] xl:w-[320px] shrink-0 border-b lg:border-b-0 lg:border-r overflow-y-auto p-3.5 flex flex-col gap-4"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            {/* Graph type */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="graph-type-select" className="text-xs font-bold">
                Graph type
              </label>
              <select
                id="graph-type-select"
                value={config.graphType}
                onChange={(e) =>
                  commitPageConfig(activePage.id, (prev) => ({
                    ...prev,
                    graphType: e.target.value as GraphType,
                  }))
                }
                className="w-full px-2.5 min-h-[40px] text-xs font-semibold border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                {GRAPH_TYPE_META.map((meta) => (
                  <option key={meta.id} value={meta.id}>
                    {meta.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] leading-snug" style={{ color: 'var(--color-muted-text)' }}>
                {GRAPH_TYPE_META.find((g) => g.id === config.graphType)?.description}
              </p>
            </div>

            {/* Ogive curve style */}
            {config.graphType === 'ogive-less-than' ||
            config.graphType === 'ogive-greater-than' ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-bold">Curve style</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['smooth', 'straight'] as OgiveCurveStyle[]).map((style) => (
                    <button
                      key={style}
                      type="button"
                      aria-pressed={config.ogiveStyle === style}
                      onClick={() =>
                        commitPageConfig(activePage.id, (prev) => ({
                          ...prev,
                          ogiveStyle: style,
                        }))
                      }
                      className="min-h-[36px] text-xs font-semibold border control-surface cursor-pointer capitalize"
                      style={{
                        backgroundColor:
                          config.ogiveStyle === style
                            ? 'var(--color-primary)'
                            : 'var(--color-background)',
                        borderColor:
                          config.ogiveStyle === style
                            ? 'var(--color-primary)'
                            : 'var(--color-strong-border)',
                        color:
                          config.ogiveStyle === style
                            ? 'var(--color-primary-text)'
                            : 'var(--color-text)',
                      }}
                    >
                      {style === 'smooth' ? 'Smooth (monotone)' : 'Straight segments'}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Type-specific Day 10 controls */}
            {config.graphType === 'pie' ? (
              <div className="flex flex-col gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <span className="text-xs font-bold">Pie chart labels</span>
                {(
                  [
                    ['showFrequency', 'Show frequency'],
                    ['showPercentage', 'Show percentage (%)'],
                    ['showAngle', 'Show angle (°)'],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.pie[field]}
                      onChange={(e) =>
                        commitPageConfig(activePage.id, (prev) => ({
                          ...prev,
                          pie: { ...prev.pie, [field]: e.target.checked },
                        }))
                      }
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            ) : null}

            {config.graphType === 'pictogram' ? (
              <div className="flex flex-col gap-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <span className="text-xs font-bold">Pictogram key</span>
                <label className="flex flex-col gap-1 text-xs">
                  <span>Symbol</span>
                  <select
                    value={config.pictogram.symbol}
                    onChange={(e) =>
                      commitPageConfig(activePage.id, (prev) => ({
                        ...prev,
                        pictogram: {
                          ...prev.pictogram,
                          symbol: e.target.value as PictogramSymbol,
                        },
                      }))
                    }
                    className="px-2 min-h-[34px] text-xs border control-surface"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  >
                    <option value="circle">Circle</option>
                    <option value="star">Star</option>
                    <option value="square">Square</option>
                    <option value="triangle">Triangle</option>
                    <option value="person">Person</option>
                    <option value="book">Book</option>
                  </select>
                </label>
                <label className="flex items-center justify-between gap-2 text-xs">
                  <span>1 symbol =</span>
                  <input
                    type="number"
                    min={0.25}
                    step={0.5}
                    value={config.pictogram.unitsPerSymbol}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      commitPageConfig(activePage.id, (prev) => ({
                        ...prev,
                        pictogram: {
                          ...prev.pictogram,
                          unitsPerSymbol: Number.isFinite(val) && val > 0 ? val : 1,
                        },
                      }));
                    }}
                    className="w-20 px-2 min-h-[34px] text-xs border control-surface tabular-nums"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  />
                </label>
                <p className="text-[11px]" style={{ color: 'var(--color-muted-text)' }}>
                  Supports half and quarter symbols. Key is always shown.
                </p>
              </div>
            ) : null}

            {config.graphType === 'scatter' ? (
              <div className="flex flex-col gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <span className="text-xs font-bold">Scatter lines</span>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.scatter.showRegressionLine}
                    onChange={(e) =>
                      commitPageConfig(activePage.id, (prev) => ({
                        ...prev,
                        scatter: { ...prev.scatter, showRegressionLine: e.target.checked },
                      }))
                    }
                  />
                  <span>Least-squares line (calculated)</span>
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.scatter.showEstimateLine}
                    onChange={(e) =>
                      commitPageConfig(activePage.id, (prev) => ({
                        ...prev,
                        scatter: { ...prev.scatter, showEstimateLine: e.target.checked },
                      }))
                    }
                  />
                  <span>Hand-placed line (your estimate)</span>
                </label>
                {config.scatter.showEstimateLine ? (
                  <button
                    type="button"
                    onClick={() =>
                      commitPageConfig(activePage.id, (prev) => ({
                        ...prev,
                        scatter: { ...prev.scatter, estimateLine: null },
                      }))
                    }
                    className="self-start text-[11px] font-semibold cursor-pointer mt-0.5"
                    style={{ color: 'var(--color-accent)' }}
                  >
                    Reset estimate line
                  </button>
                ) : null}
              </div>
            ) : null}

            {config.graphType === 'box-plot' ? (
              <div className="flex flex-col gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <span className="text-xs font-bold">Box plot options</span>
                <label
                  className={`flex items-center gap-2 text-xs ${
                    effectiveDataset?.mode === 'grouped' ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={effectiveDataset?.mode === 'grouped'}
                    checked={config.boxPlot.showOutliers && effectiveDataset?.mode !== 'grouped'}
                    onChange={(e) =>
                      commitPageConfig(activePage.id, (prev) => ({
                        ...prev,
                        boxPlot: { ...prev.boxPlot, showOutliers: e.target.checked },
                      }))
                    }
                  />
                  <span>Show 1.5 × IQR outliers</span>
                </label>
                {effectiveDataset?.mode === 'grouped' ? (
                  <p className="text-[10.5px]" style={{ color: 'var(--color-muted-text)' }}>
                    Grouped data uses outer class boundaries as an estimate; individual outliers are unavailable.
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Dataset picker (Auto mode) */}
            {config.mode === 'auto' ? (
              <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <label htmlFor="graph-dataset-select" className="text-xs font-bold">
                  Dataset
                </label>
                <select
                  id="graph-dataset-select"
                  value={config.datasetId ?? ''}
                  onChange={(e) => {
                    const nextId = e.target.value || null;
                    commitPageConfig(activePage.id, (prev) => {
                      const ds = datasets.find((d) => d.id === nextId) ?? null;
                      return {
                        ...prev,
                        datasetId: nextId,
                        frozenSnapshot:
                          prev.linkMode === 'frozen' && ds ? createFrozenSnapshot(ds) : null,
                      };
                    });
                  }}
                  className="w-full px-2.5 min-h-[40px] text-xs font-semibold border control-surface"
                  style={{
                    backgroundColor: 'var(--color-background)',
                    borderColor: 'var(--color-strong-border)',
                    color: 'var(--color-text)',
                  }}
                >
                  <option value="">Choose a dataset…</option>
                  {datasets.map((ds) => (
                    <option key={ds.id} value={ds.id}>
                      {ds.name} ({ds.mode.replace('-', ' ')})
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePlotGraph}
                    className="flex-1 min-h-[40px] text-xs font-semibold control-surface cursor-pointer"
                    style={{
                      backgroundColor: 'var(--color-primary)',
                      color: 'var(--color-primary-text)',
                    }}
                  >
                    Plot Graph
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveRoute('data')}
                    className="px-3 min-h-[40px] text-xs font-semibold border control-surface cursor-pointer"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  >
                    Edit data
                  </button>
                </div>
              </div>
            ) : (
              /* Manual plotting items list */
              <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">
                    Manual items ({config.manualItems.length})
                  </span>
                  {config.manualItems.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => handleManualItemsChange([])}
                      className="text-[11px] font-semibold cursor-pointer"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      Clear points
                    </button>
                  ) : null}
                </div>
                <p className="text-[11px]" style={{ color: 'var(--color-muted-text)' }}>
                  Click anywhere inside the grid to place a point or bar. Drag items to reposition
                  with snapping.
                </p>
                {config.manualItems.length > 0 ? (
                  <ul className="max-h-36 overflow-y-auto divide-y border control-surface" style={{ borderColor: 'var(--color-border)' }}>
                    {config.manualItems.map((item, idx) => (
                      <li key={item.id} className="flex items-center justify-between gap-2 px-2 py-1 text-[11px] tabular-nums">
                        <span className="truncate">
                          {item.xEnd !== undefined
                            ? `[${formatStatNumber(item.x, 2)}–${formatStatNumber(item.xEnd, 2)}] h=${formatStatNumber(item.y, 2)}`
                            : `${item.label || `P${idx + 1}`}: (${formatStatNumber(item.x, 2)}, ${formatStatNumber(item.y, 2)})`}
                        </span>
                        <button
                          type="button"
                          aria-label="Remove item"
                          onClick={() =>
                            handleManualItemsChange(
                              config.manualItems.filter((i) => i.id !== item.id),
                            )
                          }
                          className="p-1 cursor-pointer"
                          style={{ color: 'var(--color-accent)' }}
                        >
                          <Trash2 size={12} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}

            {/* Editable Titles */}
            <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
              <span className="text-xs font-bold">Titles</span>
              <input
                type="text"
                value={config.title}
                placeholder={series.defaultTitle}
                aria-label="Graph title"
                onChange={(e) =>
                  commitPageConfig(activePage.id, (prev) => ({
                    ...prev,
                    title: e.target.value,
                  }))
                }
                className="w-full px-2.5 min-h-[36px] text-xs border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              />
              <input
                type="text"
                value={config.xAxisTitle}
                placeholder={series.defaultXAxisTitle}
                aria-label="Horizontal axis title"
                onChange={(e) =>
                  commitPageConfig(activePage.id, (prev) => ({
                    ...prev,
                    xAxisTitle: e.target.value,
                  }))
                }
                className="w-full px-2.5 min-h-[36px] text-xs border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              />
              <input
                type="text"
                value={config.yAxisTitle}
                placeholder={series.defaultYAxisTitle}
                aria-label="Vertical axis title"
                onChange={(e) =>
                  commitPageConfig(activePage.id, (prev) => ({
                    ...prev,
                    yAxisTitle: e.target.value,
                  }))
                }
                className="w-full px-2.5 min-h-[36px] text-xs border control-surface"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              />
            </div>

            {/* Scales (for axis-based graphs) */}
            {config.graphType !== 'pie' && config.graphType !== 'pictogram' ? (
              <div className="flex flex-col gap-3 pt-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <span className="text-xs font-bold">Scales</span>
                <ScaleEditor
                  label="Horizontal (x) scale"
                  scale={config.xScale}
                  onChange={(patch) => handleScaleChange('xScale', patch)}
                />
                {config.graphType !== 'box-plot' ? (
                  <ScaleEditor
                    label="Vertical (y) scale"
                    scale={config.yScale}
                    onChange={(patch) => handleScaleChange('yScale', patch)}
                  />
                ) : null}
              </div>
            ) : null}

            {/* Statistical Overlays Panel */}
            <OverlayPanel
              overlays={config.overlays}
              summary={overlaySummary}
              onChange={(patch: Partial<GraphOverlaysConfig>) =>
                commitPageConfig(activePage.id, (prev) => ({
                  ...prev,
                  overlays: {
                    ...prev.overlays,
                    ...patch,
                  },
                }))
              }
            />

            {/* Grid & Paper */}
            <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
              <span className="text-xs font-bold">Grid &amp; paper</span>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.grid.showMajor}
                  onChange={(e) =>
                    commitPageConfig(activePage.id, (prev) => ({
                      ...prev,
                      grid: { ...prev.grid, showMajor: e.target.checked },
                    }))
                  }
                />
                <span>Major gridlines</span>
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.grid.showMinor}
                  onChange={(e) =>
                    commitPageConfig(activePage.id, (prev) => ({
                      ...prev,
                      grid: { ...prev.grid, showMinor: e.target.checked },
                    }))
                  }
                />
                <span>Minor gridlines</span>
              </label>
              <div className="flex items-center justify-between gap-2 text-xs">
                <label htmlFor="minor-div-input">Minor divisions</label>
                <input
                  id="minor-div-input"
                  type="number"
                  min={2}
                  max={10}
                  value={config.grid.minorDivisions}
                  onChange={(e) =>
                    commitPageConfig(activePage.id, (prev) => ({
                      ...prev,
                      grid: {
                        ...prev.grid,
                        minorDivisions: Math.max(2, Math.min(10, Number(e.target.value) || 5)),
                      },
                    }))
                  }
                  className="w-16 px-2 min-h-[34px] text-xs border control-surface tabular-nums"
                  style={{
                    backgroundColor: 'var(--color-background)',
                    borderColor: 'var(--color-strong-border)',
                    color: 'var(--color-text)',
                  }}
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5 mt-1">
                <select
                  aria-label="Paper size"
                  value={config.paper.preset}
                  onChange={(e) =>
                    commitPageConfig(activePage.id, (prev) => ({
                      ...prev,
                      paper: {
                        ...prev.paper,
                        preset: e.target.value as GraphPaperPreset,
                      },
                    }))
                  }
                  className="px-2 min-h-[36px] text-xs border control-surface"
                  style={{
                    backgroundColor: 'var(--color-background)',
                    borderColor: 'var(--color-strong-border)',
                    color: 'var(--color-text)',
                  }}
                >
                  <option value="A4">A4 paper</option>
                  <option value="A3">A3 paper</option>
                  <option value="custom">Custom paper</option>
                </select>
                <select
                  aria-label="Paper orientation"
                  value={config.paper.orientation}
                  onChange={(e) =>
                    commitPageConfig(activePage.id, (prev) => ({
                      ...prev,
                      paper: {
                        ...prev.paper,
                        orientation: e.target.value as GraphPaperOrientation,
                      },
                    }))
                  }
                  className="px-2 min-h-[36px] text-xs border control-surface"
                  style={{
                    backgroundColor: 'var(--color-background)',
                    borderColor: 'var(--color-strong-border)',
                    color: 'var(--color-text)',
                  }}
                >
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                </select>
              </div>
              {config.paper.preset === 'custom' ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={100}
                    max={1000}
                    value={config.paper.widthMm}
                    aria-label="Custom paper width in mm"
                    onChange={(e) =>
                      commitPageConfig(activePage.id, (prev) => ({
                        ...prev,
                        paper: { ...prev.paper, widthMm: Number(e.target.value) || 297 },
                      }))
                    }
                    className="px-2 min-h-[34px] text-xs border control-surface tabular-nums"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  />
                  <input
                    type="number"
                    min={100}
                    max={1000}
                    value={config.paper.heightMm}
                    aria-label="Custom paper height in mm"
                    onChange={(e) =>
                      commitPageConfig(activePage.id, (prev) => ({
                        ...prev,
                        paper: { ...prev.paper, heightMm: Number(e.target.value) || 210 },
                      }))
                    }
                    className="px-2 min-h-[34px] text-xs border control-surface tabular-nums"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  />
                </div>
              ) : null}

              {/* Grid style & colours */}
              {isAxisGraph ? (
                <div className="flex flex-col gap-2 mt-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                  <label className="flex items-center justify-between gap-2 text-xs">
                    <span>Grid style</span>
                    <select
                      aria-label="Grid line style"
                      value={visualStyle.gridStyle}
                      onChange={(e) =>
                        commitPageConfig(activePage.id, (prev) => ({
                          ...prev,
                          style: {
                            ...(prev.style ?? createDefaultVisualStyle()),
                            gridStyle: e.target.value as GridLineStyle,
                          },
                        }))
                      }
                      className="px-2 min-h-[32px] text-xs border control-surface"
                      style={{
                        backgroundColor: 'var(--color-background)',
                        borderColor: 'var(--color-strong-border)',
                        color: 'var(--color-text)',
                      }}
                    >
                      <option value="solid">Solid</option>
                      <option value="dashed">Dashed</option>
                      <option value="dotted">Dotted</option>
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    {(
                      [
                        ['majorGridColour', 'Major grid', palette.strongBorder],
                        ['minorGridColour', 'Minor grid', palette.border],
                        ['axisColour', 'Axes', palette.text],
                        ['backgroundColour', 'Background', palette.surface],
                      ] as const
                    ).map(([field, label, fallback]) => (
                      <label key={field} className="flex items-center justify-between gap-1.5 px-1.5 py-1 border control-surface" style={{ borderColor: 'var(--color-border)' }}>
                        <span className="truncate">{label}</span>
                        <input
                          type="color"
                          aria-label={`${label} colour`}
                          value={visualStyle[field] ?? fallback}
                          onChange={(e) =>
                            commitPageConfig(activePage.id, (prev) => ({
                              ...prev,
                              style: {
                                ...(prev.style ?? createDefaultVisualStyle()),
                                [field]: e.target.value,
                              },
                            }))
                          }
                          className="w-5 h-5 border-0 p-0 cursor-pointer bg-transparent"
                        />
                      </label>
                    ))}
                  </div>
                  {(visualStyle.majorGridColour ||
                    visualStyle.minorGridColour ||
                    visualStyle.axisColour ||
                    visualStyle.backgroundColour) ? (
                    <button
                      type="button"
                      onClick={() =>
                        commitPageConfig(activePage.id, (prev) => ({
                          ...prev,
                          style: { gridStyle: prev.style?.gridStyle ?? 'solid' },
                        }))
                      }
                      className="self-start text-[11px] font-semibold cursor-pointer"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      Reset colours to theme
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Axes & Origin (Move axes mode + independent locks) */}
            {isAxisGraph ? (
              <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">Axes &amp; origin</span>
                  <button
                    type="button"
                    aria-pressed={activeTool === 'move-axes'}
                    onClick={() =>
                      setActiveTool((t) => (t === 'move-axes' ? 'pointer' : 'move-axes'))
                    }
                    className="inline-flex items-center gap-1 px-2 min-h-[28px] text-[11px] font-semibold border control-surface cursor-pointer"
                    style={{
                      backgroundColor:
                        activeTool === 'move-axes'
                          ? 'var(--color-primary)'
                          : 'var(--color-background)',
                      borderColor:
                        activeTool === 'move-axes'
                          ? 'var(--color-primary)'
                          : 'var(--color-strong-border)',
                      color:
                        activeTool === 'move-axes'
                          ? 'var(--color-primary-text)'
                          : 'var(--color-text)',
                    }}
                  >
                    <Move size={12} aria-hidden="true" />
                    <span>Move axes</span>
                  </button>
                </div>
                <p className="text-[11px] leading-snug" style={{ color: 'var(--color-muted-text)' }}>
                  Drag unlocked axes directly in Move axes mode, or type exact intersections below.
                </p>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <label className="flex-1 flex flex-col gap-0.5">
                    <span>x-axis at y =</span>
                    <input
                      type="number"
                      step="any"
                      disabled={axesCfg.yLocked}
                      value={axesCfg.yIntersection}
                      aria-label="x-axis y intersection"
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        commitPageConfig(activePage.id, (prev) => ({
                          ...prev,
                          axes: moveAxisIntersection(
                            prev.axes ?? createDefaultAxesConfig(),
                            'x',
                            val,
                          ),
                        }));
                      }}
                      className="w-full px-2 min-h-[32px] border control-surface tabular-nums disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--color-background)',
                        borderColor: 'var(--color-strong-border)',
                        color: 'var(--color-text)',
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    aria-label={axesCfg.yLocked ? 'Unlock x-axis position' : 'Lock x-axis position'}
                    aria-pressed={axesCfg.yLocked}
                    onClick={() =>
                      commitPageConfig(activePage.id, (prev) => {
                        const cur = prev.axes ?? createDefaultAxesConfig();
                        return { ...prev, axes: { ...cur, yLocked: !cur.yLocked } };
                      })
                    }
                    className="self-end inline-flex items-center justify-center w-8 h-8 border control-surface cursor-pointer"
                    style={{
                      backgroundColor: axesCfg.yLocked
                        ? 'var(--color-accent)'
                        : 'var(--color-background)',
                      borderColor: axesCfg.yLocked
                        ? 'var(--color-accent)'
                        : 'var(--color-strong-border)',
                      color: axesCfg.yLocked ? '#ffffff' : 'var(--color-text)',
                    }}
                    title={axesCfg.yLocked ? 'x-axis locked (cannot drag)' : 'Lock x-axis'}
                  >
                    {axesCfg.yLocked ? <Lock size={13} /> : <Unlock size={13} />}
                  </button>
                </div>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <label className="flex-1 flex flex-col gap-0.5">
                    <span>y-axis at x =</span>
                    <input
                      type="number"
                      step="any"
                      disabled={axesCfg.xLocked}
                      value={axesCfg.xIntersection}
                      aria-label="y-axis x intersection"
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        commitPageConfig(activePage.id, (prev) => ({
                          ...prev,
                          axes: moveAxisIntersection(
                            prev.axes ?? createDefaultAxesConfig(),
                            'y',
                            val,
                          ),
                        }));
                      }}
                      className="w-full px-2 min-h-[32px] border control-surface tabular-nums disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--color-background)',
                        borderColor: 'var(--color-strong-border)',
                        color: 'var(--color-text)',
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    aria-label={axesCfg.xLocked ? 'Unlock y-axis position' : 'Lock y-axis position'}
                    aria-pressed={axesCfg.xLocked}
                    onClick={() =>
                      commitPageConfig(activePage.id, (prev) => {
                        const cur = prev.axes ?? createDefaultAxesConfig();
                        return { ...prev, axes: { ...cur, xLocked: !cur.xLocked } };
                      })
                    }
                    className="self-end inline-flex items-center justify-center w-8 h-8 border control-surface cursor-pointer"
                    style={{
                      backgroundColor: axesCfg.xLocked
                        ? 'var(--color-accent)'
                        : 'var(--color-background)',
                      borderColor: axesCfg.xLocked
                        ? 'var(--color-accent)'
                        : 'var(--color-strong-border)',
                      color: axesCfg.xLocked ? '#ffffff' : 'var(--color-text)',
                    }}
                    title={axesCfg.xLocked ? 'y-axis locked (cannot drag)' : 'Lock y-axis'}
                  >
                    {axesCfg.xLocked ? <Lock size={13} /> : <Unlock size={13} />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    commitPageConfig(activePage.id, (prev) => ({
                      ...prev,
                      axes: resetAxesConfig(prev.axes),
                    }))
                  }
                  className="self-start inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                  style={{ color: 'var(--color-primary)' }}
                >
                  <RotateCcw size={11} aria-hidden="true" />
                  <span>Reset axes to (0, 0)</span>
                </button>
              </div>
            ) : null}

            {/* Selected label or annotation inspector */}
            {selectedLabel ? (
              <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <span className="text-xs font-bold">
                  Selected label:{' '}
                  {selectedLabel === 'title'
                    ? 'Graph title'
                    : selectedLabel === 'xAxisTitle'
                      ? 'x-axis title'
                      : 'y-axis title'}
                </span>
                <input
                  type="text"
                  value={config[selectedLabel]}
                  placeholder={
                    selectedLabel === 'title'
                      ? series.defaultTitle
                      : selectedLabel === 'xAxisTitle'
                        ? series.defaultXAxisTitle
                        : series.defaultYAxisTitle
                  }
                  onChange={(e) =>
                    commitPageConfig(activePage.id, (prev) => ({
                      ...prev,
                      [selectedLabel]: e.target.value,
                    }))
                  }
                  className="px-2 min-h-[32px] text-xs border control-surface"
                  style={{
                    backgroundColor: 'var(--color-background)',
                    borderColor: 'var(--color-strong-border)',
                    color: 'var(--color-text)',
                  }}
                />
                <div className="flex items-center justify-between text-[11px] tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
                  <span>
                    Offset: ({Math.round(labelOffsets[selectedLabel].dx)},{' '}
                    {Math.round(labelOffsets[selectedLabel].dy)}) px
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      commitPageConfig(activePage.id, (prev) => ({
                        ...prev,
                        labelOffsets: {
                          ...(prev.labelOffsets ?? createDefaultLabelOffsets()),
                          [selectedLabel]: { dx: 0, dy: 0 },
                        },
                      }))
                    }
                    className="font-semibold cursor-pointer"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    Reset position
                  </button>
                </div>
              </div>
            ) : null}

            {selectedAnnotations.length > 0 ? (
              <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <span className="text-xs font-bold">
                  Selected annotations ({selectedAnnotations.length})
                </span>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <label className="flex items-center gap-1.5">
                    <span>Colour</span>
                    <input
                      type="color"
                      aria-label="Recolour selected annotations"
                      value={selectedAnnotations[0].colour}
                      onChange={(e) => {
                        const idSet = new Set(selectedAnnotationIds);
                        handleAnnotationsChange(
                          annotations.map((a) =>
                            idSet.has(a.id) ? { ...a, colour: e.target.value } : a,
                          ),
                          true,
                        );
                      }}
                      className="w-6 h-5 border-0 p-0 cursor-pointer bg-transparent"
                    />
                  </label>
                  <label className="flex items-center gap-1">
                    <span>Width</span>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      step={0.5}
                      value={selectedAnnotations[0].thickness}
                      onChange={(e) => {
                        const idSet = new Set(selectedAnnotationIds);
                        const w = Math.max(1, Math.min(12, Number(e.target.value) || 2));
                        handleAnnotationsChange(
                          annotations.map((a) => (idSet.has(a.id) ? { ...a, thickness: w } : a)),
                          true,
                        );
                      }}
                      className="w-14 px-1.5 min-h-[28px] border control-surface tabular-nums"
                      style={{
                        backgroundColor: 'var(--color-background)',
                        borderColor: 'var(--color-strong-border)',
                        color: 'var(--color-text)',
                      }}
                    />
                  </label>
                </div>
                {selectedAnnotations.length === 1 &&
                (selectedAnnotations[0].kind === 'text' ||
                  selectedAnnotations[0].kind === 'label') ? (
                  <button
                    type="button"
                    onClick={() =>
                      setTextModal({
                        mode: 'edit',
                        kind: selectedAnnotations[0].kind === 'label' ? 'label' : 'text',
                        point: selectedAnnotations[0].points[0],
                        annotationId: selectedAnnotations[0].id,
                        value: selectedAnnotations[0].text ?? '',
                      })
                    }
                    className="self-start text-[11px] font-semibold cursor-pointer"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    Edit text
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={handleDeleteSelectedAnnotations}
                  className="self-start inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                  style={{ color: 'var(--color-accent)' }}
                >
                  <Trash2 size={12} aria-hidden="true" />
                  <span>Delete selected</span>
                </button>
              </div>
            ) : null}

            {/* Saved Graph Setup Presets */}
            <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
              <span className="text-xs font-bold">Saved presets</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={presetNameDraft}
                  placeholder="Preset name…"
                  aria-label="New preset name"
                  onChange={(e) => setPresetNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSavePreset();
                  }}
                  className="flex-1 min-w-0 px-2 min-h-[34px] text-xs border control-surface"
                  style={{
                    backgroundColor: 'var(--color-background)',
                    borderColor: 'var(--color-strong-border)',
                    color: 'var(--color-text)',
                  }}
                />
                <button
                  type="button"
                  onClick={handleSavePreset}
                  className="inline-flex items-center gap-1 px-2.5 min-h-[34px] text-xs font-semibold control-surface cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--color-primary)',
                    color: 'var(--color-primary-text)',
                  }}
                >
                  <BookmarkPlus size={13} aria-hidden="true" />
                  <span>Save</span>
                </button>
              </div>
              {settings.graphPresets.length === 0 ? (
                <p className="text-[11px]" style={{ color: 'var(--color-muted-text)' }}>
                  Save scales, grid style, axes, colours, and overlays to reuse on other pages.
                </p>
              ) : (
                <ul className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                  {settings.graphPresets.map((preset) => (
                    <li
                      key={preset.id}
                      className="flex items-center justify-between gap-1.5 px-2 py-1 border control-surface text-[11px]"
                      style={{ borderColor: 'var(--color-border)' }}
                    >
                      <span className="truncate font-medium">{preset.name}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleApplyPreset(preset.id)}
                          className="px-1.5 py-0.5 font-semibold cursor-pointer"
                          style={{ color: 'var(--color-primary)' }}
                        >
                          Apply
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete preset ${preset.name}`}
                          onClick={() => handleDeletePreset(preset.id)}
                          className="p-0.5 cursor-pointer"
                          style={{ color: 'var(--color-accent)' }}
                        >
                          <Trash2 size={12} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        ) : null}

        {/* Graph canvas viewport */}
        <section
          ref={viewportRef}
          aria-label="Graph canvas"
          onPointerDown={handleViewportPointerDown}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={handleViewportPointerUp}
          onPointerCancel={handleViewportPointerUp}
          className="flex-1 overflow-auto p-4 sm:p-6 flex flex-col items-center gap-3 min-w-0 relative"
          style={{
            backgroundColor: 'var(--color-background)',
            cursor: activeTool === 'pan' ? (panActive ? 'grabbing' : 'grab') : 'default',
            touchAction: activeTool === 'pan' ? 'none' : 'pan-x pan-y',
          }}
        >
          {/* Frozen out-of-date banner */}
          {frozenOutOfDate ? (
            <div
              role="status"
              className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border control-surface text-xs font-semibold"
              style={{
                backgroundColor: 'var(--color-highlight)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-highlight-text)',
              }}
            >
              <span className="flex items-center gap-2">
                <AlertTriangle size={15} aria-hidden="true" />
                <span>Data changed. Update graph</span>
              </span>
              <button
                type="button"
                onClick={handleUpdateFrozenGraph}
                className="inline-flex items-center gap-1.5 px-3 min-h-[34px] text-xs font-bold control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-text)',
                }}
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>Update graph</span>
              </button>
            </div>
          ) : null}

          {/* Informational warnings (e.g. unequal width frequency density) */}
          {series.ok && series.warnings.length > 0 ? (
            <div
              className="w-full max-w-4xl px-4 py-2 border control-surface text-xs"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-primary)',
                color: 'var(--color-text)',
              }}
            >
              {series.warnings.map((w, i) => (
                <p key={i} className="font-medium">
                  {w}
                </p>
              ))}
            </div>
          ) : null}

          {/* Unsuitable combination refusal or live SVG graph */}
          {!series.ok ? (
            <div
              role="alert"
              className="w-full max-w-lg my-auto border p-6 panel-surface flex flex-col gap-3"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              <div className="flex items-center gap-2.5 font-bold text-sm" style={{ color: 'var(--color-accent)' }}>
                <AlertTriangle size={18} aria-hidden="true" />
                <span>Cannot plot this graph yet</span>
              </div>
              <p className="text-sm font-semibold">{series.errorReason}</p>
              {series.errorTip ? (
                <p className="text-xs leading-relaxed" style={{ color: 'var(--color-muted-text)' }}>
                  {series.errorTip}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => setActiveRoute('data')}
                  className="px-4 min-h-[40px] text-xs font-semibold control-surface cursor-pointer"
                  style={{
                    backgroundColor: 'var(--color-primary)',
                    color: 'var(--color-primary-text)',
                  }}
                >
                  Open Data Studio
                </button>
                <button
                  type="button"
                  onClick={() =>
                    activePage &&
                    commitPageConfig(activePage.id, (prev) => ({
                      ...prev,
                      mode: 'manual',
                    }))
                  }
                  className="px-4 min-h-[40px] text-xs font-semibold border control-surface cursor-pointer"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    borderColor: 'var(--color-strong-border)',
                    color: 'var(--color-text)',
                  }}
                >
                  Plot manually instead
                </button>
              </div>
            </div>
          ) : isSpecialChart ? (
            <div
              style={{
                transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})`,
                transformOrigin: 'center center',
              }}
            >
              <SpecialChartsSvg
                config={config}
                series={series}
                overlaySummary={overlaySummary}
                palette={palette}
                pixelsPerCm={settings.pixelsPerCm}
                fitMode={fitMode}
                onEstimateLineChange={(next: [HandLineEndpoint, HandLineEndpoint]) =>
                  activePage &&
                  commitPageConfig(activePage.id, (prev) => ({
                    ...prev,
                    scatter: {
                      ...prev.scatter,
                      showEstimateLine: true,
                      estimateLine: next,
                    },
                  }))
                }
              />
            </div>
          ) : (
            <div
              style={{
                transform: `translate(${view.panX}px, ${view.panY}px)`,
              }}
            >
              <StatisticalGraphSvg
                config={config}
                series={series}
                overlaySummary={overlaySummary}
                palette={palette}
                pixelsPerCm={settings.pixelsPerCm}
                fitMode={fitMode}
                zoom={view.zoom}
                activeTool={activeTool}
                annotationStyle={{
                  colour: annColour,
                  thickness: annThickness,
                  opacity: annOpacity,
                }}
                selectedAnnotationIds={selectedAnnotationIds}
                selectedLabel={selectedLabel}
                onSelectLabel={setSelectedLabel}
                onLabelOffsetChange={(label, offset) =>
                  activePage &&
                  commitPageConfig(activePage.id, (prev) => ({
                    ...prev,
                    labelOffsets: {
                      ...(prev.labelOffsets ?? createDefaultLabelOffsets()),
                      [label]: offset,
                    },
                  }))
                }
                onAxesChange={(nextAxes) =>
                  activePage &&
                  commitPageConfig(activePage.id, (prev) => ({
                    ...prev,
                    axes: nextAxes,
                  }))
                }
                onAnnotationsChange={handleAnnotationsChange}
                onSelectionChange={setSelectedAnnotationIds}
                onRequestTextAnnotation={(kind, point) =>
                  setTextModal({
                    mode: 'create',
                    kind,
                    point,
                    value: '',
                  })
                }
                onCursorDataCoord={setCursorDataCoord}
                onZoomRect={handleZoomToRect}
                onZoomClick={(factor, cx, cy) => handleZoomByFactor(factor, cx, cy)}
                onManualItemsChange={handleManualItemsChange}
              />
            </div>
          )}
        </section>
      </div>

      {/* Reusable Graph page bar */}
      <GraphPageBar
        pages={graphPages}
        activePageId={activePage?.id ?? null}
        onSelectPage={handleSelectPage}
        onAddPage={handleAddPage}
        onRenamePage={handleRenamePage}
        onDuplicatePage={handleDuplicatePage}
        onMovePage={handleMovePage}
        onReorderPages={handleReorderPages}
        onClearPage={handleClearPage}
        onDeletePage={handleDeletePage}
        onRestorePage={handleRestorePage}
        onPermanentlyDeletePage={handlePermanentlyDeletePage}
      />

      <ScaleCalibrationModal
        open={calibrateOpen}
        pixelsPerCm={settings.pixelsPerCm}
        onSave={(px) => {
          setPixelsPerCm(px);
          pushToast(`Saved ruler calibration (${px.toFixed(1)} px/cm).`);
        }}
        onClose={() => setCalibrateOpen(false)}
      />

      <Modal
        open={Boolean(textModal)}
        title={
          textModal?.mode === 'edit'
            ? 'Edit annotation text'
            : textModal?.kind === 'label'
              ? 'Add callout label'
              : 'Add text annotation'
        }
        onClose={() => setTextModal(null)}
        maxWidthClass="max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setTextModal(null)}
              className="px-4 min-h-[38px] text-xs font-semibold border control-surface cursor-pointer"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmitTextModal}
              className="px-4 min-h-[38px] text-xs font-semibold control-surface cursor-pointer"
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-primary-text)',
              }}
            >
              Save
            </button>
          </div>
        }
      >
        {textModal ? (
          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold" htmlFor="graph-ann-text-input">
              Text (anchored at x = {formatStatNumber(textModal.point.x, 2)}, y ={' '}
              {formatStatNumber(textModal.point.y, 2)})
            </label>
            <input
              id="graph-ann-text-input"
              type="text"
              value={textModal.value}
              maxLength={240}
              placeholder={textModal.kind === 'label' ? 'e.g. Turning point' : 'Annotation text…'}
              onChange={(e) =>
                setTextModal((prev) => (prev ? { ...prev, value: e.target.value } : null))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSubmitTextModal();
              }}
              className="w-full px-3 min-h-[40px] text-sm border control-surface"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function ScaleEditor({
  label,
  scale,
  onChange,
}: {
  label: string;
  scale: AxisScaleConfig;
  onChange: (patch: Partial<AxisScaleConfig>) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] font-bold" style={{ color: 'var(--color-muted-text)' }}>
        {label}
      </span>
      <select
        aria-label={label}
        value={scale.preset}
        onChange={(e) => onChange({ preset: e.target.value as ScalePreset })}
        className="w-full px-2 min-h-[34px] text-xs border control-surface"
        style={{
          backgroundColor: 'var(--color-background)',
          borderColor: 'var(--color-strong-border)',
          color: 'var(--color-text)',
        }}
      >
        {SCALE_PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      {scale.preset === 'custom' ? (
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <label className="flex flex-col gap-0.5">
            <span>Start</span>
            <input
              type="number"
              value={scale.start}
              onChange={(e) => onChange({ start: Number(e.target.value) })}
              className="px-2 min-h-[32px] border control-surface tabular-nums"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span>End</span>
            <input
              type="number"
              value={scale.end}
              onChange={(e) => onChange({ end: Number(e.target.value) })}
              className="px-2 min-h-[32px] border control-surface tabular-nums"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span>Interval</span>
            <input
              type="number"
              min={0.01}
              step="any"
              value={scale.interval}
              onChange={(e) => onChange({ interval: Number(e.target.value) || 1 })}
              className="px-2 min-h-[32px] border control-surface tabular-nums"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span>Divisions</span>
            <input
              type="number"
              min={1}
              max={40}
              value={scale.divisions}
              onChange={(e) => onChange({ divisions: Number(e.target.value) || 5 })}
              className="px-2 min-h-[32px] border control-surface tabular-nums"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            />
          </label>
          <label className="flex flex-col gap-0.5 col-span-2">
            <span>Label interval</span>
            <input
              type="number"
              min={0.01}
              step="any"
              value={scale.labelInterval}
              onChange={(e) => onChange({ labelInterval: Number(e.target.value) || 1 })}
              className="px-2 min-h-[32px] border control-surface tabular-nums"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            />
          </label>
        </div>
      ) : null}
    </div>
  );
}
