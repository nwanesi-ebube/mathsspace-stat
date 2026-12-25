import type { PdfRotation } from '../pdf/types.ts';
import type {
  MediaAnnotationStore,
  MediaClassification,
  MediaLabel,
  MediaPoint,
  MediaTransform,
} from './types.ts';
import { MAX_MEDIA_ZOOM, MIN_MEDIA_ZOOM } from './types.ts';

const IMAGE_EXT_MIME: Record<string, { mime: string; label: string }> = {
  '.png': { mime: 'image/png', label: 'PNG image' },
  '.jpg': { mime: 'image/jpeg', label: 'JPEG image' },
  '.jpeg': { mime: 'image/jpeg', label: 'JPEG image' },
  '.gif': { mime: 'image/gif', label: 'Animated GIF' },
  '.webp': { mime: 'image/webp', label: 'WebP image' },
  '.svg': { mime: 'image/svg+xml', label: 'SVG image' },
  '.bmp': { mime: 'image/bmp', label: 'BMP image' },
};

const VIDEO_EXT_MIME: Record<string, { mime: string; label: string }> = {
  '.mp4': { mime: 'video/mp4', label: 'MP4 video' },
  '.m4v': { mime: 'video/mp4', label: 'M4V video' },
  '.webm': { mime: 'video/webm', label: 'WebM video' },
  '.ogv': { mime: 'video/ogg', label: 'OGG video' },
};

const AUDIO_EXT_MIME: Record<string, { mime: string; label: string }> = {
  '.mp3': { mime: 'audio/mpeg', label: 'MP3 audio' },
  '.wav': { mime: 'audio/wav', label: 'WAV audio' },
  '.ogg': { mime: 'audio/ogg', label: 'OGG audio' },
  '.oga': { mime: 'audio/ogg', label: 'OGG audio' },
  '.m4a': { mime: 'audio/mp4', label: 'M4A audio' },
  '.aac': { mime: 'audio/aac', label: 'AAC audio' },
  '.flac': { mime: 'audio/flac', label: 'FLAC audio' },
};

const UNSUPPORTED_HINTS: Record<string, string> = {
  '.avi': 'AVI files are not supported by browsers. Convert to MP4 (H.264) or WebM first.',
  '.wmv': 'WMV files are not supported by browsers. Convert to MP4 (H.264) or WebM first.',
  '.mkv': 'MKV containers are rarely supported in browsers. Convert to MP4 (H.264) or WebM.',
  '.mov': 'QuickTime MOV files may use codecs browsers cannot decode. Convert to MP4 (H.264).',
  '.heic': 'HEIC images are not widely supported across browsers. Export as PNG or JPEG first.',
  '.heif': 'HEIF images are not widely supported across browsers. Export as PNG or JPEG first.',
  '.tiff': 'TIFF images are not supported by browsers. Convert to PNG or JPEG first.',
  '.tif': 'TIFF images are not supported by browsers. Convert to PNG or JPEG first.',
  '.psd': 'Photoshop PSD files cannot be viewed directly. Export as PNG or JPEG first.',
  '.wma': 'WMA audio is not supported by browsers. Convert to MP3, WAV, or OGG first.',
  '.docx': 'Word documents cannot be opened in Reference Studio. Export as PDF first.',
  '.pptx': 'PowerPoint files cannot be opened in Reference Studio. Export as PDF first.',
};

function getLowerExtension(filename: string): string {
  const clean = filename.trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot) : '';
}

