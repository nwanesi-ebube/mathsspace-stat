import {
  Copy,
  Eraser,
  Eye,
  EyeOff,
  Highlighter,
  Lasso,
  Maximize2,
  MousePointer2,
  PenTool,
  Pencil,
  RotateCw,
  StickyNote,
  Underline,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { PdfToolId } from '../../engines/pdf/types.ts';

interface PdfContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  hasTextSelection: boolean;
  activeTool: PdfToolId;
  toolbarHidden: boolean;
  onClose: () => void;
  onHighlightSelection: () => void;
  onUnderlineSelection: () => void;
  onCopySelection: () => void;
  onAddNoteHere: () => void;
  onSelectTool: (tool: PdfToolId) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitWidth: () => void;
  onFitPage: () => void;
  onRotateCw: () => void;
  onToggleToolbar: () => void;
}

export function PdfContextMenu({
  open,
  x,
  y,
  hasTextSelection,
  activeTool,
  toolbarHidden,
  onClose,
  onHighlightSelection,
  onUnderlineSelection,
  onCopySelection,
  onAddNoteHere,
  onSelectTool,
  onZoomIn,
  onZoomOut,
  onFitWidth,
  onFitPage,
  onRotateCw,
  onToggleToolbar,
}: PdfContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, open]);

  if (!open) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(8, Math.min(vw - 240, x));
  const top = Math.max(8, Math.min(vh - 380, y));

  const itemClass =
    'w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-85';

  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="PDF actions"
      className="fixed z-50 w-56 py-1.5 border panel-surface shadow-lg flex flex-col"
      style={{
        left,
        top,
        backgroundColor: 'var(--color-surface)',
        borderColor: 'var(--color-strong-border)',
        color: 'var(--color-text)',
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {hasTextSelection ? (
        <>
          <button type="button" role="menuitem" className={itemClass} onClick={run(onHighlightSelection)}>
            <Highlighter size={14} aria-hidden="true" style={{ color: '#B58900' }} />
            <span>Highlight selected text</span>
          </button>
          <button type="button" role="menuitem" className={itemClass} onClick={run(onUnderlineSelection)}>
            <Underline size={14} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            <span>Underline selected text</span>
          </button>
          <button type="button" role="menuitem" className={itemClass} onClick={run(onCopySelection)}>
            <Copy size={14} aria-hidden="true" />
            <span>Copy text</span>
          </button>
          <div className="my-1 border-t" style={{ borderColor: 'var(--color-border)' }} />
        </>
      ) : null}

      <button type="button" role="menuitem" className={itemClass} onClick={run(onAddNoteHere)}>
        <StickyNote size={14} aria-hidden="true" />
        <span>Add text note here</span>
      </button>

      <div className="my-1 border-t" style={{ borderColor: 'var(--color-border)' }} />

      {(
        [
          ['select-text', 'Select text', <MousePointer2 size={14} key="i" />],
          ['pen', 'Pen', <PenTool size={14} key="i" />],
          ['pencil', 'Pencil', <Pencil size={14} key="i" />],
          ['highlighter', 'Highlighter', <Highlighter size={14} key="i" />],
          ['eraser', 'Eraser', <Eraser size={14} key="i" />],
          ['lasso', 'Lasso select', <Lasso size={14} key="i" />],
        ] as const
      ).map(([id, label, icon]) => (
        <button
          key={id}
          type="button"
          role="menuitem"
          className={itemClass}
          style={{
            color: activeTool === id ? 'var(--color-primary)' : 'var(--color-text)',
            fontWeight: activeTool === id ? 700 : 500,
          }}
          onClick={run(() => onSelectTool(id))}
        >
          {icon}
          <span>{label}</span>
        </button>
      ))}

      <div className="my-1 border-t" style={{ borderColor: 'var(--color-border)' }} />

      <div className="flex items-center px-2 py-1 gap-1">
        <button
          type="button"
          role="menuitem"
          onClick={run(onZoomOut)}
          className="flex-1 inline-flex items-center justify-center gap-1 py-1 text-[11px] font-semibold border control-surface cursor-pointer"
          style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
        >
          <ZoomOut size={12} />
          <span>Out</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={run(onZoomIn)}
          className="flex-1 inline-flex items-center justify-center gap-1 py-1 text-[11px] font-semibold border control-surface cursor-pointer"
          style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-background)' }}
        >
          <ZoomIn size={12} />
          <span>In</span>
        </button>
      </div>
      <button type="button" role="menuitem" className={itemClass} onClick={run(onFitWidth)}>
        <Maximize2 size={14} aria-hidden="true" />
        <span>Fit width</span>
      </button>
      <button type="button" role="menuitem" className={itemClass} onClick={run(onFitPage)}>
        <Maximize2 size={14} aria-hidden="true" />
        <span>Fit page</span>
      </button>
      <button type="button" role="menuitem" className={itemClass} onClick={run(onRotateCw)}>
        <RotateCw size={14} aria-hidden="true" />
        <span>Rotate 90° clockwise</span>
      </button>

      <div className="my-1 border-t" style={{ borderColor: 'var(--color-border)' }} />

      <button type="button" role="menuitem" className={itemClass} onClick={run(onToggleToolbar)}>
        {toolbarHidden ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}
        <span>{toolbarHidden ? 'Show toolbar' : 'Hide toolbar'}</span>
      </button>
    </div>
  );
}
