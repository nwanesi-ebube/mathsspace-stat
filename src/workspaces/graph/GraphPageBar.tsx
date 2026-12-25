import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Eraser,
  History,
  MoreVertical,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Modal } from '../../components/Modal.tsx';
import { getActivePages, getDeletedPages } from '../../engines/ink/pages.ts';
import type { ProjectCanvasPage } from '../../types/index.ts';

interface GraphPageBarProps {
  pages: ProjectCanvasPage[];
  activePageId: string | null;
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onRenamePage: (pageId: string, nextTitle: string) => void;
  onDuplicatePage: (pageId: string) => void;
  onMovePage: (pageId: string, direction: 'left' | 'right') => void;
  onReorderPages: (draggedId: string, targetId: string) => void;
  onClearPage: (page: ProjectCanvasPage) => void;
  onDeletePage: (page: ProjectCanvasPage) => void;
  onRestorePage: (pageId: string) => void;
  onPermanentlyDeletePage: (pageId: string) => void;
}

export function GraphPageBar({
  pages,
  activePageId,
  onSelectPage,
  onAddPage,
  onRenamePage,
  onDuplicatePage,
  onMovePage,
  onReorderPages,
  onClearPage,
  onDeletePage,
  onRestorePage,
  onPermanentlyDeletePage,
}: GraphPageBarProps) {
  const activePages = getActivePages(pages);
  const deletedPages = getDeletedPages(pages);
  const currentIdx = Math.max(
    0,
    activePages.findIndex((p) => p.id === activePageId),
  );

  const [menuPageId, setMenuPageId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<ProjectCanvasPage | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deletedOpen, setDeletedOpen] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuPageId) return;
    const handlePointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuPageId(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuPageId(null);
    };
    window.addEventListener('mousedown', handlePointer);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handlePointer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuPageId]);

  const menuPage = activePages.find((p) => p.id === menuPageId) ?? null;
  const menuIdx = menuPage ? activePages.findIndex((p) => p.id === menuPage.id) : -1;

  return (
    <div
      className="flex items-center gap-2 border-t px-2 py-1.5 min-w-0 relative"
      style={{
        backgroundColor: 'var(--color-toolbar)',
        borderColor: 'var(--color-border)',
      }}
    >
      <div
        role="tablist"
        aria-label="Graph pages"
        className="flex items-center gap-1 overflow-x-auto flex-1 min-w-0 py-0.5"
      >
        {activePages.map((page) => {
          const isActive = page.id === activePageId;
          const isDropTarget = dragOverId === page.id && dragId !== page.id;
          return (
            <div
              key={page.id}
              draggable
              onDragStart={() => setDragId(page.id)}
              onDragOver={(e) => {
                if (dragId && dragId !== page.id) {
                  e.preventDefault();
                  setDragOverId(page.id);
                }
              }}
              onDragLeave={() => {
                if (dragOverId === page.id) setDragOverId(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragId && dragId !== page.id) {
                  onReorderPages(dragId, page.id);
                }
                setDragId(null);
                setDragOverId(null);
              }}
              onDragEnd={() => {
                setDragId(null);
                setDragOverId(null);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenuPageId(page.id);
              }}
              className="inline-flex items-center border control-surface shrink-0"
              style={{
                backgroundColor: isActive ? 'var(--color-primary)' : 'var(--color-surface)',
                borderColor: isDropTarget
                  ? 'var(--color-accent)'
                  : isActive
                    ? 'var(--color-primary)'
                    : 'var(--color-strong-border)',
                color: isActive ? 'var(--color-primary-text)' : 'var(--color-text)',
                boxShadow: isDropTarget ? '0 0 0 2px var(--color-accent)' : undefined,
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectPage(page.id)}
                className="px-3 min-h-[36px] text-xs font-semibold cursor-pointer whitespace-nowrap"
                style={{ color: 'inherit' }}
              >
                {page.title}
              </button>
              <button
                type="button"
                aria-label={`Page options for ${page.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuPageId((prev) => (prev === page.id ? null : page.id));
                }}
                className="w-7 min-h-[36px] flex items-center justify-center cursor-pointer opacity-80 hover:opacity-100"
                style={{ color: 'inherit' }}
              >
                <MoreVertical size={13} aria-hidden="true" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onAddPage}
          aria-label="Add graph page"
          title="Add graph page after current"
          className="inline-flex items-center justify-center w-9 min-h-[36px] border control-surface cursor-pointer shrink-0"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-primary)',
          }}
        >
          <Plus size={15} aria-hidden="true" />
        </button>
      </div>

      <span
        className="text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 px-1"
        style={{ color: 'var(--color-muted-text)' }}
      >
        {activePages.length > 0 ? `${currentIdx + 1} of ${activePages.length}` : '0 of 0'}
      </span>

      {deletedPages.length > 0 ? (
        <button
          type="button"
          onClick={() => setDeletedOpen(true)}
          className="inline-flex items-center gap-1 px-2.5 min-h-[36px] text-xs font-semibold border control-surface cursor-pointer whitespace-nowrap shrink-0"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
            color: 'var(--color-text)',
          }}
        >
          <History size={13} aria-hidden="true" />
          <span className="hidden sm:inline">Deleted ({deletedPages.length})</span>
        </button>
      ) : null}

      {/* Context / options menu for selected tab */}
      {menuPage ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Options for ${menuPage.title}`}
          className="absolute bottom-full left-3 mb-1.5 w-48 border panel-surface py-1 shadow-lg"
          style={{
            zIndex: 'var(--z-menu)',
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-strong-border)',
          }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setRenameTarget(menuPage);
              setRenameDraft(menuPage.title);
              setMenuPageId(null);
            }}
            className="w-full flex items-center gap-2 px-3 min-h-[36px] text-xs font-semibold text-left cursor-pointer hover:opacity-85"
          >
            <Pencil size={13} aria-hidden="true" />
            <span>Rename</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDuplicatePage(menuPage.id);
              setMenuPageId(null);
            }}
            className="w-full flex items-center gap-2 px-3 min-h-[36px] text-xs font-semibold text-left cursor-pointer hover:opacity-85"
          >
            <Copy size={13} aria-hidden="true" />
            <span>Duplicate</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={menuIdx <= 0}
            onClick={() => {
              onMovePage(menuPage.id, 'left');
              setMenuPageId(null);
            }}
            className="w-full flex items-center gap-2 px-3 min-h-[36px] text-xs font-semibold text-left cursor-pointer disabled:opacity-40"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>Move left</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={menuIdx >= activePages.length - 1}
            onClick={() => {
              onMovePage(menuPage.id, 'right');
              setMenuPageId(null);
            }}
            className="w-full flex items-center gap-2 px-3 min-h-[36px] text-xs font-semibold text-left cursor-pointer disabled:opacity-40"
          >
            <ArrowRight size={13} aria-hidden="true" />
            <span>Move right</span>
          </button>
          <div className="my-1 border-t" style={{ borderColor: 'var(--color-border)' }} />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClearPage(menuPage);
              setMenuPageId(null);
            }}
            className="w-full flex items-center gap-2 px-3 min-h-[36px] text-xs font-semibold text-left cursor-pointer"
          >
            <Eraser size={13} aria-hidden="true" />
            <span>Clear graph</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDeletePage(menuPage);
              setMenuPageId(null);
            }}
            className="w-full flex items-center gap-2 px-3 min-h-[36px] text-xs font-semibold text-left cursor-pointer"
            style={{ color: 'var(--color-accent)' }}
          >
            <Trash2 size={13} aria-hidden="true" />
            <span>Delete page</span>
          </button>
        </div>
      ) : null}

      {/* Rename modal */}
      <Modal
        open={Boolean(renameTarget)}
        title="Rename graph page"
        onClose={() => setRenameTarget(null)}
        maxWidthClass="max-w-sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="px-4 min-h-[40px] text-sm font-semibold border control-surface cursor-pointer"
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
              disabled={!renameDraft.trim()}
              onClick={() => {
                if (renameTarget && renameDraft.trim()) {
                  onRenamePage(renameTarget.id, renameDraft.trim());
                  setRenameTarget(null);
                }
              }}
              className="px-4 min-h-[40px] text-sm font-semibold control-surface disabled:opacity-45 cursor-pointer"
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-primary-text)',
              }}
            >
              Save name
            </button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (renameTarget && renameDraft.trim()) {
              onRenamePage(renameTarget.id, renameDraft.trim());
              setRenameTarget(null);
            }
          }}
          className="flex flex-col gap-2"
        >
          <label htmlFor="rename-graph-page-input" className="text-xs font-bold">
            Page name
          </label>
          <input
            id="rename-graph-page-input"
            type="text"
            value={renameDraft}
            maxLength={80}
            onChange={(e) => setRenameDraft(e.target.value)}
            className="w-full px-3 min-h-[42px] text-sm border control-surface"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-strong-border)',
              color: 'var(--color-text)',
            }}
          />
        </form>
      </Modal>

      {/* Recently deleted pages modal */}
      <Modal
        open={deletedOpen}
        title="Recently deleted graph pages"
        onClose={() => setDeletedOpen(false)}
        maxWidthClass="max-w-md"
      >
        {deletedPages.length === 0 ? (
          <p className="text-sm" style={{ color: 'var(--color-muted-text)' }}>
            No deleted graph pages.
          </p>
        ) : (
          <ul className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
            {deletedPages.map((dp) => (
              <li key={dp.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{dp.title}</p>
                  <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
                    Deleted {dp.deletedAt ? new Date(dp.deletedAt).toLocaleString('en-GB') : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRestorePage(dp.id)}
                    className="inline-flex items-center gap-1 px-2.5 min-h-[34px] text-xs font-semibold border control-surface cursor-pointer"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      borderColor: 'var(--color-primary)',
                      color: 'var(--color-primary)',
                    }}
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    <span>Restore</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPermanentlyDeletePage(dp.id)}
                    aria-label={`Permanently delete ${dp.title}`}
                    className="inline-flex items-center justify-center w-8 min-h-[34px] border control-surface cursor-pointer"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      borderColor: 'var(--color-strong-border)',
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
    </div>
  );
}
