import type { PdfPageTextEntry, PdfSearchMatch } from './types.ts';

/**
 * Pure text search across extracted PDF page text entries.
 * Reports whether the document appears to be a scanned PDF with no searchable text.
 */
export function isScannedPdf(pages: PdfPageTextEntry[]): boolean {
  if (pages.length === 0) return false;
  return pages.every((p) => !p.hasText || p.fullText.trim().length === 0);
}

export function searchPdfPages(
  pages: PdfPageTextEntry[],
  query: string,
  maxMatches = 500,
): { matches: PdfSearchMatch[]; scannedNoText: boolean } {
  const scannedNoText = isScannedPdf(pages);
  const needle = query.trim().toLowerCase();
  if (!needle || scannedNoText) {
    return { matches: [], scannedNoText };
  }

  const matches: PdfSearchMatch[] = [];
  for (const page of pages) {
    if (!page.fullText) continue;
    const hay = page.fullText.toLowerCase();
    let idx = 0;
    let itemIdx = 0;
    while (idx < hay.length && matches.length < maxMatches) {
      const found = hay.indexOf(needle, idx);
      if (found === -1) break;
      const start = Math.max(0, found - 28);
      const end = Math.min(page.fullText.length, found + needle.length + 28);
      const snippet = page.fullText.slice(start, end).replace(/\s+/g, ' ').trim();
      matches.push({
        id: `m-${page.pageNumber}-${itemIdx}`,
        pageNumber: page.pageNumber,
        itemIndex: itemIdx,
        startOffset: found,
        endOffset: found + needle.length,
        snippet,
      });
      itemIdx += 1;
      idx = found + Math.max(1, needle.length);
    }
    if (matches.length >= maxMatches) break;
  }

  return { matches, scannedNoText: false };
}

/**
 * Computes which page numbers should be mounted/rendered given a visible page range
 * and overscan buffer so 100+ page PDFs scroll smoothly with bounded memory.
 */
export function computeVisiblePageWindow(
  totalPages: number,
  firstVisiblePage: number,
  lastVisiblePage: number,
  overscan = 2,
): number[] {
  if (totalPages <= 0) return [];
  const start = Math.max(1, firstVisiblePage - overscan);
  const end = Math.min(totalPages, lastVisiblePage + overscan);
  const pages: number[] = [];
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  return pages;
}

/**
 * Classifies pdfjs-dist errors into clear, actionable user-facing messages.
 */
export function classifyPdfLoadError(err: unknown): {
  kind: 'password' | 'corrupt' | 'unknown';
  message: string;
} {
  const e = err as { name?: string; message?: string; code?: number } | null;
  const name = e?.name ?? '';
  const msg = (e?.message ?? '').toLowerCase();

  if (name === 'PasswordException' || msg.includes('password')) {
    const incorrect = e?.code === 2 || msg.includes('incorrect');
    return {
      kind: 'password',
      message: incorrect
        ? 'That password was incorrect. Please try again.'
        : 'This PDF is password-protected. Enter the password to open it.',
    };
  }
  if (
    name === 'InvalidPDFException' ||
    name === 'FormatError' ||
    msg.includes('invalid pdf') ||
    msg.includes('corrupt') ||
    msg.includes('not a pdf')
  ) {
    return {
      kind: 'corrupt',
      message:
        'This file appears to be damaged or is not a valid PDF document. Try opening a different copy.',
    };
  }
  return {
    kind: 'unknown',
    message: e?.message || 'Unable to open this PDF file locally.',
  };
}
