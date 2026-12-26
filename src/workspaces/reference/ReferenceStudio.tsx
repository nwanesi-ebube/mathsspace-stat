import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  Film,
  FolderOpen,
  Highlighter,
  Image as ImageIcon,
  Lasso,
  List,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  Music,
  PanelLeft,
  PenTool,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Search,
  Shapes,
  StickyNote,
  Trash2,
  Underline,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useProjects } from '../../app/ProjectContext.tsx';
import { Modal } from '../../components/Modal.tsx';
import { addPageAfter } from '../../engines/ink/pages.ts';
import {
  classifyReferenceMedia,
  countMediaAnnotations,
  createEmptyMediaAnnotations,
  isStorageQuotaError,
} from '../../engines/media/geometry.ts';
import {
  ACCEPTED_REFERENCE_INPUT,
  LARGE_MEDIA_WARNING_BYTES,
  type ReferenceMediaKind,
} from '../../engines/media/types.ts';
import {
  clampPdfZoom,
  computePdfFitZoom,
  countPdfAnnotations,
  createEmptyPdfAnnotationStore,
  createEmptyPdfPageAnnotations,
  getPageAnnotations,
  rotatePdfClockwise,
  rotatePdfCounterClockwise,
} from '../../engines/pdf/coordinates.ts';
import { classifyPdfLoadError, isScannedPdf, searchPdfPages } from '../../engines/pdf/search.ts';
import type {
  PdfAnnotationStore,
  PdfMarkupKind,
  PdfPageAnnotations,
  PdfPageTextEntry,
  PdfPoint,
  PdfRotation,
  PdfTextNote,
  PdfToolId,
} from '../../engines/pdf/types.ts';
import { useSettings } from '../../settings/SettingsContext.tsx';
import { formatBytes, getStorageAdapter } from '../../storage/index.ts';
import { generateId } from '../../storage/projectModel.ts';
import type { EraserMode, ProjectReferenceFile, ShapeKind } from '../../types/index.ts';
import { AudioVideoViewer } from './AudioVideoViewer.tsx';
import { ImageMediaViewer } from './ImageMediaViewer.tsx';
import { PdfContextMenu } from './PdfContextMenu.tsx';
import { destroyPdfDocument, openPdfDocument, type PDFDocumentProxy } from './pdfLoader.ts';
import { PdfPageView, type PdfSelectionCapture } from './PdfPageView.tsx';
import { PdfThumbnailItem } from './PdfThumbnailItem.tsx';

function getFileMediaKind(file: ProjectReferenceFile): ReferenceMediaKind {
  if (file.mediaKind) return file.mediaKind;
  const info = classifyReferenceMedia(file.name, file.mimeType);
  return info.kind === 'unsupported' ? 'pdf' : info.kind;
}

function renderMediaIcon(kind: ReferenceMediaKind, size = 12) {
  switch (kind) {
    case 'image':
      return <ImageIcon size={size} aria-hidden="true" />;
    case 'audio':
      return <Music size={size} aria-hidden="true" />;
    case 'video':
      return <Film size={size} aria-hidden="true" />;
    case 'pdf':
    default:
      return <FileText size={size} aria-hidden="true" />;
  }
}

function arrayBufferToDataUrl(buffer: ArrayBuffer, mimeType: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([buffer], { type: mimeType || 'image/png' });
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not convert image data.'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Could not read image data.'));
    reader.readAsDataURL(blob);
  });
}


const QUICK_COLOURS = ['#1F4E8C', '#B93A30', '#1F5E5B', '#F5C443', '#6E4F8C', '#1C1B18'];

const SHAPE_CHOICES: { id: ShapeKind; label: string }[] = [
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'circle', label: 'Circle' },
  { id: 'ellipse', label: 'Ellipse' },
  { id: 'triangle', label: 'Triangle' },
];