export function classifyReferenceMedia(filename: string, rawMimeType?: string): MediaClassification {
  const ext = getLowerExtension(filename);
  const mime = (rawMimeType ?? '').trim().toLowerCase();

  if (ext === '.pdf' || mime === 'application/pdf') {
    return {
      kind: 'pdf',
      mimeType: 'application/pdf',
      isGif: false,
      extension: ext || '.pdf',
      formatLabel: 'PDF document',
    };
  }

  if (IMAGE_EXT_MIME[ext]) {
    const info = IMAGE_EXT_MIME[ext];
    const resolvedMime = mime.startsWith('image/') ? mime : info.mime;
    return {
      kind: 'image',
      mimeType: resolvedMime,
      isGif: ext === '.gif' || resolvedMime === 'image/gif',
      extension: ext,
      formatLabel: info.label,
    };
  }

  if (VIDEO_EXT_MIME[ext]) {
    const info = VIDEO_EXT_MIME[ext];
    return {
      kind: 'video',
      mimeType: mime.startsWith('video/') ? mime : info.mime,
      isGif: false,
      extension: ext,
      formatLabel: info.label,
    };
  }

  if (AUDIO_EXT_MIME[ext]) {
    const info = AUDIO_EXT_MIME[ext];
    return {
      kind: 'audio',
      mimeType: mime.startsWith('audio/') ? mime : info.mime,
      isGif: false,
      extension: ext,
      formatLabel: info.label,
    };
  }

  // Fallback on explicit browser-compatible MIME types if filename has no extension.
  if (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/gif' ||
    mime === 'image/webp' ||
    mime === 'image/svg+xml' ||
    mime === 'image/bmp'
  ) {
    return {
      kind: 'image',
      mimeType: mime,
      isGif: mime === 'image/gif',
      extension: ext,
      formatLabel: mime === 'image/gif' ? 'Animated GIF' : 'Image',
    };
  }
  if (mime === 'video/mp4' || mime === 'video/webm' || mime === 'video/ogg') {
    return {
      kind: 'video',
      mimeType: mime,
      isGif: false,
      extension: ext,
      formatLabel: 'Video',
    };
  }
  if (
    mime === 'audio/mpeg' ||
    mime === 'audio/mp3' ||
    mime === 'audio/wav' ||
    mime === 'audio/x-wav' ||
    mime === 'audio/ogg' ||
    mime === 'audio/mp4' ||
    mime === 'audio/aac' ||
    mime === 'audio/flac'
  ) {
    return {
      kind: 'audio',
      mimeType: mime,
      isGif: false,
      extension: ext,
      formatLabel: 'Audio',
    };
  }

  const specificHint = UNSUPPORTED_HINTS[ext];
  const fallbackHint =
    `"${filename}" (${ext || mime || 'unknown format'}) is not supported here. ` +
    'Supported formats: PDF, PNG, JPEG, GIF, WebP, SVG, BMP, MP4 (H.264), WebM, MP3, WAV, OGG, M4A, and FLAC.';

  return {
    kind: 'unsupported',
    mimeType: mime || 'application/octet-stream',
    isGif: false,
    extension: ext,
    formatLabel: 'Unsupported file',
    unsupportedReason: specificHint ? `${specificHint} ${fallbackHint}` : fallbackHint,
  };
}

export function isStorageQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String(err.name) : '';
  const msg = 'message' in err ? String(err.message).toLowerCase() : '';
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    msg.includes('quota') ||
    msg.includes('storage is full') ||
    msg.includes('disk full')
  );
}

export function normaliseMediaTransform(raw?: Partial<MediaTransform>): MediaTransform {
  const rot = raw?.rotation ?? 0;
  const snapped: PdfRotation =
    rot === 90 || rot === 180 || rot === 270 ? rot : 0;
  return {
    rotation: snapped,
    flipH: Boolean(raw?.flipH),
    flipV: Boolean(raw?.flipV),
  };
}

export function rotateMediaCw(t: MediaTransform): MediaTransform {
  return { ...t, rotation: (((t.rotation + 90) % 360) as PdfRotation) };
}

export function rotateMediaCcw(t: MediaTransform): MediaTransform {
  return { ...t, rotation: (((t.rotation + 270) % 360) as PdfRotation) };
}

export function toggleFlipH(t: MediaTransform): MediaTransform {
  return { ...t, flipH: !t.flipH };
}

export function toggleFlipV(t: MediaTransform): MediaTransform {
  return { ...t, flipV: !t.flipV };
}

export function getTransformedDimensions(
  naturalWidth: number,
  naturalHeight: number,
  rotation: PdfRotation,
): { width: number; height: number } {
  const w = Math.max(1, naturalWidth);
  const h = Math.max(1, naturalHeight);
  return rotation === 90 || rotation === 270 ? { width: h, height: w } : { width: w, height: h };
}

export function clampMediaZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(MIN_MEDIA_ZOOM, Math.min(MAX_MEDIA_ZOOM, Math.round(zoom * 1000) / 1000));
}

export function computeMediaFitZoom(
  naturalWidth: number,
  naturalHeight: number,
  rotation: PdfRotation,
  containerWidth: number,
  containerHeight: number,
  mode: 'fit-screen' | 'fit-width',
): number {
  const dims = getTransformedDimensions(naturalWidth, naturalHeight, rotation);
  const availW = Math.max(120, containerWidth - 48);
  const availH = Math.max(120, containerHeight - 48);
  const scaleW = availW / dims.width;
  if (mode === 'fit-width') {
    return clampMediaZoom(scaleW);
  }
  const scaleH = availH / dims.height;
  return clampMediaZoom(Math.min(scaleW, scaleH));
}

