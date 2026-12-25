import { describe, expect, it } from 'vitest';
import {
  clampMediaZoom,
  classifyReferenceMedia,
  computeMediaFitZoom,
  countMediaAnnotations,
  createEmptyMediaAnnotations,
  formatMediaTime,
  getTransformedDimensions,
  imageToViewPoint,
  isStorageQuotaError,
  normaliseMediaTransform,
  rotateMediaCcw,
  rotateMediaCw,
  sanitiseMediaAnnotations,
  toggleFlipH,
  toggleFlipV,
  viewToImagePoint,
} from '../src/engines/media/geometry.ts';
import { LARGE_MEDIA_WARNING_BYTES, type MediaTransform } from '../src/engines/media/types.ts';
import type { PdfRotation } from '../src/engines/pdf/types.ts';
import { createProjectRecord, migrateProjectRecord } from '../src/storage/projectModel.ts';

describe('Day 13: Media classification and unsupported format hints', () => {
  it('classifies PDFs, images, animated GIFs, video, and audio accurately', () => {
    expect(classifyReferenceMedia('textbook.pdf')).toMatchObject({
      kind: 'pdf',
      mimeType: 'application/pdf',
      isGif: false,
    });
    expect(classifyReferenceMedia('diagram.png')).toMatchObject({
      kind: 'image',
      mimeType: 'image/png',
      isGif: false,
    });
    expect(classifyReferenceMedia('motion.gif')).toMatchObject({
      kind: 'image',
      mimeType: 'image/gif',
      isGif: true,
    });
    expect(classifyReferenceMedia('photo.JPG')).toMatchObject({
      kind: 'image',
      mimeType: 'image/jpeg',
    });
    expect(classifyReferenceMedia('clip.webp')).toMatchObject({
      kind: 'image',
      mimeType: 'image/webp',
    });
    expect(classifyReferenceMedia('lesson.mp4')).toMatchObject({
      kind: 'video',
      mimeType: 'video/mp4',
    });
    expect(classifyReferenceMedia('demo.webm')).toMatchObject({
      kind: 'video',
      mimeType: 'video/webm',
    });
    expect(classifyReferenceMedia('lecture.mp3')).toMatchObject({
      kind: 'audio',
      mimeType: 'audio/mpeg',
    });
    expect(classifyReferenceMedia('waveform.wav')).toMatchObject({
      kind: 'audio',
      mimeType: 'audio/wav',
    });
    expect(classifyReferenceMedia('notes.ogg')).toMatchObject({
      kind: 'audio',
      mimeType: 'audio/ogg',
    });
  });

  it('explains unsupported file formats with actionable conversion hints', () => {
    const avi = classifyReferenceMedia('old_video.avi');
    expect(avi.kind).toBe('unsupported');
    expect(avi.unsupportedReason).toMatch(/MP4 \(H\.264\)|WebM/i);

    const heic = classifyReferenceMedia('iphone.heic');
    expect(heic.kind).toBe('unsupported');
    expect(heic.unsupportedReason).toMatch(/PNG or JPEG/i);

    const docx = classifyReferenceMedia('worksheet.docx');
    expect(docx.kind).toBe('unsupported');
    expect(docx.unsupportedReason).toMatch(/Export as PDF/i);

    const unknown = classifyReferenceMedia('archive.bin', 'application/octet-stream');
    expect(unknown.kind).toBe('unsupported');
    expect(unknown.unsupportedReason).toContain('MP4 (H.264)');
  });

  it('sets the large-file warning threshold to exactly 200 MB', () => {
    expect(LARGE_MEDIA_WARNING_BYTES).toBe(200 * 1024 * 1024);
  });

  it('detects browser storage quota errors cleanly', () => {
    expect(isStorageQuotaError({ name: 'QuotaExceededError', message: 'Quota exceeded' })).toBe(true);
    expect(isStorageQuotaError({ name: 'NS_ERROR_DOM_QUOTA_REACHED', message: '' })).toBe(true);
    expect(isStorageQuotaError(new Error('Storage is full'))).toBe(true);
    expect(isStorageQuotaError(new Error('Network offline'))).toBe(false);
    expect(isStorageQuotaError(null)).toBe(false);
  });
});

