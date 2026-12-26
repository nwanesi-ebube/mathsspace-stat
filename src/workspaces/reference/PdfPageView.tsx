import { StickyNote } from 'lucide-react';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyPartialEraser } from '../../engines/ink/eraser.ts';
import { getCappedDpr, hitTestStroke } from '../../engines/ink/geometry.ts';
import { drawStroke } from '../../engines/ink/renderer.ts';
import {
  computeSelectionBounds,
  isSelectionEmpty,
  selectInLasso,
  translateSelection,
  type SelectionIds,
} from '../../engines/ink/selection.ts';
import { drawCanvasShape, hitTestShape } from '../../engines/ink/shapes.ts';
import {
  getPdfToViewMatrix,
  getRotatedPageSize,
  pdfPointToViewPoint,
  pdfRectToViewRect,
  viewPointToPdfPoint,
  viewRectToPdfRect,
} from '../../engines/pdf/coordinates.ts';
import type {
  PdfPageAnnotations,
  PdfPoint,
  PdfRect,
  PdfRotation,
  PdfTextMarkup,
  PdfTextNote,
  PdfToolId,
} from '../../engines/pdf/types.ts';
import { generateId } from '../../storage/projectModel.ts';
import type {
  CanvasShape,
  EraserMode,
  InkPoint,
  InkStroke,
  PenId,
  ShapeKind,
} from '../../types/index.ts';
import { ensurePdfJsConfigured, type PDFDocumentProxy, type RenderTask } from './pdfLoader.ts';

interface TextLayerItem {
  str: string;
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
  angleDeg: number;
  matchRanges: { start: number; end: number; active: boolean }[];
}

export interface PdfSelectionCapture {
  pageNumber: number;
  text: string;
  rects: PdfRect[];
}

interface PdfPageViewProps {
  doc: PDFDocumentProxy;
  scrollRootRef: React.RefObject<HTMLElement | null>;
  pageNumber: number;
  defaultWidthPt: number;
  defaultHeightPt: number;
  zoom: number;
  rotation: PdfRotation;
  annotations: PdfPageAnnotations;
  activeTool: PdfToolId;
  colour: string;
  strokeWidth: number;
  opacity: number;
  pressureEnabled: boolean;
  eraserMode: EraserMode;
  eraserSize: number;
  shapeKind: ShapeKind;
  searchQuery: string;
  activeMatchOnPage: number | null;
  onUpdateAnnotations: (
    pageNumber: number,
    updater: (prev: PdfPageAnnotations) => PdfPageAnnotations,
    commitHistory?: boolean,
  ) => void;
  onRequestNewNote: (pageNumber: number, pdfPoint: PdfPoint) => void;
  onOpenNote: (pageNumber: number, note: PdfTextNote) => void;
  onContextMenuPage: (e: React.MouseEvent, pageNumber: number, pdfPoint: PdfPoint) => void;
  onPageVisible?: (pageNumber: number, ratio: number) => void;
  registerPageRef?: (pageNumber: number, el: HTMLDivElement | null) => void;
  registerSelectionReader?: (
    pageNumber: number,
    reader: (() => PdfSelectionCapture | null) | null,
  ) => void;
}

