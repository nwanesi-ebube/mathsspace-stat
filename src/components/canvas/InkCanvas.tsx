import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  applyPartialEraser,
  clampZoom,
  computeFitPageViewport,
  computeFitWidthViewport,
  computeSelectionBounds,
  findHitStrokeIds,
  getCappedDpr,
  getSelectionHandlePoints,
  hitTestSelectionTarget,
  hitTestShape,
  isSelectionEmpty,
  recogniseFreehandShape,
  renderCommittedLayer,
  renderLiveLayer,
  rotateSelection,
  scaleSelection,
  screenToPage,
  selectInLasso,
  selectInRect,
  translateSelection,
  zoomAtScreenPoint,
  SELECTION_HANDLE_RADIUS,
  type SelectionBounds,
  type SelectionIds,
} from '../../engines/ink/index.ts';
import { getStorageAdapter } from '../../storage/index.ts';
import { cloneProject, generateId } from '../../storage/projectModel.ts';
import type {
  CanvasShape,
  CursorMarker,
  EraserMode,
  InkPoint,
  InkStroke,
  InkTool,
  PageContentSnapshot,
  PageViewport,
  PenId,
  PenPresetConfig,
  ProjectCanvasPage,
  ShapeKind,
  ThemePalette,
} from '../../types/index.ts';

export interface InkCanvasHandle {
  fitPage: () => void;
  fitWidth: () => void;
  zoomBy: (factor: number) => void;
  resetZoom: () => void;
}

interface InkCanvasProps {
  page: ProjectCanvasPage;
  tool: InkTool;
  activePenId: PenId;
  activePenPreset: PenPresetConfig;
  cursorMarker: CursorMarker;
  eraserMode: EraserMode;
  eraserSize: number;
  selectedShapeKind: ShapeKind;
  polygonSides: number;
  selection: SelectionIds;
  lowLatency: boolean;
  palette: ThemePalette;
  onSelectionChange: (selection: SelectionIds) => void;
  onCommitContent: (
    next: PageContentSnapshot,
    previous: PageContentSnapshot,
    extraUndoStates?: PageContentSnapshot[],
  ) => void;
  onViewportChange: (viewport: PageViewport) => void;
  onZoomDisplayChange: (zoom: number) => void;
  onNavigatePage: (delta: -1 | 1) => void;
  onEscapeTool: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onDeleteSelection: () => void;
  onLiveViewportChange?: (viewport: PageViewport, width: number, height: number) => void;
  onOpenQuickMenu?: (clientX: number, clientY: number) => void;
  onCanvasPointerDown?: () => void;
  canvasRef?: React.Ref<InkCanvasHandle>;
}

const PEN_PALM_COOLDOWN_MS = 600;

type DragMode =
  | { kind: 'none' }
  | { kind: 'draw' }
  | { kind: 'erase' }
  | { kind: 'pan'; sx: number; sy: number; panX: number; panY: number }
  | { kind: 'shape'; startX: number; startY: number }
  | { kind: 'marquee'; startX: number; startY: number }
  | { kind: 'lasso'; points: InkPoint[] }
  | {
      kind: 'move';
      startX: number;
      startY: number;
      initial: PageContentSnapshot;
    }
  | {
      kind: 'resize';
      corner: 'nw' | 'ne' | 'se' | 'sw';
      anchorX: number;
      anchorY: number;
      initialBounds: SelectionBounds;
      initial: PageContentSnapshot;
    }
  | {
      kind: 'rotate';
      cx: number;
      cy: number;
      startAngle: number;
      initial: PageContentSnapshot;
    };

function buildShapeFromDrag(
  kind: ShapeKind,
  startX: number,
  startY: number,
  curX: number,
  curY: number,
  preset: PenPresetConfig,
  polygonSides: number,
  id: string,
): CanvasShape {
  let w = curX - startX;
  let h = curY - startY;
  if (kind === 'square' || kind === 'circle') {
    const side = Math.max(Math.abs(w), Math.abs(h));
    w = w < 0 ? -side : side;
    h = h < 0 ? -side : side;
  }
  return {
    id,
    kind,
    x: startX,
    y: startY,
    width: w,
    height: h,
    rotation: 0,
    colour: preset.colour,
    strokeWidth: preset.width,
    opacity: preset.opacity,
    lineStyle: preset.lineStyle,
    sides: kind === 'polygon' ? polygonSides : undefined,
    createdAt: new Date().toISOString(),
  };
}