/**
 * Exact invertible 2D affine matrix coefficients (a, b, c, d, e, f) mapping
 * canonical unrotated, unflipped natural image coordinates (ix, iy) into
 * display/view pixel coordinates (vx, vy):
 *   vx = a * ix + c * iy + e
 *   vy = b * ix + d * iy + f
 *
 * Transform order around image centre:
 *   1. Centre at origin: T(-w/2, -h/2)
 *   2. Flip horizontally / vertically: S(flipH ? -1 : 1, flipV ? -1 : 1)
 *   3. Rotate clockwise by rotation degrees: R(rotation)
 *   4. Scale by zoom: S(zoom, zoom)
 *   5. Translate to transformed box centre: T(viewW/2, viewH/2)
 *
 * This matches CSS:
 *   transform: translate(viewW/2, viewH/2) scale(zoom) rotate(rot) scale(sx, sy) translate(-w/2, -h/2)
 * so the <img>/GIF, Canvas ink layer, and HTML label layer stay aligned to sub-pixel precision.
 */
export function getImageToViewMatrix(
  naturalWidth: number,
  naturalHeight: number,
  zoom: number,
  transform: MediaTransform,
): { a: number; b: number; c: number; d: number; e: number; f: number } {
  const w = Math.max(1, naturalWidth);
  const h = Math.max(1, naturalHeight);
  const z = clampMediaZoom(zoom);
  const sx = transform.flipH ? -1 : 1;
  const sy = transform.flipV ? -1 : 1;
  const dims = getTransformedDimensions(w, h, transform.rotation);
  const outCx = (dims.width * z) / 2;
  const outCy = (dims.height * z) / 2;
  const cx = w / 2;
  const cy = h / 2;

  let cos = 1;
  let sin = 0;
  if (transform.rotation === 90) {
    cos = 0;
    sin = 1;
  } else if (transform.rotation === 180) {
    cos = -1;
    sin = 0;
  } else if (transform.rotation === 270) {
    cos = 0;
    sin = -1;
  }

  // R * S(sx, sy) * z
  const a = z * cos * sx;
  const b = z * sin * sx;
  const c = -z * sin * sy;
  const d = z * cos * sy;
  const e = outCx - (a * cx + c * cy);
  const f = outCy - (b * cx + d * cy);
  return { a, b, c, d, e, f };
}

export function imageToViewPoint(
  pt: MediaPoint,
  naturalWidth: number,
  naturalHeight: number,
  zoom: number,
  transform: MediaTransform,
): MediaPoint {
  const m = getImageToViewMatrix(naturalWidth, naturalHeight, zoom, transform);
  return {
    x: m.a * pt.x + m.c * pt.y + m.e,
    y: m.b * pt.x + m.d * pt.y + m.f,
  };
}

export function viewToImagePoint(
  pt: MediaPoint,
  naturalWidth: number,
  naturalHeight: number,
  zoom: number,
  transform: MediaTransform,
): MediaPoint {
  const m = getImageToViewMatrix(naturalWidth, naturalHeight, zoom, transform);
  const det = m.a * m.d - m.b * m.c;
  if (Math.abs(det) < 1e-12) return { x: 0, y: 0 };
  const dx = pt.x - m.e;
  const dy = pt.y - m.f;
  return {
    x: (m.d * dx - m.c * dy) / det,
    y: (-m.b * dx + m.a * dy) / det,
  };
}

export function formatMediaTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${ss}`;
  }
  return `${mins}:${ss}`;
}

export function createEmptyMediaAnnotations(): MediaAnnotationStore {
  return { strokes: [], shapes: [], labels: [] };
}

export function countMediaAnnotations(store?: MediaAnnotationStore | null): number {
  if (!store) return 0;
  return store.strokes.length + store.shapes.length + store.labels.length;
}

export function sanitiseMediaAnnotations(raw: unknown): MediaAnnotationStore {
  if (!raw || typeof raw !== 'object') return createEmptyMediaAnnotations();
  const obj = raw as Record<string, unknown>;
  const labels: MediaLabel[] = Array.isArray(obj.labels)
    ? obj.labels
        .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
        .map((l, idx) => ({
          id: typeof l.id === 'string' && l.id ? l.id : `mlbl-${idx}`,
          x: typeof l.x === 'number' && Number.isFinite(l.x) ? l.x : 0,
          y: typeof l.y === 'number' && Number.isFinite(l.y) ? l.y : 0,
          text: typeof l.text === 'string' ? l.text.slice(0, 500) : '',
          colour: typeof l.colour === 'string' && l.colour ? l.colour : '#1F4E8C',
          fontSize:
            typeof l.fontSize === 'number' && Number.isFinite(l.fontSize)
              ? Math.max(10, Math.min(48, l.fontSize))
              : 14,
          createdAt: typeof l.createdAt === 'string' ? l.createdAt : new Date().toISOString(),
        }))
        .filter((l) => l.text.trim().length > 0)
    : [];

  return {
    strokes: Array.isArray(obj.strokes) ? (obj.strokes as MediaAnnotationStore['strokes']) : [],
    shapes: Array.isArray(obj.shapes) ? (obj.shapes as MediaAnnotationStore['shapes']) : [],
    labels,
  };
}
