import { useEffect, useRef } from 'react';
import {
  BoxSelect,
  Clipboard,
  Copy,
  Eraser,
  FilePlus2,
  Maximize2,
  PenTool,
  Redo2,
  Shapes,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface CanvasQuickMenuProps {
  open: boolean;
  x: number;
  y: number;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  canPaste: boolean;
  swatches: string[];
  activeColour: string;
  zoomPercent: number;
  onClose: () => void;
  onSelectTool: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onDelete: () => void;
  onInsertText: () => void;
  onInsertShape: () => void;
  onPen: () => void;
  onColour: (hex: string) => void;
  onEraser: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitPage: () => void;
  onAddPage: () => void;
}

export function CanvasQuickMenu({
  open,
  x,
  y,
  canUndo,
  canRedo,
  hasSelection,
  canPaste,
  swatches,
  activeColour,
  zoomPercent,
  onClose,
  onSelectTool,
  onUndo,
  onRedo,
  onCopy,
  onPaste,
  onDelete,
  onInsertText,
  onInsertShape,
  onPen,
  onColour,
  onEraser,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitPage,
  onAddPage,
}: CanvasQuickMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const menuW = 228;
  const menuH = 440;
  const clampedX = Math.max(8, Math.min(window.innerWidth - menuW - 8, x));
  const clampedY = Math.max(8, Math.min(window.innerHeight - menuH - 8, y));

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  const itemClass =
    'w-full flex items-center gap-2.5 px-3 min-h-[34px] text-left text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[var(--color-hover-surface)]';

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Canvas quick menu"
      className="fixed border py-1.5 panel-surface overflow-y-auto"
      style={{
        left: `${clampedX}px`,
        top: `${clampedY}px`,
        width: `${menuW}px`,
        maxHeight: 'calc(100dvh - 16px)',
        zIndex: 'var(--z-menu)',
        backgroundColor: 'var(--color-surface)',
        borderColor: 'var(--color-strong-border)',
        color: 'var(--color-text)',
      }}
    >
      <button type="button" role="menuitem" onClick={() => run(onSelectTool)} className={itemClass}>
        <BoxSelect size={14} aria-hidden="true" />
        <span>Select</span>
      </button>
      <button type="button" role="menuitem" onClick={() => run(onPen)} className={itemClass}>
        <PenTool size={14} aria-hidden="true" />
        <span>Pen</span>
      </button>
      <button type="button" role="menuitem" onClick={() => run(onEraser)} className={itemClass}>
        <Eraser size={14} aria-hidden="true" />
        <span>Eraser</span>
      </button>

      {/* Quick colour swatches */}
      <div className="px-3 py-1.5 flex items-center justify-between gap-1">
        <span className="text-[11px] font-semibold" style={{ color: 'var(--color-muted-text)' }}>
          Colour
        </span>
        <div className="flex items-center gap-1">
          {swatches.slice(0, 5).map((hex) => {
            const active = activeColour.toUpperCase() === hex.toUpperCase();
            return (
              <button
                key={hex}
                type="button"
                aria-label={`Set colour ${hex}`}
                onClick={() => run(() => onColour(hex))}
                className="w-5 h-5 border cursor-pointer shrink-0"
                style={{
                  backgroundColor: hex,
                  borderColor: active ? 'var(--color-primary)' : 'var(--color-strong-border)',
                  boxShadow: active ? '0 0 0 1px var(--color-primary)' : 'none',
                  borderRadius: '3px',
                }}
              />
            );
          })}
        </div>
      </div>

      <div className="my-1 border-t" style={{ borderColor: 'var(--color-border)' }} />

      <button
        type="button"
        role="menuitem"
        disabled={!canUndo}
        onClick={() => run(onUndo)}
        className={itemClass}
      >
        <Undo2 size={14} aria-hidden="true" />
        <span>Undo</span>
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={!canRedo}
        onClick={() => run(onRedo)}
        className={itemClass}
      >
        <Redo2 size={14} aria-hidden="true" />
        <span>Redo</span>
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={!hasSelection}
        onClick={() => run(onCopy)}
        className={itemClass}
      >
        <Copy size={14} aria-hidden="true" />
        <span>Copy</span>
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={!canPaste}
        onClick={() => run(onPaste)}
        className={itemClass}
      >
        <Clipboard size={14} aria-hidden="true" />
        <span>Paste</span>
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={!hasSelection}
        onClick={() => run(onDelete)}
        className={itemClass}
        style={{ color: hasSelection ? 'var(--color-accent)' : undefined }}
      >
        <Trash2 size={14} aria-hidden="true" />
        <span>Delete</span>
      </button>

      <div className="my-1 border-t" style={{ borderColor: 'var(--color-border)' }} />

      <button type="button" role="menuitem" onClick={() => run(onInsertText)} className={itemClass}>
        <Type size={14} aria-hidden="true" />
        <span>Insert text</span>
      </button>
      <button type="button" role="menuitem" onClick={() => run(onInsertShape)} className={itemClass}>
        <Shapes size={14} aria-hidden="true" />
        <span>Insert shape</span>
      </button>

      <div className="my-1 border-t" style={{ borderColor: 'var(--color-border)' }} />

      {/* Inline zoom row */}
      <div className="px-3 py-1 flex items-center justify-between gap-1 text-xs">
        <span className="font-medium">Zoom</span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={onZoomOut}
            className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <ZoomOut size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => run(onResetZoom)}
            className="px-1.5 h-7 border control-surface cursor-pointer tabular-nums font-semibold"
            style={{ borderColor: 'var(--color-border)' }}
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={onZoomIn}
            className="inline-flex items-center justify-center w-7 h-7 border control-surface cursor-pointer"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <ZoomIn size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      <button type="button" role="menuitem" onClick={() => run(onFitPage)} className={itemClass}>
        <Maximize2 size={14} aria-hidden="true" />
        <span>Fit page</span>
      </button>
      <button type="button" role="menuitem" onClick={() => run(onAddPage)} className={itemClass}>
        <FilePlus2 size={14} aria-hidden="true" />
        <span>Add page</span>
      </button>
    </div>
  );
}