export function InkCanvas({
  page,
  tool,
  activePenId,
  activePenPreset,
  cursorMarker,
  eraserMode,
  eraserSize,
  selectedShapeKind,
  polygonSides,
  selection,
  lowLatency,
  palette,
  onSelectionChange,
  onCommitContent,
  onViewportChange,
  onZoomDisplayChange,
  onNavigatePage,
  onEscapeTool,
  onUndo,
  onRedo,
  onCut,
  onCopy,
  onPaste,
  onDeleteSelection,
  onLiveViewportChange,
  onOpenQuickMenu,
  onCanvasPointerDown,
  canvasRef,
}: InkCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const bgCardRef = useRef<HTMLDivElement>(null);
  const committedCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const [bgImageSrc, setBgImageSrc] = useState<string | null>(null);
  const hasBgImage = Boolean(page.backgroundImageId);

  useEffect(() => {
    const id = page.backgroundImageId;
    if (!id) {
      setBgImageSrc(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const asset = await getStorageAdapter().getImage(id);
        if (!cancelled) {
          setBgImageSrc(asset?.dataUrl ?? null);
        }
      } catch {
        if (!cancelled) setBgImageSrc(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [page.backgroundImageId]);

  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 0,
    height: 0,
    dpr: 1,
  });
  const viewportRef = useRef<PageViewport>(page.viewport);
  const pageRef = useRef<ProjectCanvasPage>(page);
  const paletteRef = useRef<ThemePalette>(palette);
  const toolRef = useRef<InkTool>(tool);
  const penIdRef = useRef<PenId>(activePenId);
  const penPresetRef = useRef<PenPresetConfig>(activePenPreset);
  const cursorMarkerRef = useRef<CursorMarker>(cursorMarker);
  const eraserModeRef = useRef<EraserMode>(eraserMode);
  const eraserSizeRef = useRef<number>(eraserSize);
  const shapeKindRef = useRef<ShapeKind>(selectedShapeKind);
  const polygonSidesRef = useRef<number>(polygonSides);
  const selectionRef = useRef<SelectionIds>(selection);
  const hasFittedPageIdsRef = useRef<Set<string>>(new Set());

  const dragRef = useRef<DragMode>({ kind: 'none' });
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const activeShapeRef = useRef<CanvasShape | null>(null);
  const marqueeRectRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const lassoPointsRef = useRef<InkPoint[] | null>(null);
  const hoverPointRef = useRef<{ x: number; y: number } | null>(null);

  const activePointerIdRef = useRef<number | null>(null);
  const activePointerTypeRef = useRef<string | null>(null);
  const lastPenEventTimeRef = useRef<number>(0);
  const liveRafRef = useRef<number | null>(null);
  const committedRafRef = useRef<number | null>(null);

  const workingContentRef = useRef<PageContentSnapshot>({
    strokes: page.strokes,
    shapes: page.shapes ?? [],
    objects: page.objects ?? [],
  });
  const eraserInitialRef = useRef<PageContentSnapshot | null>(null);
  const eraserChangedRef = useRef(false);

  const touchPointsRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef(false);
  const pinchStateRef = useRef<{
    distance: number;
    zoom: number;
    midX: number;
    midY: number;
  } | null>(null);

  pageRef.current = page;
  paletteRef.current = palette;
  toolRef.current = tool;
  penIdRef.current = activePenId;
  penPresetRef.current = activePenPreset;
  cursorMarkerRef.current = cursorMarker;
  eraserModeRef.current = eraserMode;
  eraserSizeRef.current = eraserSize;
  shapeKindRef.current = selectedShapeKind;
  polygonSidesRef.current = polygonSides;
  selectionRef.current = selection;

  const isWorkingMode = () => {
    const k = dragRef.current.kind;
    return k === 'erase' || k === 'move' || k === 'resize' || k === 'rotate';
  };

  const getCurrentContent = (): PageContentSnapshot =>
    isWorkingMode()
      ? workingContentRef.current
      : {
          strokes: pageRef.current.strokes,
          shapes: pageRef.current.shapes ?? [],
          objects: pageRef.current.objects ?? [],
        };

  const syncBackgroundCardTransform = useCallback(
    (viewWidth: number, viewHeight: number, vp: PageViewport, pg: ProjectCanvasPage) => {
      const card = bgCardRef.current;
      if (!card) return;
      const tx = viewWidth / 2 - vp.panX * vp.zoom;
      const ty = viewHeight / 2 - vp.panY * vp.zoom;
      card.style.width = `${pg.width}px`;
      card.style.height = `${pg.height}px`;
      card.style.transform = `translate(${tx}px, ${ty}px) scale(${vp.zoom})`;
    },
    [],
  );

  const paintCommitted = useCallback(() => {
    const canvas = committedCanvasRef.current;
    if (!canvas) return;
    const currentPage = pageRef.current;
    const transparent = Boolean(currentPage.backgroundImageId);
    const ctx = transparent
      ? canvas.getContext('2d')
      : canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d');
    if (!ctx) return;
    const { width, height, dpr } = sizeRef.current;
    if (width <= 0 || height <= 0) return;

    const content = isWorkingMode()
      ? workingContentRef.current
      : {
          strokes: currentPage.strokes,
          shapes: currentPage.shapes ?? [],
          objects: currentPage.objects ?? [],
        };

    if (transparent) {
      syncBackgroundCardTransform(width, height, viewportRef.current, currentPage);
    }

    renderCommittedLayer(
      ctx,
      width,
      height,
      dpr,
      { ...currentPage, strokes: content.strokes, shapes: content.shapes },
      viewportRef.current,
      paletteRef.current,
      transparent,
    );
  }, [syncBackgroundCardTransform]);

  const scheduleCommittedPaint = useCallback(() => {
    if (committedRafRef.current !== null) return;
    committedRafRef.current = window.requestAnimationFrame(() => {
      committedRafRef.current = null;
      paintCommitted();
    });
  }, [paintCommitted]);

  const paintLive = useCallback(() => {
    const canvas = liveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { desynchronized: lowLatency });
    if (!ctx) return;
    const { width, height, dpr } = sizeRef.current;
    if (width <= 0 || height <= 0) return;

    const content = getCurrentContent();
    const selBounds = isSelectionEmpty(selectionRef.current)
      ? null
      : computeSelectionBounds(content.strokes, content.shapes, selectionRef.current);

    const t = toolRef.current;
    const isEraser = t === 'eraser';
    const showToolCursor =
      (isEraser || t === 'pen' || t === 'shape') &&
      dragRef.current.kind !== 'pan' &&
      !pinchStateRef.current;

    renderLiveLayer(
      ctx,
      width,
      height,
      dpr,
      {
        liveStroke: activeStrokeRef.current,
        liveShape: activeShapeRef.current,
        marqueeRect: marqueeRectRef.current,
        lassoPoints: lassoPointsRef.current,
        selectionBounds: selBounds,
        hoverPoint: hoverPointRef.current,
        cursorMarker: cursorMarkerRef.current,
        penColour: penPresetRef.current.colour,
        penWidth: penPresetRef.current.width,
        isEraser,
        eraserRadiusPage: eraserSizeRef.current / clampZoom(viewportRef.current.zoom),
        showToolCursor,
      },
      pageRef.current,
      viewportRef.current,
      paletteRef.current,
    );
  }, [lowLatency]);

  const scheduleLivePaint = useCallback(() => {
    if (liveRafRef.current !== null) return;
    liveRafRef.current = window.requestAnimationFrame(() => {
      liveRafRef.current = null;
      paintLive();
    });
  }, [paintLive]);

  const applyViewport = useCallback(
    (next: PageViewport, persist = true) => {
      viewportRef.current = next;
      onZoomDisplayChange(next.zoom);
      onLiveViewportChange?.(next, sizeRef.current.width, sizeRef.current.height);
      scheduleCommittedPaint();
      scheduleLivePaint();
      if (persist) {
        onViewportChange(next);
      }
    },
    [
      onLiveViewportChange,
      onViewportChange,
      onZoomDisplayChange,
      scheduleCommittedPaint,
      scheduleLivePaint,
    ],
  );

  // Sync page switch, strokes, shapes, objects, template, dimensions, and viewport.
  useEffect(() => {
    workingContentRef.current = {
      strokes: page.strokes,
      shapes: page.shapes ?? [],
      objects: page.objects ?? [],
    };
    viewportRef.current = page.viewport;
    onZoomDisplayChange(page.viewport.zoom);

    const { width, height } = sizeRef.current;
    if (width > 0 && height > 0 && !hasFittedPageIdsRef.current.has(page.id)) {
      hasFittedPageIdsRef.current.add(page.id);
      if (
        page.strokes.length === 0 &&
        (page.shapes ?? []).length === 0 &&
        (page.objects ?? []).length === 0 &&
        Math.abs(page.viewport.zoom - 1) < 0.001 &&
        Math.abs(page.viewport.panX - page.width / 2) < 0.5 &&
        Math.abs(page.viewport.panY - page.height / 2) < 0.5
      ) {
        const fitted = computeFitPageViewport(page.width, page.height, width, height);
        viewportRef.current = fitted;
        onZoomDisplayChange(fitted.zoom);
      }
    }
    onLiveViewportChange?.(viewportRef.current, width, height);
    paintCommitted();
    paintLive();
  }, [
    page.id,
    page.strokes,
    page.shapes,
    page.objects,
    page.template,
    page.customTemplate,
    page.width,
    page.height,
    page.viewport,
    palette,
    paintCommitted,
    paintLive,
    onLiveViewportChange,
    onZoomDisplayChange,
  ]);

  useEffect(() => {
    paintLive();
  }, [
    lowLatency,
    selection,
    tool,
    cursorMarker,
    eraserSize,
    activePenPreset.colour,
    activePenPreset.width,
    paintLive,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = getCappedDpr(2);
      sizeRef.current = { width, height, dpr };

      for (const canvas of [committedCanvasRef.current, liveCanvasRef.current]) {
        if (!canvas) continue;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
      }

      const currentPage = pageRef.current;
      if (!hasFittedPageIdsRef.current.has(currentPage.id)) {
        hasFittedPageIdsRef.current.add(currentPage.id);
        if (
          currentPage.strokes.length === 0 &&
          (currentPage.shapes ?? []).length === 0 &&
          Math.abs(currentPage.viewport.zoom - 1) < 0.001
        ) {
          const fitted = computeFitPageViewport(
            currentPage.width,
            currentPage.height,
            width,
            height,
          );
          viewportRef.current = fitted;
          onZoomDisplayChange(fitted.zoom);
        }
      }

      onLiveViewportChange?.(viewportRef.current, width, height);
      paintCommitted();
      paintLive();
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => {
      observer.disconnect();
      if (liveRafRef.current !== null) window.cancelAnimationFrame(liveRafRef.current);
      if (committedRafRef.current !== null) window.cancelAnimationFrame(committedRafRef.current);
      if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    };
  }, [paintCommitted, paintLive, onLiveViewportChange, onZoomDisplayChange]);

  useImperativeHandle(
    canvasRef,
    () => ({
      fitPage() {
        const { width, height } = sizeRef.current;
        if (width <= 0 || height <= 0) return;
        applyViewport(
          computeFitPageViewport(pageRef.current.width, pageRef.current.height, width, height),
          true,
        );
      },
      fitWidth() {
        const { width, height } = sizeRef.current;
        if (width <= 0 || height <= 0) return;
        applyViewport(
          computeFitWidthViewport(pageRef.current.width, pageRef.current.height, width, height),
          true,
        );
      },
      zoomBy(factor: number) {
        const { width, height } = sizeRef.current;
        applyViewport(
          zoomAtScreenPoint(
            viewportRef.current,
            viewportRef.current.zoom * factor,
            width / 2,
            height / 2,
            width,
            height,
          ),
          true,
        );
      },
      resetZoom() {
        const { width, height } = sizeRef.current;
        applyViewport(
          zoomAtScreenPoint(viewportRef.current, 1, width / 2, height / 2, width, height),
          true,
        );
      },
    }),
    [applyViewport],
  );

  // Wheel zoom toward cursor
  useEffect(() => {
    const el = liveCanvasRef.current;
    if (!el) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const { width, height } = sizeRef.current;

      if (event.ctrlKey || event.metaKey || Math.abs(event.deltaY) >= Math.abs(event.deltaX)) {
        const factor = Math.exp(-event.deltaY * 0.0018);
        applyViewport(
          zoomAtScreenPoint(
            viewportRef.current,
            viewportRef.current.zoom * factor,
            sx,
            sy,
            width,
            height,
          ),
          true,
        );
      } else {
        const z = clampZoom(viewportRef.current.zoom);
        applyViewport(
          {
            zoom: z,
            panX: viewportRef.current.panX + event.deltaX / z,
            panY: viewportRef.current.panY + event.deltaY / z,
          },
          true,
        );
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [applyViewport, lowLatency]);

  const toLocalCoords = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { sx: event.clientX - rect.left, sy: event.clientY - rect.top, rect };
  };

  const toPagePoint = (
    clientX: number,
    clientY: number,
    pressureRaw: number,
    pointerType: string,
    rect: DOMRect,
  ): InkPoint => {
    const { width, height } = sizeRef.current;
    const p = screenToPage(
      clientX - rect.left,
      clientY - rect.top,
      width,
      height,
      viewportRef.current,
    );
    const pressure =
      pointerType === 'pen'
        ? Math.max(0.05, Math.min(1, pressureRaw > 0 ? pressureRaw : 0.5))
        : 0.5;
    return { x: p.x, y: p.y, pressure, time: performance.now() };
  };

  const eraseAtPoints = (pts: InkPoint[]) => {
    const radius = eraserSizeRef.current / clampZoom(viewportRef.current.zoom);
    const current = workingContentRef.current;

    if (eraserModeRef.current === 'object') {
      const hitStrokeIds = findHitStrokeIds(current.strokes, pts, radius);
      const hitShapeIds = current.shapes
        .filter((sh) => pts.some((pt) => hitTestShape(sh, pt.x, pt.y, radius)))
        .map((sh) => sh.id);

      if (hitStrokeIds.length > 0 || hitShapeIds.length > 0) {
        const strokeSet = new Set(hitStrokeIds);
        const shapeSet = new Set(hitShapeIds);
        workingContentRef.current = {
          strokes: current.strokes.filter((s) => !strokeSet.has(s.id)),
          shapes: current.shapes.filter((sh) => !shapeSet.has(sh.id)),
          objects: current.objects,
        };
        eraserChangedRef.current = true;
        scheduleCommittedPaint();
      }
      return;
    }

    // Partial eraser: splits strokes at circular intersections (and removes touched shapes if directly hit).
    // Templates sit on their own layer and page objects are untouched by the ink eraser.
    const split = applyPartialEraser(current.strokes, pts, radius);
    const hitShapeIds = current.shapes
      .filter((sh) => pts.some((pt) => hitTestShape(sh, pt.x, pt.y, Math.max(2, radius * 0.45))))
      .map((sh) => sh.id);

    if (split.changed || hitShapeIds.length > 0) {
      const shapeSet = new Set(hitShapeIds);
      workingContentRef.current = {
        strokes: split.strokes,
        shapes:
          hitShapeIds.length > 0
            ? current.shapes.filter((sh) => !shapeSet.has(sh.id))
            : current.shapes,
        objects: current.objects,
      };
      eraserChangedRef.current = true;
      scheduleCommittedPaint();
    }
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  const cancelActiveInteraction = () => {
    clearLongPressTimer();
    activeStrokeRef.current = null;
    activeShapeRef.current = null;
    marqueeRectRef.current = null;
    lassoPointsRef.current = null;

    if (isWorkingMode()) {
      workingContentRef.current = {
        strokes: pageRef.current.strokes,
        shapes: pageRef.current.shapes ?? [],
        objects: pageRef.current.objects ?? [],
      };
      eraserInitialRef.current = null;
      eraserChangedRef.current = false;
    }

    dragRef.current = { kind: 'none' };
    activePointerIdRef.current = null;
    activePointerTypeRef.current = null;
    pinchStateRef.current = null;
    paintCommitted();
    paintLive();
  };

  const hitTestSelectionHandle = (
    px: number,
    py: number,
    bounds: SelectionBounds,
  ): 'rotate' | 'nw' | 'ne' | 'se' | 'sw' | null => {
    const handles = getSelectionHandlePoints(bounds, viewportRef.current.zoom);
    const tol = (SELECTION_HANDLE_RADIUS + 6) / clampZoom(viewportRef.current.zoom);
    if (Math.hypot(px - handles.rotate.x, py - handles.rotate.y) <= tol) return 'rotate';
    for (const corner of ['nw', 'ne', 'se', 'sw'] as const) {
      if (Math.hypot(px - handles[corner].x, py - handles[corner].y) <= tol) {
        return corner;
      }
    }
    return null;
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.focus({ preventScroll: true });
    onCanvasPointerDown?.();
    const now = performance.now();

    if (event.pointerType === 'pen') {
      lastPenEventTimeRef.current = now;
    } else if (
      event.pointerType === 'touch' &&
      (activePointerTypeRef.current === 'pen' ||
        now - lastPenEventTimeRef.current < PEN_PALM_COOLDOWN_MS)
    ) {
      return;
    }

    const { sx, sy, rect } = toLocalCoords(event);

    if (event.pointerType === 'touch') {
      touchPointsRef.current.set(event.pointerId, { x: sx, y: sy });
      if (touchPointsRef.current.size === 2) {
        clearLongPressTimer();
        activeStrokeRef.current = null;
        activeShapeRef.current = null;
        marqueeRectRef.current = null;
        lassoPointsRef.current = null;
        dragRef.current = { kind: 'none' };
        const [a, b] = Array.from(touchPointsRef.current.values());
        pinchStateRef.current = {
          distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
          zoom: viewportRef.current.zoom,
          midX: (a.x + b.x) / 2,
          midY: (a.y + b.y) / 2,
        };
        activePointerIdRef.current = null;
        paintLive();
        return;
      }

      // Start touch long-press timer for quick menu
      longPressFiredRef.current = false;
      longPressStartRef.current = { x: event.clientX, y: event.clientY };
      const cx = event.clientX;
      const cy = event.clientY;
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null;
        longPressFiredRef.current = true;
        cancelActiveInteraction();
        onOpenQuickMenu?.(cx, cy);
      }, 550);
    }

    if (event.button === 1 || toolRef.current === 'pan') {
      dragRef.current = {
        kind: 'pan',
        sx,
        sy,
        panX: viewportRef.current.panX,
        panY: viewportRef.current.panY,
      };
      activePointerIdRef.current = event.pointerId;
      activePointerTypeRef.current = event.pointerType;
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    activePointerIdRef.current = event.pointerId;
    activePointerTypeRef.current = event.pointerType;

    const pt = toPagePoint(event.clientX, event.clientY, event.pressure, event.pointerType, rect);
    hoverPointRef.current = { x: pt.x, y: pt.y };

    const t = toolRef.current;

    if (t === 'eraser') {
      const initial: PageContentSnapshot = {
        strokes: cloneProject(pageRef.current.strokes),
        shapes: cloneProject(pageRef.current.shapes ?? []),
        objects: cloneProject(pageRef.current.objects ?? []),
      };
      eraserInitialRef.current = initial;
      workingContentRef.current = cloneProject(initial);
      eraserChangedRef.current = false;
      dragRef.current = { kind: 'erase' };
      eraseAtPoints([pt]);
      scheduleLivePaint();
      return;
    }

    if (t === 'select-rect' || t === 'select-lasso') {
      const content: PageContentSnapshot = {
        strokes: pageRef.current.strokes,
        shapes: pageRef.current.shapes ?? [],
        objects: pageRef.current.objects ?? [],
      };
      // 1. Check active selection handles (resize / rotate)
      if (!isSelectionEmpty(selectionRef.current)) {
        const bounds = computeSelectionBounds(
          content.strokes,
          content.shapes,
          selectionRef.current,
        );
        if (bounds) {
          const hitHandle = hitTestSelectionHandle(pt.x, pt.y, bounds);
          if (hitHandle === 'rotate') {
            const snapshot = cloneProject(content);
            workingContentRef.current = cloneProject(content);
            dragRef.current = {
              kind: 'rotate',
              cx: bounds.cx,
              cy: bounds.cy,
              startAngle: Math.atan2(pt.y - bounds.cy, pt.x - bounds.cx),
              initial: snapshot,
            };
            return;
          }
          if (hitHandle) {
            const anchorX = hitHandle === 'nw' || hitHandle === 'sw' ? bounds.maxX : bounds.minX;
            const anchorY = hitHandle === 'nw' || hitHandle === 'ne' ? bounds.maxY : bounds.minY;
            const snapshot = cloneProject(content);
            workingContentRef.current = cloneProject(content);
            dragRef.current = {
              kind: 'resize',
              corner: hitHandle,
              anchorX,
              anchorY,
              initialBounds: bounds,
              initial: snapshot,
            };
            return;
          }
          if (
            pt.x >= bounds.minX - 6 &&
            pt.x <= bounds.maxX + 6 &&
            pt.y >= bounds.minY - 6 &&
            pt.y <= bounds.maxY + 6
          ) {
            const snapshot = cloneProject(content);
            workingContentRef.current = cloneProject(content);
            dragRef.current = {
              kind: 'move',
              startX: pt.x,
              startY: pt.y,
              initial: snapshot,
            };
            return;
          }
        }
      }

      // 2. Check clicking directly on an unselected item
      const directHit = hitTestSelectionTarget(content.strokes, content.shapes, pt.x, pt.y);
      if (directHit) {
        onSelectionChange(directHit);
        const snapshot = cloneProject(content);
        workingContentRef.current = cloneProject(content);
        dragRef.current = {
          kind: 'move',
          startX: pt.x,
          startY: pt.y,
          initial: snapshot,
        };
        scheduleLivePaint();
        return;
      }

      // 3. Otherwise start marquee or lasso drag
      onSelectionChange({ strokeIds: [], shapeIds: [] });
      if (t === 'select-rect') {
        dragRef.current = { kind: 'marquee', startX: pt.x, startY: pt.y };
        marqueeRectRef.current = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
      } else {
        dragRef.current = { kind: 'lasso', points: [pt] };
        lassoPointsRef.current = [pt];
      }
      scheduleLivePaint();
      return;
    }

    if (t === 'shape') {
      dragRef.current = { kind: 'shape', startX: pt.x, startY: pt.y };
      activeShapeRef.current = buildShapeFromDrag(
        shapeKindRef.current,
        pt.x,
        pt.y,
        pt.x,
        pt.y,
        penPresetRef.current,
        polygonSidesRef.current,
        generateId('shape'),
      );
      scheduleLivePaint();
      return;
    }

    // Pen drawing (all 7 pens)
    const preset = penPresetRef.current;
    dragRef.current = { kind: 'draw' };
    activeStrokeRef.current = {
      id: generateId('stroke'),
      penId: penIdRef.current,
      colour: preset.colour,
      width: preset.width,
      opacity: preset.opacity,
      lineStyle: preset.lineStyle,
      pressureEnabled: preset.pressureEnabled,
      points: [pt],
      createdAt: new Date().toISOString(),
    };
    scheduleLivePaint();
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const now = performance.now();
    if (event.pointerType === 'pen') {
      lastPenEventTimeRef.current = now;
    } else if (
      event.pointerType === 'touch' &&
      (activePointerTypeRef.current === 'pen' ||
        now - lastPenEventTimeRef.current < PEN_PALM_COOLDOWN_MS)
    ) {
      return;
    }

    const { sx, sy, rect } = toLocalCoords(event);

    // Cancel long-press if touch moved significantly
    if (event.pointerType === 'touch' && longPressStartRef.current) {
      if (
        Math.hypot(
          event.clientX - longPressStartRef.current.x,
          event.clientY - longPressStartRef.current.y,
        ) > 10
      ) {
        clearLongPressTimer();
      }
    }

    // Update hover tool cursor even when no button is held down.
    if (activePointerIdRef.current === null && event.pointerType !== 'touch') {
      const hp = screenToPage(
        sx,
        sy,
        sizeRef.current.width,
        sizeRef.current.height,
        viewportRef.current,
      );
      hoverPointRef.current = { x: hp.x, y: hp.y };
      scheduleLivePaint();
    }

    if (event.pointerType === 'touch' && touchPointsRef.current.has(event.pointerId)) {
      touchPointsRef.current.set(event.pointerId, { x: sx, y: sy });
      if (touchPointsRef.current.size === 2 && pinchStateRef.current) {
        const [a, b] = Array.from(touchPointsRef.current.values());
        const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const ratio = dist / pinchStateRef.current.distance;
        const nextVp = zoomAtScreenPoint(
          {
            ...viewportRef.current,
            panX:
              viewportRef.current.panX -
              (midX - pinchStateRef.current.midX) / clampZoom(viewportRef.current.zoom),
            panY:
              viewportRef.current.panY -
              (midY - pinchStateRef.current.midY) / clampZoom(viewportRef.current.zoom),
          },
          pinchStateRef.current.zoom * ratio,
          midX,
          midY,
          sizeRef.current.width,
          sizeRef.current.height,
        );
        pinchStateRef.current = { distance: dist, zoom: nextVp.zoom, midX, midY };
        applyViewport(nextVp, false);
        return;
      }
    }

    if (activePointerIdRef.current !== event.pointerId) return;

    const drag = dragRef.current;

    if (drag.kind === 'pan') {
      const z = clampZoom(viewportRef.current.zoom);
      applyViewport(
        {
          zoom: z,
          panX: drag.panX - (sx - drag.sx) / z,
          panY: drag.panY - (sy - drag.sy) / z,
        },
        false,
      );
      return;
    }

    const native = event.nativeEvent;
    const coalesced =
      typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    const sourceEvents = coalesced.length > 0 ? coalesced : [native];
    const sampledPoints = sourceEvents.map((ev) =>
      toPagePoint(ev.clientX, ev.clientY, ev.pressure, ev.pointerType, rect),
    );
    const latest = sampledPoints[sampledPoints.length - 1];
    hoverPointRef.current = { x: latest.x, y: latest.y };

    if (drag.kind === 'erase') {
      eraseAtPoints(sampledPoints);
      scheduleLivePaint();
      return;
    }

    if (drag.kind === 'draw' && activeStrokeRef.current) {
      for (const pt of sampledPoints) {
        activeStrokeRef.current.points.push(pt);
      }
      scheduleLivePaint();
      return;
    }

    if (drag.kind === 'shape' && activeShapeRef.current) {
      activeShapeRef.current = buildShapeFromDrag(
        shapeKindRef.current,
        drag.startX,
        drag.startY,
        latest.x,
        latest.y,
        penPresetRef.current,
        polygonSidesRef.current,
        activeShapeRef.current.id,
      );
      scheduleLivePaint();
      return;
    }

    if (drag.kind === 'marquee') {
      marqueeRectRef.current = {
        x1: drag.startX,
        y1: drag.startY,
        x2: latest.x,
        y2: latest.y,
      };
      scheduleLivePaint();
      return;
    }

    if (drag.kind === 'lasso') {
      for (const pt of sampledPoints) {
        drag.points.push(pt);
      }
      lassoPointsRef.current = drag.points;
      scheduleLivePaint();
      return;
    }

    if (drag.kind === 'move') {
      const dx = latest.x - drag.startX;
      const dy = latest.y - drag.startY;
      const moved = translateSelection(
        drag.initial.strokes,
        drag.initial.shapes,
        selectionRef.current,
        dx,
        dy,
      );
      workingContentRef.current = { ...moved, objects: drag.initial.objects };
      scheduleCommittedPaint();
      scheduleLivePaint();
      return;
    }

    if (drag.kind === 'resize') {
      const b = drag.initialBounds;
      const scaleX = (latest.x - drag.anchorX) / (
        (drag.corner === 'nw' || drag.corner === 'sw' ? b.minX : b.maxX) - drag.anchorX || 1
      );
      const scaleY = (latest.y - drag.anchorY) / (
        (drag.corner === 'nw' || drag.corner === 'ne' ? b.minY : b.maxY) - drag.anchorY || 1
      );
      const scaled = scaleSelection(
        drag.initial.strokes,
        drag.initial.shapes,
        selectionRef.current,
        drag.anchorX,
        drag.anchorY,
        scaleX,
        scaleY,
      );
      workingContentRef.current = { ...scaled, objects: drag.initial.objects };
      scheduleCommittedPaint();
      scheduleLivePaint();
      return;
    }

    if (drag.kind === 'rotate') {
      const angle = Math.atan2(latest.y - drag.cy, latest.x - drag.cx);
      const rotated = rotateSelection(
        drag.initial.strokes,
        drag.initial.shapes,
        selectionRef.current,
        drag.cx,
        drag.cy,
        angle - drag.startAngle,
      );
      workingContentRef.current = { ...rotated, objects: drag.initial.objects };
      scheduleCommittedPaint();
      scheduleLivePaint();
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    clearLongPressTimer();
    if (longPressFiredRef.current && event.pointerType === 'touch') {
      touchPointsRef.current.delete(event.pointerId);
      longPressFiredRef.current = false;
      return;
    }
    if (event.pointerType === 'touch') {
      touchPointsRef.current.delete(event.pointerId);
      if (touchPointsRef.current.size < 2 && pinchStateRef.current) {
        pinchStateRef.current = null;
        onViewportChange(viewportRef.current);
      }
    }

    if (activePointerIdRef.current !== event.pointerId) return;

    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Capture may already be released.
    }

    const drag = dragRef.current;
    dragRef.current = { kind: 'none' };
    activePointerIdRef.current = null;
    activePointerTypeRef.current = null;

    if (drag.kind === 'pan') {
      onViewportChange(viewportRef.current);
      return;
    }

    if (drag.kind === 'erase') {
      const before = eraserInitialRef.current;
      const after = workingContentRef.current;
      const changed = eraserChangedRef.current;
      eraserInitialRef.current = null;
      eraserChangedRef.current = false;
      if (before && changed) {
        onCommitContent(after, before);
      }
      paintLive();
      return;
    }

    if (drag.kind === 'marquee') {
      const r = marqueeRectRef.current;
      marqueeRectRef.current = null;
      if (r) {
        const rectBounds = {
          minX: Math.min(r.x1, r.x2),
          minY: Math.min(r.y1, r.y2),
          maxX: Math.max(r.x1, r.x2),
          maxY: Math.max(r.y1, r.y2),
        };
        if (rectBounds.maxX - rectBounds.minX > 4 || rectBounds.maxY - rectBounds.minY > 4) {
          onSelectionChange(
            selectInRect(pageRef.current.strokes, pageRef.current.shapes ?? [], rectBounds),
          );
        }
      }
      paintLive();
      return;
    }

    if (drag.kind === 'lasso') {
      const pts = lassoPointsRef.current;
      lassoPointsRef.current = null;
      if (pts && pts.length >= 3) {
        onSelectionChange(
          selectInLasso(pageRef.current.strokes, pageRef.current.shapes ?? [], pts),
        );
      }
      paintLive();
      return;
    }

    if (drag.kind === 'move' || drag.kind === 'resize' || drag.kind === 'rotate') {
      const before = drag.initial;
      const after = workingContentRef.current;
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        onCommitContent(after, before);
      }
      paintLive();
      return;
    }

    if (drag.kind === 'shape') {
      const shape = activeShapeRef.current;
      activeShapeRef.current = null;
      if (shape && (Math.abs(shape.width) > 4 || Math.abs(shape.height) > 4)) {
        const previous: PageContentSnapshot = {
          strokes: pageRef.current.strokes,
          shapes: pageRef.current.shapes ?? [],
          objects: pageRef.current.objects ?? [],
        };
        const next: PageContentSnapshot = {
          strokes: previous.strokes,
          shapes: [...previous.shapes, shape],
          objects: previous.objects,
        };
        workingContentRef.current = next;
        paintCommittedImmediate(next);
        paintLive();
        onCommitContent(next, previous);
      } else {
        paintLive();
      }
      return;
    }

    if (drag.kind === 'draw') {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      if (finished && finished.points.length > 0) {
        const previous: PageContentSnapshot = {
          strokes: pageRef.current.strokes,
          shapes: pageRef.current.shapes ?? [],
          objects: pageRef.current.objects ?? [],
        };

        // Shape pen tidies recognised line/rect/circle/triangle while storing raw ink in undo history!
        if (finished.penId === 'shape-pen') {
          const recognised = recogniseFreehandShape(finished.points);
          if (recognised) {
            const rawContent: PageContentSnapshot = {
              strokes: [...previous.strokes, finished],
              shapes: previous.shapes,
              objects: previous.objects,
            };
            const tidiedShape: CanvasShape = {
              id: generateId('shape'),
              kind: recognised.kind,
              x: recognised.x,
              y: recognised.y,
              width: recognised.width,
              height: recognised.height,
              rotation: 0,
              colour: finished.colour,
              strokeWidth: finished.width,
              opacity: finished.opacity ?? 1,
              lineStyle: finished.lineStyle ?? 'solid',
              createdAt: new Date().toISOString(),
            };
            const nextContent: PageContentSnapshot = {
              strokes: previous.strokes,
              shapes: [...previous.shapes, tidiedShape],
              objects: previous.objects,
            };
            workingContentRef.current = nextContent;
            paintCommittedImmediate(nextContent);
            paintLive();
            // First undo restores raw stroke; second undo removes it.
            onCommitContent(nextContent, previous, [rawContent]);
            return;
          }
        }

        const next: PageContentSnapshot = {
          strokes: [...previous.strokes, finished],
          shapes: previous.shapes,
          objects: previous.objects,
        };
        workingContentRef.current = next;
        paintCommittedImmediate(next);
        paintLive();
        onCommitContent(next, previous);
      } else {
        paintLive();
      }
    }
  };

  const paintCommittedImmediate = (content: PageContentSnapshot) => {
    const canvas = committedCanvasRef.current;
    if (!canvas) return;
    const currentPage = pageRef.current;
    const transparent = Boolean(currentPage.backgroundImageId);
    const ctx = transparent
      ? canvas.getContext('2d')
      : canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d');
    if (!ctx) return;
    if (transparent) {
      syncBackgroundCardTransform(
        sizeRef.current.width,
        sizeRef.current.height,
        viewportRef.current,
        currentPage,
      );
    }
    renderCommittedLayer(
      ctx,
      sizeRef.current.width,
      sizeRef.current.height,
      sizeRef.current.dpr,
      { ...currentPage, strokes: content.strokes, shapes: content.shapes },
      viewportRef.current,
      paletteRef.current,
      transparent,
    );
  };

  const handlePointerCancel = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'touch') {
      touchPointsRef.current.delete(event.pointerId);
    }
    if (activePointerIdRef.current === event.pointerId) {
      cancelActiveInteraction();
    }
  };

  const handlePointerLeave = () => {
    hoverPointRef.current = null;
    scheduleLivePaint();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLCanvasElement>) => {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (event.key === 'PageUp') {
      event.preventDefault();
      onNavigatePage(-1);
    } else if (event.key === 'PageDown') {
      event.preventDefault();
      onNavigatePage(1);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (!isSelectionEmpty(selectionRef.current)) {
        event.preventDefault();
        onDeleteSelection();
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (!isSelectionEmpty(selectionRef.current)) {
        onSelectionChange({ strokeIds: [], shapeIds: [] });
      } else if (toolRef.current !== 'pen') {
        onEscapeTool();
      }
    } else if (mod && !event.shiftKey && key === 'z') {
      event.preventDefault();
      onUndo();
    } else if (mod && ((event.shiftKey && key === 'z') || key === 'y')) {
      event.preventDefault();
      onRedo();
    } else if (mod && key === 'x') {
      if (!isSelectionEmpty(selectionRef.current)) {
        event.preventDefault();
        onCut();
      }
    } else if (mod && key === 'c') {
      if (!isSelectionEmpty(selectionRef.current)) {
        event.preventDefault();
        onCopy();
      }
    } else if (mod && key === 'v') {
      event.preventDefault();
      onPaste();
    }
  };

  const cursorClass =
    tool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : tool === 'select-rect' || tool === 'select-lasso'
        ? 'cursor-default'
        : tool === 'eraser'
          ? 'cursor-none'
          : cursorMarker !== 'none'
            ? 'cursor-none'
            : 'cursor-crosshair';

  return (
    <div
      ref={containerRef}
      className="relative flex-1 min-w-0 min-h-0 overflow-hidden select-none"
      style={{
        backgroundColor: palette.background,
        touchAction: 'none',
      }}
    >
      {hasBgImage ? (
        <div
          ref={bgCardRef}
          aria-hidden="true"
          className="absolute top-0 left-0 origin-top-left pointer-events-none shadow-sm overflow-hidden"
          style={{
            backgroundColor: palette.page,
            width: `${page.width}px`,
            height: `${page.height}px`,
            transformOrigin: '0 0',
          }}
        >
          {bgImageSrc ? (
            <img
              src={bgImageSrc}
              alt=""
              draggable={false}
              className="w-full h-full object-contain pointer-events-none select-none"
            />
          ) : null}
        </div>
      ) : null}
      <canvas
        key={hasBgImage ? 'committed-alpha' : 'committed-opaque'}
        ref={committedCanvasRef}
        aria-hidden="true"
        className="absolute inset-0 block pointer-events-none"
      />
      <canvas
        key={lowLatency ? 'live-low-latency' : 'live-standard'}
        ref={liveCanvasRef}
        tabIndex={0}
        role="img"
        aria-label={`Drawing canvas for ${page.title}. Use PageUp and PageDown to switch pages.`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        onKeyDown={handleKeyDown}
        onContextMenu={(event) => {
          if (!onOpenQuickMenu) return;
          event.preventDefault();
          onOpenQuickMenu(event.clientX, event.clientY);
        }}
        className={`absolute inset-0 block focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-inset ${cursorClass}`}
        style={{ touchAction: 'none' }}
      />
    </div>
  );
}
