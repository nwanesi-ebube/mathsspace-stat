import {
  ArrowLeft,
  ArrowRight,
  BoxSelect,
  ChevronDown,
  ChevronUp,
  Clipboard,
  Copy,
  Eraser,
  Hand,
  ImagePlus,
  Lasso,
  LayoutTemplate,
  Link2,
  Maximize2,
  MoreHorizontal,
  MoreVertical,
  MoveHorizontal,
  PanelLeft,
  Plus,
  Redo2,
  RotateCcw,
  Scissors,
  Sigma,
  SlidersHorizontal,
  Table2,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CURSOR_MARKER_OPTIONS,
  ERASER_MODE_OPTIONS,
  ERASER_SIZES,
  PEN_META_LIST,
  SHAPE_META_LIST,
  addPageAfter,
  clearPageContent,
  deleteSelectionItems,
  duplicatePage,
  extractClipboardPayload,
  findOutOfBoundsContent,
  getActivePages,
  getDeletedPages,
  instantiateClipboard,
  isSelectionEmpty,
  movePage,
  permanentlyDeletePage,
  popRedo,
  popUndo,
  pushUndoEntry,
  recolourSelection,
  renamePage,
  renderPageThumbnail,
  reorderPages,
  restoreDeletedPage,
  softDeletePage,
  type PageUndoHistory,
  type SelectionIds,
} from '../../engines/ink/index.ts';
import { generateId } from '../../storage/projectModel.ts';
import { useSettings } from '../../settings/SettingsContext.tsx';
import type {
  ClipboardPayload,
  CustomTemplateConfig,
  EquationObject,
  InkTool,
  LinkObject,
  PageContentSnapshot,
  PageObject,
  PageOrientation,
  PageSizePreset,
  PageTemplate,
  PageViewport,
  ProjectCanvasPage,
  TableObject,
  TextObject,
  ThemePalette,
} from '../../types/index.ts';
import { useProjects } from '../../app/ProjectContext.tsx';
import { Modal } from '../Modal.tsx';
import { CanvasQuickMenu } from './CanvasQuickMenu.tsx';
import { EquationEditorModal } from './EquationEditorModal.tsx';
import { InkCanvas, type InkCanvasHandle } from './InkCanvas.tsx';
import { LinkEditorModal, TableEditorModal } from './ObjectModals.tsx';
import { PageObjectsLayer, importImageFileToStorage } from './PageObjectsLayer.tsx';
import { TemplatesPanel } from './TemplatesPanel.tsx';
import { ToolbarPopover } from './ToolbarPopover.tsx';
import { PenIcon, ShapeIcon } from './ToolIcons.tsx';

interface CanvasPagesProps {
  pages: ProjectCanvasPage[];
  activePageId: string | null;
  defaultTemplate?: PageTemplate;
  onPagesChange: (nextPages: ProjectCanvasPage[], nextActivePageId: string | null) => void;
}

const PALETTE_LIGHT = ['#1B2430', '#1F4E8C', '#B93A30', '#2E6F40', '#7C3AED', '#F2C14E', '#4A5868'];
const PALETTE_DARK = ['#ECF1EA', '#8FC1FF', '#FF8F80', '#9BC4B2', '#D4A8FF', '#F2C14E', '#B5C1BA'];

type OpenPopover = 'pen' | 'eraser' | 'shapes' | 'insert' | null;

