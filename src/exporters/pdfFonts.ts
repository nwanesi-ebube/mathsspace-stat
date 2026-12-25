import fontkit from '@pdf-lib/fontkit';
import { rgb, type PDFDocument, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';

/** Exact physical conversion constants (72 PDF points per inch, 25.4 mm per inch). */
export const MM_TO_PT = 72 / 25.4;
export const CM_TO_PT = 72 / 2.54; // 28.346456692913385 pt = exact 1.000 cm at 100% print scale

export function mmToPt(mm: number): number {
  return mm * MM_TO_PT;
}

export function cmToPt(cm: number): number {
  return cm * CM_TO_PT;
}

export type ExportPaperPreset = 'A4' | 'A3';
export type ExportPaperOrientation = 'portrait' | 'landscape';

export function getPaperSizeMm(
  preset: ExportPaperPreset,
  orientation: ExportPaperOrientation,
): { widthMm: number; heightMm: number } {
  const base =
    preset === 'A3' ? { widthMm: 297, heightMm: 420 } : { widthMm: 210, heightMm: 297 };
  return orientation === 'landscape'
    ? { widthMm: base.heightMm, heightMm: base.widthMm }
    : base;
}

export function getPaperSizePt(
  preset: ExportPaperPreset,
  orientation: ExportPaperOrientation,
): [number, number] {
  const mm = getPaperSizeMm(preset, orientation);
  return [mmToPt(mm.widthMm), mmToPt(mm.heightMm)];
}

export function hexToRgb(hex: string, fallback: RGB = rgb(0.11, 0.14, 0.19)): RGB {
  if (!hex || typeof hex !== 'string') return fallback;
  const clean = hex.trim().replace(/^#/, '');
  const expanded =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) return fallback;
  const r = parseInt(expanded.slice(0, 2), 16) / 255;
  const g = parseInt(expanded.slice(2, 4), 16) / 255;
  const b = parseInt(expanded.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

export interface PdfFontBytes {
  regular: Uint8Array;
  bold: Uint8Array;
}

export interface EmbeddedPdfFonts {
  regular: PDFFont;
  bold: PDFFont;
}

let cachedFontBytes: PdfFontBytes | null = null;

/**
 * Fetches locally bundled DejaVu Sans TTF fonts from /fonts/pdf/ (zero CDN).
 * Contains full math glyph coverage: Σ, σ, √, ≤, ≥, π, ⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻, ×, ÷, −, ±, ≠, ≈, ∞, °, α, β, θ, μ, Δ.
 */
export async function loadBundledPdfFontBytes(): Promise<PdfFontBytes> {
  if (cachedFontBytes) return cachedFontBytes;
  const [regularRes, boldRes] = await Promise.all([
    fetch('/fonts/pdf/DejaVuSans.ttf'),
    fetch('/fonts/pdf/DejaVuSans-Bold.ttf'),
  ]);
  if (!regularRes.ok || !boldRes.ok) {
    throw new Error('Could not load bundled offline PDF fonts.');
  }
  const [regularBuf, boldBuf] = await Promise.all([
    regularRes.arrayBuffer(),
    boldRes.arrayBuffer(),
  ]);
  cachedFontBytes = {
    regular: new Uint8Array(regularBuf),
    bold: new Uint8Array(boldBuf),
  };
  return cachedFontBytes;
}

export async function embedMathFonts(
  pdfDoc: PDFDocument,
  suppliedBytes?: PdfFontBytes,
): Promise<EmbeddedPdfFonts> {
  pdfDoc.registerFontkit(fontkit);
  const bytes = suppliedBytes ?? (await loadBundledPdfFontBytes());
  const [regular, bold] = await Promise.all([
    pdfDoc.embedFont(bytes.regular, { subset: true }),
    pdfDoc.embedFont(bytes.bold, { subset: true }),
  ]);
  return { regular, bold };
}

/**
 * Sanitises text only for control characters that TTF fonts cannot lay out on a single line.
 * Preserves all Unicode math glyphs (σ, Σ, √, ≤, ≥, π, superscripts, etc.).
 */
export function sanitisePdfLine(text: string): string {
  return String(text ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\t/g, '  ')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
}

/** Wraps text strictly inside `maxWidth` using real font glyph metrics. */
export function wrapTextForPdf(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string[] {
  const safe = sanitisePdfLine(text);
  if (!safe) return [''];
  if (maxWidth <= 20) return [safe];
  const words = safe.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  const pushLongToken = (token: string) => {
    let chunk = '';
    for (const ch of token) {
      const candidate = chunk + ch;
      if (chunk && font.widthOfTextAtSize(candidate, size) > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = candidate;
      }
    }
    if (chunk) current = chunk;
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else if (!current) {
      pushLongToken(word);
    } else {
      lines.push(current);
      current = '';
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        current = word;
      } else {
        pushLongToken(word);
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

export function drawWrappedPdfText(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    y: number;
    maxWidth: number;
    font: PDFFont;
    size: number;
    lineHeight?: number;
    colour?: RGB;
  },
): number {
  const lineHeight = options.lineHeight ?? options.size * 1.35;
  const colour = options.colour ?? rgb(0.11, 0.14, 0.19);
  const lines = wrapTextForPdf(text, options.font, options.size, options.maxWidth);
  let cursorY = options.y;
  for (const line of lines) {
    page.drawText(line, {
      x: options.x,
      y: cursorY,
      size: options.size,
      font: options.font,
      color: colour,
    });
    cursorY -= lineHeight;
  }
  return cursorY;
}
