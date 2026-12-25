import type {
  PageContentSnapshot,
  PageTemplate,
  ProjectCanvasPage,
} from '../../types/index.ts';
import {
  DEFAULT_PAGE_HEIGHT,
  DEFAULT_PAGE_WIDTH,
  cloneProject,
  generateId,
  normaliseTemplate,
} from '../../storage/projectModel.ts';

export function getActivePages(pages: ProjectCanvasPage[]): ProjectCanvasPage[] {
  return [...pages]
    .filter((p) => p.deletedAt === null)
    .sort((a, b) => a.order - b.order);
}

export function getDeletedPages(pages: ProjectCanvasPage[]): ProjectCanvasPage[] {
  return [...pages]
    .filter((p) => p.deletedAt !== null)
    .sort((a, b) => Date.parse(b.deletedAt ?? '') - Date.parse(a.deletedAt ?? ''));
}

function normaliseOrder(pages: ProjectCanvasPage[]): ProjectCanvasPage[] {
  const active = getActivePages(pages).map((p, idx) => ({ ...p, order: idx }));
  const deleted = pages.filter((p) => p.deletedAt !== null);
  return [...active, ...deleted];
}

function nextPageNumber(pages: ProjectCanvasPage[]): number {
  let max = pages.filter((p) => p.deletedAt === null).length;
  for (const page of pages) {
    const match = /^Page\s+(\d+)$/i.exec(page.title.trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > max) {
        max = n;
      }
    }
  }
  return max + 1;
}

export function createPage(
  title: string,
  order: number,
  template: PageTemplate = 'ruled',
  nowIso = new Date().toISOString(),
): ProjectCanvasPage {
  return {
    id: generateId('page'),
    title: title.trim() || `Page ${order + 1}`,
    order,
    template: normaliseTemplate(template),
    pageSizePreset: 'A4',
    orientation: 'portrait',
    width: DEFAULT_PAGE_WIDTH,
    height: DEFAULT_PAGE_HEIGHT,
    strokes: [],
    shapes: [],
    objects: [],
    viewport: {
      zoom: 1,
      panX: DEFAULT_PAGE_WIDTH / 2,
      panY: DEFAULT_PAGE_HEIGHT / 2,
    },
    deletedAt: null,
    updatedAt: nowIso,
  };
}

export function addPageAfter(
  pages: ProjectCanvasPage[],
  afterPageId: string | null,
  template: PageTemplate = 'ruled',
): { pages: ProjectCanvasPage[]; newPage: ProjectCanvasPage } {
  const active = getActivePages(pages);
  const deleted = pages.filter((p) => p.deletedAt !== null);
  const insertIdx = afterPageId
    ? Math.max(
        0,
        active.findIndex((p) => p.id === afterPageId) + 1 || active.length,
      )
    : active.length;
  const newPage = createPage(`Page ${nextPageNumber(pages)}`, insertIdx, template);
  const nextActive = [
    ...active.slice(0, insertIdx),
    newPage,
    ...active.slice(insertIdx),
  ].map((p, idx) => ({ ...p, order: idx }));
  return { pages: [...nextActive, ...deleted], newPage };
}

export function duplicatePage(
  pages: ProjectCanvasPage[],
  pageId: string,
): { pages: ProjectCanvasPage[]; duplicated: ProjectCanvasPage | null } {
  const active = getActivePages(pages);
  const deleted = pages.filter((p) => p.deletedAt !== null);
  const idx = active.findIndex((p) => p.id === pageId);
  if (idx === -1) return { pages, duplicated: null };

  const source = active[idx];
  const now = new Date().toISOString();
  const duplicated: ProjectCanvasPage = {
    ...cloneProject(source),
    id: generateId('page'),
    title: `${source.title} (copy)`,
    strokes: source.strokes.map((s) => ({
      ...cloneProject(s),
      id: generateId('stroke'),
    })),
    shapes: (source.shapes ?? []).map((sh) => ({
      ...cloneProject(sh),
      id: generateId('shape'),
    })),
    objects: (source.objects ?? []).map((obj) => ({
      ...cloneProject(obj),
      id: generateId(obj.kind),
    })),
    deletedAt: null,
    updatedAt: now,
  };
  const nextActive = [
    ...active.slice(0, idx + 1),
    duplicated,
    ...active.slice(idx + 1),
  ].map((p, i) => ({ ...p, order: i }));
  return { pages: [...nextActive, ...deleted], duplicated };
}

export function renamePage(
  pages: ProjectCanvasPage[],
  pageId: string,
  rawTitle: string,
): ProjectCanvasPage[] {
  const trimmed = rawTitle.trim().slice(0, 80);
  if (!trimmed) return pages;
  const now = new Date().toISOString();
  return pages.map((p) => (p.id === pageId ? { ...p, title: trimmed, updatedAt: now } : p));
}

export function movePage(
  pages: ProjectCanvasPage[],
  pageId: string,
  direction: 'left' | 'right',
): ProjectCanvasPage[] {
  const active = getActivePages(pages);
  const deleted = pages.filter((p) => p.deletedAt !== null);
  const idx = active.findIndex((p) => p.id === pageId);
  if (idx === -1) return pages;
  const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= active.length) return pages;

  const copy = [...active];
  const [moved] = copy.splice(idx, 1);
  copy.splice(targetIdx, 0, moved);
  return [...copy.map((p, i) => ({ ...p, order: i })), ...deleted];
}