export const PdfPageView = memo(function PdfPageView({
  doc,
  scrollRootRef,
  pageNumber,
  defaultWidthPt,
  defaultHeightPt,
  zoom,
  rotation,
  annotations,
  activeTool,
  colour,
  strokeWidth,
  opacity,
  pressureEnabled,
  eraserMode,
  eraserSize,
  shapeKind,
  searchQuery,
  activeMatchOnPage,
  onUpdateAnnotations,
  onRequestNewNote,
  onOpenNote,
  onContextMenuPage,
  onPageVisible,
  registerPageRef,
  registerSelectionReader,
}: PdfPageViewProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement>(null);
  const committedCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);

  const [inWindow, setInWindow] = useState(pageNumber <= 3);
  const [pageSizePt, setPageSizePt] = useState<{ w: number; h: number }>({
    w: defaultWidthPt,
    h: defaultHeightPt,
  });
  const [textItems, setTextItems] = useState<TextLayerItem[]>([]);
  const [selection, setSelection] = useState<SelectionIds>({ strokeIds: [], shapeIds: [] });

  // Refs for zero-React-re-render live drawing via requestAnimationFrame.
  const liveStrokeRef = useRef<InkStroke | null>(null);
  const liveShapeRef = useRef<CanvasShape | null>(null);
  const liveLassoRef = useRef<InkPoint[]>([]);
  const activePointerIdRef = useRef<number | null>(null);
  const eraserTrailRef = useRef<InkPoint[]>([]);
  const eraserDirtyRef = useRef(false);
  const dragMoveRef = useRef<{
    startPdf: PdfPoint;
    lastPdf: PdfPoint;
    baseStrokes: InkStroke[];
    baseShapes: CanvasShape[];
  } | null>(null);
  const rafRef = useRef<number | null>(null);
  const annotationsRef = useRef(annotations);
  useEffect(() => {
    annotationsRef.current = annotations;
  }, [annotations]);

  const viewSize = useMemo(
    () => getRotatedPageSize(pageSizePt.w, pageSizePt.h, rotation, zoom),
    [pageSizePt.h, pageSizePt.w, rotation, zoom],
  );

  // Register wrapper DOM node for jump-to-page scrolling.
  useEffect(() => {
    registerPageRef?.(pageNumber, wrapperRef.current);
    return () => registerPageRef?.(pageNumber, null);
  }, [pageNumber, registerPageRef]);

  // Expose selection-to-canonical-PDF-rect reader so Highlight/Underline work from any zoom/rotation.
  useEffect(() => {
    if (!registerSelectionReader) return;
    const reader = (): PdfSelectionCapture | null => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
      const textLayer = textLayerRef.current;
      if (!textLayer) return null;
      const range = sel.getRangeAt(0);
      if (!textLayer.contains(range.commonAncestorContainer) && !range.intersectsNode(textLayer)) {
        return null;
      }
      const wrapperRect = wrapperRef.current?.getBoundingClientRect();
      if (!wrapperRect) return null;
      const rawRects = Array.from(range.getClientRects());
      const pdfRects: PdfRect[] = [];
      for (const r of rawRects) {
        if (r.width < 1 || r.height < 1) continue;
        // Skip rects outside this page's box
        if (
          r.right < wrapperRect.left ||
          r.left > wrapperRect.right ||
          r.bottom < wrapperRect.top ||
          r.top > wrapperRect.bottom
        ) {
          continue;
        }
        const local: PdfRect = {
          x: Math.max(0, r.left - wrapperRect.left),
          y: Math.max(0, r.top - wrapperRect.top),
          width: r.width,
          height: r.height,
        };
        pdfRects.push(viewRectToPdfRect(local, pageSizePt.w, pageSizePt.h, rotation, zoom));
      }
      if (pdfRects.length === 0) return null;
      return {
        pageNumber,
        text: sel.toString().trim().slice(0, 500),
        rects: pdfRects,
      };
    };
    registerSelectionReader(pageNumber, reader);
    return () => registerSelectionReader(pageNumber, null);
  }, [pageNumber, pageSizePt.h, pageSizePt.w, registerSelectionReader, rotation, zoom]);

  // Lazy mount window (850px overscan) + active page tracker.
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const root = scrollRootRef.current ?? null;
    const renderObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setInWindow(entry.isIntersecting);
        }
      },
      { root, rootMargin: '850px 0px', threshold: 0 },
    );
    const activeObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            onPageVisible?.(pageNumber, entry.intersectionRatio);
          }
        }
      },
      { root, threshold: [0.1, 0.35, 0.6, 0.9] },
    );
    renderObs.observe(el);
    activeObs.observe(el);
    return () => {
      renderObs.disconnect();
      activeObs.disconnect();
    };
  }, [onPageVisible, pageNumber, scrollRootRef]);

  // Render PDF page + selectable text layer when inside viewport window.
  useEffect(() => {
    if (!inWindow) {
      setTextItems([]);
      return;
    }
    let cancelled = false;
    let task: RenderTask | null = null;

    void (async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;
        const baseUnrotated = page.getViewport({ scale: 1, rotation: 0 });
        setPageSizePt((prev) =>
          Math.abs(prev.w - baseUnrotated.width) < 0.5 &&
          Math.abs(prev.h - baseUnrotated.height) < 0.5
            ? prev
            : { w: baseUnrotated.width, h: baseUnrotated.height },
        );

        const dpr = getCappedDpr(2);
        const vp = page.getViewport({ scale: zoom, rotation });
        const canvas = pdfCanvasRef.current;
        if (!canvas || cancelled) return;

        canvas.width = Math.max(1, Math.round(vp.width * dpr));
        canvas.height = Math.max(1, Math.round(vp.height * dpr));
        canvas.style.width = `${Math.round(vp.width)}px`;
        canvas.style.height = `${Math.round(vp.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, vp.width, vp.height);

        task = page.render({ canvas, canvasContext: ctx, viewport: vp });
        await task.promise;
        if (cancelled) return;

        // Build selectable text layer aligned with viewport transform.
        const lib = ensurePdfJsConfigured();
        const textContent = await page.getTextContent();
        if (cancelled) return;

        const needle = searchQuery.trim().toLowerCase();
        let runningMatchIdx = 0;
        const items: TextLayerItem[] = [];
        for (const raw of textContent.items) {
          if (!('str' in raw) || !raw.str) continue;
          const tx = lib.Util.transform(vp.transform, raw.transform);
          const fontHeight = Math.hypot(tx[2], tx[3]);
          const fontWidth = Math.hypot(tx[0], tx[1]);
          const angleRad = Math.atan2(tx[1], tx[0]);
          const angleDeg = (angleRad * 180) / Math.PI;
          const width = (raw.width ?? 0) * zoom * (fontWidth / Math.max(fontHeight, 1));

          const matchRanges: { start: number; end: number; active: boolean }[] = [];
          if (needle) {
            const lower = raw.str.toLowerCase();
            let pos = 0;
            while (pos < lower.length) {
              const found = lower.indexOf(needle, pos);
              if (found === -1) break;
              matchRanges.push({
                start: found,
                end: found + needle.length,
                active:
                  activeMatchOnPage !== null && runningMatchIdx === activeMatchOnPage,
              });
              runningMatchIdx += 1;
              pos = found + Math.max(1, needle.length);
            }
          }

          items.push({
            str: raw.str,
            left: tx[4],
            top: tx[5] - fontHeight,
            width: Math.max(2, Math.abs(width) || raw.str.length * fontHeight * 0.5),
            height: Math.max(4, fontHeight),
            fontSize: Math.max(4, fontHeight),
            angleDeg: Math.abs(angleDeg) < 0.25 ? 0 : angleDeg,
            matchRanges,
          });
        }
        setTextItems(items);
      } catch {
        // Ignore cancelled render task when zooming/rotating/scrolling rapidly.
      }
    })();

    return () => {
      cancelled = true;
      try {
        task?.cancel();
      } catch {
        // ignore
      }
    };
  }, [activeMatchOnPage, doc, inWindow, pageNumber, rotation, searchQuery, zoom]);

  // Paint committed ink strokes & shapes using Writing Studio's exact renderer + canonical PDF matrix.
  const drawCommittedLayer = useCallback(() => {
    const canvas = committedCanvasRef.current;
    if (!canvas || !inWindow) return;
    const dpr = getCappedDpr(2);
    const w = Math.max(1, Math.round(viewSize.width));
    const h = Math.max(1, Math.round(viewSize.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const [a, b, c, d, e, f] = getPdfToViewMatrix(pageSizePt.w, pageSizePt.h, rotation, zoom);
    ctx.setTransform(a * dpr, b * dpr, c * dpr, d * dpr, e * dpr, f * dpr);

    // Draw saved strokes (fountain, pencil, non-self-darkening highlighter, etc.)
    for (const stroke of annotations.strokes) {
      drawStroke(ctx, stroke);
    }
    // Draw saved shapes (rectangles, circles, arrows, lines, etc.)
    for (const shape of annotations.shapes) {
      drawCanvasShape(ctx, shape);
    }

    // Draw lasso selection box outline if any annotations are selected
    if (!isSelectionEmpty(selection)) {
      const bounds = computeSelectionBounds(annotations.strokes, annotations.shapes, selection);
      if (bounds) {
        ctx.save();
        ctx.strokeStyle = '#1F4E8C';
        ctx.lineWidth = Math.max(1, 1.5 / zoom);
        ctx.setLineDash([6 / zoom, 4 / zoom]);
        ctx.strokeRect(
          bounds.minX - 4 / zoom,
          bounds.minY - 4 / zoom,
          bounds.width + 8 / zoom,
          bounds.height + 8 / zoom,
        );
        ctx.restore();
      }
    }
  }, [annotations.shapes, annotations.strokes, inWindow, pageSizePt.h, pageSizePt.w, rotation, selection, viewSize.height, viewSize.width, zoom]);

  useEffect(() => {
    drawCommittedLayer();
  }, [drawCommittedLayer]);

  // Repaint live layer at most once per animation frame.
  const drawLiveLayer = useCallback(() => {
    rafRef.current = null;
    const canvas = liveCanvasRef.current;
    if (!canvas || !inWindow) return;
    const dpr = getCappedDpr(2);
    const w = Math.max(1, Math.round(viewSize.width));
    const h = Math.max(1, Math.round(viewSize.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const [a, b, c, d, e, f] = getPdfToViewMatrix(pageSizePt.w, pageSizePt.h, rotation, zoom);
    ctx.setTransform(a * dpr, b * dpr, c * dpr, d * dpr, e * dpr, f * dpr);

    if (liveStrokeRef.current) {
      drawStroke(ctx, liveStrokeRef.current);
    }
    if (liveShapeRef.current) {
      drawCanvasShape(ctx, liveShapeRef.current);
    }
    if (liveLassoRef.current.length >= 2) {
      ctx.save();
      ctx.strokeStyle = '#1F4E8C';
      ctx.fillStyle = 'rgba(31, 78, 140, 0.12)';
      ctx.lineWidth = Math.max(1, 1.5 / zoom);
      ctx.setLineDash([5 / zoom, 4 / zoom]);
      ctx.beginPath();
      ctx.moveTo(liveLassoRef.current[0].x, liveLassoRef.current[0].y);
      for (let i = 1; i < liveLassoRef.current.length; i += 1) {
        ctx.lineTo(liveLassoRef.current[i].x, liveLassoRef.current[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }, [inWindow, pageSizePt.h, pageSizePt.w, rotation, viewSize.height, viewSize.width, zoom]);

  const scheduleLiveDraw = useCallback(() => {
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(drawLiveLayer);
    }
  }, [drawLiveLayer]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Delete key removes lasso-selected strokes/shapes inside this page.
  useEffect(() => {
    if (isSelectionEmpty(selection)) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        const sSet = new Set(selection.strokeIds);
        const shSet = new Set(selection.shapeIds);
        onUpdateAnnotations(
          pageNumber,
          (prev) => ({
            ...prev,
            strokes: prev.strokes.filter((s) => !sSet.has(s.id)),
            shapes: prev.shapes.filter((sh) => !shSet.has(sh.id)),
          }),
          true,
        );
        setSelection({ strokeIds: [], shapeIds: [] });
      } else if (e.key === 'Escape') {
        setSelection({ strokeIds: [], shapeIds: [] });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onUpdateAnnotations, pageNumber, selection]);

  const eventToPdfPoint = (clientX: number, clientY: number): PdfPoint => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return viewPointToPdfPoint(
      { x: clientX - rect.left, y: clientY - rect.top },
      pageSizePt.w,
      pageSizePt.h,
      rotation,
      zoom,
    );
  };

  const isInkInteractive = activeTool !== 'select-text';

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isInkInteractive || e.button !== 0) return;
    e.preventDefault();
    const pdfPt = eventToPdfPoint(e.clientX, e.clientY);

    if (activeTool === 'note') {
      onRequestNewNote(pageNumber, pdfPt);
      return;
    }

    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (activeTool === 'pen' || activeTool === 'pencil' || activeTool === 'highlighter') {
      const penId: PenId =
        activeTool === 'pencil' ? 'pencil' : activeTool === 'highlighter' ? 'highlighter' : 'fountain';
      const effectiveOpacity =
        activeTool === 'highlighter' ? Math.min(0.45, opacity) : activeTool === 'pencil' ? Math.min(0.85, opacity) : opacity;
      const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
      liveStrokeRef.current = {
        id: generateId('pstroke'),
        penId,
        colour,
        width: activeTool === 'highlighter' ? Math.max(10, strokeWidth * 3.5) / zoom : strokeWidth / zoom,
        opacity: effectiveOpacity,
        pressureEnabled,
        lineStyle: 'solid',
        points: [{ x: pdfPt.x, y: pdfPt.y, pressure, time: e.timeStamp }],
        createdAt: new Date().toISOString(),
      };
      setSelection({ strokeIds: [], shapeIds: [] });
      scheduleLiveDraw();
      return;
    }

    if (activeTool === 'line' || activeTool === 'arrow' || activeTool === 'shape') {
      const kind: ShapeKind =
        activeTool === 'line' ? 'line' : activeTool === 'arrow' ? 'arrow' : shapeKind;
      liveShapeRef.current = {
        id: generateId('pshape'),
        kind,
        x: pdfPt.x,
        y: pdfPt.y,
        width: 1,
        height: 1,
        rotation: 0,
        colour,
        strokeWidth: Math.max(1.2, strokeWidth / zoom),
        opacity,
        lineStyle: 'solid',
        createdAt: new Date().toISOString(),
      };
      setSelection({ strokeIds: [], shapeIds: [] });
      scheduleLiveDraw();
      return;
    }

    if (activeTool === 'eraser') {
      eraserTrailRef.current = [{ x: pdfPt.x, y: pdfPt.y, pressure: 0.5, time: e.timeStamp }];
      eraserDirtyRef.current = false;
      applyEraserAt([eraserTrailRef.current[0]]);
      return;
    }

    if (activeTool === 'lasso') {
      // If clicking inside an existing selection bounds, drag-move those items.
      if (!isSelectionEmpty(selection)) {
        const bounds = computeSelectionBounds(annotations.strokes, annotations.shapes, selection);
        if (
          bounds &&
          pdfPt.x >= bounds.minX - 6 &&
          pdfPt.x <= bounds.maxX + 6 &&
          pdfPt.y >= bounds.minY - 6 &&
          pdfPt.y <= bounds.maxY + 6
        ) {
          dragMoveRef.current = {
            startPdf: pdfPt,
            lastPdf: pdfPt,
            baseStrokes: annotations.strokes,
            baseShapes: annotations.shapes,
          };
          return;
        }
      }
      liveLassoRef.current = [{ x: pdfPt.x, y: pdfPt.y, pressure: 0.5, time: e.timeStamp }];
      setSelection({ strokeIds: [], shapeIds: [] });
      scheduleLiveDraw();
    }
  };

  const applyEraserAt = (trail: InkPoint[]) => {
    const radiusPt = Math.max(6, eraserSize / zoom);
    const cur = annotationsRef.current;

    if (eraserMode === 'partial') {
      const splitRes = applyPartialEraser(cur.strokes, trail, radiusPt);
      const nextShapes = cur.shapes.filter((sh) => !trail.some((tp) => hitTestShape(sh, tp.x, tp.y, radiusPt)));
      const nextMarkups = cur.markups.filter(
        (m) =>
          !m.rects.some((r) =>
            trail.some(
              (tp) =>
                tp.x >= r.x - radiusPt &&
                tp.x <= r.x + r.width + radiusPt &&
                tp.y >= r.y - radiusPt &&
                tp.y <= r.y + r.height + radiusPt,
            ),
          ),
      );
      if (
        splitRes.changed ||
        nextShapes.length !== cur.shapes.length ||
        nextMarkups.length !== cur.markups.length
      ) {
        eraserDirtyRef.current = true;
        onUpdateAnnotations(
          pageNumber,
          (prev) => ({
            ...prev,
            strokes: splitRes.changed ? splitRes.strokes : prev.strokes,
            shapes: nextShapes,
            markups: nextMarkups,
          }),
          false,
        );
      }
    } else {
      const nextStrokes = cur.strokes.filter(
        (s) => !trail.some((tp) => hitTestStroke(s, tp, radiusPt)),
      );
      const nextShapes = cur.shapes.filter(
        (sh) => !trail.some((tp) => hitTestShape(sh, tp.x, tp.y, radiusPt)),
      );
      const nextMarkups = cur.markups.filter(
        (m) =>
          !m.rects.some((r) =>
            trail.some(
              (tp) =>
                tp.x >= r.x - radiusPt &&
                tp.x <= r.x + r.width + radiusPt &&
                tp.y >= r.y - radiusPt &&
                tp.y <= r.y + r.height + radiusPt,
            ),
          ),
      );
      if (
        nextStrokes.length !== cur.strokes.length ||
        nextShapes.length !== cur.shapes.length ||
        nextMarkups.length !== cur.markups.length
      ) {
        eraserDirtyRef.current = true;
        onUpdateAnnotations(
          pageNumber,
          (prev) => ({
            ...prev,
            strokes: nextStrokes,
            shapes: nextShapes,
            markups: nextMarkups,
          }),
          false,
        );
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;

    const nativeEvents =
      typeof e.nativeEvent.getCoalescedEvents === 'function'
        ? e.nativeEvent.getCoalescedEvents()
        : [e.nativeEvent];

    if (liveStrokeRef.current) {
      for (const ne of nativeEvents) {
        const pt = eventToPdfPoint(ne.clientX, ne.clientY);
        const pressure = ne.pointerType === 'pen' && ne.pressure > 0 ? ne.pressure : 0.5;
        liveStrokeRef.current.points.push({ x: pt.x, y: pt.y, pressure, time: ne.timeStamp });
      }
      scheduleLiveDraw();
      return;
    }

    if (liveShapeRef.current) {
      const pt = eventToPdfPoint(e.clientX, e.clientY);
      liveShapeRef.current.width = pt.x - liveShapeRef.current.x;
      liveShapeRef.current.height = pt.y - liveShapeRef.current.y;
      scheduleLiveDraw();
      return;
    }

    if (activeTool === 'eraser') {
      const batch: InkPoint[] = [];
      for (const ne of nativeEvents) {
        const pt = eventToPdfPoint(ne.clientX, ne.clientY);
        const sample = { x: pt.x, y: pt.y, pressure: 0.5, time: ne.timeStamp };
        batch.push(sample);
        eraserTrailRef.current.push(sample);
      }
      applyEraserAt(batch);
      return;
    }

    if (dragMoveRef.current) {
      const pt = eventToPdfPoint(e.clientX, e.clientY);
      const dx = pt.x - dragMoveRef.current.startPdf.x;
      const dy = pt.y - dragMoveRef.current.startPdf.y;
      dragMoveRef.current.lastPdf = pt;
      const moved = translateSelection(
        dragMoveRef.current.baseStrokes,
        dragMoveRef.current.baseShapes,
        selection,
        dx,
        dy,
      );
      onUpdateAnnotations(
        pageNumber,
        (prev) => ({
          ...prev,
          strokes: moved.strokes,
          shapes: moved.shapes,
        }),
        false,
      );
      return;
    }

    if (liveLassoRef.current.length > 0) {
      const pt = eventToPdfPoint(e.clientX, e.clientY);
      liveLassoRef.current.push({ x: pt.x, y: pt.y, pressure: 0.5, time: e.timeStamp });
      scheduleLiveDraw();
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;

    if (liveStrokeRef.current) {
      const finished = liveStrokeRef.current;
      liveStrokeRef.current = null;
      scheduleLiveDraw();
      if (finished.points.length > 0) {
        onUpdateAnnotations(
          pageNumber,
          (prev) => ({ ...prev, strokes: [...prev.strokes, finished] }),
          true,
        );
      }
      return;
    }

    if (liveShapeRef.current) {
      const finished = liveShapeRef.current;
      liveShapeRef.current = null;
      scheduleLiveDraw();
      if (Math.hypot(finished.width, finished.height) >= 2) {
        onUpdateAnnotations(
          pageNumber,
          (prev) => ({ ...prev, shapes: [...prev.shapes, finished] }),
          true,
        );
      }
      return;
    }

    if (activeTool === 'eraser') {
      eraserTrailRef.current = [];
      if (eraserDirtyRef.current) {
        eraserDirtyRef.current = false;
        onUpdateAnnotations(pageNumber, (prev) => ({ ...prev }), true);
      }
      return;
    }

    if (dragMoveRef.current) {
      dragMoveRef.current = null;
      onUpdateAnnotations(pageNumber, (prev) => ({ ...prev }), true);
      return;
    }

    if (liveLassoRef.current.length > 0) {
      const poly = liveLassoRef.current;
      liveLassoRef.current = [];
      scheduleLiveDraw();
      if (poly.length >= 3) {
        const hit = selectInLasso(annotations.strokes, annotations.shapes, poly);
        setSelection(hit);
      }
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const pdfPt = eventToPdfPoint(e.clientX, e.clientY);
    onContextMenuPage(e, pageNumber, pdfPt);
  };

  // Render search match overlay highlights aligned to text items.
  const renderHighlightedText = (item: TextLayerItem) => {
    if (item.matchRanges.length === 0) return item.str;
    const parts: React.ReactNode[] = [];
    let cursor = 0;
    item.matchRanges.forEach((mr, i) => {
      if (mr.start > cursor) {
        parts.push(item.str.slice(cursor, mr.start));
      }
      parts.push(
        <mark
          key={i}
          style={{
            backgroundColor: mr.active ? 'rgba(245, 158, 11, 0.72)' : 'rgba(250, 204, 21, 0.45)',
            color: 'transparent',
            borderRadius: '2px',
          }}
        >
          {item.str.slice(mr.start, mr.end)}
        </mark>,
      );
      cursor = mr.end;
    });
    if (cursor < item.str.length) {
      parts.push(item.str.slice(cursor));
    }
    return parts;
  };

  return (
    <div
      ref={wrapperRef}
      data-pdf-page={pageNumber}
      onContextMenu={handleContextMenu}
      className="relative shrink-0 shadow-sm border select-text"
      style={{
        width: `${Math.round(viewSize.width)}px`,
        height: `${Math.round(viewSize.height)}px`,
        backgroundColor: '#FFFFFF',
        borderColor: 'var(--color-strong-border)',
      }}
    >
      {inWindow ? (
        <>
          {/* Layer 1: Rendered PDF page bitmap (never altered) */}
          <canvas ref={pdfCanvasRef} className="block w-full h-full pointer-events-none" />

          {/* Layer 2: Saved text highlights & underlines (mapped from PDF page coordinates) */}
          <svg
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            width={Math.round(viewSize.width)}
            height={Math.round(viewSize.height)}
          >
            {annotations.markups.map((markup: PdfTextMarkup) =>
              markup.rects.map((r, idx) => {
                const vr = pdfRectToViewRect(r, pageSizePt.w, pageSizePt.h, rotation, zoom);
                if (markup.kind === 'underline') {
                  return (
                    <line
                      key={`${markup.id}-${idx}`}
                      x1={vr.x}
                      y1={vr.y + vr.height - 1}
                      x2={vr.x + vr.width}
                      y2={vr.y + vr.height - 1}
                      stroke={markup.colour}
                      strokeWidth={Math.max(1.5, 2 * zoom)}
                      strokeOpacity={Math.max(0.55, markup.opacity)}
                      strokeLinecap="round"
                    />
                  );
                }
                return (
                  <rect
                    key={`${markup.id}-${idx}`}
                    x={vr.x}
                    y={vr.y}
                    width={vr.width}
                    height={vr.height}
                    fill={markup.colour}
                    fillOpacity={Math.min(0.45, markup.opacity)}
                    rx={1.5}
                  />
                );
              }),
            )}
          </svg>

          {/* Layer 3: Selectable text layer + search match marks */}
          <div
            ref={textLayerRef}
            className="absolute inset-0 overflow-hidden"
            style={{
              pointerEvents: activeTool === 'select-text' ? 'auto' : 'none',
            }}
          >
            {textItems.map((item, idx) => (
              <span
                key={idx}
                className="absolute whitespace-pre leading-none origin-top-left"
                style={{
                  left: `${item.left}px`,
                  top: `${item.top}px`,
                  fontSize: `${item.fontSize}px`,
                  width: `${item.width}px`,
                  height: `${item.height}px`,
                  color: 'transparent',
                  transform: item.angleDeg ? `rotate(${item.angleDeg}deg)` : undefined,
                  cursor: 'text',
                }}
              >
                {renderHighlightedText(item)}
              </span>
            ))}
          </div>

          {/* Layer 4: Committed Writing Studio ink & shapes */}
          <canvas
            ref={committedCanvasRef}
            className="absolute inset-0 pointer-events-none"
          />

          {/* Layer 5: Live rAF drawing / shape / lasso / eraser interaction layer */}
          <canvas
            ref={liveCanvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishPointer}
            onPointerCancel={finishPointer}
            className="absolute inset-0"
            style={{
              pointerEvents: isInkInteractive ? 'auto' : 'none',
              touchAction: isInkInteractive ? 'none' : 'auto',
              cursor:
                activeTool === 'note'
                  ? 'copy'
                  : activeTool === 'eraser'
                    ? 'cell'
                    : activeTool === 'lasso'
                      ? 'crosshair'
                      : isInkInteractive
                        ? 'crosshair'
                        : 'text',
            }}
          />

          {/* Layer 6: Sticky text notes anchored in PDF page coordinates */}
          {annotations.notes.map((note) => {
            const pt = pdfPointToViewPoint(
              { x: note.x, y: note.y },
              pageSizePt.w,
              pageSizePt.h,
              rotation,
              zoom,
            );
            return (
              <button
                key={note.id}
                type="button"
                aria-label={`Open note: ${note.text.slice(0, 40)}`}
                title={note.text}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenNote(pageNumber, note);
                }}
                className="absolute flex items-center justify-center w-6 h-6 rounded border shadow cursor-pointer"
                style={{
                  left: `${pt.x - 12}px`,
                  top: `${pt.y - 12}px`,
                  backgroundColor: note.colour,
                  borderColor: 'rgba(0,0,0,0.35)',
                  color: '#1C1B18',
                  zIndex: 10,
                }}
              >
                <StickyNote size={13} aria-hidden="true" />
              </button>
            );
          })}
        </>
      ) : (
        <div
          className="w-full h-full flex items-center justify-center text-xs font-semibold tabular-nums"
          style={{ color: '#6b7280' }}
        >
          Page {pageNumber}
        </div>
      )}

      {/* Subtle page number badge */}
      <span
        className="absolute bottom-1.5 right-2 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums rounded pointer-events-none opacity-60"
        style={{ backgroundColor: 'rgba(255,255,255,0.85)', color: '#374151' }}
      >
        {pageNumber}
      </span>
    </div>
  );
});
