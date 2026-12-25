import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface ToolbarPopoverProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  ariaLabel: string;
  width?: number;
  children: React.ReactNode;
}

const VIEWPORT_PADDING = 8;

/**
 * Fixed-position popover rendered in document.body so toolbar pop-ups never
 * overlap sibling controls awkwardly, get clipped by overflow containers, or
 * go off-screen at 1366x768 or 360x640.
 */
export function ToolbarPopover({
  open,
  anchorRef,
  onClose,
  ariaLabel,
  width = 280,
  children,
}: ToolbarPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [stylePos, setStylePos] = useState<{
    left: number;
    top: number;
    maxWidth: number;
    maxHeight: number;
  }>({
    left: VIEWPORT_PADDING,
    top: 56,
    maxWidth: Math.min(width, 344),
    maxHeight: 420,
  });

  useLayoutEffect(() => {
    if (!open) return;

    const reposition = () => {
      const anchor = anchorRef.current;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const maxWidth = Math.max(220, Math.min(width, vw - VIEWPORT_PADDING * 2));
      const rect = anchor?.getBoundingClientRect();

      if (!rect) {
        setStylePos({
          left: VIEWPORT_PADDING,
          top: 56,
          maxWidth,
          maxHeight: Math.max(180, vh - 80),
        });
        return;
      }

      const panelHeight = panelRef.current?.offsetHeight ?? 320;
      const spaceBelow = vh - rect.bottom - VIEWPORT_PADDING * 2;
      const spaceAbove = rect.top - VIEWPORT_PADDING * 2;

      let top = rect.bottom + 6;
      let maxHeight = Math.max(180, spaceBelow);

      if (spaceBelow < Math.min(panelHeight, 260) && spaceAbove > spaceBelow) {
        maxHeight = Math.max(180, spaceAbove);
        top = Math.max(VIEWPORT_PADDING, rect.top - Math.min(panelHeight, maxHeight) - 6);
      } else {
        top = Math.max(VIEWPORT_PADDING, Math.min(vh - VIEWPORT_PADDING - 120, top));
      }

      let left = rect.left;
      if (left + maxWidth > vw - VIEWPORT_PADDING) {
        left = vw - VIEWPORT_PADDING - maxWidth;
      }
      left = Math.max(VIEWPORT_PADDING, left);

      setStylePos({ left, top, maxWidth, maxHeight });
    };

    reposition();
    // Re-run once after paint in case inner content expanded panel height.
    const raf = window.requestAnimationFrame(reposition);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, anchorRef, width]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        anchorRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, anchorRef, onClose]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={ariaLabel}
      className="fixed overflow-y-auto border p-3 panel-surface"
      style={{
        left: `${stylePos.left}px`,
        top: `${stylePos.top}px`,
        width: `${stylePos.maxWidth}px`,
        maxWidth: `${stylePos.maxWidth}px`,
        maxHeight: `${stylePos.maxHeight}px`,
        zIndex: 'var(--z-popover, 60)',
        backgroundColor: 'var(--color-surface)',
        borderColor: 'var(--color-strong-border)',
        color: 'var(--color-text)',
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