export function CanvasPages({
  pages,
  activePageId,
  defaultTemplate = 'ruled',
  onPagesChange,
}: CanvasPagesProps) {
  const {
    settings,
    resolvedTheme,
    palette,
    requestConfirmation,
    pushToast,
    setActivePenId,
    updatePenPreset,
    setCursorMarker,
    setEraserMode,
    setEraserSize,
    setSelectedShapeKind,
    setPolygonSides,
    setToolbarCollapsed,
  } = useSettings();
  const { activeProject, setCanvasController, templatesPanelOpen, setTemplatesPanelOpen } =
    useProjects();

  const activePages = useMemo(() => getActivePages(pages), [pages]);
  const deletedPages = useMemo(() => getDeletedPages(pages), [pages]);

  const activePage = useMemo(
    () => activePages.find((p) => p.id === activePageId) ?? activePages[0] ?? null,
    [activePages, activePageId],
  );
  const activeIndex = activePage
    ? activePages.findIndex((p) => p.id === activePage.id)
    : -1;

  const [tool, setTool] = useState<InkTool>('pen');
  const [zoomDisplay, setZoomDisplay] = useState<number>(1);
  const [showThumbnails, setShowThumbnails] = useState<boolean>(false);
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);

  // Per-page undo/redo stacks (up to 120 steps each) storing both strokes and shapes.
  const [undoMap, setUndoMap] = useState<Record<string, PageUndoHistory>>({});

  // Shared cross-page selection clipboard (so cutting on page 1 pastes onto page 2).
  const [selection, setSelection] = useState<SelectionIds>({ strokeIds: [], shapeIds: [] });
  const [clipboard, setClipboard] = useState<ClipboardPayload | null>(null);

  // Tab menu, rename, drag-reorder, and deleted pages modal state
  const [menuPageId, setMenuPageId] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null);
  const [renamePageTarget, setRenamePageTarget] = useState<ProjectCanvasPage | null>(null);
  const [deletedModalOpen, setDeletedModalOpen] = useState(false);
  const [draggedPageId, setDraggedPageId] = useState<string | null>(null);
  const [dragOverPageId, setDragOverPageId] = useState<string | null>(null);

  // Day 5: Page objects, live overlay viewport sync, modals, quick menu
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [liveViewportState, setLiveViewportState] = useState<{
    viewport: PageViewport;
    width: number;
    height: number;
  }>({
    viewport: activePage?.viewport ?? { zoom: 1, panX: 397, panY: 561 },
    width: 0,
    height: 0,
  });
  const [equationModal, setEquationModal] = useState<{
    open: boolean;
    editing?: EquationObject;
  }>({ open: false });
  const [tableModal, setTableModal] = useState<{
    open: boolean;
    editing?: TableObject;
  }>({ open: false });
  const [linkModal, setLinkModal] = useState<{
    open: boolean;
    editing?: LinkObject;
  }>({ open: false });
  const [quickMenu, setQuickMenu] = useState<{ open: boolean; x: number; y: number }>({
    open: false,
    x: 0,
    y: 0,
  });
  const [isDragOverImage, setIsDragOverImage] = useState(false);

  const canvasHandleRef = useRef<InkCanvasHandle>(null);
  const penSettingsBtnRef = useRef<HTMLButtonElement>(null);
  const eraserSettingsBtnRef = useRef<HTMLButtonElement>(null);
  const shapesBtnRef = useRef<HTMLButtonElement>(null);
  const insertBtnRef = useRef<HTMLButtonElement>(null);
  const quickMenuBtnRef = useRef<HTMLButtonElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;

  const swatchList = resolvedTheme === 'chalkboard' ? PALETTE_DARK : PALETTE_LIGHT;
  const isDarkTheme = resolvedTheme === 'chalkboard';
  const activePenPreset = settings.penPresets[settings.activePenId];
  const activePenMeta =
    PEN_META_LIST.find((m) => m.id === settings.activePenId) ?? PEN_META_LIST[0];
  const activeShapeMeta =
    SHAPE_META_LIST.find((s) => s.kind === settings.selectedShapeKind) ?? SHAPE_META_LIST[0];

  // Clear selection when switching pages so bounding handles never point at another page's items.
  useEffect(() => {
    setSelection({ strokeIds: [], shapeIds: [] });
    setSelectedObjectId(null);
    setEditingTextId(null);
    setQuickMenu((q) => (q.open ? { ...q, open: false } : q));
  }, [activePage?.id]);

  // Dismiss tab menu on outside click or Escape.
  useEffect(() => {
    if (!menuPageId) return;
    const handlePointerDown = () => setMenuPageId(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuPageId(null);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuPageId]);

  const activeUndo = activePage ? undoMap[activePage.id] : undefined;
  const canUndo = Boolean(activeUndo && activeUndo.past.length > 0);
  const canRedo = Boolean(activeUndo && activeUndo.future.length > 0);
  const hasSelection = !isSelectionEmpty(selection) || selectedObjectId !== null;
  const canPaste = Boolean(
    clipboard && (clipboard.strokes.length > 0 || clipboard.shapes.length > 0),
  );

  const handleCommitContent = useCallback(
    (
      next: PageContentSnapshot,
      previous: PageContentSnapshot,
      extraUndoStates?: PageContentSnapshot[],
    ) => {
      if (!activePage) return;
      setUndoMap((prev) => {
        let hist = pushUndoEntry(prev[activePage.id], previous);
        if (extraUndoStates) {
          for (const state of extraUndoStates) {
            hist = pushUndoEntry(hist, state);
          }
        }
        return { ...prev, [activePage.id]: hist };
      });
      const now = new Date().toISOString();
      const nextPages = pagesRef.current.map((p) =>
        p.id === activePage.id
          ? {
              ...p,
              strokes: next.strokes,
              shapes: next.shapes,
              objects: next.objects,
              updatedAt: now,
            }
          : p,
      );
      onPagesChange(nextPages, activePage.id);
    },
    [activePage, onPagesChange],
  );

  const handleViewportChange = useCallback(
    (viewport: PageViewport) => {
      if (!activePage) return;
      const nextPages = pagesRef.current.map((p) =>
        p.id === activePage.id ? { ...p, viewport } : p,
      );
      onPagesChange(nextPages, activePage.id);
    },
    [activePage, onPagesChange],
  );

  const handleLiveViewportChange = useCallback(
    (viewport: PageViewport, width: number, height: number) => {
      setLiveViewportState({ viewport, width, height });
    },
    [],
  );

  const handleUndo = useCallback(() => {
    if (!activePage) return;
    const current: PageContentSnapshot = {
      strokes: activePage.strokes,
      shapes: activePage.shapes ?? [],
      objects: activePage.objects ?? [],
    };
    const result = popUndo(undoMap[activePage.id], current);
    if (!result) return;
    setUndoMap((prev) => ({ ...prev, [activePage.id]: result.history }));
    setSelection({ strokeIds: [], shapeIds: [] });
    setSelectedObjectId(null);
    setEditingTextId(null);
    const now = new Date().toISOString();
    const nextPages = pagesRef.current.map((p) =>
      p.id === activePage.id
        ? {
            ...p,
            strokes: result.content.strokes,
            shapes: result.content.shapes,
            objects: result.content.objects ?? [],
            updatedAt: now,
          }
        : p,
    );
    onPagesChange(nextPages, activePage.id);
  }, [activePage, undoMap, onPagesChange]);

  const handleRedo = useCallback(() => {
    if (!activePage) return;
    const current: PageContentSnapshot = {
      strokes: activePage.strokes,
      shapes: activePage.shapes ?? [],
      objects: activePage.objects ?? [],
    };
    const result = popRedo(undoMap[activePage.id], current);
    if (!result) return;
    setUndoMap((prev) => ({ ...prev, [activePage.id]: result.history }));
    setSelection({ strokeIds: [], shapeIds: [] });
    setSelectedObjectId(null);
    setEditingTextId(null);
    const now = new Date().toISOString();
    const nextPages = pagesRef.current.map((p) =>
      p.id === activePage.id
        ? {
            ...p,
            strokes: result.content.strokes,
            shapes: result.content.shapes,
            objects: result.content.objects ?? [],
            updatedAt: now,
          }
        : p,
    );
    onPagesChange(nextPages, activePage.id);
  }, [activePage, undoMap, onPagesChange]);

  // Day 5: Page object helpers
  const getCurrentSnapshot = useCallback((): PageContentSnapshot | null => {
    if (!activePage) return null;
    return {
      strokes: activePage.strokes,
      shapes: activePage.shapes ?? [],
      objects: activePage.objects ?? [],
    };
  }, [activePage]);

  const addPageObject = useCallback(
    (obj: PageObject, enterEditText = false) => {
      const previous = getCurrentSnapshot();
      if (!previous) return;
      const next: PageContentSnapshot = {
        strokes: previous.strokes,
        shapes: previous.shapes,
        objects: [...previous.objects, obj],
      };
      setSelection({ strokeIds: [], shapeIds: [] });
      setSelectedObjectId(obj.id);
      if (enterEditText && obj.kind === 'text') {
        setEditingTextId(obj.id);
      }
      handleCommitContent(next, previous);
    },
    [getCurrentSnapshot, handleCommitContent],
  );

  const handleUpdateObject = useCallback(
    (id: string, patch: Partial<PageObject>, commitUndo: boolean) => {
      const previous = getCurrentSnapshot();
      if (!previous) return;
      const nextObjects = previous.objects.map((o) =>
        o.id === id ? ({ ...o, ...patch } as PageObject) : o,
      );
      if (commitUndo) {
        handleCommitContent({ ...previous, objects: nextObjects }, previous);
      } else if (activePage) {
        const now = new Date().toISOString();
        onPagesChange(
          pagesRef.current.map((p) =>
            p.id === activePage.id ? { ...p, objects: nextObjects, updatedAt: now } : p,
          ),
          activePage.id,
        );
      }
    },
    [activePage, getCurrentSnapshot, handleCommitContent, onPagesChange],
  );

  const handleDeleteObject = useCallback(
    (id: string) => {
      const previous = getCurrentSnapshot();
      if (!previous) return;
      const next: PageContentSnapshot = {
        ...previous,
        objects: previous.objects.filter((o) => o.id !== id),
      };
      setSelectedObjectId((prev) => (prev === id ? null : prev));
      setEditingTextId((prev) => (prev === id ? null : prev));
      handleCommitContent(next, previous);
    },
    [getCurrentSnapshot, handleCommitContent],
  );

  const getInsertCentre = useCallback(() => {
    const vp = liveViewportState.viewport;
    const pw = activePage?.width ?? 794;
    const ph = activePage?.height ?? 1123;
    return {
      x: Math.max(80, Math.min(pw - 80, vp.panX || pw / 2)),
      y: Math.max(80, Math.min(ph - 80, vp.panY || ph / 2)),
    };
  }, [activePage?.height, activePage?.width, liveViewportState.viewport]);

  const handleInsertText = useCallback(() => {
    const { x, y } = getInsertCentre();
    const obj: TextObject = {
      id: generateId('text'),
      kind: 'text',
      text: 'Text note',
      fontSize: 18,
      colour: isDarkTheme ? '#ECF1EA' : '#1B2430',
      x: Math.round(x - 110),
      y: Math.round(y - 34),
      width: 220,
      height: 68,
      createdAt: new Date().toISOString(),
    };
    addPageObject(obj, true);
  }, [addPageObject, getInsertCentre, isDarkTheme]);

  const handleInsertImageFile = useCallback(
    async (file: File) => {
      if (!activeProject) {
        pushToast('Open a project before inserting images.');
        return;
      }
      try {
        const { x, y } = getInsertCentre();
        const imgObj = await importImageFileToStorage(file, activeProject.id, x, y);
        addPageObject(imgObj);
        pushToast(`Inserted "${imgObj.name}".`);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Unable to insert image.');
      }
    },
    [activeProject, addPageObject, getInsertCentre, pushToast],
  );

  const handleApplyTemplate = useCallback(
    (template: PageTemplate, customTemplate?: CustomTemplateConfig) => {
      if (!activePage) return;
      const now = new Date().toISOString();
      const nextPages = pagesRef.current.map((p) =>
        p.id === activePage.id
          ? {
              ...p,
              template,
              customTemplate: customTemplate ?? p.customTemplate,
              updatedAt: now,
            }
          : p,
      );
      onPagesChange(nextPages, activePage.id);
    },
    [activePage, onPagesChange],
  );

  const handleApplyPageSize = useCallback(
    (
      pageSizePreset: PageSizePreset,
      orientation: PageOrientation,
      width: number,
      height: number,
    ) => {
      if (!activePage) return;
      const out = findOutOfBoundsContent(activePage, width, height);
      const now = new Date().toISOString();
      const nextPages = pagesRef.current.map((p) =>
        p.id === activePage.id
          ? {
              ...p,
              pageSizePreset,
              orientation,
              width,
              height,
              updatedAt: now,
            }
          : p,
      );
      onPagesChange(nextPages, activePage.id);
      if (out.total > 0) {
        pushToast(
          `Warning: ${out.total} ${out.total === 1 ? 'item lies' : 'items lie'} outside the new page size. Nothing was deleted.`,
        );
      }
    },
    [activePage, onPagesChange, pushToast],
  );

  // Selection clipboard actions (work across pages)
  const handleCopySelection = useCallback(() => {
    if (!activePage || isSelectionEmpty(selection)) return;
    const payload = extractClipboardPayload(
      activePage.strokes,
      activePage.shapes ?? [],
      selection,
    );
    if (payload.strokes.length === 0 && payload.shapes.length === 0) return;
    setClipboard(payload);
    pushToast('Selection copied.');
  }, [activePage, selection, pushToast]);

  const handleDeleteSelection = useCallback(() => {
    if (!activePage) return;
    if (selectedObjectId) {
      handleDeleteObject(selectedObjectId);
      return;
    }
    if (isSelectionEmpty(selection)) return;
    const previous: PageContentSnapshot = {
      strokes: activePage.strokes,
      shapes: activePage.shapes ?? [],
      objects: activePage.objects ?? [],
    };
    const nextItems = deleteSelectionItems(previous.strokes, previous.shapes, selection);
    setSelection({ strokeIds: [], shapeIds: [] });
    handleCommitContent({ ...nextItems, objects: previous.objects }, previous);
  }, [activePage, selectedObjectId, selection, handleDeleteObject, handleCommitContent]);

  const handleCutSelection = useCallback(() => {
    if (!activePage || isSelectionEmpty(selection)) return;
    const payload = extractClipboardPayload(
      activePage.strokes,
      activePage.shapes ?? [],
      selection,
    );
    if (payload.strokes.length === 0 && payload.shapes.length === 0) return;
    setClipboard(payload);
    const previous: PageContentSnapshot = {
      strokes: activePage.strokes,
      shapes: activePage.shapes ?? [],
      objects: activePage.objects ?? [],
    };
    const nextItems = deleteSelectionItems(previous.strokes, previous.shapes, selection);
    setSelection({ strokeIds: [], shapeIds: [] });
    handleCommitContent({ ...nextItems, objects: previous.objects }, previous);
    pushToast('Selection cut. Switch to any page and paste.');
  }, [activePage, selection, handleCommitContent, pushToast]);

  const handlePaste = useCallback(() => {
    if (!activePage || !clipboard) return;
    const previous: PageContentSnapshot = {
      strokes: activePage.strokes,
      shapes: activePage.shapes ?? [],
      objects: activePage.objects ?? [],
    };
    const pasted = instantiateClipboard(clipboard, 20, 20);
    const next: PageContentSnapshot = {
      strokes: [...previous.strokes, ...pasted.strokes],
      shapes: [...previous.shapes, ...pasted.shapes],
      objects: previous.objects,
    };
    handleCommitContent(next, previous);
    setSelection(pasted.selection);
    setTool('select-rect');
  }, [activePage, clipboard, handleCommitContent]);

  const handleDuplicateSelection = useCallback(() => {
    if (!activePage || isSelectionEmpty(selection)) return;
    const payload = extractClipboardPayload(
      activePage.strokes,
      activePage.shapes ?? [],
      selection,
    );
    if (payload.strokes.length === 0 && payload.shapes.length === 0) return;
    const previous: PageContentSnapshot = {
      strokes: activePage.strokes,
      shapes: activePage.shapes ?? [],
      objects: activePage.objects ?? [],
    };
    const dup = instantiateClipboard(payload, 24, 24);
    const next: PageContentSnapshot = {
      strokes: [...previous.strokes, ...dup.strokes],
      shapes: [...previous.shapes, ...dup.shapes],
      objects: previous.objects,
    };
    handleCommitContent(next, previous);
    setSelection(dup.selection);
  }, [activePage, selection, handleCommitContent]);

  const handleRecolourSelection = useCallback(
    (hex: string) => {
      if (!activePage || isSelectionEmpty(selection)) return;
      const previous: PageContentSnapshot = {
        strokes: activePage.strokes,
        shapes: activePage.shapes ?? [],
        objects: activePage.objects ?? [],
      };
      const nextItems = recolourSelection(previous.strokes, previous.shapes, selection, hex);
      handleCommitContent({ ...nextItems, objects: previous.objects }, previous);
    },
    [activePage, selection, handleCommitContent],
  );

  const handleAddPage = useCallback(() => {
    const { pages: nextPages, newPage } = addPageAfter(
      pagesRef.current,
      activePage?.id ?? null,
      defaultTemplate,
    );
    onPagesChange(nextPages, newPage.id);
  }, [activePage?.id, defaultTemplate, onPagesChange]);

  const handleNavigatePage = useCallback(
    (delta: -1 | 1) => {
      if (activePages.length <= 1 || activeIndex === -1) return;
      const nextIdx = Math.max(0, Math.min(activePages.length - 1, activeIndex + delta));
      if (nextIdx !== activeIndex) {
        onPagesChange(pagesRef.current, activePages[nextIdx].id);
      }
    },
    [activePages, activeIndex, onPagesChange],
  );

  const handleClearPage = useCallback(
    (targetPage: ProjectCanvasPage) => {
      requestConfirmation({
        title: `Clear "${targetPage.title}"?`,
        message:
          'This removes all ink and shapes on this page only. Its name and settings stay intact, and you can undo with Ctrl+Z.',
        confirmLabel: 'Clear content',
        destructive: true,
        requireMatchText: targetPage.title,
        requireMatchLabel: `Type "${targetPage.title}" to confirm`,
        onConfirm: () => {
          const { pages: nextPages, previousContent } = clearPageContent(
            pagesRef.current,
            targetPage.id,
          );
          if (
            previousContent.strokes.length > 0 ||
            previousContent.shapes.length > 0 ||
            previousContent.objects.length > 0
          ) {
            setUndoMap((prev) => ({
              ...prev,
              [targetPage.id]: pushUndoEntry(prev[targetPage.id], previousContent),
            }));
          }
          setSelection({ strokeIds: [], shapeIds: [] });
          setSelectedObjectId(null);
          setEditingTextId(null);
          onPagesChange(nextPages, activePage?.id ?? targetPage.id);
          pushToast(`Cleared "${targetPage.title}".`, () => {
            const restored = pagesRef.current.map((p) =>
              p.id === targetPage.id
                ? {
                    ...p,
                    strokes: previousContent.strokes,
                    shapes: previousContent.shapes,
                    objects: previousContent.objects,
                    updatedAt: new Date().toISOString(),
                  }
                : p,
            );
            onPagesChange(restored, targetPage.id);
          });
        },
      });
    },
    [activePage?.id, onPagesChange, pushToast, requestConfirmation],
  );

  const handleDeletePage = useCallback(
    (targetPage: ProjectCanvasPage) => {
      if (activePages.length <= 1) {
        handleClearPage(targetPage);
        return;
      }
      requestConfirmation({
        title: `Delete "${targetPage.title}"?`,
        message:
          'The page will move to Recently deleted pages so you can restore it later.',
        confirmLabel: 'Delete page',
        destructive: true,
        onConfirm: () => {
          const result = softDeletePage(pagesRef.current, targetPage.id);
          if (result.blockedLastPage || !result.deletedPage) return;
          const targetId = result.deletedPage.id;
          onPagesChange(result.pages, result.nextActiveId);
          pushToast(
            'Page deleted.',
            () => {
              const restored = restoreDeletedPage(pagesRef.current, targetId);
              if (restored.restoredPage) {
                onPagesChange(restored.pages, restored.restoredPage.id);
              }
            },
            10_000,
          );
        },
      });
    },
    [activePages.length, handleClearPage, onPagesChange, pushToast, requestConfirmation],
  );

  const handleDuplicatePage = useCallback(
    (targetId: string) => {
      const { pages: nextPages, duplicated } = duplicatePage(pagesRef.current, targetId);
      if (duplicated) {
        onPagesChange(nextPages, duplicated.id);
      }
    },
    [onPagesChange],
  );

  const handleMovePage = useCallback(
    (targetId: string, dir: 'left' | 'right') => {
      const nextPages = movePage(pagesRef.current, targetId, dir);
      onPagesChange(nextPages, activePage?.id ?? targetId);
    },
    [activePage?.id, onPagesChange],
  );

  // Handle clipboard image paste when not focused inside a text input/editor.
  useEffect(() => {
    const handlePasteEvent = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'MATH-FIELD' ||
          target.isContentEditable)
      ) {
        return;
      }
      const items = Array.from(event.clipboardData?.items ?? []);
      const imgItem = items.find((item) => item.type.startsWith('image/'));
      if (!imgItem) return;
      const file = imgItem.getAsFile();
      if (!file) return;
      event.preventDefault();
      void handleInsertImageFile(file);
    };
    window.addEventListener('paste', handlePasteEvent);
    return () => window.removeEventListener('paste', handlePasteEvent);
  }, [handleInsertImageFile]);

  // Handle Delete/Backspace/Escape when a page object is selected (outside text fields).
  useEffect(() => {
    if (!selectedObjectId || editingTextId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'MATH-FIELD' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        handleDeleteObject(selectedObjectId);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        setSelectedObjectId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedObjectId, editingTextId, handleDeleteObject]);

  // Register Edit & Insert menu actions with ProjectContext while CanvasPages is mounted.
  useEffect(() => {
    setCanvasController({
      canUndo,
      canRedo,
      hasSelection,
      canPaste,
      activePageTitle: activePage?.title ?? 'Page',
      undo: handleUndo,
      redo: handleRedo,
      cut: handleCutSelection,
      copy: handleCopySelection,
      paste: handlePaste,
      duplicateSelection: handleDuplicateSelection,
      deleteSelection: handleDeleteSelection,
      addPage: handleAddPage,
      clearPage: () => {
        if (activePage) handleClearPage(activePage);
      },
      insertText: handleInsertText,
      insertEquation: () => setEquationModal({ open: true }),
      insertImage: () => imageInputRef.current?.click(),
      insertTable: () => setTableModal({ open: true }),
      insertLink: () => setLinkModal({ open: true }),
      openShapesPicker: () => {
        setToolbarCollapsed(false);
        setOpenPopover('shapes');
      },
      toggleTemplatesPanel: () => setTemplatesPanelOpen(!templatesPanelOpen),
    });
    return () => setCanvasController(null);
  }, [
    canUndo,
    canRedo,
    hasSelection,
    canPaste,
    activePage,
    handleUndo,
    handleRedo,
    handleCutSelection,
    handleCopySelection,
    handlePaste,
    handleDuplicateSelection,
    handleDeleteSelection,
    handleAddPage,
    handleClearPage,
    handleInsertText,
    setToolbarCollapsed,
    templatesPanelOpen,
    setTemplatesPanelOpen,
    setCanvasController,
  ]);

  const openTabMenuAt = (pageId: string, x: number, y: number) => {
    const clampedX = Math.max(8, Math.min(window.innerWidth - 216, x));
    const clampedY = Math.max(8, Math.min(window.innerHeight - 280, y));
    setMenuPageId(pageId);
    setMenuPosition({ x: clampedX, y: clampedY });
  };

  if (!activePage) {
    return null;
  }

  const menuPage = activePages.find((p) => p.id === menuPageId) ?? null;
  const menuPageIdx = menuPage ? activePages.findIndex((p) => p.id === menuPage.id) : -1;

  const currentToolSummary =
    tool === 'pen'
      ? activePenMeta.shortLabel
      : tool === 'eraser'
        ? settings.eraserMode === 'partial'
          ? 'Partial eraser'
          : 'Object eraser'
        : tool === 'select-rect'
          ? 'Rect select'
          : tool === 'select-lasso'
            ? 'Lasso select'
            : tool === 'shape'
              ? activeShapeMeta.label
              : 'Pan';

  const basicShapes = SHAPE_META_LIST.filter((s) => s.group === 'basic');
  const mathsShapes = SHAPE_META_LIST.filter((s) => s.group === 'maths');

  return (
    <div className="flex flex-1 flex-col min-h-0 min-w-0 overflow-hidden">
      {/* Grouped & collapsible drawing toolbar */}
      <div
        role="toolbar"
        aria-label="Ink, selection, shapes, and canvas tools"
        className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 border-b shrink-0"
        style={{
          backgroundColor: 'var(--color-toolbar)',
          borderColor: 'var(--color-border)',
        }}
      >
        {settings.toolbarCollapsed ? (
          <div className="flex w-full items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => setToolbarCollapsed(false)}
                aria-label="Expand drawing toolbar"
                title="Expand toolbar"
                className="inline-flex items-center gap-1 px-2 min-h-[36px] text-xs font-semibold border control-surface cursor-pointer shrink-0"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-text)',
                }}
              >
                <ChevronDown size={15} aria-hidden="true" />
                <span>Tools</span>
              </button>
              <span
                className="inline-flex items-center gap-1.5 text-xs font-semibold truncate px-1.5"
                style={{ color: 'var(--color-muted-text)' }}
              >
                {tool === 'pen' ? (
                  <span
                    className="w-3 h-3 rounded-full shrink-0 border"
                    style={{
                      backgroundColor: activePenPreset.colour,
                      borderColor: 'var(--color-strong-border)',
                    }}
                  />
                ) : null}
                <span className="truncate">{currentToolSummary}</span>
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                aria-label="Undo"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] border control-surface cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <Undo2 size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo}
                aria-label="Redo"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] border control-surface cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <Redo2 size={15} aria-hidden="true" />
              </button>
              <span
                className="text-xs font-semibold tabular-nums px-1"
                style={{ color: 'var(--color-muted-text)' }}
              >
                {Math.round(zoomDisplay * 100)}%
              </span>
            </div>
          </div>
        ) : (
          <>
            {/* Group 1: Draw (7 distinct pens + Pen settings popover) */}
            <div
              className="flex flex-wrap items-center gap-0.5 border p-0.5"
              role="group"
              aria-label="Pens"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-background)',
                borderRadius: 'var(--radius-control)',
              }}
            >
              {PEN_META_LIST.map((pen) => {
                const active = tool === 'pen' && settings.activePenId === pen.id;
                return (
                  <button
                    key={pen.id}
                    type="button"
                    aria-label={pen.label}
                    aria-pressed={active}
                    title={`${pen.label} — ${pen.description}`}
                    onClick={() => {
                      setActivePenId(pen.id);
                      setTool('pen');
                    }}
                    className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] control-surface app-transition cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--color-primary)' : 'transparent',
                      color: active ? 'var(--color-primary-text)' : 'var(--color-text)',
                    }}
                  >
                    <PenIcon penId={pen.id} size={16} />
                  </button>
                );
              })}

              <button
                ref={penSettingsBtnRef}
                type="button"
                aria-label="Pen settings"
                aria-expanded={openPopover === 'pen'}
                title={`Customise ${activePenMeta.label}`}
                onClick={() => setOpenPopover((p) => (p === 'pen' ? null : 'pen'))}
                className="inline-flex items-center gap-1 px-2 min-h-[36px] text-xs font-semibold control-surface cursor-pointer"
                style={{
                  backgroundColor:
                    openPopover === 'pen' ? 'var(--color-hover-surface)' : 'transparent',
                  color: 'var(--color-text)',
                }}
              >
                <span
                  className="w-4 h-4 border shrink-0"
                  style={{
                    backgroundColor: activePenPreset.colour,
                    opacity: activePenPreset.opacity,
                    borderColor: 'var(--color-strong-border)',
                    borderRadius: '3px',
                  }}
                />
                <SlidersHorizontal size={13} aria-hidden="true" />
              </button>
            </div>

            {/* Group 2: Erase */}
            <div
              className="flex items-center gap-0.5 border p-0.5"
              role="group"
              aria-label="Eraser"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-background)',
                borderRadius: 'var(--radius-control)',
              }}
            >
              <button
                type="button"
                aria-label={
                  settings.eraserMode === 'partial' ? 'Partial eraser' : 'Whole object eraser'
                }
                aria-pressed={tool === 'eraser'}
                title={`Eraser (${settings.eraserMode === 'partial' ? 'Partial split' : 'Whole object'}, ${settings.eraserSize}px)`}
                onClick={() => setTool('eraser')}
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] control-surface cursor-pointer"
                style={{
                  backgroundColor: tool === 'eraser' ? 'var(--color-primary)' : 'transparent',
                  color: tool === 'eraser' ? 'var(--color-primary-text)' : 'var(--color-text)',
                }}
              >
                <Eraser size={16} aria-hidden="true" />
              </button>
              <button
                ref={eraserSettingsBtnRef}
                type="button"
                aria-label="Eraser options"
                aria-expanded={openPopover === 'eraser'}
                title="Eraser mode and size"
                onClick={() => setOpenPopover((p) => (p === 'eraser' ? null : 'eraser'))}
                className="inline-flex items-center justify-center min-h-[36px] min-w-[30px] control-surface cursor-pointer"
                style={{
                  backgroundColor:
                    openPopover === 'eraser' ? 'var(--color-hover-surface)' : 'transparent',
                  color: 'var(--color-text)',
                }}
              >
                <ChevronDown size={14} aria-hidden="true" />
              </button>
            </div>

            {/* Group 3: Selection */}
            <div
              className="flex items-center gap-0.5 border p-0.5"
              role="group"
              aria-label="Selection"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-background)',
                borderRadius: 'var(--radius-control)',
              }}
            >
              <button
                type="button"
                aria-label="Rectangle selection"
                aria-pressed={tool === 'select-rect'}
                title="Rectangle selection"
                onClick={() => setTool('select-rect')}
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] control-surface cursor-pointer"
                style={{
                  backgroundColor: tool === 'select-rect' ? 'var(--color-primary)' : 'transparent',
                  color: tool === 'select-rect' ? 'var(--color-primary-text)' : 'var(--color-text)',
                }}
              >
                <BoxSelect size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Lasso selection"
                aria-pressed={tool === 'select-lasso'}
                title="Lasso selection"
                onClick={() => setTool('select-lasso')}
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] control-surface cursor-pointer"
                style={{
                  backgroundColor: tool === 'select-lasso' ? 'var(--color-primary)' : 'transparent',
                  color:
                    tool === 'select-lasso' ? 'var(--color-primary-text)' : 'var(--color-text)',
                }}
              >
                <Lasso size={16} aria-hidden="true" />
              </button>
            </div>

            {/* Group 4: Shapes & maths diagrams */}
            <div
              className="flex items-center gap-0.5 border p-0.5"
              role="group"
              aria-label="Shapes and diagrams"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-background)',
                borderRadius: 'var(--radius-control)',
              }}
            >
              <button
                type="button"
                aria-label={`Shape tool: ${activeShapeMeta.label}`}
                aria-pressed={tool === 'shape'}
                title={`Draw ${activeShapeMeta.label}`}
                onClick={() => setTool('shape')}
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] control-surface cursor-pointer"
                style={{
                  backgroundColor: tool === 'shape' ? 'var(--color-primary)' : 'transparent',
                  color: tool === 'shape' ? 'var(--color-primary-text)' : 'var(--color-text)',
                }}
              >
                <ShapeIcon kind={settings.selectedShapeKind} size={16} />
              </button>
              <button
                ref={shapesBtnRef}
                type="button"
                aria-label="Choose shape or maths diagram"
                aria-expanded={openPopover === 'shapes'}
                title="Choose shape or maths diagram"
                onClick={() => setOpenPopover((p) => (p === 'shapes' ? null : 'shapes'))}
                className="inline-flex items-center justify-center min-h-[36px] min-w-[30px] control-surface cursor-pointer"
                style={{
                  backgroundColor:
                    openPopover === 'shapes' ? 'var(--color-hover-surface)' : 'transparent',
                  color: 'var(--color-text)',
                }}
              >
                <ChevronDown size={14} aria-hidden="true" />
              </button>
            </div>

            {/* Group 4b: Insert objects (Text, Equation, Image, Table, Link) */}
            <div className="flex items-center gap-1" role="group" aria-label="Insert objects">
              <button
                ref={insertBtnRef}
                type="button"
                aria-label="Insert text, equation, image, table, or link"
                aria-expanded={openPopover === 'insert'}
                title="Insert"
                onClick={() => setOpenPopover((p) => (p === 'insert' ? null : 'insert'))}
                className="inline-flex items-center gap-1 px-2 min-h-[36px] text-xs font-semibold border control-surface cursor-pointer"
                style={{
                  backgroundColor:
                    openPopover === 'insert' ? 'var(--color-hover-surface)' : 'var(--color-surface)',
                  borderColor:
                    openPopover === 'insert' ? 'var(--color-primary)' : 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <Plus size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Insert</span>
              </button>
            </div>

            {/* Group 5: History */}
            <div className="flex items-center gap-1" role="group" aria-label="History">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                aria-label="Undo"
                title="Undo (Ctrl+Z)"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] border control-surface cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <Undo2 size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo}
                aria-label="Redo"
                title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] border control-surface cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <Redo2 size={15} aria-hidden="true" />
              </button>
            </div>

            {/* Group 6: Pan, Zoom, Fit, Thumbnails, Collapse */}
            <div className="flex flex-wrap items-center gap-1 ml-auto" role="group" aria-label="View controls">
              <button
                type="button"
                aria-label="Pan canvas"
                aria-pressed={tool === 'pan'}
                title="Pan"
                onClick={() => setTool('pan')}
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] border control-surface cursor-pointer"
                style={{
                  backgroundColor: tool === 'pan' ? 'var(--color-primary)' : 'var(--color-surface)',
                  color: tool === 'pan' ? 'var(--color-primary-text)' : 'var(--color-text)',
                  borderColor: tool === 'pan' ? 'var(--color-primary)' : 'var(--color-border)',
                }}
              >
                <Hand size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => canvasHandleRef.current?.zoomBy(1 / 1.2)}
                aria-label="Zoom out"
                title="Zoom out"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[34px] border control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <ZoomOut size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => canvasHandleRef.current?.resetZoom()}
                aria-label={`Reset zoom (currently ${Math.round(zoomDisplay * 100)}%)`}
                title="Reset zoom to 100%"
                className="px-2 min-h-[36px] text-xs font-semibold tabular-nums border control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                {Math.round(zoomDisplay * 100)}%
              </button>
              <button
                type="button"
                onClick={() => canvasHandleRef.current?.zoomBy(1.2)}
                aria-label="Zoom in"
                title="Zoom in"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[34px] border control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <ZoomIn size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => canvasHandleRef.current?.fitPage()}
                aria-label="Fit page"
                title="Fit page"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[34px] border control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <Maximize2 size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => canvasHandleRef.current?.fitWidth()}
                aria-label="Fit width"
                title="Fit width"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[34px] border control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <MoveHorizontal size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-pressed={templatesPanelOpen}
                aria-label={templatesPanelOpen ? 'Hide templates panel' : 'Show templates panel'}
                title="Page templates and size"
                onClick={() => setTemplatesPanelOpen(!templatesPanelOpen)}
                className="inline-flex items-center justify-center min-h-[36px] min-w-[34px] border control-surface cursor-pointer"
                style={{
                  backgroundColor: templatesPanelOpen
                    ? 'var(--color-hover-surface)'
                    : 'var(--color-surface)',
                  borderColor: templatesPanelOpen ? 'var(--color-primary)' : 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <LayoutTemplate size={15} aria-hidden="true" />
              </button>
              <button
                ref={quickMenuBtnRef}
                type="button"
                aria-label="Open canvas quick menu"
                title="Quick menu (right-click or long-press canvas)"
                onClick={() => {
                  const rect = quickMenuBtnRef.current?.getBoundingClientRect();
                  setQuickMenu({
                    open: true,
                    x: rect ? rect.left - 180 : 120,
                    y: rect ? rect.bottom + 4 : 120,
                  });
                }}
                className="inline-flex items-center justify-center min-h-[36px] min-w-[34px] border control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <MoreHorizontal size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-pressed={showThumbnails}
                aria-label={showThumbnails ? 'Hide page thumbnails' : 'Show page thumbnails'}
                title="Toggle page thumbnails"
                onClick={() => setShowThumbnails((v) => !v)}
                className="inline-flex items-center justify-center min-h-[36px] min-w-[34px] border control-surface cursor-pointer"
                style={{
                  backgroundColor: showThumbnails
                    ? 'var(--color-hover-surface)'
                    : 'var(--color-surface)',
                  borderColor: showThumbnails ? 'var(--color-primary)' : 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <PanelLeft size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenPopover(null);
                  setToolbarCollapsed(true);
                }}
                aria-label="Collapse drawing toolbar"
                title="Collapse toolbar"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[34px] border control-surface cursor-pointer"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-muted-text)',
                }}
              >
                <ChevronUp size={15} aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Contextual Selection Action Strip (only when items are selected or clipboard has items on select tools) */}
      {hasSelection || (canPaste && (tool === 'select-rect' || tool === 'select-lasso')) ? (
        <div
          role="region"
          aria-label="Selection actions"
          className="flex flex-wrap items-center gap-1.5 px-2 py-1 border-b shrink-0 text-xs"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
            color: 'var(--color-text)',
          }}
        >
          {hasSelection ? (
            <>
              <span className="font-bold tabular-nums pr-1" style={{ color: 'var(--color-muted-text)' }}>
                {selection.strokeIds.length + selection.shapeIds.length} selected
              </span>
              <div className="flex items-center gap-1" aria-label="Recolour selection">
                {swatchList.slice(0, 5).map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Recolour selection ${hex}`}
                    onClick={() => handleRecolourSelection(hex)}
                    className="w-6 h-6 border cursor-pointer shrink-0"
                    style={{
                      backgroundColor: hex,
                      borderColor: 'var(--color-strong-border)',
                      borderRadius: '3px',
                    }}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom selection colour"
                  value={activePenPreset.colour}
                  onChange={(e) => handleRecolourSelection(e.target.value)}
                  className="w-6 h-6 cursor-pointer shrink-0"
                />
              </div>

              <button
                type="button"
                onClick={handleDuplicateSelection}
                className="inline-flex items-center gap-1 px-2 min-h-[30px] border control-surface cursor-pointer font-semibold"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <Copy size={13} aria-hidden="true" />
                <span>Duplicate</span>
              </button>
              <button
                type="button"
                onClick={handleCutSelection}
                className="inline-flex items-center gap-1 px-2 min-h-[30px] border control-surface cursor-pointer font-semibold"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <Scissors size={13} aria-hidden="true" />
                <span>Cut</span>
              </button>
              <button
                type="button"
                onClick={handleCopySelection}
                className="inline-flex items-center gap-1 px-2 min-h-[30px] border control-surface cursor-pointer font-semibold"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <Copy size={13} aria-hidden="true" />
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={handleDeleteSelection}
                className="inline-flex items-center gap-1 px-2 min-h-[30px] border control-surface cursor-pointer font-semibold"
                style={{ borderColor: 'var(--color-accent)', color: 'var(--color-accent)' }}
              >
                <Trash2 size={13} aria-hidden="true" />
                <span>Delete</span>
              </button>
              <button
                type="button"
                onClick={() => setSelection({ strokeIds: [], shapeIds: [] })}
                aria-label="Deselect"
                className="inline-flex items-center justify-center min-h-[30px] min-w-[30px] control-surface cursor-pointer ml-auto"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </>
          ) : null}

          {canPaste ? (
            <button
              type="button"
              onClick={handlePaste}
              className="inline-flex items-center gap-1 px-2.5 min-h-[30px] border control-surface cursor-pointer font-semibold"
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-primary-text)',
                borderColor: 'var(--color-primary)',
              }}
            >
              <Clipboard size={13} aria-hidden="true" />
              <span>Paste</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Pen Settings Popover (viewport-clamped, zero overlap) */}
      <ToolbarPopover
        open={openPopover === 'pen'}
        anchorRef={penSettingsBtnRef}
        onClose={() => setOpenPopover(null)}
        ariaLabel={`${activePenMeta.label} settings`}
        width={290}
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-bold">{activePenMeta.label}</p>
              <p className="mt-0.5 leading-snug" style={{ color: 'var(--color-muted-text)' }}>
                {activePenMeta.description}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close pen settings"
              onClick={() => setOpenPopover(null)}
              className="inline-flex items-center justify-center w-7 h-7 cursor-pointer shrink-0"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          <div>
            <p className="font-bold mb-1.5">Colour</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {swatchList.map((hex) => {
                const selected = activePenPreset.colour.toUpperCase() === hex.toUpperCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Set colour ${hex}`}
                    aria-pressed={selected}
                    onClick={() => {
                      updatePenPreset(settings.activePenId, { colour: hex });
                      setTool('pen');
                    }}
                    className="w-7 h-7 border cursor-pointer"
                    style={{
                      backgroundColor: hex,
                      borderColor: selected ? 'var(--color-primary)' : 'var(--color-strong-border)',
                      boxShadow: selected ? '0 0 0 2px var(--color-primary)' : 'none',
                      borderRadius: '3px',
                    }}
                  />
                );
              })}
              <input
                type="color"
                aria-label="Custom pen colour"
                value={activePenPreset.colour}
                onChange={(e) => {
                  updatePenPreset(settings.activePenId, { colour: e.target.value });
                  setTool('pen');
                }}
                className="w-7 h-7 cursor-pointer"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <label htmlFor="pen-width-range" className="font-bold">
                Thickness
              </label>
              <span className="tabular-nums font-semibold">{activePenPreset.width}px</span>
            </div>
            <input
              id="pen-width-range"
              type="range"
              min={1}
              max={36}
              step={0.5}
              value={activePenPreset.width}
              onChange={(e) =>
                updatePenPreset(settings.activePenId, { width: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <label htmlFor="pen-opacity-range" className="font-bold">
                Opacity
              </label>
              <span className="tabular-nums font-semibold">
                {Math.round(activePenPreset.opacity * 100)}%
              </span>
            </div>
            <input
              id="pen-opacity-range"
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={activePenPreset.opacity}
              onChange={(e) =>
                updatePenPreset(settings.activePenId, { opacity: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">Pressure sensitivity</span>
            <button
              type="button"
              role="switch"
              aria-checked={activePenPreset.pressureEnabled}
              onClick={() =>
                updatePenPreset(settings.activePenId, {
                  pressureEnabled: !activePenPreset.pressureEnabled,
                })
              }
              className="px-3 min-h-[32px] font-semibold border control-surface cursor-pointer"
              style={{
                backgroundColor: activePenPreset.pressureEnabled
                  ? 'var(--color-primary)'
                  : 'var(--color-surface)',
                color: activePenPreset.pressureEnabled
                  ? 'var(--color-primary-text)'
                  : 'var(--color-text)',
                borderColor: activePenPreset.pressureEnabled
                  ? 'var(--color-primary)'
                  : 'var(--color-strong-border)',
              }}
            >
              {activePenPreset.pressureEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div>
            <p className="font-bold mb-1.5">Line style</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(['solid', 'dashed'] as const).map((style) => {
                const selected = activePenPreset.lineStyle === style;
                return (
                  <button
                    key={style}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updatePenPreset(settings.activePenId, { lineStyle: style })}
                    className="min-h-[34px] font-semibold border control-surface cursor-pointer capitalize"
                    style={{
                      backgroundColor: selected ? 'var(--color-primary)' : 'var(--color-surface)',
                      color: selected ? 'var(--color-primary-text)' : 'var(--color-text)',
                      borderColor: selected ? 'var(--color-primary)' : 'var(--color-border)',
                    }}
                  >
                    {style}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
            <p className="font-bold mb-1.5">Pen-tip marker</p>
            <div className="grid grid-cols-3 gap-1">
              {CURSOR_MARKER_OPTIONS.map((opt) => {
                const selected = settings.cursorMarker === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCursorMarker(opt.id)}
                    className="min-h-[34px] px-1 font-semibold border control-surface cursor-pointer"
                    style={{
                      backgroundColor: selected ? 'var(--color-primary)' : 'var(--color-surface)',
                      color: selected ? 'var(--color-primary-text)' : 'var(--color-text)',
                      borderColor: selected ? 'var(--color-primary)' : 'var(--color-border)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ToolbarPopover>

      {/* Eraser Options Popover */}
      <ToolbarPopover
        open={openPopover === 'eraser'}
        anchorRef={eraserSettingsBtnRef}
        onClose={() => setOpenPopover(null)}
        ariaLabel="Eraser options"
        width={256}
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold">Eraser</p>
            <button
              type="button"
              aria-label="Close eraser options"
              onClick={() => setOpenPopover(null)}
              className="inline-flex items-center justify-center w-7 h-7 cursor-pointer"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            {ERASER_MODE_OPTIONS.map((opt) => {
              const selected = settings.eraserMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setEraserMode(opt.id);
                    setTool('eraser');
                  }}
                  className="w-full text-left px-3 min-h-[36px] font-semibold border control-surface cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--color-primary)' : 'var(--color-surface)',
                    color: selected ? 'var(--color-primary-text)' : 'var(--color-text)',
                    borderColor: selected ? 'var(--color-primary)' : 'var(--color-border)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div>
            <p className="font-bold mb-1.5">Size</p>
            <div className="grid grid-cols-4 gap-1.5">
              {ERASER_SIZES.map((sz) => {
                const selected = settings.eraserSize === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setEraserSize(sz);
                      setTool('eraser');
                    }}
                    className="flex flex-col items-center justify-center gap-1 min-h-[46px] border control-surface cursor-pointer tabular-nums font-semibold"
                    style={{
                      backgroundColor: selected
                        ? 'var(--color-hover-surface)'
                        : 'var(--color-surface)',
                      borderColor: selected ? 'var(--color-primary)' : 'var(--color-border)',
                    }}
                  >
                    <span
                      className="block rounded-full border"
                      style={{
                        width: `${Math.min(20, Math.max(6, sz * 0.45))}px`,
                        height: `${Math.min(20, Math.max(6, sz * 0.45))}px`,
                        borderColor: 'var(--color-text)',
                      }}
                    />
                    <span>{sz}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ToolbarPopover>

      {/* Shapes & Maths Diagrams Popover */}
      <ToolbarPopover
        open={openPopover === 'shapes'}
        anchorRef={shapesBtnRef}
        onClose={() => setOpenPopover(null)}
        ariaLabel="Shapes and maths diagrams"
        width={310}
      >
        <div className="flex flex-col gap-3 text-xs">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold">Shapes & diagrams</p>
            <button
              type="button"
              aria-label="Close shapes menu"
              onClick={() => setOpenPopover(null)}
              className="inline-flex items-center justify-center w-7 h-7 cursor-pointer"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          <div>
            <p className="font-bold mb-1.5" style={{ color: 'var(--color-muted-text)' }}>
              Basic geometry
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {basicShapes.map((sh) => {
                const selected = settings.selectedShapeKind === sh.kind;
                return (
                  <button
                    key={sh.kind}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setSelectedShapeKind(sh.kind);
                      setTool('shape');
                      setOpenPopover(null);
                    }}
                    className="flex flex-col items-center justify-center gap-1 p-2 min-h-[54px] border control-surface cursor-pointer text-center"
                    style={{
                      backgroundColor: selected ? 'var(--color-primary)' : 'var(--color-surface)',
                      color: selected ? 'var(--color-primary-text)' : 'var(--color-text)',
                      borderColor: selected ? 'var(--color-primary)' : 'var(--color-border)',
                    }}
                  >
                    <ShapeIcon kind={sh.kind} size={17} />
                    <span className="leading-tight font-semibold text-[11px]">{sh.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {settings.selectedShapeKind === 'polygon' ? (
            <div className="pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
              <div className="flex justify-between mb-1">
                <label htmlFor="polygon-sides-range" className="font-bold">
                  Polygon sides
                </label>
                <span className="tabular-nums font-semibold">{settings.polygonSides}</span>
              </div>
              <input
                id="polygon-sides-range"
                type="range"
                min={3}
                max={10}
                step={1}
                value={settings.polygonSides}
                onChange={(e) => setPolygonSides(Number(e.target.value))}
                className="w-full"
              />
            </div>
          ) : null}

          <div className="pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
            <p className="font-bold mb-1.5" style={{ color: 'var(--color-muted-text)' }}>
              Maths diagrams
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {mathsShapes.map((sh) => {
                const selected = settings.selectedShapeKind === sh.kind;
                return (
                  <button
                    key={sh.kind}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setSelectedShapeKind(sh.kind);
                      setTool('shape');
                      setOpenPopover(null);
                    }}
                    className="flex flex-col items-center justify-center gap-1 p-2 min-h-[54px] border control-surface cursor-pointer text-center"
                    style={{
                      backgroundColor: selected ? 'var(--color-primary)' : 'var(--color-surface)',
                      color: selected ? 'var(--color-primary-text)' : 'var(--color-text)',
                      borderColor: selected ? 'var(--color-primary)' : 'var(--color-border)',
                    }}
                  >
                    <ShapeIcon kind={sh.kind} size={17} />
                    <span className="leading-tight font-semibold text-[11px]">{sh.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ToolbarPopover>

      {/* Hidden image file picker */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleInsertImageFile(file);
          }
          e.target.value = '';
        }}
      />

      {/* Insert Popover */}
      <ToolbarPopover
        open={openPopover === 'insert'}
        anchorRef={insertBtnRef}
        onClose={() => setOpenPopover(null)}
        ariaLabel="Insert objects into page"
        width={220}
      >
        <div className="flex flex-col gap-0.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setOpenPopover(null);
              handleInsertText();
            }}
            className="flex items-center gap-2.5 px-2.5 min-h-[38px] text-left font-semibold control-surface cursor-pointer hover:bg-[var(--color-hover-surface)]"
          >
            <Type size={15} aria-hidden="true" />
            <span>Text box</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOpenPopover(null);
              setEquationModal({ open: true });
            }}
            className="flex items-center gap-2.5 px-2.5 min-h-[38px] text-left font-semibold control-surface cursor-pointer hover:bg-[var(--color-hover-surface)]"
          >
            <Sigma size={15} aria-hidden="true" />
            <span>Equation…</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOpenPopover(null);
              imageInputRef.current?.click();
            }}
            className="flex items-center gap-2.5 px-2.5 min-h-[38px] text-left font-semibold control-surface cursor-pointer hover:bg-[var(--color-hover-surface)]"
          >
            <ImagePlus size={15} aria-hidden="true" />
            <span>Image…</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOpenPopover(null);
              setTableModal({ open: true });
            }}
            className="flex items-center gap-2.5 px-2.5 min-h-[38px] text-left font-semibold control-surface cursor-pointer hover:bg-[var(--color-hover-surface)]"
          >
            <Table2 size={15} aria-hidden="true" />
            <span>Table…</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOpenPopover(null);
              setLinkModal({ open: true });
            }}
            className="flex items-center gap-2.5 px-2.5 min-h-[38px] text-left font-semibold control-surface cursor-pointer hover:bg-[var(--color-hover-surface)]"
          >
            <Link2 size={15} aria-hidden="true" />
            <span>Web link…</span>
          </button>
          <div className="my-1 border-t" style={{ borderColor: 'var(--color-border)' }} />
          <button
            type="button"
            onClick={() => {
              setOpenPopover(null);
              setTemplatesPanelOpen(true);
            }}
            className="flex items-center gap-2.5 px-2.5 min-h-[38px] text-left font-semibold control-surface cursor-pointer hover:bg-[var(--color-hover-surface)]"
          >
            <LayoutTemplate size={15} aria-hidden="true" />
            <span>Templates & page size</span>
          </button>
        </div>
      </ToolbarPopover>

      {/* Main canvas row + optional thumbnail strip + optional templates panel */}
      <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden">
        {showThumbnails ? (
          <aside
            aria-label="Page thumbnails"
            className="w-[128px] sm:w-[144px] shrink-0 border-r overflow-y-auto p-2 flex flex-col gap-2"
            style={{
              backgroundColor: 'var(--color-sidebar)',
              borderColor: 'var(--color-border)',
            }}
          >
            {activePages.map((pg, idx) => {
              const selected = pg.id === activePage.id;
              return (
                <button
                  key={pg.id}
                  type="button"
                  onClick={() => onPagesChange(pagesRef.current, pg.id)}
                  className="flex flex-col items-center gap-1 p-1.5 border control-surface cursor-pointer text-left"
                  style={{
                    backgroundColor: selected
                      ? 'var(--color-hover-surface)'
                      : 'var(--color-surface)',
                    borderColor: selected ? 'var(--color-primary)' : 'var(--color-border)',
                  }}
                >
                  <PageThumbnailCanvas page={pg} palette={palette} />
                  <span className="w-full text-[11px] font-semibold truncate text-center tabular-nums">
                    {idx + 1}. {pg.title}
                  </span>
                </button>
              );
            })}
          </aside>
        ) : null}

        <div
          className="relative flex flex-1 min-w-0 min-h-0 overflow-hidden"
          onDragOver={(e) => {
            if (Array.from(e.dataTransfer.types).includes('Files')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              if (!isDragOverImage) setIsDragOverImage(true);
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsDragOverImage(false);
            }
          }}
          onDrop={(e) => {
            setIsDragOverImage(false);
            const file = Array.from(e.dataTransfer.files).find((f) =>
              f.type.startsWith('image/'),
            );
            if (!file) return;
            e.preventDefault();
            void handleInsertImageFile(file);
          }}
        >
          <InkCanvas
            canvasRef={canvasHandleRef}
            page={activePage}
            tool={tool}
            activePenId={settings.activePenId}
            activePenPreset={activePenPreset}
            cursorMarker={settings.cursorMarker}
            eraserMode={settings.eraserMode}
            eraserSize={settings.eraserSize}
            selectedShapeKind={settings.selectedShapeKind}
            polygonSides={settings.polygonSides}
            selection={selection}
            lowLatency={settings.lowLatencyCanvas}
            palette={palette}
            onSelectionChange={(nextSel) => {
              if (!isSelectionEmpty(nextSel)) {
                setSelectedObjectId(null);
                setEditingTextId(null);
              }
              setSelection(nextSel);
            }}
            onCommitContent={handleCommitContent}
            onViewportChange={handleViewportChange}
            onLiveViewportChange={handleLiveViewportChange}
            onZoomDisplayChange={setZoomDisplay}
            onNavigatePage={handleNavigatePage}
            onEscapeTool={() => setTool('pen')}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onCut={handleCutSelection}
            onCopy={handleCopySelection}
            onPaste={handlePaste}
            onDeleteSelection={handleDeleteSelection}
            onOpenQuickMenu={(x, y) => setQuickMenu({ open: true, x, y })}
            onCanvasPointerDown={() => {
              setSelectedObjectId(null);
              setEditingTextId(null);
            }}
          />

          <PageObjectsLayer
            objects={activePage.objects ?? []}
            viewport={liveViewportState.viewport}
            containerWidth={liveViewportState.width}
            containerHeight={liveViewportState.height}
            selectedObjectId={selectedObjectId}
            editingTextId={editingTextId}
            palette={palette}
            isDarkTheme={isDarkTheme}
            onSelectObject={(id) => {
              setSelectedObjectId(id);
              if (id) setSelection({ strokeIds: [], shapeIds: [] });
            }}
            onStartEditText={setEditingTextId}
            onUpdateObject={handleUpdateObject}
            onOpenEditModal={(obj) => {
              if (obj.kind === 'equation') {
                setEquationModal({ open: true, editing: obj });
              } else if (obj.kind === 'table') {
                setTableModal({ open: true, editing: obj });
              } else if (obj.kind === 'link') {
                setLinkModal({ open: true, editing: obj });
              }
            }}
            onDeleteObject={handleDeleteObject}
          />

          {isDragOverImage ? (
            <div
              className="pointer-events-none absolute inset-3 flex items-center justify-center border-2 border-dashed panel-surface text-sm font-bold"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--color-surface) 82%, transparent)',
                borderColor: 'var(--color-primary)',
                color: 'var(--color-primary)',
              }}
            >
              Drop image to insert onto {activePage.title}
            </div>
          ) : null}
        </div>

        {templatesPanelOpen ? (
          <TemplatesPanel
            page={activePage}
            palette={palette}
            onClose={() => setTemplatesPanelOpen(false)}
            onApplyTemplate={handleApplyTemplate}
            onApplyPageSize={handleApplyPageSize}
          />
        ) : null}
      </div>

      {/* Day 5 Quick Menu (right-click, long-press, or toolbar button) */}
      <CanvasQuickMenu
        open={quickMenu.open}
        x={quickMenu.x}
        y={quickMenu.y}
        canUndo={canUndo}
        canRedo={canRedo}
        hasSelection={hasSelection}
        canPaste={canPaste}
        swatches={swatchList}
        activeColour={activePenPreset.colour}
        zoomPercent={Math.round(zoomDisplay * 100)}
        onClose={() => setQuickMenu((q) => ({ ...q, open: false }))}
        onSelectTool={() => setTool('select-rect')}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onCopy={handleCopySelection}
        onPaste={handlePaste}
        onDelete={handleDeleteSelection}
        onInsertText={handleInsertText}
        onInsertShape={() => {
          setTool('shape');
          setToolbarCollapsed(false);
          setOpenPopover('shapes');
        }}
        onPen={() => setTool('pen')}
        onColour={(hex) => {
          updatePenPreset(settings.activePenId, { colour: hex });
          setTool('pen');
        }}
        onEraser={() => setTool('eraser')}
        onZoomIn={() => canvasHandleRef.current?.zoomBy(1.2)}
        onZoomOut={() => canvasHandleRef.current?.zoomBy(1 / 1.2)}
        onResetZoom={() => canvasHandleRef.current?.resetZoom()}
        onFitPage={() => canvasHandleRef.current?.fitPage()}
        onAddPage={handleAddPage}
      />

      {/* Equation Editor Modal (MathLive offline) */}
      <EquationEditorModal
        open={equationModal.open}
        initialLatex={equationModal.editing?.latex}
        initialColour={equationModal.editing?.colour}
        initialFontSize={equationModal.editing?.fontSize}
        isDarkTheme={isDarkTheme}
        onClose={() => setEquationModal({ open: false })}
        onSave={({ latex, colour, fontSize }) => {
          if (equationModal.editing) {
            handleUpdateObject(
              equationModal.editing.id,
              { latex, colour, fontSize },
              true,
            );
          } else {
            const { x, y } = getInsertCentre();
            const obj: EquationObject = {
              id: generateId('equation'),
              kind: 'equation',
              latex,
              colour,
              fontSize,
              x: Math.round(x - 130),
              y: Math.round(y - 46),
              width: 260,
              height: 92,
              createdAt: new Date().toISOString(),
            };
            addPageObject(obj);
          }
          setEquationModal({ open: false });
        }}
      />

      {/* Table Editor Modal */}
      <TableEditorModal
        open={tableModal.open}
        initialRows={tableModal.editing?.rows}
        initialCols={tableModal.editing?.cols}
        initialCells={tableModal.editing?.cells}
        initialFontSize={tableModal.editing?.fontSize}
        initialColour={tableModal.editing?.colour}
        isDarkTheme={isDarkTheme}
        isEditing={Boolean(tableModal.editing)}
        onClose={() => setTableModal({ open: false })}
        onSave={({ rows, cols, cells, fontSize, colour }) => {
          if (tableModal.editing) {
            handleUpdateObject(
              tableModal.editing.id,
              { rows, cols, cells, fontSize, colour },
              true,
            );
          } else {
            const { x, y } = getInsertCentre();
            const w = Math.min(520, Math.max(240, cols * 100));
            const h = Math.min(400, Math.max(120, rows * 40));
            const obj: TableObject = {
              id: generateId('table'),
              kind: 'table',
              rows,
              cols,
              cells,
              fontSize,
              colour,
              x: Math.round(x - w / 2),
              y: Math.round(y - h / 2),
              width: w,
              height: h,
              createdAt: new Date().toISOString(),
            };
            addPageObject(obj);
          }
          setTableModal({ open: false });
        }}
      />

      {/* Web Link Editor Modal */}
      <LinkEditorModal
        open={linkModal.open}
        initialLabel={linkModal.editing?.label}
        initialUrl={linkModal.editing?.url}
        initialColour={linkModal.editing?.colour}
        isDarkTheme={isDarkTheme}
        isEditing={Boolean(linkModal.editing)}
        onClose={() => setLinkModal({ open: false })}
        onSave={({ label, url, colour }) => {
          if (linkModal.editing) {
            handleUpdateObject(
              linkModal.editing.id,
              { label, url, colour },
              true,
            );
          } else {
            const { x, y } = getInsertCentre();
            const obj: LinkObject = {
              id: generateId('link'),
              kind: 'link',
              label,
              url,
              colour,
              x: Math.round(x - 130),
              y: Math.round(y - 22),
              width: 260,
              height: 44,
              createdAt: new Date().toISOString(),
            };
            addPageObject(obj);
          }
          setLinkModal({ open: false });
        }}
      />

      {/* Page tab bar under the canvas */}
      <div
        role="tablist"
        aria-label="Canvas pages"
        className="flex items-center gap-1.5 px-2 py-1 border-t shrink-0 min-h-[46px]"
        style={{
          backgroundColor: 'var(--color-toolbar)',
          borderColor: 'var(--color-border)',
        }}
      >
        <div className="flex items-center gap-1 overflow-x-auto flex-1 min-w-0 py-0.5">
          {activePages.map((pg) => {
            const isSelected = pg.id === activePage.id;
            const isDragOver = dragOverPageId === pg.id && draggedPageId !== pg.id;
            return (
              <div
                key={pg.id}
                draggable
                onDragStart={(e) => {
                  setDraggedPageId(pg.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDragOverPageId(pg.id);
                }}
                onDragLeave={() => setDragOverPageId((prev) => (prev === pg.id ? null : prev))}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedPageId && draggedPageId !== pg.id) {
                    const reordered = reorderPages(pagesRef.current, draggedPageId, pg.id);
                    onPagesChange(reordered, activePage.id);
                  }
                  setDraggedPageId(null);
                  setDragOverPageId(null);
                }}
                onDragEnd={() => {
                  setDraggedPageId(null);
                  setDragOverPageId(null);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openTabMenuAt(pg.id, e.clientX, e.clientY);
                }}
                onPointerDown={(e) => {
                  if (e.pointerType !== 'touch') return;
                  if (longPressTimerRef.current !== null) {
                    window.clearTimeout(longPressTimerRef.current);
                  }
                  const cx = e.clientX;
                  const cy = e.clientY;
                  longPressTimerRef.current = window.setTimeout(() => {
                    openTabMenuAt(pg.id, cx, cy);
                  }, 550);
                }}
                onPointerUp={() => {
                  if (longPressTimerRef.current !== null) {
                    window.clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = null;
                  }
                }}
                onPointerCancel={() => {
                  if (longPressTimerRef.current !== null) {
                    window.clearTimeout(longPressTimerRef.current);
                    longPressTimerRef.current = null;
                  }
                }}
                className="flex items-center border control-surface shrink-0 app-transition"
                style={{
                  backgroundColor: isSelected ? 'var(--color-primary)' : 'var(--color-surface)',
                  color: isSelected ? 'var(--color-primary-text)' : 'var(--color-text)',
                  borderColor: isDragOver
                    ? 'var(--color-accent)'
                    : isSelected
                      ? 'var(--color-primary)'
                      : 'var(--color-border)',
                  boxShadow: isDragOver ? 'inset 3px 0 0 var(--color-accent)' : 'none',
                }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => onPagesChange(pagesRef.current, pg.id)}
                  className="px-3 min-h-[36px] text-xs font-semibold whitespace-nowrap max-w-[140px] truncate cursor-pointer"
                >
                  {pg.title}
                </button>
                <button
                  type="button"
                  aria-label={`Options for ${pg.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    openTabMenuAt(pg.id, rect.left, rect.top - 220);
                  }}
                  className="inline-flex items-center justify-center min-h-[36px] min-w-[30px] pr-1 cursor-pointer opacity-80 hover:opacity-100"
                >
                  <MoreVertical size={14} aria-hidden="true" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleAddPage}
            aria-label="Add page after current page"
            title="Add page after current page"
            className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] border control-surface shrink-0 cursor-pointer"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0 pl-1">
          {deletedPages.length > 0 ? (
            <button
              type="button"
              onClick={() => setDeletedModalOpen(true)}
              className="inline-flex items-center gap-1 px-2 min-h-[36px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap"
              style={{
                borderColor: 'var(--color-border)',
                color: 'var(--color-muted-text)',
              }}
            >
              <Trash2 size={13} aria-hidden="true" />
              <span className="tabular-nums">{deletedPages.length}</span>
            </button>
          ) : null}

          <span
            className="text-xs font-semibold tabular-nums whitespace-nowrap pr-1"
            style={{ color: 'var(--color-muted-text)' }}
          >
            {activeIndex + 1} of {activePages.length}
          </span>
        </div>
      </div>

      {/* Floating tab context menu */}
      {menuPage && menuPosition ? (
        <div
          role="menu"
          aria-label={`Page actions for ${menuPage.title}`}
          onMouseDown={(e) => e.stopPropagation()}
          className="fixed w-[208px] border py-1.5 panel-surface"
          style={{
            left: `${menuPosition.x}px`,
            top: `${menuPosition.y}px`,
            zIndex: 'var(--z-menu)',
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setRenamePageTarget(menuPage);
              setMenuPageId(null);
            }}
            className="w-full flex items-center gap-2 px-3 min-h-[40px] text-left text-xs font-medium cursor-pointer hover:bg-[var(--color-hover-surface)]"
          >
            <span>Rename</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              handleDuplicatePage(menuPage.id);
              setMenuPageId(null);
            }}
            className="w-full flex items-center gap-2 px-3 min-h-[40px] text-left text-xs font-medium cursor-pointer hover:bg-[var(--color-hover-surface)]"
          >
            <Copy size={14} aria-hidden="true" />
            <span>Duplicate</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={menuPageIdx <= 0}
            onClick={() => {
              handleMovePage(menuPage.id, 'left');
              setMenuPageId(null);
            }}
            className="w-full flex items-center gap-2 px-3 min-h-[40px] text-left text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[var(--color-hover-surface)]"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Move left</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={menuPageIdx >= activePages.length - 1}
            onClick={() => {
              handleMovePage(menuPage.id, 'right');
              setMenuPageId(null);
            }}
            className="w-full flex items-center gap-2 px-3 min-h-[40px] text-left text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[var(--color-hover-surface)]"
          >
            <ArrowRight size={14} aria-hidden="true" />
            <span>Move right</span>
          </button>

          <div className="my-1 border-t" style={{ borderColor: 'var(--color-border)' }} />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuPageId(null);
              handleClearPage(menuPage);
            }}
            className="w-full flex items-center gap-2 px-3 min-h-[40px] text-left text-xs font-medium cursor-pointer hover:bg-[var(--color-hover-surface)]"
            style={{ color: 'var(--color-accent)' }}
          >
            <span>Clear content…</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuPageId(null);
              handleDeletePage(menuPage);
            }}
            className="w-full flex items-center gap-2 px-3 min-h-[40px] text-left text-xs font-medium cursor-pointer hover:bg-[var(--color-hover-surface)]"
            style={{ color: 'var(--color-accent)' }}
          >
            <Trash2 size={14} aria-hidden="true" />
            <span>
              {activePages.length <= 1 ? 'Cannot delete last page (clear)' : 'Delete page…'}
            </span>
          </button>
        </div>
      ) : null}

      {/* Rename page dialogue */}
      {renamePageTarget ? (
        <RenamePageModal
          page={renamePageTarget}
          onClose={() => setRenamePageTarget(null)}
          onSave={(title) => {
            const next = renamePage(pagesRef.current, renamePageTarget.id, title);
            onPagesChange(next, activePage.id);
            setRenamePageTarget(null);
          }}
        />
      ) : null}

      {/* Recently deleted pages dialogue */}
      {deletedModalOpen ? (
        <Modal
          open
          title="Recently deleted pages"
          onClose={() => setDeletedModalOpen(false)}
          maxWidthClass="max-w-lg"
          footer={
            <button
              type="button"
              onClick={() => setDeletedModalOpen(false)}
              className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold border control-surface cursor-pointer"
              style={{
                borderColor: 'var(--color-strong-border)',
                color: 'var(--color-text)',
              }}
            >
              Close
            </button>
          }
        >
          {deletedPages.length === 0 ? (
            <p className="py-4 text-sm" style={{ color: 'var(--color-muted-text)' }}>
              No deleted pages.
            </p>
          ) : (
            <ul
              className="divide-y border-t border-b max-h-[300px] overflow-y-auto"
              style={{ borderColor: 'var(--color-border)' }}
            >
              {deletedPages.map((pg) => (
                <li
                  key={pg.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{pg.title}</p>
                    <p className="text-xs tabular-nums" style={{ color: 'var(--color-muted-text)' }}>
                      {pg.strokes.length} {pg.strokes.length === 1 ? 'stroke' : 'strokes'},{' '}
                      {(pg.shapes ?? []).length}{' '}
                      {(pg.shapes ?? []).length === 1 ? 'shape' : 'shapes'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const result = restoreDeletedPage(pagesRef.current, pg.id);
                        if (result.restoredPage) {
                          onPagesChange(result.pages, result.restoredPage.id);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-semibold control-surface cursor-pointer"
                      style={{
                        backgroundColor: 'var(--color-primary)',
                        color: 'var(--color-primary-text)',
                      }}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      <span>Restore</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = permanentlyDeletePage(pagesRef.current, pg.id);
                        onPagesChange(next, activePage.id);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 min-h-[40px] text-xs font-semibold border control-surface cursor-pointer"
                      style={{
                        borderColor: 'var(--color-accent)',
                        color: 'var(--color-accent)',
                      }}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      ) : null}
    </div>
  );
}

function PageThumbnailCanvas({
  page,
  palette,
}: {
  page: ProjectCanvasPage;
  palette: ThemePalette;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (ref.current) {
      renderPageThumbnail(ref.current, page, palette);
    }
  }, [page, palette]);

  return (
    <canvas
      ref={ref}
      width={96}
      height={128}
      className="block border w-full h-auto"
      style={{
        borderColor: 'var(--color-border)',
        backgroundColor: palette.page,
        borderRadius: '2px',
      }}
      aria-hidden="true"
    />
  );
}

function RenamePageModal({
  page,
  onClose,
  onSave,
}: {
  page: ProjectCanvasPage;
  onClose: () => void;
  onSave: (title: string) => void;
}) {
  const [title, setTitle] = useState(page.title);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      setError('Page name cannot be blank.');
      return;
    }
    onSave(title.trim());
  };

  return (
    <Modal
      open
      title="Rename page"
      onClose={onClose}
      maxWidthClass="max-w-sm"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold border control-surface cursor-pointer"
            style={{
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="rename-page-form"
            className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-semibold control-surface cursor-pointer"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
          >
            Save
          </button>
        </>
      }
    >
      <form id="rename-page-form" onSubmit={handleSubmit} className="flex flex-col gap-2">
        <label htmlFor={inputId} className="text-sm font-bold">
          Page name
        </label>
        <input
          id={inputId}
          type="text"
          maxLength={80}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (error) setError(null);
          }}
          className="w-full min-h-[44px] px-3 text-sm border control-surface"
          style={{
            backgroundColor: 'var(--color-background)',
            borderColor: error ? 'var(--color-accent)' : 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        />
        {error ? (
          <p className="text-xs font-semibold" style={{ color: 'var(--color-accent)' }}>
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
