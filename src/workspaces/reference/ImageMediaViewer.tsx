import {
  ArrowUpRight,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Hand,
  Highlighter,
  ImagePlus,
  Lasso,
  Maximize2,
  Minimize2,
  Minus,
  PenTool,
  Pencil,
  Redo2,
  RotateCcw,
  RotateCw,
  Shapes,
  Tag,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../../components/Modal.tsx';
import { applyPartialEraser } from '../../engines/ink/eraser.ts';
import { drawStroke } from '../../engines/ink/renderer.ts';
import {
  deleteSelectionItems,
  hitTestSelectionTarget,
  isSelectionEmpty,
  selectInLasso,
  translateSelection,
  type SelectionIds,
} from '../../engines/ink/selection.ts';
import { drawCanvasShape, hitTestShape } from '../../engines/ink/shapes.ts';
import {
  clampMediaZoom,
  computeMediaFitZoom,
  countMediaAnnotations,
  createEmptyMediaAnnotations,
  getImageToViewMatrix,
  getTransformedDimensions,
  imageToViewPoint,
  normaliseMediaTransform,
  rotateMediaCcw,
  rotateMediaCw,
  toggleFlipH,
  toggleFlipV,
  viewToImagePoint,
} from '../../engines/media/geometry.ts';
import type {
  MediaAnnotationStore,
  MediaLabel,
  MediaPoint,
  MediaToolId,
  MediaTransform,
} from '../../engines/media/types.ts';
import { useSettings } from '../../settings/SettingsContext.tsx';
import { generateId } from '../../storage/projectModel.ts';
import type {
  CanvasShape,
  EraserMode,
  InkPoint,
  InkStroke,
  PenId,
  ProjectReferenceFile,
  ShapeKind,
} from '../../types/index.ts';

const QUICK_COLOURS = ['#1F4E8C', '#B93A30', '#1F5E5B', '#F5C443', '#6E4F8C', '#1C1B18'];

const SHAPE_CHOICES: { id: ShapeKind; label: string }[] = [
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'circle', label: 'Circle' },
  { id: 'ellipse', label: 'Ellipse' },
  { id: 'triangle', label: 'Triangle' },
];

interface ImageMediaViewerProps {
  file: ProjectReferenceFile;
  blobUrl: string;
  isGif: boolean;
  toolbarHidden: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onUpdateFile: (patch: (prev: ProjectReferenceFile) => ProjectReferenceFile) => void;
  onUseAsWritingBackground: (natW: number, natH: number) => void;
}

const EMPTY_SELECTION: SelectionIds = { strokeIds: [], shapeIds: [] };

