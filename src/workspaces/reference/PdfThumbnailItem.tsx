import { memo, useEffect, useRef, useState } from 'react';
import type { PdfRotation } from '../../engines/pdf/types.ts';
import type { PDFDocumentProxy, RenderTask } from './pdfLoader.ts';

interface PdfThumbnailItemProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  rotation: PdfRotation;
  active: boolean;
  annotationCount: number;
  onSelect: (pageNumber: number) => void;
}

export const PdfThumbnailItem = memo(function PdfThumbnailItem({
  doc,
  pageNumber,
  rotation,
  active,
  annotationCount,
  onSelect,
}: PdfThumbnailItemProps) {
  const containerRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
        }
      },
      { rootMargin: '200px 0px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let task: RenderTask | null = null;

    void (async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1, rotation });
        const targetWidth = 116;
        const scale = targetWidth / (base.width || 1);
        const vp = page.getViewport({ scale, rotation });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        task = page.render({ canvas, canvasContext: ctx, viewport: vp });
        await task.promise;
      } catch {
        // Ignore cancelled thumbnail render tasks on fast scroll or close.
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
  }, [doc, pageNumber, rotation, visible]);

  return (
    <button
      ref={containerRef}
      type="button"
      onClick={() => onSelect(pageNumber)}
      aria-label={`Go to page ${pageNumber}`}
      aria-current={active ? 'page' : undefined}
      className="w-full flex flex-col items-center gap-1 p-1.5 border control-surface cursor-pointer shrink-0"
      style={{
        backgroundColor: active ? 'var(--color-highlight)' : 'var(--color-background)',
        borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
        borderWidth: active ? 2 : 1,
      }}
    >
      <div
        className="w-[116px] min-h-[140px] flex items-center justify-center overflow-hidden border"
        style={{ backgroundColor: '#FFFFFF', borderColor: 'var(--color-border)' }}
      >
        <canvas ref={canvasRef} className="block max-w-full h-auto" />
      </div>
      <div className="flex items-center justify-between w-full px-1 text-[10.5px] font-semibold tabular-nums">
        <span>{pageNumber}</span>
        {annotationCount > 0 ? (
          <span
            className="px-1 rounded text-[9.5px]"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-text)',
            }}
            title={`${annotationCount} annotation(s)`}
          >
            {annotationCount}
          </span>
        ) : null}
      </div>
    </button>
  );
});
