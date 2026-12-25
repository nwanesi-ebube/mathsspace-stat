import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  clampPdfZoom,
  computePdfFitZoom,
  countPdfAnnotations,
  getPdfToViewMatrix,
  getRotatedPageSize,
  normalisePdfRotation,
  pdfPointToViewPoint,
  pdfRectToViewRect,
  rotatePdfClockwise,
  rotatePdfCounterClockwise,
  sanitisePdfAnnotationStore,
  viewPointToPdfPoint,
  viewRectToPdfRect,
} from '../src/engines/pdf/coordinates.ts';
import {
  classifyPdfLoadError,
  computeVisiblePageWindow,
  isScannedPdf,
  searchPdfPages,
} from '../src/engines/pdf/search.ts';
import type { PdfRotation } from '../src/engines/pdf/types.ts';
import { createIndexedDbAdapter } from '../src/storage/indexedDbAdapter.ts';
import { createProjectRecord } from '../src/storage/projectModel.ts';

describe('Day 12: Reference Studio (PDF) Engine & Storage', () => {
  it('round-trips PDF coordinates and rectangles across all 4 rotations and zoom levels', () => {
    const W = 595.28;
    const H = 841.89;
    const rotations: PdfRotation[] = [0, 90, 180, 270];
    const zooms = [0.5, 1, 1.75, 3.2];
    const samplePt = { x: 142.5, y: 318.25 };
    const sampleRect = { x: 72, y: 120, width: 210, height: 32 };

    for (const rot of rotations) {
      for (const z of zooms) {
        const vp = pdfPointToViewPoint(samplePt, W, H, rot, z);
        const back = viewPointToPdfPoint(vp, W, H, rot, z);
        expect(back.x).toBeCloseTo(samplePt.x, 6);
        expect(back.y).toBeCloseTo(samplePt.y, 6);

        // Matrix form matches pdfPointToViewPoint exactly (used by Writing Studio ink renderer)
        const [a, b, c, d, e, f] = getPdfToViewMatrix(W, H, rot, z);
        expect(a * samplePt.x + c * samplePt.y + e).toBeCloseTo(vp.x, 6);
        expect(b * samplePt.x + d * samplePt.y + f).toBeCloseTo(vp.y, 6);

        // Rectangle bijection
        const vr = pdfRectToViewRect(sampleRect, W, H, rot, z);
        const backRect = viewRectToPdfRect(vr, W, H, rot, z);
        expect(backRect.x).toBeCloseTo(sampleRect.x, 5);
        expect(backRect.y).toBeCloseTo(sampleRect.y, 5);
        expect(backRect.width).toBeCloseTo(sampleRect.width, 5);
        expect(backRect.height).toBeCloseTo(sampleRect.height, 5);
      }
    }
  });

  it('handles zoom clamping, rotation stepping, rotated page dimensions, and fit modes', () => {
    expect(clampPdfZoom(0.05)).toBe(0.25);
    expect(clampPdfZoom(10)).toBe(4);
    expect(normalisePdfRotation(-90)).toBe(270);
    expect(rotatePdfClockwise(270)).toBe(0);
    expect(rotatePdfCounterClockwise(0)).toBe(270);

    expect(getRotatedPageSize(600, 800, 0, 1)).toEqual({ width: 600, height: 800 });
    expect(getRotatedPageSize(600, 800, 90, 1)).toEqual({ width: 800, height: 600 });
    expect(getRotatedPageSize(600, 800, 270, 0.5)).toEqual({ width: 400, height: 300 });

    const fitW = computePdfFitZoom(600, 800, 0, 948, 700, 'fit-width', 48);
    expect(fitW).toBeCloseTo(1.5, 4);

    const fitP = computePdfFitZoom(600, 800, 0, 948, 848, 'fit-page', 48);
    expect(fitP).toBeCloseTo(1.0, 4);
  });

  it('searches extracted text across pages and clearly flags scanned PDFs with no text', () => {
    const scanned = [
      { pageNumber: 1, fullText: '   ', hasText: false },
      { pageNumber: 2, fullText: '', hasText: false },
    ];
    expect(isScannedPdf(scanned)).toBe(true);
    const scannedSearch = searchPdfPages(scanned, 'theorem');
    expect(scannedSearch.scannedNoText).toBe(true);
    expect(scannedSearch.matches).toHaveLength(0);

    const textDoc = [
      { pageNumber: 1, fullText: 'Chapter 1: Quadratic equations and roots.', hasText: true },
      { pageNumber: 2, fullText: 'Using the QUADRATIC formula to solve equations.', hasText: true },
    ];
    expect(isScannedPdf(textDoc)).toBe(false);
    const found = searchPdfPages(textDoc, 'quadratic');
    expect(found.scannedNoText).toBe(false);
    expect(found.matches).toHaveLength(2);
    expect(found.matches[0].pageNumber).toBe(1);
    expect(found.matches[1].pageNumber).toBe(2);
  });

  it('computes bounded visible page windows for smooth 100-page scrolling', () => {
    expect(computeVisiblePageWindow(100, 1, 2, 2)).toEqual([1, 2, 3, 4]);
    expect(computeVisiblePageWindow(100, 50, 51, 2)).toEqual([48, 49, 50, 51, 52, 53]);
    expect(computeVisiblePageWindow(100, 99, 100, 2)).toEqual([97, 98, 99, 100]);
    expect(computeVisiblePageWindow(0, 1, 1)).toEqual([]);
  });

  it('classifies password-protected and damaged PDF errors with clear messages', () => {
    const pw = classifyPdfLoadError({ name: 'PasswordException', code: 1, message: 'No password given' });
    expect(pw.kind).toBe('password');
    expect(pw.message.toLowerCase()).toContain('password');

    const badPw = classifyPdfLoadError({ name: 'PasswordException', code: 2, message: 'Incorrect password' });
    expect(badPw.kind).toBe('password');
    expect(badPw.message.toLowerCase()).toContain('incorrect');

    const corrupt = classifyPdfLoadError({ name: 'InvalidPDFException', message: 'Invalid PDF structure' });
    expect(corrupt.kind).toBe('corrupt');
    expect(corrupt.message.toLowerCase()).toContain('damaged');
  });

  it('sanitises annotation stores and persists original PDFs unchanged in IndexedDB v3', async () => {
    const sanitised = sanitisePdfAnnotationStore({
      pages: {
        bad: { strokes: [] },
        '1': {
          strokes: [],
          shapes: [],
          markups: [
            {
              id: 'm1',
              kind: 'highlight',
              rects: [{ x: 10, y: 20, width: 100, height: 14 }],
              colour: '#F5C443',
              opacity: 0.36,
              text: 'Key formula',
              createdAt: '2026-12-25T00:00:00.000Z',
            },
            {
              id: 'bad-markup',
              kind: 'unknown',
              rects: [{ x: 0, y: 0, width: 10, height: 10 }],
            },
          ],
          notes: [
            {
              id: 'n1',
              x: 40,
              y: 60,
              text: 'Check step 3',
              colour: '#F5C443',
              createdAt: '2026-12-25T00:00:00.000Z',
            },
          ],
        },
      },
    });
    expect(countPdfAnnotations(sanitised)).toBe(2);

    // IndexedDB v3 round-trip keeping original PDF bytes unchanged and cleaning up on project delete
    const adapter = createIndexedDbAdapter({ dbName: `mathspace-day12-test-${Date.now()}` });
    const proj = createProjectRecord({ title: 'PDF Test Project' });
    proj.referenceFiles = [
      {
        id: 'pdf-1',
        name: 'sample.pdf',
        mimeType: 'application/pdf',
        size: 8,
        addedAt: '2026-12-25T00:00:00.000Z',
        pageCount: 10,
        rotation: 90,
        annotations: sanitised,
      },
    ];
    const originalBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    await adapter.saveProject(proj);
    await adapter.savePdf({
      id: 'pdf-1',
      projectId: proj.id,
      name: 'sample.pdf',
      mimeType: 'application/pdf',
      size: originalBytes.byteLength,
      data: originalBytes.buffer.slice(0),
      addedAt: '2026-12-25T00:00:00.000Z',
    });

    const loadedPdf = await adapter.getPdf('pdf-1');
    expect(loadedPdf).not.toBeNull();
    expect(Array.from(new Uint8Array(loadedPdf!.data))).toEqual(Array.from(originalBytes));

    const loadedProj = await adapter.getProject(proj.id);
    expect(loadedProj?.referenceFiles[0].rotation).toBe(90);
    expect(countPdfAnnotations(loadedProj?.referenceFiles[0].annotations)).toBe(2);

    await adapter.permanentlyDeleteProject(proj.id);
    expect(await adapter.getPdf('pdf-1')).toBeNull();
  });
});
