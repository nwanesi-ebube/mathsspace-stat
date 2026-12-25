import { PDFDocument, rgb, type PDFPage } from 'pdf-lib';
import type { CanvasShape, InkStroke, ProjectCanvasPage, StoredImageAsset } from '../types/index.ts';
import {
  drawWrappedPdfText,
  embedMathFonts,
  getPaperSizePt,
  hexToRgb,
  mmToPt,
  type EmbeddedPdfFonts,
  type ExportPaperOrientation,
  type ExportPaperPreset,
  type PdfFontBytes,
} from './pdfFonts.ts';

export type WritingExportScope = 'current' | 'selected' | 'all';

export interface WritingPdfExportOptions {
  scope: WritingExportScope;
  selectedPageIds: string[];
  pageSize: ExportPaperPreset;
  orientation: ExportPaperOrientation;
  marginMm: number;
  includeTemplate: boolean;
  appName?: string;
}

export const DEFAULT_WRITING_EXPORT_OPTIONS: WritingPdfExportOptions = {
  scope: 'all',
  selectedPageIds: [],
  pageSize: 'A4',
  orientation: 'portrait',
  marginMm: 12,
  includeTemplate: true,
};

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Computes the union bounding box of the page frame and EVERY stroke, shape,
 * and object so out-of-page handwriting or labels are never clipped in PDF exports.
 */
export function computePageContentBounds(page: ProjectCanvasPage): Bounds {
  let minX = 0;
  let minY = 0;
  let maxX = Math.max(100, page.width);
  let maxY = Math.max(100, page.height);

  for (const s of page.strokes) {
    const pad = Math.max(4, s.width);
    for (const p of s.points) {
      if (p.x - pad < minX) minX = p.x - pad;
      if (p.y - pad < minY) minY = p.y - pad;
      if (p.x + pad > maxX) maxX = p.x + pad;
      if (p.y + pad > maxY) maxY = p.y + pad;
    }
  }
  for (const sh of page.shapes) {
    const pad = Math.max(4, sh.strokeWidth);
    const sx1 = Math.min(sh.x, sh.x + sh.width) - pad;
    const sy1 = Math.min(sh.y, sh.y + sh.height) - pad;
    const sx2 = Math.max(sh.x, sh.x + sh.width) + pad;
    const sy2 = Math.max(sh.y, sh.y + sh.height) + pad;
    if (sx1 < minX) minX = sx1;
    if (sy1 < minY) minY = sy1;
    if (sx2 > maxX) maxX = sx2;
    if (sy2 > maxY) maxY = sy2;
  }
  for (const obj of page.objects) {
    if (obj.x < minX) minX = obj.x;
    if (obj.y < minY) minY = obj.y;
    if (obj.x + obj.width > maxX) maxX = obj.x + obj.width;
    if (obj.y + obj.height > maxY) maxY = obj.y + obj.height;
  }
  return { minX, minY, maxX, maxY };
}

function drawTemplateOnPdf(
  pdfPage: PDFPage,
  page: ProjectCanvasPage,
  mapX: (x: number) => number,
  mapY: (y: number) => number,
  scale: number,
) {
  const w = page.width;
  const h = page.height;
  const tpl = page.template;
  if (tpl === 'blank') return;

  const lineColour = hexToRgb(page.customTemplate?.lineColour || '#9CC5BF', rgb(0.61, 0.77, 0.75));
  const marginColour = hexToRgb(page.customTemplate?.accentColour || '#C2463B', rgb(0.76, 0.27, 0.23));

  if (tpl === 'ruled' || tpl === 'wide-ruled' || tpl === 'narrow-ruled' || tpl === 'maths-working') {
    const step = tpl === 'wide-ruled' ? 40 : tpl === 'narrow-ruled' ? 22 : 30;
    for (let y = step * 2; y < h - 20; y += step) {
      pdfPage.drawLine({
        start: { x: mapX(0), y: mapY(y) },
        end: { x: mapX(w), y: mapY(y) },
        thickness: Math.max(0.3, 0.6 * scale),
        color: lineColour,
        opacity: 0.65,
      });
    }
    pdfPage.drawLine({
      start: { x: mapX(76), y: mapY(0) },
      end: { x: mapX(76), y: mapY(h) },
      thickness: Math.max(0.4, 0.8 * scale),
      color: marginColour,
      opacity: 0.6,
    });
  } else if (
    tpl === 'square-grid' ||
    tpl === 'small-graph' ||
    tpl === 'large-graph' ||
    tpl === 'stats-graph' ||
    tpl === 'coordinate-plane'
  ) {
    const step = tpl === 'small-graph' ? 18 : tpl === 'large-graph' ? 42 : 28;
    for (let x = 0; x <= w; x += step) {
      pdfPage.drawLine({
        start: { x: mapX(x), y: mapY(0) },
        end: { x: mapX(x), y: mapY(h) },
        thickness: Math.max(0.25, 0.5 * scale),
        color: lineColour,
        opacity: 0.55,
      });
    }
    for (let y = 0; y <= h; y += step) {
      pdfPage.drawLine({
        start: { x: mapX(0), y: mapY(y) },
        end: { x: mapX(w), y: mapY(y) },
        thickness: Math.max(0.25, 0.5 * scale),
        color: lineColour,
        opacity: 0.55,
      });
    }
  } else if (tpl === 'dotted') {
    const step = 28;
    for (let x = step; x < w; x += step) {
      for (let y = step; y < h; y += step) {
        pdfPage.drawCircle({
          x: mapX(x),
          y: mapY(y),
          size: Math.max(0.5, 1.1 * scale),
          color: lineColour,
          opacity: 0.7,
        });
      }
    }
  }
}