export function ReferenceStudio() {
  const {
    activeProject,
    openDialog,
    updateActiveProjectPages,
    updateActiveProjectReferenceFiles,
  } = useProjects();
  const { requestConfirmation, pushToast, setActiveRoute } = useSettings();

  const referenceFiles = activeProject?.referenceFiles ?? [];
  const activeFileId =
    activeProject?.activeReferenceFileId &&
    referenceFiles.some((f) => f.id === activeProject.activeReferenceFileId)
      ? activeProject.activeReferenceFileId
      : referenceFiles[0]?.id ?? null;
  const activeFile = useMemo(
    () => referenceFiles.find((f) => f.id === activeFileId) ?? null,
    [activeFileId, referenceFiles],
  );
  const activeMediaKind: ReferenceMediaKind | null = activeFile
    ? getFileMediaKind(activeFile)
    : null;
  const activeMediaInfo = useMemo(
    () =>
      activeFile
        ? classifyReferenceMedia(activeFile.name, activeFile.mimeType)
        : null,
    [activeFile],
  );

  // Document & media loading state
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  useEffect(() => {
    pdfDocRef.current = pdfDoc;
  }, [pdfDoc]);
  const [mediaBlobUrl, setMediaBlobUrl] = useState<string | null>(null);
  const [defaultPageSizePt, setDefaultPageSizePt] = useState<{ w: number; h: number }>({
    w: 595.28,
    h: 841.89,
  });
  const [numPages, setNumPages] = useState(0);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [loadError, setLoadError] = useState<{
    kind: 'password' | 'corrupt' | 'unknown';
    message: string;
  } | null>(null);
  const [unsupportedNotice, setUnsupportedNotice] = useState<string | null>(null);
  const [passwordDraft, setPasswordDraft] = useState('');
  const [pendingBuffer, setPendingBuffer] = useState<ArrayBuffer | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Reading & view state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageJumpDraft, setPageJumpDraft] = useState('1');
  const [zoom, setZoom] = useState(1.1);
  const [rotation, setRotation] = useState<PdfRotation>(0);
  const [thumbnailsOpen, setThumbnailsOpen] = useState(true);
  const [filesPanelOpen, setFilesPanelOpen] = useState(false);
  const [toolbarHidden, setToolbarHidden] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [textIndex, setTextIndex] = useState<PdfPageTextEntry[]>([]);
  const [indexingText, setIndexingText] = useState(false);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  // Annotation tool state (same ink engine as Writing Studio)
  const [activeTool, setActiveTool] = useState<PdfToolId>('select-text');
  const [colour, setColour] = useState('#1F4E8C');
  const [strokeWidth, setStrokeWidth] = useState(2.5);
  const [opacity, setOpacity] = useState(1);
  const [eraserMode, setEraserMode] = useState<EraserMode>('partial');
  const [eraserSize, setEraserSize] = useState(16);
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rectangle');

  // Per-file, per-page undo/redo stacks
  const [undoMap, setUndoMap] = useState<Record<string, PdfPageAnnotations[]>>({});
  const [redoMap, setRedoMap] = useState<Record<string, PdfPageAnnotations[]>>({});

  // Note editor modal
  const [noteModal, setNoteModal] = useState<{
    mode: 'create' | 'edit';
    pageNumber: number;
    pdfPoint: PdfPoint;
    noteId?: string;
    value: string;
    colour: string;
  } | null>(null);

  // Right-click context menu
  const [contextMenu, setContextMenu] = useState<{
    open: boolean;
    x: number;
    y: number;
    pageNumber: number;
    pdfPoint: PdfPoint;
    hasTextSelection: boolean;
  }>({
    open: false,
    x: 0,
    y: 0,
    pageNumber: 1,
    pdfPoint: { x: 0, y: 0 },
    hasTextSelection: false,
  });

  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRootRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const selectionReadersRef = useRef<Map<number, () => PdfSelectionCapture | null>>(new Map());
  const visibleRatiosRef = useRef<Map<number, number>>(new Map());
  const activeFileRef = useRef(activeFile);
  const filesRef = useRef(referenceFiles);
  useEffect(() => {
    activeFileRef.current = activeFile;
    filesRef.current = referenceFiles;
  }, [activeFile, referenceFiles]);

  const registerPageRef = useCallback((pageNumber: number, el: HTMLDivElement | null) => {
    if (el) pageRefs.current.set(pageNumber, el);
    else pageRefs.current.delete(pageNumber);
  }, []);

  const registerSelectionReader = useCallback(
    (pageNumber: number, reader: (() => PdfSelectionCapture | null) | null) => {
      if (reader) selectionReadersRef.current.set(pageNumber, reader);
      else selectionReadersRef.current.delete(pageNumber);
    },
    [],
  );

  const commitActiveFilePatch = useCallback(
    (patch: (prev: ProjectReferenceFile) => ProjectReferenceFile) => {
      const target = activeFileRef.current;
      if (!target) return;
      const nextList = filesRef.current.map((f) => (f.id === target.id ? patch(f) : f));
      updateActiveProjectReferenceFiles(nextList, target.id);
    },
    [updateActiveProjectReferenceFiles],
  );

  // Clean up previous PDF document proxy on change/unmount.
  const loadBufferIntoViewer = useCallback(
    async (buffer: ArrayBuffer, password?: string) => {
      setLoadingPdf(true);
      setLoadError(null);
      setPendingBuffer(buffer);
      try {
        const doc = await openPdfDocument(buffer, password);
        const firstPage = await doc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1, rotation: 0 });
        setPdfDoc((prev) => {
          void destroyPdfDocument(prev);
          return doc;
        });
        setDefaultPageSizePt({ w: vp.width, h: vp.height });
        setNumPages(doc.numPages);
        setPasswordDraft('');
        setLoadError(null);
        setTextIndex([]);
        setActiveMatchIdx(0);

        // Save page count if missing or changed.
        const current = activeFileRef.current;
        if (current && current.pageCount !== doc.numPages) {
          commitActiveFilePatch((prev) => ({ ...prev, pageCount: doc.numPages }));
        }

        // Background lazy text extraction for search & scanned-PDF detection.
        setIndexingText(true);
        void (async () => {
          const entries: PdfPageTextEntry[] = [];
          try {
            for (let p = 1; p <= doc.numPages; p += 1) {
              const page = await doc.getPage(p);
              const content = await page.getTextContent();
              const text = content.items
                .map((item) => ('str' in item ? item.str : ''))
                .join(' ')
                .trim();
              entries.push({ pageNumber: p, fullText: text, hasText: text.length > 0 });
              // Yield briefly every 8 pages so scrolling stays responsive on 100+ page PDFs.
              if (p % 8 === 0) {
                await new Promise((r) => window.setTimeout(r, 0));
              }
            }
            setTextIndex(entries);
          } catch {
            // Document may have been closed while indexing.
          } finally {
            setIndexingText(false);
          }
        })();
      } catch (err) {
        setPdfDoc((prev) => {
          void destroyPdfDocument(prev);
          return null;
        });
        setNumPages(0);
        setLoadError(classifyPdfLoadError(err));
      } finally {
        setLoadingPdf(false);
      }
    },
    [commitActiveFilePatch],
  );

  // Load stored binary (PDF, image/GIF, audio, or video) from IndexedDB whenever activeFile changes.
  useEffect(() => {
    let cancelled = false;
    let createdObjectUrl: string | null = null;

    setMediaBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });

    if (!activeFile) {
      setPdfDoc((prev) => {
        void destroyPdfDocument(prev);
        return null;
      });
      setNumPages(0);
      setLoadError(null);
      setPendingBuffer(null);
      setTextIndex([]);
      return;
    }

    const kind = getFileMediaKind(activeFile);
    setRotation(activeFile.rotation ?? 0);
    setCurrentPage(activeFile.lastPage ?? 1);
    setPageJumpDraft(String(activeFile.lastPage ?? 1));
    setLoadingPdf(true);
    setLoadError(null);

    if (kind !== 'pdf') {
      setPdfDoc((prev) => {
        void destroyPdfDocument(prev);
        return null;
      });
      setNumPages(0);
      setPendingBuffer(null);
      setTextIndex([]);
    }

    void (async () => {
      try {
        const asset = await getStorageAdapter().getPdf(activeFile.id);
        if (cancelled) return;
        if (!asset) {
          setLoadError({
            kind: 'corrupt',
            message:
              'This file could not be found in local storage. Please open or add it again.',
          });
          setLoadingPdf(false);
          return;
        }
        if (kind === 'pdf') {
          await loadBufferIntoViewer(asset.data);
        } else {
          const info = classifyReferenceMedia(activeFile.name, activeFile.mimeType);
          const blob = new Blob([asset.data], { type: info.mimeType || activeFile.mimeType });
          createdObjectUrl = URL.createObjectURL(blob);
          setMediaBlobUrl(createdObjectUrl);
          setLoadingPdf(false);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(classifyPdfLoadError(err));
          setLoadingPdf(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [activeFile?.id, loadBufferIntoViewer]);

  useEffect(() => {
    return () => {
      const current = pdfDocRef.current;
      pdfDocRef.current = null;
      void destroyPdfDocument(current);
    };
  }, []);

  const persistIncomingReferenceFile = async (
    file: File,
    classified: ReturnType<typeof classifyReferenceMedia>,
  ) => {
    if (!activeProject || classified.kind === 'unsupported') return;
    try {
      const buffer = await file.arrayBuffer();
      const id = generateId(classified.kind === 'pdf' ? 'pdf' : 'media');
      const now = new Date().toISOString();

      await getStorageAdapter().savePdf({
        id,
        projectId: activeProject.id,
        name: file.name,
        mimeType: classified.mimeType,
        size: buffer.byteLength,
        data: buffer,
        addedAt: now,
      });

      const meta: ProjectReferenceFile = {
        id,
        name: file.name,
        mimeType: classified.mimeType,
        size: buffer.byteLength,
        addedAt: now,
        mediaKind: classified.kind,
        rotation: 0,
        ...(classified.kind === 'pdf'
          ? { lastPage: 1, annotations: createEmptyPdfAnnotationStore() }
          : {}),
        ...(classified.kind === 'image'
          ? { flipH: false, flipV: false, mediaAnnotations: createEmptyMediaAnnotations() }
          : {}),
      };
      setUnsupportedNotice(null);
      updateActiveProjectReferenceFiles([...filesRef.current, meta], id);
      pushToast(`Saved "${file.name}" (${classified.formatLabel}) locally in IndexedDB.`);
    } catch (err) {
      if (isStorageQuotaError(err)) {
        const msg =
          `Device storage is full — "${file.name}" (${formatBytes(file.size)}) could not be saved. ` +
          'Remove unused reference files or free browser storage space and try again.';
        setUnsupportedNotice(msg);
        pushToast('Storage is full. Remove unused reference files and try again.');
      } else {
        setUnsupportedNotice(
          `Could not store "${file.name}" locally in IndexedDB. Try a smaller file or check browser storage settings.`,
        );
        pushToast('Could not save this file locally.');
      }
    }
  };

  // Handle opening any supported local file (PDF, image/GIF, audio, video) via picker or drag-and-drop.
  const handleImportReferenceFile = async (file: File) => {
    if (!activeProject) {
      pushToast('Create or open a project before adding reference files.');
      return;
    }
    const classified = classifyReferenceMedia(file.name, file.type);
    if (classified.kind === 'unsupported') {
      const reason =
        classified.unsupportedReason ??
        `"${file.name}" is not a supported reference file format.`;
      setUnsupportedNotice(reason);
      pushToast(`Unsupported file: "${file.name}".`);
      return;
    }

    if (file.size > LARGE_MEDIA_WARNING_BYTES) {
      requestConfirmation({
        title: `Store large file (${formatBytes(file.size)})?`,
        message:
          `"${file.name}" is larger than 200 MB. Storing very large files in local browser storage (IndexedDB) ` +
          'may fill available space or make project exports slow. Do you want to store it anyway?',
        confirmLabel: 'Store file anyway',
        destructive: false,
        onConfirm: () => {
          void persistIncomingReferenceFile(file, classified);
        },
      });
      return;
    }

    await persistIncomingReferenceFile(file, classified);
  };

  const handleDeleteReferenceFile = (file: ProjectReferenceFile) => {
    const kind = getFileMediaKind(file);
    const label = kind === 'pdf' ? 'PDF' : kind === 'image' ? 'image' : kind;
    requestConfirmation({
      title: `Remove "${file.name}"?`,
      message: `This removes this ${label} and its separate annotations from this project. You can undo right after removing.`,
      confirmLabel: 'Remove file',
      destructive: true,
      onConfirm: () => {
        const snapshotMeta = file;
        const prevIndex = filesRef.current.findIndex((f) => f.id === file.id);
        const prevActiveId = activeFileRef.current?.id ?? null;

        void (async () => {
          const cachedAsset = await getStorageAdapter().getPdf(file.id).catch(() => null);
          await getStorageAdapter().deletePdf(file.id).catch(() => undefined);

          const remaining = filesRef.current.filter((f) => f.id !== file.id);
          const nextActive =
            prevActiveId === file.id ? remaining[0]?.id ?? null : prevActiveId;
          updateActiveProjectReferenceFiles(remaining, nextActive);

          pushToast(
            `Removed "${file.name}".`,
            () => {
              void (async () => {
                if (cachedAsset) {
                  await getStorageAdapter().savePdf(cachedAsset).catch(() => undefined);
                }
                const nextList = [...filesRef.current];
                const insertAt = prevIndex >= 0 ? Math.min(prevIndex, nextList.length) : nextList.length;
                if (!nextList.some((item) => item.id === snapshotMeta.id)) {
                  nextList.splice(insertAt, 0, snapshotMeta);
                }
                updateActiveProjectReferenceFiles(nextList, snapshotMeta.id);
              })();
            },
            10000,
          );
        })();
      },
    });
  };

  const handleUseAsWritingBackground = useCallback(
    async (natW: number, natH: number) => {
      if (!activeProject || !activeFile) return;
      try {
        const asset = await getStorageAdapter().getPdf(activeFile.id);
        if (!asset) {
          pushToast('Could not read this image from local storage.');
          return;
        }
        const info = classifyReferenceMedia(activeFile.name, activeFile.mimeType);
        const dataUrl = await arrayBufferToDataUrl(asset.data, info.mimeType || activeFile.mimeType);
        const imageId = generateId('img');
        await getStorageAdapter().saveImage({
          id: imageId,
          projectId: activeProject.id,
          name: activeFile.name,
          mimeType: info.mimeType || activeFile.mimeType,
          size: asset.size,
          width: natW,
          height: natH,
          dataUrl,
          createdAt: new Date().toISOString(),
        });

        const { pages, newPage } = addPageAfter(
          activeProject.canvasPages,
          activeProject.activeCanvasPageId,
          'blank',
        );
        const nextPages = pages.map((p) =>
          p.id === newPage.id
            ? {
                ...p,
                title: activeFile.name.replace(/\.[^.]+$/, '').slice(0, 32) || newPage.title,
                backgroundImageId: imageId,
              }
            : p,
        );
        updateActiveProjectPages(nextPages, newPage.id);
        setActiveRoute('writing');
        pushToast(`Created a Writing Studio page with "${activeFile.name}" as its background.`);
      } catch (err) {
        if (isStorageQuotaError(err)) {
          pushToast('Storage is full — could not save this image as a page background.');
        } else {
          pushToast('Could not set this image as a writing page background.');
        }
      }
    },
    [activeFile, activeProject, pushToast, setActiveRoute, updateActiveProjectPages],
  );

  const scrollToPage = useCallback(
    (pageNumber: number) => {
      const clamped = Math.max(1, Math.min(numPages || 1, Math.round(pageNumber)));
      setCurrentPage(clamped);
      setPageJumpDraft(String(clamped));
      const el = pageRefs.current.get(clamped);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      commitActiveFilePatch((prev) => ({ ...prev, lastPage: clamped }));
    },
    [commitActiveFilePatch, numPages],
  );

  const handlePageVisible = useCallback((pageNumber: number, ratio: number) => {
    visibleRatiosRef.current.set(pageNumber, ratio);
    let bestPage = pageNumber;
    let bestRatio = -1;
    for (const [p, r] of visibleRatiosRef.current.entries()) {
      if (r > bestRatio) {
        bestRatio = r;
        bestPage = p;
      }
    }
    setCurrentPage(bestPage);
    setPageJumpDraft(String(bestPage));
  }, []);

  const handleRotate = useCallback(
    (dir: 'cw' | 'ccw') => {
      const next =
        dir === 'cw' ? rotatePdfClockwise(rotation) : rotatePdfCounterClockwise(rotation);
      setRotation(next);
      commitActiveFilePatch((prev) => ({ ...prev, rotation: next }));
    },
    [commitActiveFilePatch, rotation],
  );

  const handleFit = useCallback(
    (mode: 'fit-width' | 'fit-page') => {
      const scroller = scrollRootRef.current;
      const vw = scroller?.clientWidth ?? 900;
      const vh = scroller?.clientHeight ?? 700;
      setZoom(computePdfFitZoom(defaultPageSizePt.w, defaultPageSizePt.h, rotation, vw, vh, mode));
    },
    [defaultPageSizePt.h, defaultPageSizePt.w, rotation],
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

  // Ctrl/Meta + wheel zooms PDF smoothly without scrolling page.
  useEffect(() => {
    const scroller = scrollRootRef.current;
    if (!scroller) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setZoom((prev) => clampPdfZoom(prev * factor));
    };
    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => scroller.removeEventListener('wheel', onWheel);
  }, []);

  // Per-page annotation updates (saved separately in canonical PDF page coordinates).
  const annotationStore: PdfAnnotationStore = activeFile?.annotations ?? createEmptyPdfAnnotationStore();

  const handleUpdatePageAnnotations = useCallback(
    (
      pageNumber: number,
      updater: (prev: PdfPageAnnotations) => PdfPageAnnotations,
      commitHistory = true,
    ) => {
      const targetFile = activeFileRef.current;
      if (!targetFile) return;
      const store = targetFile.annotations ?? createEmptyPdfAnnotationStore();
      const prevPage = getPageAnnotations(store, pageNumber);
      const historyKey = `${targetFile.id}:${pageNumber}`;

      if (commitHistory) {
        const snapshot = JSON.parse(JSON.stringify(prevPage)) as PdfPageAnnotations;
        setUndoMap((prev) => ({
          ...prev,
          [historyKey]: [...(prev[historyKey] ?? []).slice(-39), snapshot],
        }));
        setRedoMap((prev) => ({ ...prev, [historyKey]: [] }));
      }

      const nextPage = updater(prevPage);
      commitActiveFilePatch((prev) => {
        const prevStore = prev.annotations ?? createEmptyPdfAnnotationStore();
        return {
          ...prev,
          annotations: {
            pages: {
              ...prevStore.pages,
              [String(pageNumber)]: nextPage,
            },
          },
        };
      });
    },
    [commitActiveFilePatch],
  );

  const activeHistoryKey = activeFile ? `${activeFile.id}:${currentPage}` : '';
  const canUndo = (undoMap[activeHistoryKey]?.length ?? 0) > 0;
  const canRedo = (redoMap[activeHistoryKey]?.length ?? 0) > 0;

  const handleUndo = useCallback(() => {
    if (!activeFile) return;
    const stack = undoMap[activeHistoryKey] ?? [];
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    const current = getPageAnnotations(activeFile.annotations, currentPage);
    setUndoMap((prev) => ({ ...prev, [activeHistoryKey]: stack.slice(0, -1) }));
    setRedoMap((prev) => ({
      ...prev,
      [activeHistoryKey]: [
        ...(prev[activeHistoryKey] ?? []).slice(-39),
        JSON.parse(JSON.stringify(current)) as PdfPageAnnotations,
      ],
    }));
    commitActiveFilePatch((prev) => ({
      ...prev,
      annotations: {
        pages: {
          ...(prev.annotations?.pages ?? {}),
          [String(currentPage)]: previous,
        },
      },
    }));
  }, [activeFile, activeHistoryKey, commitActiveFilePatch, currentPage, undoMap]);

  const handleRedo = useCallback(() => {
    if (!activeFile) return;
    const stack = redoMap[activeHistoryKey] ?? [];
    if (stack.length === 0) return;
    const next = stack[stack.length - 1];
    const current = getPageAnnotations(activeFile.annotations, currentPage);
    setRedoMap((prev) => ({ ...prev, [activeHistoryKey]: stack.slice(0, -1) }));
    setUndoMap((prev) => ({
      ...prev,
      [activeHistoryKey]: [
        ...(prev[activeHistoryKey] ?? []).slice(-39),
        JSON.parse(JSON.stringify(current)) as PdfPageAnnotations,
      ],
    }));
    commitActiveFilePatch((prev) => ({
      ...prev,
      annotations: {
        pages: {
          ...(prev.annotations?.pages ?? {}),
          [String(currentPage)]: next,
        },
      },
    }));
  }, [activeFile, activeHistoryKey, commitActiveFilePatch, currentPage, redoMap]);

  const handleClearCurrentPageAnnotations = () => {
    if (!activeFile) return;
    const prevPage = getPageAnnotations(activeFile.annotations, currentPage);
    const total =
      prevPage.strokes.length +
      prevPage.shapes.length +
      prevPage.markups.length +
      prevPage.notes.length;
    if (total === 0) return;
    const snapshot = JSON.parse(JSON.stringify(prevPage)) as PdfPageAnnotations;
    requestConfirmation({
      title: `Clear annotations on page ${currentPage}?`,
      message:
        'The original PDF file stays completely unchanged. You can undo clearing these annotations.',
      confirmLabel: 'Clear page annotations',
      destructive: true,
      onConfirm: () => {
        handleUpdatePageAnnotations(currentPage, () => createEmptyPdfPageAnnotations(), true);
        pushToast(
          `Cleared annotations on page ${currentPage}.`,
          () => {
            commitActiveFilePatch((prev) => ({
              ...prev,
              annotations: {
                pages: {
                  ...(prev.annotations?.pages ?? {}),
                  [String(currentPage)]: snapshot,
                },
              },
            }));
          },
          10000,
        );
      },
    });
  };

  // Highlight or underline currently selected PDF text (stored in canonical PDF points).
  const handleMarkupSelection = useCallback(
    (kind: PdfMarkupKind) => {
      let captured: PdfSelectionCapture | null = null;
      for (const reader of selectionReadersRef.current.values()) {
        const res = reader();
        if (res && res.rects.length > 0) {
          captured = res;
          break;
        }
      }
      if (!captured) {
        pushToast('Select some text in the PDF first (use the Select text tool).');
        return;
      }
      const markupColour = kind === 'highlight' ? '#F5C443' : colour;
      handleUpdatePageAnnotations(
        captured.pageNumber,
        (prev) => ({
          ...prev,
          markups: [
            ...prev.markups,
            {
              id: generateId('pmark'),
              kind,
              rects: captured!.rects,
              colour: markupColour,
              opacity: kind === 'highlight' ? 0.36 : 0.9,
              text: captured!.text,
              createdAt: new Date().toISOString(),
            },
          ],
        }),
        true,
      );
      window.getSelection()?.removeAllRanges();
      pushToast(kind === 'highlight' ? 'Highlighted selected text.' : 'Underlined selected text.');
    },
    [colour, handleUpdatePageAnnotations, pushToast],
  );

  const handleCopySelection = useCallback(() => {
    const text = window.getSelection()?.toString();
    if (!text) return;
    void navigator.clipboard?.writeText(text);
    pushToast('Copied selected text.');
  }, [pushToast]);

  const handleSaveNote = () => {
    if (!noteModal) return;
    const trimmed = noteModal.value.trim();
    if (!trimmed) {
      setNoteModal(null);
      return;
    }
    if (noteModal.mode === 'create') {
      const note: PdfTextNote = {
        id: generateId('pnote'),
        x: noteModal.pdfPoint.x,
        y: noteModal.pdfPoint.y,
        text: trimmed,
        colour: noteModal.colour,
        createdAt: new Date().toISOString(),
      };
      handleUpdatePageAnnotations(
        noteModal.pageNumber,
        (prev) => ({ ...prev, notes: [...prev.notes, note] }),
        true,
      );
    } else if (noteModal.noteId) {
      handleUpdatePageAnnotations(
        noteModal.pageNumber,
        (prev) => ({
          ...prev,
          notes: prev.notes.map((n) =>
            n.id === noteModal.noteId
              ? { ...n, text: trimmed, colour: noteModal.colour }
              : n,
          ),
        }),
        true,
      );
    }
    setNoteModal(null);
  };

  const handleDeleteNote = () => {
    if (!noteModal?.noteId) return;
    const noteId = noteModal.noteId;
    const pageNum = noteModal.pageNumber;
    const prevNote = getPageAnnotations(activeFile?.annotations, pageNum).notes.find(
      (n) => n.id === noteId,
    );
    handleUpdatePageAnnotations(
      pageNum,
      (prev) => ({ ...prev, notes: prev.notes.filter((n) => n.id !== noteId) }),
      true,
    );
    setNoteModal(null);
    if (prevNote) {
      pushToast('Deleted text note.', () => {
        handleUpdatePageAnnotations(
          pageNum,
          (prev) => ({ ...prev, notes: [...prev.notes, prevNote] }),
          false,
        );
      });
    }
  };

  // Search computation
  const scannedNoText = useMemo(() => isScannedPdf(textIndex), [textIndex]);
  const searchResult = useMemo(
    () => searchPdfPages(textIndex, searchQuery),
    [searchQuery, textIndex],
  );
  const clampedMatchIdx =
    searchResult.matches.length > 0
      ? Math.max(0, Math.min(searchResult.matches.length - 1, activeMatchIdx))
      : 0;
  const activeMatch = searchResult.matches[clampedMatchIdx] ?? null;

  const jumpToSearchMatch = (delta: number) => {
    if (searchResult.matches.length === 0) return;
    const next =
      (clampedMatchIdx + delta + searchResult.matches.length) % searchResult.matches.length;
    setActiveMatchIdx(next);
    scrollToPage(searchResult.matches[next].pageNumber);
  };

  // Keyboard shortcuts
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (activeMediaKind !== 'pdf') return;
    const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setToolbarHidden(false);
      setSearchOpen(true);
      return;
    }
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
    if (e.key === 'PageDown') {
      e.preventDefault();
      scrollToPage(currentPage + 1);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      scrollToPage(currentPage - 1);
    }
  };

  const totalAnnotations = countPdfAnnotations(activeFile?.annotations);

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
          <BookOpen size={28} aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight">Reference Studio</h1>
          <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--color-muted-text)' }}>
            Open or create a project to view and annotate PDFs, images, GIFs, audio, and video
            offline. Files stay strictly in IndexedDB on your device.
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

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void handleImportReferenceFile(file);
      }}
      className={`flex-1 flex flex-col w-full min-h-0 min-w-0 relative ${
        isFullscreen ? 'fixed inset-0 z-50' : ''
      }`}
      style={{ backgroundColor: 'var(--color-background)' }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_REFERENCE_INPUT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleImportReferenceFile(file);
          e.target.value = '';
        }}
      />

      {/* Single tiny floating restore button when toolbar is completely hidden */}
      {toolbarHidden ? (
        <button
          type="button"
          onClick={() => setToolbarHidden(false)}
          aria-label="Show reference toolbar"
          title="Show reference toolbar"
          className="fixed top-3 right-3 z-40 inline-flex items-center gap-1.5 px-2.5 min-h-[34px] text-xs font-semibold border shadow-md control-surface cursor-pointer"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        >
          <Eye size={14} aria-hidden="true" />
          <span>Show toolbar</span>
        </button>
      ) : (
        <>
          {/* Header & PDF file library strip */}
          <header
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b"
            style={{
              backgroundColor: 'var(--color-toolbar)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <BookOpen size={18} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
              <h1 className="text-sm font-bold tracking-tight whitespace-nowrap">
                Reference Studio
              </h1>
              {referenceFiles.length > 0 ? (
                <div className="flex items-center gap-1 overflow-x-auto max-w-[46vw]">
                  {referenceFiles.map((f) => {
                    const active = f.id === activeFile?.id;
                    const kind = getFileMediaKind(f);
                    return (
                      <div
                        key={f.id}
                        className="inline-flex items-center border control-surface text-[11px] shrink-0"
                        style={{
                          backgroundColor: active
                            ? 'var(--color-primary)'
                            : 'var(--color-surface)',
                          borderColor: active
                            ? 'var(--color-primary)'
                            : 'var(--color-border)',
                          color: active ? 'var(--color-primary-text)' : 'var(--color-text)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => updateActiveProjectReferenceFiles(referenceFiles, f.id)}
                          className="inline-flex items-center gap-1 px-2 min-h-[28px] font-semibold cursor-pointer max-w-[180px]"
                          title={`${f.name} (${formatBytes(f.size)})`}
                        >
                          {renderMediaIcon(kind, 12)}
                          <span className="truncate">{f.name}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${f.name}`}
                          onClick={() => handleDeleteReferenceFile(f)}
                          className="px-1 min-h-[28px] cursor-pointer opacity-80 hover:opacity-100"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 min-h-[34px] text-xs font-semibold control-surface cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-text)',
                }}
              >
                <FilePlus2 size={14} aria-hidden="true" />
                <span>Add file</span>
              </button>
              {referenceFiles.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setFilesPanelOpen((v) => !v)}
                  aria-pressed={filesPanelOpen}
                  className="inline-flex items-center gap-1 px-2.5 min-h-[34px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: filesPanelOpen
                      ? 'var(--color-highlight)'
                      : 'var(--color-surface)',
                    borderColor: 'var(--color-strong-border)',
                    color: 'var(--color-text)',
                  }}
                >
                  <List size={13} aria-hidden="true" />
                  <span className="hidden sm:inline">Files ({referenceFiles.length})</span>
                </button>
              ) : null}
              {pdfDoc && activeMediaKind === 'pdf' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setThumbnailsOpen((v) => !v)}
                    aria-pressed={thumbnailsOpen}
                    className="inline-flex items-center gap-1 px-2.5 min-h-[34px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: thumbnailsOpen
                        ? 'var(--color-highlight)'
                        : 'var(--color-surface)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  >
                    <PanelLeft size={13} aria-hidden="true" />
                    <span className="hidden sm:inline">Pages</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchOpen((v) => !v)}
                    aria-pressed={searchOpen}
                    className="inline-flex items-center gap-1 px-2.5 min-h-[34px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: searchOpen
                        ? 'var(--color-highlight)'
                        : 'var(--color-surface)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  >
                    <Search size={13} aria-hidden="true" />
                    <span className="hidden sm:inline">Search</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleFullscreen()}
                    title={isFullscreen ? 'Exit full screen' : 'Full screen'}
                    className="inline-flex items-center gap-1 px-2.5 min-h-[34px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      borderColor: 'var(--color-strong-border)',
                      color: 'var(--color-text)',
                    }}
                  >
                    {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                    <span className="hidden md:inline">{isFullscreen ? 'Exit' : 'Full screen'}</span>
                  </button>
                </>
              ) : null}
              <button
                type="button"
                onClick={() => setToolbarHidden(true)}
                title="Hide reference toolbar for uninterrupted reading"
                className="inline-flex items-center gap-1 px-2.5 min-h-[34px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                <EyeOff size={13} aria-hidden="true" />
                <span className="hidden sm:inline">Hide toolbar</span>
              </button>
            </div>
          </header>

          {/* Navigation + Ink Annotation Toolbar (PDF mode) */}
          {pdfDoc && activeMediaKind === 'pdf' ? (
            <div
              role="toolbar"
              aria-label="PDF reading and annotation toolbar"
              className="flex flex-col gap-1.5 px-3 py-2 border-b text-[11px]"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-border)',
              }}
            >
              {/* Row 1: Page nav + Zoom + Fit + Rotate + Ink tools */}
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Page nav */}
                <div className="flex items-center gap-1 pr-2 border-r" style={{ borderColor: 'var(--color-border)' }}>
                  <button
                    type="button"
                    aria-label="Previous page"
                    disabled={currentPage <= 1}
                    onClick={() => scrollToPage(currentPage - 1)}
                    className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer disabled:opacity-40"
                    style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={numPages}
                    aria-label="Page number"
                    value={pageJumpDraft}
                    onChange={(e) => setPageJumpDraft(e.target.value)}
                    onBlur={() => {
                      const n = Number(pageJumpDraft);
                      if (Number.isFinite(n) && n >= 1) scrollToPage(n);
                      else setPageJumpDraft(String(currentPage));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const n = Number(pageJumpDraft);
                        if (Number.isFinite(n) && n >= 1) scrollToPage(n);
                      }
                    }}
                    className="w-12 h-7 px-1 text-center border control-surface tabular-nums font-semibold"
                    style={{ borderColor: 'var(--color-strong-border)', backgroundColor: 'var(--color-background)' }}
                  />
                  <span className="tabular-nums font-semibold px-0.5" style={{ color: 'var(--color-muted-text)' }}>
                    of {numPages}
                  </span>
                  <button
                    type="button"
                    aria-label="Next page"
                    disabled={currentPage >= numPages}
                    onClick={() => scrollToPage(currentPage + 1)}
                    className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer disabled:opacity-40"
                    style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>

                {/* Zoom / Fit / Rotate */}
                <div className="flex items-center gap-1 pr-2 border-r" style={{ borderColor: 'var(--color-border)' }}>
                  <button
                    type="button"
                    aria-label="Zoom out"
                    onClick={() => setZoom((z) => clampPdfZoom(z / 1.2))}
                    className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
                    style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                  >
                    <ZoomOut size={13} />
                  </button>
                  <span className="min-w-[42px] text-center font-bold tabular-nums">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    onClick={() => setZoom((z) => clampPdfZoom(z * 1.2))}
                    className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
                    style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                  >
                    <ZoomIn size={13} />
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
                    onClick={() => handleFit('fit-page')}
                    className="px-2 h-7 font-semibold border control-surface cursor-pointer whitespace-nowrap"
                    style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                  >
                    Fit page
                  </button>
                  <button
                    type="button"
                    aria-label="Rotate 90° anticlockwise"
                    title="Rotate 90° anticlockwise"
                    onClick={() => handleRotate('ccw')}
                    className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
                    style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                  >
                    <RotateCcw size={13} />
                  </button>
                  <button
                    type="button"
                    aria-label="Rotate 90° clockwise"
                    title="Rotate 90° clockwise"
                    onClick={() => handleRotate('cw')}
                    className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
                    style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                  >
                    <RotateCw size={13} />
                  </button>
                </div>

                {/* Writing Studio ink tools */}
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      ['select-text', 'Select text', <MousePointer2 size={13} key="i" />],
                      ['pen', 'Pen', <PenTool size={13} key="i" />],
                      ['pencil', 'Pencil', <Pencil size={13} key="i" />],
                      ['highlighter', 'Highlighter', <Highlighter size={13} key="i" />],
                      ['eraser', 'Eraser', <Eraser size={13} key="i" />],
                      ['lasso', 'Lasso', <Lasso size={13} key="i" />],
                      ['shape', 'Shape', <Shapes size={13} key="i" />],
                      ['line', 'Line', <Minus size={13} className="-rotate-45" key="i" />],
                      ['arrow', 'Arrow', <ArrowUpRight size={13} key="i" />],
                      ['note', 'Note', <StickyNote size={13} key="i" />],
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
              </div>

              {/* Row 2: Highlight/Underline selection, Colours, Thickness, Opacity, Tool options, Undo/Redo, Clear */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1 pr-2 border-r" style={{ borderColor: 'var(--color-border)' }}>
                  <button
                    type="button"
                    onClick={() => handleMarkupSelection('highlight')}
                    className="inline-flex items-center gap-1 px-2 h-7 font-semibold border control-surface cursor-pointer whitespace-nowrap"
                    style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                    title="Highlight selected text"
                  >
                    <Highlighter size={12} style={{ color: '#B58900' }} />
                    <span>Highlight</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMarkupSelection('underline')}
                    className="inline-flex items-center gap-1 px-2 h-7 font-semibold border control-surface cursor-pointer whitespace-nowrap"
                    style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                    title="Underline selected text"
                  >
                    <Underline size={12} style={{ color: 'var(--color-primary)' }} />
                    <span>Underline</span>
                  </button>
                </div>

                {/* Colours */}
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
                    max={14}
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
                    {(['partial', 'whole'] as EraserMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={eraserMode === m}
                        onClick={() => setEraserMode(m)}
                        className="px-2 h-6 font-semibold border control-surface cursor-pointer capitalize"
                        style={{
                          backgroundColor: eraserMode === m ? 'var(--color-primary)' : 'var(--color-background)',
                          borderColor: eraserMode === m ? 'var(--color-primary)' : 'var(--color-border)',
                          color: eraserMode === m ? 'var(--color-primary-text)' : 'var(--color-text)',
                        }}
                      >
                        {m}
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
                    disabled={!canUndo}
                    onClick={handleUndo}
                    aria-label="Undo page annotation"
                    className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer disabled:opacity-40"
                    style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                  >
                    <Undo2 size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={!canRedo}
                    onClick={handleRedo}
                    aria-label="Redo page annotation"
                    className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer disabled:opacity-40"
                    style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                  >
                    <Redo2 size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={handleClearCurrentPageAnnotations}
                    title="Clear annotations on this page"
                    className="inline-flex items-center gap-1 px-2 h-7 font-semibold border control-surface cursor-pointer whitespace-nowrap"
                    style={{
                      borderColor: 'var(--color-border)',
                      backgroundColor: 'var(--color-background)',
                      color: 'var(--color-accent)',
                    }}
                  >
                    <Trash2 size={12} />
                    <span className="hidden lg:inline">Clear page</span>
                  </button>
                  {totalAnnotations > 0 ? (
                    <span className="text-[10.5px] tabular-nums pl-1" style={{ color: 'var(--color-muted-text)' }}>
                      {totalAnnotations} saved
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Search bar */}
              {searchOpen ? (
                <div
                  className="flex flex-wrap items-center gap-2 pt-1.5 border-t"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <Search size={13} aria-hidden="true" style={{ color: 'var(--color-muted-text)' }} />
                  <input
                    type="search"
                    value={searchQuery}
                    placeholder="Search text in PDF…"
                    aria-label="Search PDF text"
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setActiveMatchIdx(0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') jumpToSearchMatch(e.shiftKey ? -1 : 1);
                    }}
                    className="flex-1 min-w-[180px] max-w-sm px-2.5 h-7 border control-surface text-xs"
                    style={{
                      borderColor: 'var(--color-strong-border)',
                      backgroundColor: 'var(--color-background)',
                    }}
                  />
                  {indexingText ? (
                    <span style={{ color: 'var(--color-muted-text)' }}>Indexing text…</span>
                  ) : scannedNoText && textIndex.length > 0 ? (
                    <span className="font-semibold" style={{ color: 'var(--color-accent)' }}>
                      This appears to be a scanned PDF with no searchable text.
                    </span>
                  ) : searchQuery.trim() ? (
                    <>
                      <span className="tabular-nums font-semibold" style={{ color: 'var(--color-muted-text)' }}>
                        {searchResult.matches.length === 0
                          ? 'No matches'
                          : `${clampedMatchIdx + 1} of ${searchResult.matches.length}`}
                      </span>
                      <button
                        type="button"
                        disabled={searchResult.matches.length === 0}
                        onClick={() => jumpToSearchMatch(-1)}
                        className="px-2 h-7 border control-surface cursor-pointer disabled:opacity-40"
                        style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={searchResult.matches.length === 0}
                        onClick={() => jumpToSearchMatch(1)}
                        className="px-2 h-7 border control-surface cursor-pointer disabled:opacity-40"
                        style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
                      >
                        Next
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    aria-label="Close search"
                    onClick={() => setSearchOpen(false)}
                    className="ml-auto p-1 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}

      {/* Drag-and-drop overlay */}
      {dragOver ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none"
          style={{ backgroundColor: 'rgba(31, 78, 140, 0.14)' }}
        >
          <div
            className="px-8 py-6 border-2 border-dashed panel-surface text-base font-bold"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-primary)',
              color: 'var(--color-primary)',
            }}
          >
            Drop PDF, image, GIF, audio, or video here to store locally
          </div>
        </div>
      ) : null}

      {/* Non-destructive alert banner for unsupported files or storage quota warnings */}
      {unsupportedNotice && !toolbarHidden ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 px-4 py-2.5 border-b text-xs"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-accent)',
            color: 'var(--color-text)',
          }}
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              size={15}
              aria-hidden="true"
              className="shrink-0 mt-0.5"
              style={{ color: 'var(--color-accent)' }}
            />
            <span className="leading-relaxed">{unsupportedNotice}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setUnsupportedNotice(null)}
            className="p-0.5 cursor-pointer shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      ) : null}

      {/* Main split workspace */}
      <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden">
        {/* Project Reference Files list sidebar */}
        {!toolbarHidden && filesPanelOpen && referenceFiles.length > 0 ? (
          <aside
            aria-label="Project reference files"
            className="w-[236px] shrink-0 border-r overflow-y-auto p-2.5 flex flex-col gap-1.5"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="flex items-center justify-between px-1 pb-1 border-b" style={{ borderColor: 'var(--color-border)' }}>
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--color-muted-text)' }}>
                Reference files ({referenceFiles.length})
              </span>
              <button
                type="button"
                aria-label="Close reference files list"
                onClick={() => setFilesPanelOpen(false)}
                className="p-0.5 cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
            {referenceFiles.map((f) => {
              const kind = getFileMediaKind(f);
              const isSelected = f.id === activeFile?.id;
              const annCount =
                kind === 'pdf'
                  ? countPdfAnnotations(f.annotations)
                  : kind === 'image'
                    ? countMediaAnnotations(f.mediaAnnotations)
                    : 0;
              return (
                <div
                  key={f.id}
                  className="flex items-start gap-2 p-2 border control-surface text-xs"
                  style={{
                    backgroundColor: isSelected ? 'var(--color-highlight)' : 'var(--color-background)',
                    borderColor: isSelected ? 'var(--color-primary)' : 'var(--color-border)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => updateActiveProjectReferenceFiles(referenceFiles, f.id)}
                    className="flex-1 min-w-0 text-left flex items-start gap-2 cursor-pointer"
                  >
                    <span className="mt-0.5 shrink-0" style={{ color: 'var(--color-primary)' }}>
                      {renderMediaIcon(kind, 14)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold truncate" title={f.name}>
                        {f.name}
                      </span>
                      <span
                        className="block text-[10.5px] tabular-nums"
                        style={{ color: 'var(--color-muted-text)' }}
                      >
                        {kind.toUpperCase()} · {formatBytes(f.size)}
                        {annCount > 0 ? ` · ${annCount} marks` : ''}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${f.name}`}
                    title={`Remove ${f.name}`}
                    onClick={() => handleDeleteReferenceFile(f)}
                    className="p-1 cursor-pointer shrink-0 opacity-75 hover:opacity-100"
                    style={{ color: 'var(--color-accent)' }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </aside>
        ) : null}

        {/* Lazy Thumbnails Sidebar (PDF mode; hidden when toolbar is hidden) */}
        {!toolbarHidden && thumbnailsOpen && pdfDoc && activeMediaKind === 'pdf' ? (
          <aside
            aria-label="PDF page thumbnails"
            className="w-[152px] shrink-0 border-r overflow-y-auto p-2 flex flex-col gap-2"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => {
              const pAnn = getPageAnnotations(annotationStore, pageNum);
              const count =
                pAnn.strokes.length +
                pAnn.shapes.length +
                pAnn.markups.length +
                pAnn.notes.length;
              return (
                <PdfThumbnailItem
                  key={`${activeFile?.id}-${pageNum}`}
                  doc={pdfDoc}
                  pageNumber={pageNum}
                  rotation={rotation}
                  active={pageNum === currentPage}
                  annotationCount={count}
                  onSelect={scrollToPage}
                />
              );
            })}
          </aside>
        ) : null}

        {/* Media-aware viewport: Image/GIF, Audio/Video, or scrollable PDF stack */}
        {activeFile && activeMediaKind === 'image' && mediaBlobUrl && !loadingPdf && !loadError ? (
          <ImageMediaViewer
            file={activeFile}
            blobUrl={mediaBlobUrl}
            isGif={Boolean(activeMediaInfo?.isGif)}
            toolbarHidden={toolbarHidden}
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => void handleToggleFullscreen()}
            onUpdateFile={commitActiveFilePatch}
            onUseAsWritingBackground={(w, h) => void handleUseAsWritingBackground(w, h)}
          />
        ) : activeFile &&
          (activeMediaKind === 'audio' || activeMediaKind === 'video') &&
          mediaBlobUrl &&
          !loadingPdf &&
          !loadError ? (
          <AudioVideoViewer
            file={activeFile}
            blobUrl={mediaBlobUrl}
            formatLabel={activeMediaInfo?.formatLabel ?? activeMediaKind.toUpperCase()}
            isVideo={activeMediaKind === 'video'}
          />
        ) : (
        <div
          ref={scrollRootRef}
          className="flex-1 overflow-auto p-4 sm:p-6 flex flex-col items-center gap-5 min-w-0"
          style={{ backgroundColor: 'var(--color-background)' }}
        >
          {loadingPdf ? (
            <div className="my-auto text-sm font-semibold" style={{ color: 'var(--color-muted-text)' }}>
              Opening file locally…
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="w-full max-w-md my-auto border p-6 panel-surface flex flex-col gap-3"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
              }}
            >
              <div
                className="flex items-center gap-2 font-bold text-sm"
                style={{ color: loadError.kind === 'password' ? 'var(--color-primary)' : 'var(--color-accent)' }}
              >
                {loadError.kind === 'password' ? (
                  <Lock size={18} aria-hidden="true" />
                ) : (
                  <AlertTriangle size={18} aria-hidden="true" />
                )}
                <span>
                  {loadError.kind === 'password'
                    ? 'Password-protected PDF'
                    : 'Unable to open file'}
                </span>
              </div>
              <p className="text-sm leading-relaxed">{loadError.message}</p>
              {loadError.kind === 'password' && pendingBuffer ? (
                <form
                  className="flex items-center gap-2 mt-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadBufferIntoViewer(pendingBuffer, passwordDraft);
                  }}
                >
                  <input
                    type="password"
                    value={passwordDraft}
                    placeholder="Enter PDF password…"
                    aria-label="PDF password"
                    onChange={(e) => setPasswordDraft(e.target.value)}
                    className="flex-1 px-3 min-h-[38px] text-sm border control-surface"
                    style={{
                      backgroundColor: 'var(--color-background)',
                      borderColor: 'var(--color-strong-border)',
                    }}
                  />
                  <button
                    type="submit"
                    className="px-4 min-h-[38px] text-xs font-semibold control-surface cursor-pointer"
                    style={{
                      backgroundColor: 'var(--color-primary)',
                      color: 'var(--color-primary-text)',
                    }}
                  >
                    Unlock
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="self-start px-4 min-h-[38px] text-xs font-semibold control-surface cursor-pointer"
                  style={{
                    backgroundColor: 'var(--color-primary)',
                    color: 'var(--color-primary-text)',
                  }}
                >
                  Choose another file
                </button>
              )}
            </div>
          ) : !pdfDoc ? (
            <section
              aria-label="Reference viewer empty state"
              className="w-full max-w-lg my-auto border border-dashed panel-surface flex flex-col items-center text-center gap-3 p-8"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
              }}
            >
              <FilePlus2 size={32} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
              <h2 className="text-base font-bold">Open PDFs, images, GIFs, audio, or video offline</h2>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-muted-text)' }}>
                Pick a file or drag and drop it here. Supports PDF, PNG, JPEG, GIF, WebP, SVG, BMP,
                MP4 (H.264), WebM, MP3, WAV, OGG, M4A, and FLAC. Files are stored strictly in
                IndexedDB on this device and are never uploaded.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-1 inline-flex items-center gap-2 px-5 min-h-[42px] text-sm font-semibold control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-text)',
                }}
              >
                <FilePlus2 size={16} aria-hidden="true" />
                <span>Add reference file</span>
              </button>
            </section>
          ) : (
            <>
              {scannedNoText && textIndex.length > 0 && !searchOpen && !toolbarHidden ? (
                <div
                  className="w-full max-w-3xl px-3.5 py-2 border control-surface text-xs"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    borderColor: 'var(--color-border)',
                    color: 'var(--color-muted-text)',
                  }}
                >
                  This appears to be a scanned PDF with no searchable text. You can still read,
                  zoom, rotate, draw, add shapes, and place notes on it.
                </div>
              ) : null}

              {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => {
                const matchIndexOnPage =
                  activeMatch && activeMatch.pageNumber === pageNum
                    ? activeMatch.itemIndex
                    : null;
                return (
                  <PdfPageView
                    key={`${activeFile?.id}-${pageNum}`}
                    doc={pdfDoc}
                    scrollRootRef={scrollRootRef}
                    pageNumber={pageNum}
                    defaultWidthPt={defaultPageSizePt.w}
                    defaultHeightPt={defaultPageSizePt.h}
                    zoom={zoom}
                    rotation={rotation}
                    annotations={getPageAnnotations(annotationStore, pageNum)}
                    activeTool={activeTool}
                    colour={colour}
                    strokeWidth={strokeWidth}
                    opacity={opacity}
                    pressureEnabled={true}
                    eraserMode={eraserMode}
                    eraserSize={eraserSize}
                    shapeKind={shapeKind}
                    searchQuery={searchQuery}
                    activeMatchOnPage={matchIndexOnPage}
                    onUpdateAnnotations={handleUpdatePageAnnotations}
                    onRequestNewNote={(pNum, pt) =>
                      setNoteModal({
                        mode: 'create',
                        pageNumber: pNum,
                        pdfPoint: pt,
                        value: '',
                        colour: '#F5C443',
                      })
                    }
                    onOpenNote={(pNum, note) =>
                      setNoteModal({
                        mode: 'edit',
                        pageNumber: pNum,
                        pdfPoint: { x: note.x, y: note.y },
                        noteId: note.id,
                        value: note.text,
                        colour: note.colour,
                      })
                    }
                    onContextMenuPage={(e, pNum, pt) => {
                      const hasSel = Boolean(window.getSelection()?.toString().trim());
                      setContextMenu({
                        open: true,
                        x: e.clientX,
                        y: e.clientY,
                        pageNumber: pNum,
                        pdfPoint: pt,
                        hasTextSelection: hasSel,
                      });
                    }}
                    onPageVisible={handlePageVisible}
                    registerPageRef={registerPageRef}
                    registerSelectionReader={registerSelectionReader}
                  />
                );
              })}
            </>
          )}
        </div>
        )}
      </div>

      {/* Right-click context menu for PDF actions */}
      <PdfContextMenu
        open={contextMenu.open}
        x={contextMenu.x}
        y={contextMenu.y}
        hasTextSelection={contextMenu.hasTextSelection}
        activeTool={activeTool}
        toolbarHidden={toolbarHidden}
        onClose={() => setContextMenu((prev) => ({ ...prev, open: false }))}
        onHighlightSelection={() => handleMarkupSelection('highlight')}
        onUnderlineSelection={() => handleMarkupSelection('underline')}
        onCopySelection={handleCopySelection}
        onAddNoteHere={() =>
          setNoteModal({
            mode: 'create',
            pageNumber: contextMenu.pageNumber,
            pdfPoint: contextMenu.pdfPoint,
            value: '',
            colour: '#F5C443',
          })
        }
        onSelectTool={setActiveTool}
        onZoomIn={() => setZoom((z) => clampPdfZoom(z * 1.2))}
        onZoomOut={() => setZoom((z) => clampPdfZoom(z / 1.2))}
        onFitWidth={() => handleFit('fit-width')}
        onFitPage={() => handleFit('fit-page')}
        onRotateCw={() => handleRotate('cw')}
        onToggleToolbar={() => setToolbarHidden((v) => !v)}
      />

      {/* Sticky text note modal */}
      <Modal
        open={Boolean(noteModal)}
        title={noteModal?.mode === 'edit' ? 'Edit text note' : 'Add text note'}
        onClose={() => setNoteModal(null)}
        maxWidthClass="max-w-md"
        footer={
          <div className="flex items-center justify-between w-full gap-2">
            {noteModal?.mode === 'edit' ? (
              <button
                type="button"
                onClick={handleDeleteNote}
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
                onClick={() => setNoteModal(null)}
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
                onClick={handleSaveNote}
                className="px-4 min-h-[38px] text-xs font-semibold control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-text)',
                }}
              >
                Save note
              </button>
            </div>
          </div>
        }
      >
        {noteModal ? (
          <div className="flex flex-col gap-3">
            <label htmlFor="pdf-note-textarea" className="text-xs font-semibold">
              Note on page {noteModal.pageNumber}
            </label>
            <textarea
              id="pdf-note-textarea"
              rows={4}
              value={noteModal.value}
              maxLength={2000}
              placeholder="Write your note here…"
              onChange={(e) =>
                setNoteModal((prev) => (prev ? { ...prev, value: e.target.value } : null))
              }
              className="w-full px-3 py-2 text-sm border control-surface resize-y"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            />
            <div className="flex items-center gap-2 text-xs">
              <span style={{ color: 'var(--color-muted-text)' }}>Note colour</span>
              {['#F5C443', '#93C5FD', '#86EFAC', '#FCA5A5', '#D8B4FE'].map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Note colour ${hex}`}
                  aria-pressed={noteModal.colour === hex}
                  onClick={() =>
                    setNoteModal((prev) => (prev ? { ...prev, colour: hex } : null))
                  }
                  className="w-6 h-6 rounded-full border cursor-pointer"
                  style={{
                    backgroundColor: hex,
                    borderColor: noteModal.colour === hex ? '#1C1B18' : 'var(--color-border)',
                  }}
                />
              ))}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