export function reorderPages(
  pages: ProjectCanvasPage[],
  draggedId: string,
  targetId: string,
): ProjectCanvasPage[] {
  if (draggedId === targetId) return pages;
  const active = getActivePages(pages);
  const deleted = pages.filter((p) => p.deletedAt !== null);
  const fromIdx = active.findIndex((p) => p.id === draggedId);
  const toIdx = active.findIndex((p) => p.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return pages;

  const copy = [...active];
  const [moved] = copy.splice(fromIdx, 1);
  copy.splice(toIdx, 0, moved);
  return [...copy.map((p, i) => ({ ...p, order: i })), ...deleted];
}

export function clearPageContent(
  pages: ProjectCanvasPage[],
  pageId: string,
): { pages: ProjectCanvasPage[]; previousContent: PageContentSnapshot } {
  const target = pages.find((p) => p.id === pageId);
  if (!target) {
    return { pages, previousContent: { strokes: [], shapes: [], objects: [] } };
  }
  const previousContent: PageContentSnapshot = {
    strokes: cloneProject(target.strokes),
    shapes: cloneProject(target.shapes ?? []),
    objects: cloneProject(target.objects ?? []),
  };
  const now = new Date().toISOString();
  const next = pages.map((p) =>
    p.id === pageId ? { ...p, strokes: [], shapes: [], objects: [], updatedAt: now } : p,
  );
  return { pages: next, previousContent };
}

export function softDeletePage(
  pages: ProjectCanvasPage[],
  pageId: string,
  deletedAt = new Date().toISOString(),
): {
  pages: ProjectCanvasPage[];
  deletedPage: ProjectCanvasPage | null;
  nextActiveId: string | null;
  blockedLastPage: boolean;
} {
  const active = getActivePages(pages);
  if (active.length <= 1) {
    return {
      pages,
      deletedPage: null,
      nextActiveId: active[0]?.id ?? null,
      blockedLastPage: true,
    };
  }
  const idx = active.findIndex((p) => p.id === pageId);
  if (idx === -1) {
    return {
      pages,
      deletedPage: null,
      nextActiveId: active[0]?.id ?? null,
      blockedLastPage: false,
    };
  }
  const deletedPage = active[idx];
  const neighbour = active[idx + 1] ?? active[idx - 1] ?? null;
  const updated = pages.map((p) =>
    p.id === pageId ? { ...p, deletedAt, updatedAt: deletedAt } : p,
  );
  return {
    pages: normaliseOrder(updated),
    deletedPage,
    nextActiveId: neighbour?.id ?? null,
    blockedLastPage: false,
  };
}

export function restoreDeletedPage(
  pages: ProjectCanvasPage[],
  pageId: string,
): { pages: ProjectCanvasPage[]; restoredPage: ProjectCanvasPage | null } {
  const target = pages.find((p) => p.id === pageId && p.deletedAt !== null);
  if (!target) {
    return { pages, restoredPage: null };
  }
  const activeCount = getActivePages(pages).length;
  const now = new Date().toISOString();
  const restoredPage: ProjectCanvasPage = {
    ...target,
    deletedAt: null,
    order: activeCount,
    updatedAt: now,
  };
  const updated = pages.map((p) => (p.id === pageId ? restoredPage : p));
  return { pages: normaliseOrder(updated), restoredPage };
}

export function permanentlyDeletePage(
  pages: ProjectCanvasPage[],
  pageId: string,
): ProjectCanvasPage[] {
  return normaliseOrder(pages.filter((p) => p.id !== pageId));
}

export interface PageUndoHistory {
  past: PageContentSnapshot[];
  future: PageContentSnapshot[];
}

export const MAX_UNDO_STEPS = 120;

export function pushUndoEntry(
  history: PageUndoHistory | undefined,
  previousContent: PageContentSnapshot,
): PageUndoHistory {
  const past = [...(history?.past ?? []), cloneProject(previousContent)].slice(-MAX_UNDO_STEPS);
  return { past, future: [] };
}

export function popUndo(
  history: PageUndoHistory | undefined,
  currentContent: PageContentSnapshot,
): { content: PageContentSnapshot; history: PageUndoHistory } | null {
  if (!history || history.past.length === 0) {
    return null;
  }
  const past = [...history.past];
  const previous = past.pop()!;
  const future = [cloneProject(currentContent), ...history.future].slice(0, MAX_UNDO_STEPS);
  return {
    content: cloneProject(previous),
    history: { past, future },
  };
}

export function popRedo(
  history: PageUndoHistory | undefined,
  currentContent: PageContentSnapshot,
): { content: PageContentSnapshot; history: PageUndoHistory } | null {
  if (!history || history.future.length === 0) {
    return null;
  }
  const [next, ...restFuture] = history.future;
  const past = [...history.past, cloneProject(currentContent)].slice(-MAX_UNDO_STEPS);
  return {
    content: cloneProject(next),
    history: { past, future: restFuture },
  };
}