export function drawStrokeOnPdf(
  pdfPage: PDFPage,
  stroke: InkStroke,
  mapX: (x: number) => number,
  mapY: (y: number) => number,
  scale: number,
) {
  const colour = hexToRgb(stroke.colour, rgb(0.11, 0.14, 0.19));
  const opacity = stroke.opacity ?? (stroke.penId === 'highlighter' ? 0.35 : 1);
  const dash = stroke.lineStyle === 'dashed' ? [4, 3] : undefined;

  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    pdfPage.drawCircle({
      x: mapX(p.x),
      y: mapY(p.y),
      size: Math.max(0.5, (stroke.width * scale) / 2),
      color: colour,
      opacity,
    });
    return;
  }

  for (let i = 1; i < stroke.points.length; i += 1) {
    const a = stroke.points[i - 1];
    const b = stroke.points[i];
    const pressure =
      stroke.pressureEnabled !== false ? ((a.pressure ?? 0.5) + (b.pressure ?? 0.5)) / 2 : 0.7;
    const widthFactor = stroke.penId === 'highlighter' ? 2.4 : 0.65 + pressure * 0.7;
    pdfPage.drawLine({
      start: { x: mapX(a.x), y: mapY(a.y) },
      end: { x: mapX(b.x), y: mapY(b.y) },
      thickness: Math.max(0.4, stroke.width * widthFactor * scale),
      color: colour,
      opacity,
      dashArray: dash,
    });
  }
}

export function drawShapeOnPdf(
  pdfPage: PDFPage,
  shape: CanvasShape,
  mapX: (x: number) => number,
  mapY: (y: number) => number,
  scale: number,
) {
  const colour = hexToRgb(shape.colour, rgb(0.11, 0.14, 0.19));
  const thickness = Math.max(0.5, shape.strokeWidth * scale);
  const opacity = shape.opacity ?? 1;
  const dash = shape.lineStyle === 'dashed' ? [5, 3] : undefined;
  const x1 = mapX(shape.x);
  const y1 = mapY(shape.y);
  const x2 = mapX(shape.x + shape.width);
  const y2 = mapY(shape.y + shape.height);
  const rx = Math.min(x1, x2);
  const ry = Math.min(y1, y2);
  const rw = Math.abs(x2 - x1);
  const rh = Math.abs(y2 - y1);

  if (shape.kind === 'line' || shape.kind === 'arrow' || shape.kind === 'double-arrow') {
    pdfPage.drawLine({
      start: { x: x1, y: y1 },
      end: { x: x2, y: y2 },
      thickness,
      color: colour,
      opacity,
      dashArray: dash,
    });
    if (shape.kind === 'arrow' || shape.kind === 'double-arrow') {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = Math.max(6, thickness * 3.5);
      pdfPage.drawLine({
        start: { x: x2, y: y2 },
        end: { x: x2 - head * Math.cos(angle - 0.5), y: y2 - head * Math.sin(angle - 0.5) },
        thickness,
        color: colour,
        opacity,
      });
      pdfPage.drawLine({
        start: { x: x2, y: y2 },
        end: { x: x2 - head * Math.cos(angle + 0.5), y: y2 - head * Math.sin(angle + 0.5) },
        thickness,
        color: colour,
        opacity,
      });
    }
  } else if (shape.kind === 'circle' || shape.kind === 'ellipse') {
    pdfPage.drawEllipse({
      x: rx + rw / 2,
      y: ry + rh / 2,
      xScale: Math.max(1, rw / 2),
      yScale: Math.max(1, rh / 2),
      borderColor: colour,
      borderWidth: thickness,
      borderOpacity: opacity,
    });
  } else if (shape.kind === 'triangle') {
    const top = { x: rx + rw / 2, y: ry + rh };
    const bl = { x: rx, y: ry };
    const br = { x: rx + rw, y: ry };
    pdfPage.drawLine({ start: bl, end: top, thickness, color: colour, opacity });
    pdfPage.drawLine({ start: top, end: br, thickness, color: colour, opacity });
    pdfPage.drawLine({ start: br, end: bl, thickness, color: colour, opacity });
  } else {
    pdfPage.drawRectangle({
      x: rx,
      y: ry,
      width: Math.max(1, rw),
      height: Math.max(1, rh),
      borderColor: colour,
      borderWidth: thickness,
      borderOpacity: opacity,
    });
  }
}