export function ImageMediaViewer({
  file,
  blobUrl,
  isGif,
  toolbarHidden,
  isFullscreen,
  onToggleFullscreen,
  onUpdateFile,
  onUseAsWritingBackground,
}: ImageMediaViewerProps) {
  const { requestConfirmation, pushToast } = useSettings();

  const [natSize, setNatSize] = useState<{ w: number; h: number }>({
    w: file.naturalWidth && file.naturalWidth > 0 ? file.naturalWidth : 800,
    h: file.naturalHeight && file.naturalHeight > 0 ? file.naturalHeight : 600,
  });
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  const transform: MediaTransform = useMemo(
    () =>
      normaliseMediaTransform({
        rotation: file.rotation ?? 0,
        flipH: file.flipH ?? false,
        flipV: file.flipV ?? false,
      }),
    [file.flipH, file.flipV, file.rotation],
  );

  const annotations: MediaAnnotationStore = useMemo(
    () => file.mediaAnnotations ?? createEmptyMediaAnnotations(),
    [file.mediaAnnotations],
  );

  const [zoom, setZoom] = useState(1);
  const [activeTool, setActiveTool] = useState<MediaToolId>('pan');
  const [colour, setColour] = useState('#1F4E8C');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [opacity, setOpacity] = useState(1);
  const [eraserMode, setEraserMode] = useState<EraserMode>('partial');
  const [eraserSize, setEraserSize] = useState(16);
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rectangle');
  const [selection, setSelection] = useState<SelectionIds>(EMPTY_SELECTION);

  // Undo/redo stacks per file
  const [undoStack, setUndoStack] = useState<MediaAnnotationStore[]>([]);
  const [redoStack, setRedoStack] = useState<MediaAnnotationStore[]>([]);

  // Label editor modal
  const [labelModal, setLabelModal] = useState<{
    mode: 'create' | 'edit';
    point: MediaPoint;
    labelId?: string;
    text: string;
    colour: string;
    fontSize: number;
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const committedCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const initialFitDoneRef = useRef(false);

  // Mutable interaction refs (keeps drawing 60fps with zero React lag over live GIFs)
  const annotationsRef = useRef(annotations);
  const transformRef = useRef(transform);
  const zoomRef = useRef(zoom);
  const natSizeRef = useRef(natSize);
  const selectionRef = useRef(selection);
  useEffect(() => {
    annotationsRef.current = annotations;
    transformRef.current = transform;
    zoomRef.current = zoom;
    natSizeRef.current = natSize;
    selectionRef.current = selection;
  }, [annotations, natSize, selection, transform, zoom]);

  // Reset transient state when switching files
  useEffect(() => {
    initialFitDoneRef.current = false;
    setImageLoaded(false);
    setImageFailed(false);
    setSelection(EMPTY_SELECTION);
    setUndoStack([]);
    setRedoStack([]);
    setNatSize({
      w: file.naturalWidth && file.naturalWidth > 0 ? file.naturalWidth : 800,
      h: file.naturalHeight && file.naturalHeight > 0 ? file.naturalHeight : 600,
    });
  }, [file.id, file.naturalHeight, file.naturalWidth]);

  const drawingRef = useRef<{
    mode: 'none' | 'pan' | 'stroke' | 'shape' | 'eraser' | 'lasso' | 'move-selection';
    pointerId: number | null;
    startClientX: number;
    startClientY: number;
    startScrollLeft: number;
    startScrollTop: number;
    startImgPt: MediaPoint;
    lastImgPt: MediaPoint;
    points: InkPoint[];
    lassoPoints: MediaPoint[];
    previewShape: CanvasShape | null;
    workingAnnotations: MediaAnnotationStore | null;
    historySnapshot: MediaAnnotationStore | null;
    dirty: boolean;
  }>({
    mode: 'none',
    pointerId: null,
    startClientX: 0,
    startClientY: 0,
    startScrollLeft: 0,
    startScrollTop: 0,
    startImgPt: { x: 0, y: 0 },
    lastImgPt: { x: 0, y: 0 },
    points: [],
    lassoPoints: [],
    previewShape: null,
    workingAnnotations: null,
    historySnapshot: null,
    dirty: false,
  });

  const dims = useMemo(
    () => getTransformedDimensions(natSize.w, natSize.h, transform.rotation),
    [natSize.h, natSize.w, transform.rotation],
  );
  const displayW = Math.max(1, Math.round(dims.width * zoom));
  const displayH = Math.max(1, Math.round(dims.height * zoom));
  const matrix = useMemo(
    () => getImageToViewMatrix(natSize.w, natSize.h, zoom, transform),
    [natSize.h, natSize.w, transform, zoom],
  );

  const commitAnnotations = useCallback(
    (
      updater: (prev: MediaAnnotationStore) => MediaAnnotationStore,
      pushHistory = true,
      explicitSnapshot?: MediaAnnotationStore,
    ) => {
      const prev = annotationsRef.current;
      if (pushHistory) {
        const snap =
          explicitSnapshot ?? (JSON.parse(JSON.stringify(prev)) as MediaAnnotationStore);
        setUndoStack((s) => [...s.slice(-39), snap]);
        setRedoStack([]);
      }
      const next = updater(prev);
      annotationsRef.current = next;
      onUpdateFile((f) => ({ ...f, mediaAnnotations: next }));
    },
    [onUpdateFile],
  );

  const paintCommitted = useCallback(
    (overrideStore?: MediaAnnotationStore) => {
      const canvas = committedCanvasRef.current;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const w = displayW;
      const h = displayH;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const m = getImageToViewMatrix(natSize.w, natSize.h, zoom, transform);
      ctx.setTransform(dpr * m.a, dpr * m.b, dpr * m.c, dpr * m.d, dpr * m.e, dpr * m.f);

      const store = overrideStore ?? annotationsRef.current;
      const strokeSet = new Set(selectionRef.current.strokeIds);
      const shapeSet = new Set(selectionRef.current.shapeIds);

      for (const stroke of store.strokes) {
        drawStroke(ctx, stroke);
        if (strokeSet.has(stroke.id) && stroke.points.length > 0) {
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const p of stroke.points) {
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
          }
          ctx.save();
          ctx.strokeStyle = '#1F4E8C';
          ctx.lineWidth = Math.max(1, 1.5 / zoom);
          ctx.setLineDash([4 / zoom, 3 / zoom]);
          ctx.strokeRect(minX - 4, minY - 4, maxX - minX + 8, maxY - minY + 8);
          ctx.restore();
        }
      }
      for (const shape of store.shapes) {
        drawCanvasShape(ctx, shape);
        if (shapeSet.has(shape.id)) {
          const minX = Math.min(shape.x, shape.x + shape.width);
          const minY = Math.min(shape.y, shape.y + shape.height);
          const bw = Math.abs(shape.width);
          const bh = Math.abs(shape.height);
          ctx.save();
          ctx.strokeStyle = '#1F4E8C';
          ctx.lineWidth = Math.max(1, 1.5 / zoom);
          ctx.setLineDash([4 / zoom, 3 / zoom]);
          ctx.strokeRect(minX - 4, minY - 4, bw + 8, bh + 8);
          ctx.restore();
        }
      }
    },
    [displayH, displayW, natSize.h, natSize.w, transform, zoom],
  );

  const paintLive = useCallback(() => {
    const canvas = liveCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = displayW;
    const h = displayH;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const st = drawingRef.current;
    const m = getImageToViewMatrix(natSize.w, natSize.h, zoom, transform);
    ctx.setTransform(dpr * m.a, dpr * m.b, dpr * m.c, dpr * m.d, dpr * m.e, dpr * m.f);

    if (st.mode === 'stroke' && st.points.length > 0) {
      const penId: PenId =
        activeTool === 'pencil'
          ? 'pencil'
          : activeTool === 'highlighter'
            ? 'highlighter'
            : 'fountain';
      drawStroke(ctx, {
        id: '__live__',
        penId,
        colour,
        width: activeTool === 'highlighter' ? Math.max(12, strokeWidth * 4) : strokeWidth,
        opacity: activeTool === 'highlighter' ? Math.min(0.45, opacity * 0.4) : opacity,
        pressureEnabled: true,
        lineStyle: 'solid',
        points: st.points,
        createdAt: '',
      });
    } else if (st.mode === 'shape' && st.previewShape) {
      drawCanvasShape(ctx, st.previewShape);
    } else if (st.mode === 'lasso' && st.lassoPoints.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#1F4E8C';
      ctx.fillStyle = 'rgba(31, 78, 140, 0.12)';
      ctx.lineWidth = Math.max(1, 1.5 / zoom);
      ctx.setLineDash([5 / zoom, 4 / zoom]);
      ctx.beginPath();
      ctx.moveTo(st.lassoPoints[0].x, st.lassoPoints[0].y);
      for (let i = 1; i < st.lassoPoints.length; i += 1) {
        ctx.lineTo(st.lassoPoints[i].x, st.lassoPoints[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }, [activeTool, colour, displayH, displayW, natSize.h, natSize.w, opacity, strokeWidth, transform, zoom]);

  useEffect(() => {
    paintCommitted();
    paintLive();
  }, [annotations, paintCommitted, paintLive, selection, transform, zoom]);

  const handleFit = useCallback(
    (mode: 'fit-screen' | 'fit-width', overrideNat?: { w: number; h: number }) => {
      const scroller = scrollRef.current;
      const vw = scroller?.clientWidth ?? 900;
      const vh = scroller?.clientHeight ?? 620;
      const sz = overrideNat ?? natSizeRef.current;
      setZoom(computeMediaFitZoom(sz.w, sz.h, transformRef.current.rotation, vw, vh, mode));
    },
    [],
  );

  // Ctrl/Meta + wheel zooms smoothly around centre
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setZoom((prev) => clampMediaZoom(prev * factor));
    };
    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => scroller.removeEventListener('wheel', onWheel);
  }, []);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    const currentSnap = JSON.parse(JSON.stringify(annotationsRef.current)) as MediaAnnotationStore;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s.slice(-39), currentSnap]);
    setSelection(EMPTY_SELECTION);
    onUpdateFile((f) => ({ ...f, mediaAnnotations: previous }));
  }, [onUpdateFile, undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const currentSnap = JSON.parse(JSON.stringify(annotationsRef.current)) as MediaAnnotationStore;
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s.slice(-39), currentSnap]);
    setSelection(EMPTY_SELECTION);
    onUpdateFile((f) => ({ ...f, mediaAnnotations: next }));
  }, [onUpdateFile, redoStack]);

  const handleClearAnnotations = () => {
    const total = countMediaAnnotations(annotations);
    if (total === 0) return;
    const snapshot = JSON.parse(JSON.stringify(annotations)) as MediaAnnotationStore;
    requestConfirmation({
      title: `Clear annotations on "${file.name}"?`,
      message:
        'The original image or GIF stays untouched. You can undo clearing these annotations.',
      confirmLabel: 'Clear annotations',
      destructive: true,
      onConfirm: () => {
        commitAnnotations(() => createEmptyMediaAnnotations(), true, snapshot);
        setSelection(EMPTY_SELECTION);
        pushToast(
          `Cleared annotations on "${file.name}".`,
          () => {
            onUpdateFile((f) => ({ ...f, mediaAnnotations: snapshot }));
          },
          10000,
        );
      },
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      handleRedo();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !isSelectionEmpty(selection)) {
      e.preventDefault();
      const sel = selection;
      commitAnnotations((prev) => {
        const res = deleteSelectionItems(prev.strokes, prev.shapes, sel);
        return { ...prev, strokes: res.strokes, shapes: res.shapes };
      });
      setSelection(EMPTY_SELECTION);
    }
  };

  const clientToImagePoint = (clientX: number, clientY: number): MediaPoint => {
    const canvas = liveCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const vx = clientX - rect.left;
    const vy = clientY - rect.top;
    return viewToImagePoint(
      { x: vx, y: vy },
      natSizeRef.current.w,
      natSizeRef.current.h,
      zoomRef.current,
      transformRef.current,
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    const canvas = liveCanvasRef.current;
    if (!canvas) return;
    const scroller = scrollRef.current;
    const imgPt = clientToImagePoint(e.clientX, e.clientY);

    // Label creation opens modal directly
    if (activeTool === 'label' && e.button === 0) {
      setLabelModal({
        mode: 'create',
        point: imgPt,
        text: '',
        colour,
        fontSize: 14,
      });
      return;
    }

    canvas.setPointerCapture(e.pointerId);

    // Middle mouse or Pan tool pans the scrollable viewport
    if (activeTool === 'pan' || e.button === 1) {
      drawingRef.current = {
        ...drawingRef.current,
        mode: 'pan',
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startScrollLeft: scroller?.scrollLeft ?? 0,
        startScrollTop: scroller?.scrollTop ?? 0,
        dirty: false,
      };
      return;
    }

    if (activeTool === 'pen' || activeTool === 'pencil' || activeTool === 'highlighter') {
      const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
      drawingRef.current = {
        ...drawingRef.current,
        mode: 'stroke',
        pointerId: e.pointerId,
        points: [{ x: imgPt.x, y: imgPt.y, pressure }],
        dirty: true,
      };
      paintLive();
      return;
    }

    if (activeTool === 'shape' || activeTool === 'line' || activeTool === 'arrow') {
      const kind: ShapeKind =
        activeTool === 'line' ? 'line' : activeTool === 'arrow' ? 'arrow' : shapeKind;
      drawingRef.current = {
        ...drawingRef.current,
        mode: 'shape',
        pointerId: e.pointerId,
        startImgPt: imgPt,
        previewShape: {
          id: '__preview__',
          kind,
          x: imgPt.x,
          y: imgPt.y,
          width: 0,
          height: 0,
          colour,
          strokeWidth,
          opacity,
          lineStyle: 'solid',
          rotation: 0,
          createdAt: '',
        },
        dirty: true,
      };
      paintLive();
      return;
    }

    if (activeTool === 'eraser') {
      const snapshot = JSON.parse(
        JSON.stringify(annotationsRef.current),
      ) as MediaAnnotationStore;
      const working = JSON.parse(
        JSON.stringify(annotationsRef.current),
      ) as MediaAnnotationStore;
      const radius = eraserSize / zoomRef.current;
      let changed = false;

      if (eraserMode === 'object') {
        const hit = hitTestSelectionTarget(working.strokes, working.shapes, imgPt.x, imgPt.y);
        if (hit) {
          const res = deleteSelectionItems(working.strokes, working.shapes, hit);
          working.strokes = res.strokes;
          working.shapes = res.shapes;
          changed = true;
        } else {
          const shapeHit = working.shapes.findIndex((sh) => hitTestShape(sh, imgPt.x, imgPt.y, radius));
          if (shapeHit >= 0) {
            working.shapes.splice(shapeHit, 1);
            changed = true;
          }
        }
      } else {
        const res = applyPartialEraser(working.strokes, [imgPt], radius);
        if (res.changed) {
          working.strokes = res.strokes;
          changed = true;
        }
      }

      drawingRef.current = {
        ...drawingRef.current,
        mode: 'eraser',
        pointerId: e.pointerId,
        lastImgPt: imgPt,
        workingAnnotations: working,
        historySnapshot: snapshot,
        dirty: changed,
      };
      if (changed) paintCommitted(working);
      return;
    }

    if (activeTool === 'lasso') {
      const hit = !isSelectionEmpty(selectionRef.current)
        ? hitTestSelectionTarget(
            annotationsRef.current.strokes,
            annotationsRef.current.shapes,
            imgPt.x,
            imgPt.y,
          )
        : null;
      const insideCurrent =
        hit &&
        (hit.strokeIds.some((id) => selectionRef.current.strokeIds.includes(id)) ||
          hit.shapeIds.some((id) => selectionRef.current.shapeIds.includes(id)));

      if (insideCurrent) {
        const snapshot = JSON.parse(
          JSON.stringify(annotationsRef.current),
        ) as MediaAnnotationStore;
        const working = JSON.parse(
          JSON.stringify(annotationsRef.current),
        ) as MediaAnnotationStore;
        drawingRef.current = {
          ...drawingRef.current,
          mode: 'move-selection',
          pointerId: e.pointerId,
          startImgPt: imgPt,
          lastImgPt: imgPt,
          workingAnnotations: working,
          historySnapshot: snapshot,
          dirty: false,
        };
      } else {
        setSelection(EMPTY_SELECTION);
        drawingRef.current = {
          ...drawingRef.current,
          mode: 'lasso',
          pointerId: e.pointerId,
          lassoPoints: [imgPt],
          dirty: false,
        };
        paintLive();
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = drawingRef.current;
    if (st.mode === 'none' || st.pointerId !== e.pointerId) return;

    if (st.mode === 'pan') {
      const scroller = scrollRef.current;
      if (scroller) {
        scroller.scrollLeft = st.startScrollLeft - (e.clientX - st.startClientX);
        scroller.scrollTop = st.startScrollTop - (e.clientY - st.startClientY);
      }
      return;
    }

    const imgPt = clientToImagePoint(e.clientX, e.clientY);

    if (st.mode === 'stroke') {
      const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
      st.points.push({ x: imgPt.x, y: imgPt.y, pressure });
      paintLive();
      return;
    }

    if (st.mode === 'shape' && st.previewShape) {
      st.previewShape = {
        ...st.previewShape,
        width: imgPt.x - st.startImgPt.x,
        height: imgPt.y - st.startImgPt.y,
      };
      paintLive();
      return;
    }

    if (st.mode === 'eraser' && st.workingAnnotations) {
      const radius = eraserSize / zoomRef.current;
      let changed = false;
      if (eraserMode === 'object') {
        const hit = hitTestSelectionTarget(
          st.workingAnnotations.strokes,
          st.workingAnnotations.shapes,
          imgPt.x,
          imgPt.y,
        );
        if (hit) {
          const res = deleteSelectionItems(
            st.workingAnnotations.strokes,
            st.workingAnnotations.shapes,
            hit,
          );
          st.workingAnnotations.strokes = res.strokes;
          st.workingAnnotations.shapes = res.shapes;
          changed = true;
        }
      } else {
        const res = applyPartialEraser(
          st.workingAnnotations.strokes,
          [st.lastImgPt, imgPt],
          radius,
        );
        if (res.changed) {
          st.workingAnnotations.strokes = res.strokes;
          changed = true;
        }
      }
      st.lastImgPt = imgPt;
      if (changed) {
        st.dirty = true;
        paintCommitted(st.workingAnnotations);
      }
      return;
    }

    if (st.mode === 'lasso') {
      st.lassoPoints.push(imgPt);
      paintLive();
      return;
    }

    if (st.mode === 'move-selection' && st.workingAnnotations) {
      const dx = imgPt.x - st.lastImgPt.x;
      const dy = imgPt.y - st.lastImgPt.y;
      if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
        const moved = translateSelection(
          st.workingAnnotations.strokes,
          st.workingAnnotations.shapes,
          selectionRef.current,
          dx,
          dy,
        );
        st.workingAnnotations.strokes = moved.strokes;
        st.workingAnnotations.shapes = moved.shapes;
        st.lastImgPt = imgPt;
        st.dirty = true;
        paintCommitted(st.workingAnnotations);
      }
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = drawingRef.current;
    if (st.mode === 'none' || st.pointerId !== e.pointerId) return;
    const canvas = liveCanvasRef.current;
    if (canvas?.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }

    if (st.mode === 'stroke' && st.points.length > 0) {
      const penId: PenId =
        activeTool === 'pencil'
          ? 'pencil'
          : activeTool === 'highlighter'
            ? 'highlighter'
            : 'fountain';
      const newStroke: InkStroke = {
        id: generateId('mstrk'),
        penId,
        colour,
        width: activeTool === 'highlighter' ? Math.max(12, strokeWidth * 4) : strokeWidth,
        opacity: activeTool === 'highlighter' ? Math.min(0.45, opacity * 0.4) : opacity,
        pressureEnabled: true,
        lineStyle: 'solid',
        points: st.points.slice(),
        createdAt: new Date().toISOString(),
      };
      commitAnnotations((prev) => ({
        ...prev,
        strokes: [...prev.strokes, newStroke],
      }));
    } else if (st.mode === 'shape' && st.previewShape) {
      const sh = st.previewShape;
      if (Math.hypot(sh.width, sh.height) >= 4) {
        const created: CanvasShape = {
          ...sh,
          id: generateId('mshp'),
          createdAt: new Date().toISOString(),
        };
        commitAnnotations((prev) => ({
          ...prev,
          shapes: [...prev.shapes, created],
        }));
      }
    } else if (
      (st.mode === 'eraser' || st.mode === 'move-selection') &&
      st.dirty &&
      st.workingAnnotations &&
      st.historySnapshot
    ) {
      const finalStore = st.workingAnnotations;
      const snap = st.historySnapshot;
      commitAnnotations(() => finalStore, true, snap);
    } else if (st.mode === 'lasso' && st.lassoPoints.length >= 3) {
      const picked = selectInLasso(
        annotationsRef.current.strokes,
        annotationsRef.current.shapes,
        st.lassoPoints,
      );
      setSelection(picked);
    }

    drawingRef.current = {
      ...drawingRef.current,
      mode: 'none',
      pointerId: null,
      points: [],
      lassoPoints: [],
      previewShape: null,
      workingAnnotations: null,
      historySnapshot: null,
      dirty: false,
    };
    paintLive();
  };

  const handleSaveLabel = () => {
    if (!labelModal) return;
    const trimmed = labelModal.text.trim();
    if (!trimmed) {
      setLabelModal(null);
      return;
    }
    if (labelModal.mode === 'create') {
      const lbl: MediaLabel = {
        id: generateId('mlbl'),
        x: labelModal.point.x,
        y: labelModal.point.y,
        text: trimmed,
        colour: labelModal.colour,
        fontSize: labelModal.fontSize,
        createdAt: new Date().toISOString(),
      };
      commitAnnotations((prev) => ({ ...prev, labels: [...prev.labels, lbl] }));
    } else if (labelModal.labelId) {
      const targetId = labelModal.labelId;
      commitAnnotations((prev) => ({
        ...prev,
        labels: prev.labels.map((l) =>
          l.id === targetId
            ? { ...l, text: trimmed, colour: labelModal.colour, fontSize: labelModal.fontSize }
            : l,
        ),
      }));
    }
    setLabelModal(null);
  };

  const handleDeleteLabel = () => {
    if (!labelModal?.labelId) return;
    const targetId = labelModal.labelId;
    const removed = annotations.labels.find((l) => l.id === targetId);
    commitAnnotations((prev) => ({
      ...prev,
      labels: prev.labels.filter((l) => l.id !== targetId),
    }));
    setLabelModal(null);
    if (removed) {
      pushToast('Deleted label.', () => {
        onUpdateFile((f) => {
          const cur = f.mediaAnnotations ?? createEmptyMediaAnnotations();
          return {
            ...f,
            mediaAnnotations: { ...cur, labels: [...cur.labels, removed] },
          };
        });
      });
    }
  };

  const totalAnnotations = countMediaAnnotations(annotations);
  const cursorClass =
    activeTool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'label'
        ? 'cursor-text'
        : 'cursor-crosshair';

  return (
    <div
      className="flex-1 flex flex-col min-h-0 min-w-0 outline-none"
      tabIndex={-1}
      onKeyDown={handleKeyDown}
    >
      {/* Image & GIF Annotation Toolbar */}
      {!toolbarHidden ? (
        <div
          role="toolbar"
          aria-label="Image and GIF viewing and annotation toolbar"
          className="flex flex-col gap-1.5 px-3 py-2 border-b text-[11px]"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          {/* Row 1: Zoom, Fit, Rotate, Flip, Writing BG, Full screen */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div
              className="flex items-center gap-1 pr-2 border-r"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => clampMediaZoom(z / 1.2))}
                className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
              >
                <ZoomOut size={13} />
              </button>
              <span className="min-w-[44px] text-center font-bold tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => clampMediaZoom(z * 1.2))}
                className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
              >
                <ZoomIn size={13} />
              </button>
              <button
                type="button"
                onClick={() => handleFit('fit-screen')}
                className="px-2 h-7 font-semibold border control-surface cursor-pointer whitespace-nowrap"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
              >
                Fit screen
              </button>
              <button
                type="button"
                onClick={() => handleFit('fit-width')}
                className="px-2 h-7 font-semibold border control-surface cursor-pointer whitespace-nowrap"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
              >
                Fit width
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="px-2 h-7 font-semibold border control-surface cursor-pointer whitespace-nowrap tabular-nums"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
              >
                100%
              </button>
            </div>

            {/* Rotate & Flip */}
            <div
              className="flex items-center gap-1 pr-2 border-r"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <button
                type="button"
                aria-label="Rotate 90° anticlockwise"
                title="Rotate 90° anticlockwise"
                onClick={() =>
                  onUpdateFile((f) => {
                    const next = rotateMediaCcw(
                      normaliseMediaTransform({
                        rotation: f.rotation ?? 0,
                        flipH: f.flipH,
                        flipV: f.flipV,
                      }),
                    );
                    return { ...f, rotation: next.rotation, flipH: next.flipH, flipV: next.flipV };
                  })
                }
                className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
              >
                <RotateCcw size={13} />
              </button>
              <button
                type="button"
                aria-label="Rotate 90° clockwise"
                title="Rotate 90° clockwise"
                onClick={() =>
                  onUpdateFile((f) => {
                    const next = rotateMediaCw(
                      normaliseMediaTransform({
                        rotation: f.rotation ?? 0,
                        flipH: f.flipH,
                        flipV: f.flipV,
                      }),
                    );
                    return { ...f, rotation: next.rotation, flipH: next.flipH, flipV: next.flipV };
                  })
                }
                className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
              >
                <RotateCw size={13} />
              </button>
              <button
                type="button"
                aria-label="Flip horizontally"
                aria-pressed={transform.flipH}
                title="Flip horizontally"
                onClick={() =>
                  onUpdateFile((f) => {
                    const next = toggleFlipH(
                      normaliseMediaTransform({
                        rotation: f.rotation ?? 0,
                        flipH: f.flipH,
                        flipV: f.flipV,
                      }),
                    );
                    return { ...f, rotation: next.rotation, flipH: next.flipH, flipV: next.flipV };
                  })
                }
                className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
                style={{
                  borderColor: transform.flipH ? 'var(--color-primary)' : 'var(--color-border)',
                  backgroundColor: transform.flipH ? 'var(--color-primary)' : 'var(--color-background)',
                  color: transform.flipH ? 'var(--color-primary-text)' : 'var(--color-text)',
                }}
              >
                <FlipHorizontal2 size={13} />
              </button>
              <button
                type="button"
                aria-label="Flip vertically"
                aria-pressed={transform.flipV}
                title="Flip vertically"
                onClick={() =>
                  onUpdateFile((f) => {
                    const next = toggleFlipV(
                      normaliseMediaTransform({
                        rotation: f.rotation ?? 0,
                        flipH: f.flipH,
                        flipV: f.flipV,
                      }),
                    );
                    return { ...f, rotation: next.rotation, flipH: next.flipH, flipV: next.flipV };
                  })
                }
                className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
                style={{
                  borderColor: transform.flipV ? 'var(--color-primary)' : 'var(--color-border)',
                  backgroundColor: transform.flipV ? 'var(--color-primary)' : 'var(--color-background)',
                  color: transform.flipV ? 'var(--color-primary-text)' : 'var(--color-text)',
                }}
              >
                <FlipVertical2 size={13} />
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateFile((f) => ({ ...f, rotation: 0, flipH: false, flipV: false }));
                  handleFit('fit-screen');
                }}
                className="px-2 h-7 font-semibold border control-surface cursor-pointer whitespace-nowrap"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
              >
                Reset
              </button>
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
              <button
                type="button"
                disabled={!imageLoaded}
                onClick={() => onUseAsWritingBackground(natSize.w, natSize.h)}
                className="inline-flex items-center gap-1.5 px-2.5 h-7 font-semibold border control-surface cursor-pointer whitespace-nowrap disabled:opacity-40"
                style={{
                  borderColor: 'var(--color-primary)',
                  backgroundColor: 'var(--color-highlight)',
                  color: 'var(--color-text)',
                }}
                title="Open a Writing Studio page using this image or GIF as its background"
              >
                <ImagePlus size={13} aria-hidden="true" />
                <span>Use as writing page background</span>
              </button>
              <button
                type="button"
                onClick={onToggleFullscreen}
                title={isFullscreen ? 'Exit full screen' : 'Full screen'}
                className="inline-flex items-center gap-1 px-2 h-7 font-semibold border control-surface cursor-pointer whitespace-nowrap"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
              >
                {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                <span className="hidden md:inline">{isFullscreen ? 'Exit' : 'Full screen'}</span>
              </button>
            </div>
          </div>

          {/* Row 2: Drawing & Label Tools + Style + History */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  ['pan', 'Pan', <Hand size={13} key="i" />],
                  ['pen', 'Pen', <PenTool size={13} key="i" />],
                  ['pencil', 'Pencil', <Pencil size={13} key="i" />],
                  ['highlighter', 'Highlighter', <Highlighter size={13} key="i" />],
                  ['eraser', 'Eraser', <Eraser size={13} key="i" />],
                  ['lasso', 'Lasso', <Lasso size={13} key="i" />],
                  ['shape', 'Shape', <Shapes size={13} key="i" />],
                  ['line', 'Line', <Minus size={13} className="-rotate-45" key="i" />],
                  ['arrow', 'Arrow', <ArrowUpRight size={13} key="i" />],
                  ['label', 'Label', <Tag size={13} key="i" />],
                ] as const
              ).map(([id, label, icon]) => {
                const active = activeTool === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    title={label}
                    onClick={() => setActiveTool(id)}
                    className="inline-flex items-center gap-1 px-2 h-7 font-semibold border control-surface cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active ? 'var(--color-primary)' : 'var(--color-background)',
                      borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                      color: active ? 'var(--color-primary-text)' : 'var(--color-text)',
                    }}
                  >
                    {icon}
                    <span className="hidden xl:inline">{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              {QUICK_COLOURS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Ink colour ${hex}`}
                  aria-pressed={colour.toUpperCase() === hex.toUpperCase()}
                  onClick={() => setColour(hex)}
                  className="w-5 h-5 rounded-full border cursor-pointer"
                  style={{
                    backgroundColor: hex,
                    borderColor:
                      colour.toUpperCase() === hex.toUpperCase()
                        ? 'var(--color-text)'
                        : 'var(--color-border)',
                  }}
                />
              ))}
              <input
                type="color"
                value={colour}
                aria-label="Custom ink colour"
                onChange={(e) => setColour(e.target.value)}
                className="w-6 h-5 border p-0 cursor-pointer"
                style={{ borderColor: 'var(--color-strong-border)' }}
              />
            </div>

            <label className="flex items-center gap-1">
              <span style={{ color: 'var(--color-muted-text)' }}>Size</span>
              <input
                type="range"
                min={1}
                max={16}
                step={0.5}
                value={strokeWidth}
                onChange={(e) => setStrokeWidth(Number(e.target.value))}
                className="w-16"
                aria-label="Stroke thickness"
              />
            </label>

            <label className="flex items-center gap-1">
              <span style={{ color: 'var(--color-muted-text)' }}>Opacity</span>
              <input
                type="range"
                min={15}
                max={100}
                step={5}
                value={Math.round(opacity * 100)}
                onChange={(e) => setOpacity(Number(e.target.value) / 100)}
                className="w-16"
                aria-label="Stroke opacity"
              />
            </label>

            {activeTool === 'eraser' ? (
              <div className="flex items-center gap-1">
                {(['partial', 'object'] as EraserMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={eraserMode === m}
                    onClick={() => setEraserMode(m)}
                    className="px-2 h-6 font-semibold border control-surface cursor-pointer"
                    style={{
                      backgroundColor: eraserMode === m ? 'var(--color-primary)' : 'var(--color-background)',
                      borderColor: eraserMode === m ? 'var(--color-primary)' : 'var(--color-border)',
                      color: eraserMode === m ? 'var(--color-primary-text)' : 'var(--color-text)',
                    }}
                  >
                    {m === 'partial' ? 'Partial' : 'Whole'}
                  </button>
                ))}
                <select
                  aria-label="Eraser size"
                  value={eraserSize}
                  onChange={(e) => setEraserSize(Number(e.target.value))}
                  className="h-6 px-1 border control-surface"
                  style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                >
                  <option value={8}>Small</option>
                  <option value={16}>Medium</option>
                  <option value={28}>Large</option>
                </select>
              </div>
            ) : null}

            {activeTool === 'shape' ? (
              <select
                aria-label="Shape kind"
                value={shapeKind}
                onChange={(e) => setShapeKind(e.target.value as ShapeKind)}
                className="h-6 px-1.5 border control-surface"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
              >
                {SHAPE_CHOICES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            ) : null}

            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                aria-label="Undo image annotation"
                className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer disabled:opacity-40"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
              >
                <Undo2 size={13} />
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                aria-label="Redo image annotation"
                className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer disabled:opacity-40"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
              >
                <Redo2 size={13} />
              </button>
              <button
                type="button"
                disabled={totalAnnotations === 0}
                onClick={handleClearAnnotations}
                className="inline-flex items-center gap-1 px-2 h-7 font-semibold border control-surface cursor-pointer disabled:opacity-40"
                style={{
                  borderColor: 'var(--color-border)',
                  backgroundColor: 'var(--color-background)',
                  color: 'var(--color-accent)',
                }}
              >
                <Trash2 size={12} />
                <span className="hidden lg:inline">Clear</span>
              </button>
              <span
                className="text-[10.5px] tabular-nums pl-1"
                style={{ color: 'var(--color-muted-text)' }}
              >
                {imageLoaded ? `${natSize.w}×${natSize.h}px` : ''}
                {isGif ? ' · GIF' : ''}
                {totalAnnotations > 0 ? ` · ${totalAnnotations} saved` : ''}
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Viewport with real <img> / animated GIF beneath transparent annotation canvases */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-auto p-6 flex items-center justify-center min-h-0 min-w-0"
        style={{ backgroundColor: 'var(--color-background)' }}
      >
        {imageFailed ? (
          <div
            role="alert"
            className="max-w-md border p-6 panel-surface text-sm flex flex-col gap-2"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
            }}
          >
            <strong style={{ color: 'var(--color-accent)' }}>Unable to display image</strong>
            <p style={{ color: 'var(--color-muted-text)' }}>
              The browser could not decode &ldquo;{file.name}&rdquo;. Try exporting it as PNG, JPEG,
              WebP, or GIF and opening it again.
            </p>
          </div>
        ) : (
          <div
            className="relative shrink-0 shadow-sm border"
            style={{
              width: `${displayW}px`,
              height: `${displayH}px`,
              borderColor: 'var(--color-border)',
              backgroundColor: 'var(--color-surface)',
              overflow: 'hidden',
            }}
          >
            {/* Base image/GIF element stays live under the annotation canvases so GIFs keep animating */}
            <img
              src={blobUrl}
              alt={file.name}
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                const w = el.naturalWidth || 800;
                const h = el.naturalHeight || 600;
                setNatSize({ w, h });
                setImageLoaded(true);
                setImageFailed(false);
                if (file.naturalWidth !== w || file.naturalHeight !== h) {
                  onUpdateFile((f) => ({ ...f, naturalWidth: w, naturalHeight: h }));
                }
                if (!initialFitDoneRef.current) {
                  initialFitDoneRef.current = true;
                  handleFit('fit-screen', { w, h });
                }
              }}
              onError={() => setImageFailed(true)}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: `${natSize.w}px`,
                height: `${natSize.h}px`,
                maxWidth: 'none',
                maxHeight: 'none',
                transformOrigin: '0 0',
                transform: `matrix(${matrix.a}, ${matrix.b}, ${matrix.c}, ${matrix.d}, ${matrix.e}, ${matrix.f})`,
                pointerEvents: 'none',
                userSelect: 'none',
              }}
            />

            {/* Committed ink & shapes layer (transparent so live GIF animates underneath) */}
            <canvas
              ref={committedCanvasRef}
              aria-hidden="true"
              className="absolute inset-0 w-full h-full pointer-events-none"
            />

            {/* Live interactive drawing / gesture layer */}
            <canvas
              ref={liveCanvasRef}
              aria-label={`Annotation canvas for ${file.name}`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishPointer}
              onPointerCancel={finishPointer}
              className={`absolute inset-0 w-full h-full touch-none ${cursorClass}`}
            />

            {/* Readable HTML labels pinned to canonical image coordinates */}
            {annotations.labels.map((lbl) => {
              const pt = imageToViewPoint(
                { x: lbl.x, y: lbl.y },
                natSize.w,
                natSize.h,
                zoom,
                transform,
              );
              return (
                <button
                  key={lbl.id}
                  type="button"
                  title="Click to edit or delete label"
                  onClick={() =>
                    setLabelModal({
                      mode: 'edit',
                      point: { x: lbl.x, y: lbl.y },
                      labelId: lbl.id,
                      text: lbl.text,
                      colour: lbl.colour,
                      fontSize: lbl.fontSize,
                    })
                  }
                  className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded border shadow-sm font-semibold whitespace-pre-wrap text-left max-w-[220px] cursor-pointer"
                  style={{
                    left: `${pt.x}px`,
                    top: `${pt.y}px`,
                    fontSize: `${Math.max(10, Math.round(lbl.fontSize * Math.min(1.4, Math.max(0.75, zoom))))}px`,
                    backgroundColor: 'rgba(255, 255, 255, 0.92)',
                    borderColor: lbl.colour,
                    color: lbl.colour,
                  }}
                >
                  {lbl.text}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Label Modal */}
      <Modal
        open={Boolean(labelModal)}
        title={labelModal?.mode === 'edit' ? 'Edit label' : 'Add label'}
        onClose={() => setLabelModal(null)}
        maxWidthClass="max-w-md"
        footer={
          <div className="flex items-center justify-between w-full gap-2">
            {labelModal?.mode === 'edit' ? (
              <button
                type="button"
                onClick={handleDeleteLabel}
                className="inline-flex items-center gap-1 px-3 min-h-[38px] text-xs font-semibold border control-surface cursor-pointer"
                style={{
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-accent)',
                }}
              >
                <Trash2 size={13} />
                <span>Delete</span>
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLabelModal(null)}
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
                onClick={handleSaveLabel}
                className="px-4 min-h-[38px] text-xs font-semibold control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-text)',
                }}
              >
                Save label
              </button>
            </div>
          </div>
        }
      >
        {labelModal ? (
          <div className="flex flex-col gap-3">
            <label htmlFor="media-label-input" className="text-xs font-semibold">
              Label text (stays pinned after zoom, rotate, and flip)
            </label>
            <textarea
              id="media-label-input"
              rows={3}
              maxLength={500}
              value={labelModal.text}
              placeholder="e.g. Right angle (90°)"
              onChange={(e) =>
                setLabelModal((prev) => (prev ? { ...prev, text: e.target.value } : null))
              }
              className="w-full px-3 py-2 text-sm border control-surface resize-y"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            />
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span style={{ color: 'var(--color-muted-text)' }}>Colour</span>
                {QUICK_COLOURS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Label colour ${hex}`}
                    aria-pressed={labelModal.colour === hex}
                    onClick={() =>
                      setLabelModal((prev) => (prev ? { ...prev, colour: hex } : null))
                    }
                    className="w-5 h-5 rounded-full border cursor-pointer"
                    style={{
                      backgroundColor: hex,
                      borderColor: labelModal.colour === hex ? '#1C1B18' : 'var(--color-border)',
                    }}
                  />
                ))}
              </div>
              <label className="flex items-center gap-1.5">
                <span style={{ color: 'var(--color-muted-text)' }}>Size</span>
                <select
                  value={labelModal.fontSize}
                  onChange={(e) =>
                    setLabelModal((prev) =>
                      prev ? { ...prev, fontSize: Number(e.target.value) } : null,
                    )
                  }
                  className="h-7 px-1.5 border control-surface"
                  style={{
                    borderColor: 'var(--color-strong-border)',
                    backgroundColor: 'var(--color-background)',
                  }}
                >
                  <option value={12}>Small</option>
                  <option value={14}>Medium</option>
                  <option value={18}>Large</option>
                  <option value={24}>Extra large</option>
                </select>
              </label>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
