import type { PdfRotation } from '../pdf/types.ts';
import type { CanvasShape, InkStroke } from '../../types/index.ts';

export type ReferenceMediaKind = 'pdf' | 'image' | 'audio' | 'video';

export type MediaToolId =
  | 'pan'
  | 'pen'
  | 'pencil'
  | 'highlighter'
  | 'eraser'
  | 'lasso'
  | 'shape'
  | 'line'
  | 'arrow'
  | 'label';

export interface MediaPoint {
  x: number;
  y: number;
}

export interface MediaTransform {
  rotation: PdfRotation;
  flipH: boolean;
  flipV: boolean;
}

export interface MediaLabel {
  id: string;
  x: number;
  y: number;
  text: string;
  colour: string;
  fontSize: number;
  createdAt: string;
}

/**
 * Stored in canonical unrotated, unflipped natural image coordinates
 * so drawings, shapes, and labels stay aligned after zoom, rotate, and flip.
 */
export interface MediaAnnotationStore {
  strokes: InkStroke[];
  shapes: CanvasShape[];
  labels: MediaLabel[];
}

export interface MediaClassification {
  kind: ReferenceMediaKind | 'unsupported';
  mimeType: string;
  isGif: boolean;
  extension: string;
  formatLabel: string;
  unsupportedReason?: string;
}

export const LARGE_MEDIA_WARNING_BYTES = 200 * 1024 * 1024; // 200 MB
export const MIN_MEDIA_ZOOM = 0.1;
export const MAX_MEDIA_ZOOM = 8.0;

export const PLAYBACK_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export const ACCEPTED_REFERENCE_INPUT =
  '.pdf,.png,.jpg,.jpeg,.gif,.webp,.svg,.bmp,.mp4,.m4v,.webm,.ogv,.mp3,.wav,.ogg,.m4a,.aac,.flac,application/pdf,image/*,video/mp4,video/webm,video/ogg,audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/flac';