function dataUrlToBytes(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg));base64,(.+)$/i);
  if (!match) return null;
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { mime: match[1].toLowerCase(), bytes };
}

function readableLatex(latex: string): string {
  return latex
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^}]*)\}/g, '√($1)')
    .replace(/\\sum/g, 'Σ')
    .replace(/\\sigma/g, 'σ')
    .replace(/\\pi/g, 'π')
    .replace(/\\mu/g, 'μ')
    .replace(/\\theta/g, 'θ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\leq|\\le/g, '≤')
    .replace(/\\geq|\\ge/g, '≥')
    .replace(/\\neq|\\ne/g, '≠')
    .replace(/\\approx/g, '≈')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\pm/g, '±')
    .replace(/\\infty/g, '∞')
    .replace(/\^2\b/g, '²')
    .replace(/\^3\b/g, '³')
    .replace(/\\left|\\right/g, '')
    .replace(/[{}]/g, '')
    .trim();
}

export async function buildWritingPdfBytes(
  pages: ProjectCanvasPage[],
  activePageId: string | null,
  images: StoredImageAsset[],
  options: WritingPdfExportOptions,
  fontBytes?: PdfFontBytes,
): Promise<Uint8Array> {
  const activePages = pages
    .filter((p) => p.deletedAt === null)
    .sort((a, b) => a.order - b.order);

  let targetPages: ProjectCanvasPage[];
  if (options.scope === 'current') {
    const found = activePages.find((p) => p.id === activePageId) ?? activePages[0];
    targetPages = found ? [found] : [];
  } else if (options.scope === 'selected') {
    const sel = new Set(options.selectedPageIds);
    targetPages = activePages.filter((p) => sel.has(p.id));
  } else {
    targetPages = activePages;
  }

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setCreator(options.appName || 'MathSpace Studio');
  const fonts: EmbeddedPdfFonts = await embedMathFonts(pdfDoc, fontBytes);
  const imageMap = new Map(images.map((img) => [img.id, img]));
  const [paperW, paperH] = getPaperSizePt(options.pageSize, options.orientation);
  const marginPt = mmToPt(Math.max(6, Math.min(30, options.marginMm)));

  if (targetPages.length === 0) {
    const emptyPage = pdfDoc.addPage([paperW, paperH]);
    emptyPage.drawText('No writing pages selected for export.', {
      x: marginPt,
      y: paperH - marginPt - 20,
      size: 13,
      font: fonts.bold,
      color: rgb(0.11, 0.14, 0.19),
    });
    return pdfDoc.save();
  }

  for (const page of targetPages) {
    const pdfPage = pdfDoc.addPage([paperW, paperH]);
    const bounds = computePageContentBounds(page);
    const contentW = Math.max(100, bounds.maxX - bounds.minX);
    const contentH = Math.max(100, bounds.maxY - bounds.minY);
    const availW = paperW - marginPt * 2;
    const availH = paperH - marginPt * 2 - 18;
    const scale = Math.min(availW / contentW, availH / contentH);
    const offsetX = marginPt + (availW - contentW * scale) / 2;
    const offsetY = marginPt + (availH - contentH * scale) / 2;

    const mapX = (x: number) => offsetX + (x - bounds.minX) * scale;
    const mapY = (y: number) => paperH - (marginPt + 18) - (y - bounds.minY) * scale - (availH - contentH * scale) / 2;

    // Header label (never overlaps page content)
    pdfPage.drawText(page.title, {
      x: marginPt,
      y: paperH - marginPt - 10,
      size: 9,
      font: fonts.bold,
      color: rgb(0.32, 0.37, 0.44),
    });

    // White page backing
    const bgHex = page.customTemplate?.backgroundColour || '#FFFFFF';
    pdfPage.drawRectangle({
      x: mapX(0),
      y: mapY(page.height),
      width: page.width * scale,
      height: page.height * scale,
      color: hexToRgb(bgHex, rgb(1, 1, 1)),
      borderColor: rgb(0.75, 0.8, 0.86),
      borderWidth: 0.6,
    });

    if (options.includeTemplate) {
      drawTemplateOnPdf(pdfPage, page, mapX, mapY, scale);
    }

    for (const sh of page.shapes) {
      drawShapeOnPdf(pdfPage, sh, mapX, mapY, scale);
    }
    for (const stroke of page.strokes) {
      drawStrokeOnPdf(pdfPage, stroke, mapX, mapY, scale);
    }

    for (const obj of page.objects) {
      const ox = mapX(obj.x);
      const oyTop = mapY(obj.y);
      const ow = obj.width * scale;
      const oh = obj.height * scale;

      if (obj.kind === 'text') {
        drawWrappedPdfText(pdfPage, obj.text, {
          x: ox + 4,
          y: oyTop - Math.max(8, obj.fontSize * scale),
          maxWidth: Math.max(30, ow - 8),
          font: fonts.regular,
          size: Math.max(6.5, obj.fontSize * scale),
          colour: hexToRgb(obj.colour),
        });
      } else if (obj.kind === 'equation') {
        const display = readableLatex(obj.latex);
        pdfPage.drawRectangle({
          x: ox,
          y: oyTop - oh,
          width: ow,
          height: oh,
          color: rgb(0.97, 0.98, 1),
          borderColor: rgb(0.72, 0.78, 0.88),
          borderWidth: 0.5,
        });
        drawWrappedPdfText(pdfPage, display || '(equation)', {
          x: ox + 6,
          y: oyTop - Math.max(10, obj.fontSize * 0.72 * scale),
          maxWidth: Math.max(30, ow - 12),
          font: fonts.bold,
          size: Math.max(8, obj.fontSize * 0.65 * scale),
          colour: hexToRgb(obj.colour),
        });
      } else if (obj.kind === 'table') {
        const rows = Math.max(1, obj.cells.length);
        const cols = Math.max(1, obj.cells[0]?.length ?? 1);
        const cellW = ow / cols;
        const cellH = oh / rows;
        for (let r = 0; r < rows; r += 1) {
          for (let c = 0; c < cols; c += 1) {
            const cx = ox + c * cellW;
            const cy = oyTop - (r + 1) * cellH;
            pdfPage.drawRectangle({
              x: cx,
              y: cy,
              width: cellW,
              height: cellH,
              color: r === 0 ? rgb(0.93, 0.95, 0.98) : undefined,
              borderColor: rgb(0.65, 0.71, 0.78),
              borderWidth: 0.5,
            });
            const cellText = obj.cells[r]?.[c] ?? '';
            pdfPage.drawText(cellText.slice(0, 40), {
              x: cx + 3,
              y: cy + cellH / 2 - 3,
              size: Math.max(6, Math.min(11, obj.fontSize * scale * 0.85)),
              font: r === 0 ? fonts.bold : fonts.regular,
              color: hexToRgb(obj.colour),
            });
          }
        }
      } else if (obj.kind === 'link') {
        pdfPage.drawText(`${obj.label} (${obj.url})`, {
          x: ox + 2,
          y: oyTop - 12,
          size: Math.max(7, 10 * scale),
          font: fonts.regular,
          color: hexToRgb(obj.colour, rgb(0.12, 0.31, 0.55)),
        });
      } else if (obj.kind === 'image') {
        const asset = imageMap.get(obj.imageId);
        if (asset) {
          const decoded = dataUrlToBytes(asset.dataUrl);
          if (decoded) {
            try {
              const embedded =
                decoded.mime === 'image/png'
                  ? await pdfDoc.embedPng(decoded.bytes)
                  : await pdfDoc.embedJpg(decoded.bytes);
              pdfPage.drawImage(embedded, {
                x: ox,
                y: oyTop - oh,
                width: ow,
                height: oh,
              });
            } catch {
              // Skip unreadable image bytes gracefully.
            }
          }
        }
      }
    }
    void offsetY;
  }

  return pdfDoc.save();
}