describe('Day 13: Image & GIF affine alignment across rotate, flip, and zoom', () => {
  const rotations: PdfRotation[] = [0, 90, 180, 270];
  const flips = [false, true];
  const zooms = [0.25, 0.75, 1, 1.5, 3.2];
  const samplePoints = [
    { x: 0, y: 0 },
    { x: 123.4, y: 56.7 },
    { x: 400, y: 300 },
    { x: 799, y: 599 },
  ];

  it('inverts imageToViewPoint and viewToImagePoint accurately for every rotate/flip/zoom state', () => {
    const natW = 800;
    const natH = 600;

    for (const rotation of rotations) {
      for (const flipH of flips) {
        for (const flipV of flips) {
          const transform: MediaTransform = { rotation, flipH, flipV };
          for (const zoom of zooms) {
            for (const pt of samplePoints) {
              const viewPt = imageToViewPoint(pt, natW, natH, zoom, transform);
              const roundTrip = viewToImagePoint(viewPt, natW, natH, zoom, transform);
              expect(roundTrip.x).toBeCloseTo(pt.x, 6);
              expect(roundTrip.y).toBeCloseTo(pt.y, 6);
            }
          }
        }
      }
    }
  });

  it('keeps the image centre fixed and swaps dimensions on 90° and 270° rotations', () => {
    const natW = 1200;
    const natH = 600;
    expect(getTransformedDimensions(natW, natH, 0)).toEqual({ width: 1200, height: 600 });
    expect(getTransformedDimensions(natW, natH, 90)).toEqual({ width: 600, height: 1200 });
    expect(getTransformedDimensions(natW, natH, 180)).toEqual({ width: 1200, height: 600 });
    expect(getTransformedDimensions(natW, natH, 270)).toEqual({ width: 600, height: 1200 });

    const rotatedCentre = imageToViewPoint(
      { x: natW / 2, y: natH / 2 },
      natW,
      natH,
      1,
      { rotation: 90, flipH: true, flipV: false },
    );
    expect(rotatedCentre.x).toBeCloseTo(300, 6);
    expect(rotatedCentre.y).toBeCloseTo(600, 6);
  });

  it('rotates clockwise/anticlockwise, flips, and computes fit-screen / fit-width zoom', () => {
    let t = normaliseMediaTransform({ rotation: 45 as PdfRotation });
    expect(t).toEqual({ rotation: 0, flipH: false, flipV: false });
    t = rotateMediaCw(t);
    expect(t.rotation).toBe(90);
    t = rotateMediaCcw(t);
    expect(t.rotation).toBe(0);
    t = toggleFlipH(toggleFlipV(t));
    expect(t).toEqual({ rotation: 0, flipH: true, flipV: true });

    const fitScreen = computeMediaFitZoom(2000, 1000, 0, 1048, 848, 'fit-screen');
    expect(fitScreen).toBeCloseTo(0.5, 3);
    const fitWidth = computeMediaFitZoom(2000, 1000, 90, 1048, 848, 'fit-width');
    expect(fitWidth).toBeCloseTo(1, 3);
    expect(clampMediaZoom(99)).toBe(8);
    expect(clampMediaZoom(0.01)).toBe(0.1);
  });
});

describe('Day 13: Media time formatting, annotation sanitisation, and migration', () => {
  it('formats media playback timestamps cleanly', () => {
    expect(formatMediaTime(0)).toBe('0:00');
    expect(formatMediaTime(-5)).toBe('0:00');
    expect(formatMediaTime(Number.NaN)).toBe('0:00');
    expect(formatMediaTime(65.9)).toBe('1:05');
    expect(formatMediaTime(3661)).toBe('1:01:01');
  });

  it('sanitises and counts media annotations safely', () => {
    expect(countMediaAnnotations(createEmptyMediaAnnotations())).toBe(0);
    const cleaned = sanitiseMediaAnnotations({
      strokes: [{ id: 's1' }],
      shapes: [],
      labels: [
        { id: 'l1', x: 50, y: 60, text: 'Vertex A', colour: '#B93A30', fontSize: 16, createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 'l2', x: 10, y: 10, text: '   ' },
      ],
    });
    expect(cleaned.labels).toHaveLength(1);
    expect(cleaned.labels[0].text).toBe('Vertex A');
    expect(countMediaAnnotations(cleaned)).toBe(2);
  });

  it('preserves Day 13 reference media metadata and page backgroundImageId across migration', () => {
    const base = createProjectRecord({ title: 'Media Test' });
    const migrated = migrateProjectRecord({
      ...base,
      canvasPages: base.canvasPages.map((p, idx) =>
        idx === 0 ? { ...p, backgroundImageId: 'img-bg-1' } : p,
      ),
      referenceFiles: [
        {
          id: 'media-1',
          name: 'wave.gif',
          mimeType: 'image/gif',
          size: 4096,
          addedAt: '2026-01-01T00:00:00.000Z',
          mediaKind: 'image',
          naturalWidth: 640,
          naturalHeight: 480,
          rotation: 90,
          flipH: true,
          flipV: false,
          mediaAnnotations: {
            strokes: [],
            shapes: [],
            labels: [
              {
                id: 'lbl-1',
                x: 120,
                y: 80,
                text: 'Amplitude',
                colour: '#1F4E8C',
                fontSize: 14,
                createdAt: '2026-01-01T00:00:00.000Z',
              },
            ],
          },
        },
      ],
    });

    expect(migrated.canvasPages[0].backgroundImageId).toBe('img-bg-1');
    expect(migrated.referenceFiles[0]).toMatchObject({
      mediaKind: 'image',
      naturalWidth: 640,
      naturalHeight: 480,
      rotation: 90,
      flipH: true,
      flipV: false,
    });
    expect(migrated.referenceFiles[0].mediaAnnotations?.labels[0].text).toBe('Amplitude');
  });
});
