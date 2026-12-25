import { PDFDocument, rgb } from 'pdf-lib';
import type { PdfAnnotationStore } from '../engines/pdf/types.ts';
import {
  drawWrappedPdfText,
  embedMathFonts,
  hexToRgb,
  type PdfFontBytes,
} from './pdfFonts.ts';
import { drawShapeOnPdf, drawStrokeOnPdf } from './writingPdfExporter.ts';

export interface AnnotatedPdfExportOptions {
  includeNoteSummaryPages: boolean;
  appName?: string;
}

/**
 * Exports an annotated Reference Studio PDF as a BRAND-NEW file using pdf-lib,
 * leaving the original ArrayBuffer in IndexedDB completely untouched.
 */
export async function buildAnnotatedReferencePdfBytes(
  originalBytes: ArrayBuffer | Uint8Array,
  annotations: PdfAnnotationStore | undefined,
  documentName: string,
  options: AnnotatedPdfExportOptions = { includeNoteSummaryPages: true },
  fontBytes?: PdfFontBytes,
): Promise<Uint8Array> {
  const inputBytes =
    originalBytes instanceof Uint8Array
      ? originalBytes
      : new Uint8Array(originalBytes.slice(0));

  let pdfDoc: PDFDocument;
  try {
    pdfDoc = await PDFDocument.load(inputBytes, { ignoreEncryption: false });
  } catch {
    throw new Error(
      'Could not export this PDF because it is password-protected or damaged.',
    );
  }

  pdfDoc.setCreator(options.appName || 'MathSpace Studio');
  const fonts = await embedMathFonts(pdfDoc, fontBytes);
  const pages = pdfDoc.getPages();
  const noteSummaryEntries: { pageNumber: number; text: string; colour: string }[] = [];

  for (let idx = 0; idx < pages.length; idx += 1) {
    const pageNum = idx + 1;
    const pageAnn = annotations?.pages[String(pageNum)];
    if (!pageAnn) continue;

    const pdfPage = pages[idx];
    const { height } = pdfPage.getSize();
    const mapX = (x: number) => x;
    const mapY = (y: number) => height - y;

    // Text highlights & underlines
    for (const markup of pageAnn.markups) {
      const col = hexToRgb(markup.colour, rgb(1, 0.9, 0.25));
      for (const rect of markup.rects) {
        if (markup.kind === 'underline') {
          const lineY = mapY(rect.y + rect.height);
          pdfPage.drawLine({
            start: { x: mapX(rect.x), y: lineY },
            end: { x: mapX(rect.x + rect.width), y: lineY },
            thickness: 1.5,
            color: col,
            opacity: Math.max(0.5, markup.opacity),
          });
        } else {
          pdfPage.drawRectangle({
            x: mapX(rect.x),
            y: mapY(rect.y + rect.height),
            width: Math.max(1, rect.width),
            height: Math.max(1, rect.height),
            color: col,
            opacity: Math.min(0.45, Math.max(0.15, markup.opacity)),
          });
        }
      }
    }

    // Shapes & ink strokes drawn with the exact same vector renderer as Writing Studio
    for (const shape of pageAnn.shapes) {
      drawShapeOnPdf(pdfPage, shape, mapX, mapY, 1);
    }
    for (const stroke of pageAnn.strokes) {
      drawStrokeOnPdf(pdfPage, stroke, mapX, mapY, 1);
    }

    // Sticky note badges on the PDF page
    for (let nIdx = 0; nIdx < pageAnn.notes.length; nIdx += 1) {
      const note = pageAnn.notes[nIdx];
      const badgeCol = hexToRgb(note.colour, rgb(0.95, 0.72, 0.14));
      const nx = mapX(note.x);
      const ny = mapY(note.y);
      pdfPage.drawRectangle({
        x: nx,
        y: ny - 14,
        width: 14,
        height: 14,
        color: badgeCol,
        borderColor: rgb(0.11, 0.14, 0.19),
        borderWidth: 0.6,
      });
      pdfPage.drawText(String(nIdx + 1), {
        x: nx + 4,
        y: ny - 10.5,
        size: 8.5,
        font: fonts.bold,
        color: rgb(0.11, 0.14, 0.19),
      });
      noteSummaryEntries.push({
        pageNumber: pageNum,
        text: note.text,
        colour: note.colour,
      });
    }
  }

  // Append clean readable note summary pages so every sticky note is accessible in any viewer
  if (options.includeNoteSummaryPages && noteSummaryEntries.length > 0) {
    let summaryPage = pdfDoc.addPage([595.28, 841.89]);
    let cursorY = 800;
    summaryPage.drawText(`Annotation Notes — ${documentName}`, {
      x: 42,
      y: cursorY,
      size: 14,
      font: fonts.bold,
      color: rgb(0.11, 0.14, 0.19),
    });
    cursorY -= 28;

    for (const item of noteSummaryEntries) {
      if (cursorY < 76) {
        summaryPage = pdfDoc.addPage([595.28, 841.89]);
        cursorY = 800;
      }
      summaryPage.drawText(`Page ${item.pageNumber}`, {
        x: 42,
        y: cursorY,
        size: 10,
        font: fonts.bold,
        color: hexToRgb(item.colour, rgb(0.12, 0.31, 0.55)),
      });
      cursorY -= 14;
      cursorY = drawWrappedPdfText(summaryPage, item.text, {
        x: 42,
        y: cursorY,
        maxWidth: 511,
        font: fonts.regular,
        size: 9.5,
        colour: rgb(0.11, 0.14, 0.19),
      });
      cursorY -= 14;
    }
  }

  return pdfDoc.save();
}
