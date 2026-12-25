import type { CanvasShape, InkStroke } from '../../types/index.ts';

export type PdfRotation = 0 | 90 | 180 | 270;

export type PdfToolId =
  | 'select-text'
  | 'pen'
  | 'pencil'
  | 'highlighter'
  | 'eraser'
  | 'lasso'
  | 'shape'
  | 'line'
  | 'arrow'
  | 'note';

export type PdfMarkupKind = 'highlight' | 'underline';

/**
 * Normalised rectangle in unrotated, unscaled PDF page coordinates (top-left origin, PDF points).
 */
export interface PdfRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfPoint {
  x: number;
  y: number;
}

export interface PdfTextMarkup {
  id: string;
  kind: PdfMarkupKind;
  rects: PdfRect[];
  colour: string;
  opacity: number;
  text: string;
  createdAt: string;
}

export interface PdfTextNote {
  id: string;
  x: number;
  y: number;
  text: string;
  colour: string;
  createdAt: string;
}

/**
 * Per-page annotations stored strictly in unrotated PDF user-space points (top-left origin)
 * separate from the original PDF binary bytes so the original file is never modified.
 */
export interface PdfPageAnnotations {
  strokes: InkStroke[];
  shapes: CanvasShape[];
  markups: PdfTextMarkup[];
  notes: PdfTextNote[];
}

export interface PdfAnnotationStore {
  /** Keyed by 1-based page number string, e.g. "1", "2". */
  pages: Record<string, PdfPageAnnotations>;
}

export interface StoredPdfAsset {
  id: string;
  projectId: string;
  name: string;
  mimeType: string;
  size: number;
  data: ArrayBuffer;
  addedAt: string;
}

export interface PdfSearchMatch {
  id: string;
  pageNumber: number;
  itemIndex: number;
  startOffset: number;
  endOffset: number;
  snippet: string;
}

export interface PdfPageTextEntry {
  pageNumber: number;
  fullText: string;
  hasText: boolean;
}

export const MIN_PDF_ZOOM = 0.25;
export const MAX_PDF_ZOOM = 4.0;
