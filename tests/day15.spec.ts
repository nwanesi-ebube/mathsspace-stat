import { strToU8, zipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  CM_TO_PT,
  buildAnnotatedReferencePdfBytes,
  buildGraphPdfBytes,
  buildGraphSvgString,
  buildStatsReportPdfBytes,
  buildWritingPdfBytes,
  computePageContentBounds,
  DEFAULT_GRAPH_EXPORT_OPTIONS,
  DEFAULT_STATS_REPORT_OPTIONS,
  DEFAULT_WRITING_EXPORT_OPTIONS,
  isSafeArchivePath,
  packMathspaceArchive,
  rekeyUnpackedArchive,
  unpackMathspaceArchive,
  type PdfFontBytes,
} from '../src/exporters/index.ts';
import { sanitiseSettings } from '../src/settings/defaults.ts';
import { createDataset, createProjectRecord } from '../src/storage/projectModel.ts';
import type { StoredImageAsset } from '../src/types/index.ts';
import type { StoredPdfAsset } from '../src/engines/pdf/types.ts';

const FONT_BYTES: PdfFontBytes = {
  regular: new Uint8Array(readFileSync(resolve('public/fonts/pdf/DejaVuSans.ttf'))),
  bold: new Uint8Array(readFileSync(resolve('public/fonts/pdf/DejaVuSans-Bold.ttf'))),
};

describe('Day 15: .mathspace archive round-trip and safety', () => {
  it('exports, re-keys, and unpacks a project with images and PDF bytes identically', () => {
    const project = createProjectRecord({ title: 'Algebra & Stats Term 1' });
    project.projectSettings.author = 'Ada Lovelace';
    project.projectSettings.subject = 'Mathematics';
    project.canvasPages[0].strokes.push({
      id: 'st-1',
      colour: '#1F4E8C',
      width: 3,
      points: [
        { x: 10, y: 20, pressure: 0.5 },
        { x: 150, y: 180, pressure: 0.7 },
      ],
      createdAt: '2026-12-01T10:00:00.000Z',
    });
    project.canvasPages[0].objects.push({
      id: 'eq-1',
      kind: 'equation',
      x: 50,
      y: 60,
      width: 240,
      height: 60,
      latex: '\\sum_{i=1}^n x_i^2 \\leq \\sqrt{\\pi}',
      fontSize: 24,
      colour: '#1B2430',
      createdAt: '2026-12-01T10:01:00.000Z',
    });
    const ds = createDataset('Heights', 'raw');
    ds.rows = [[160], [165], [170], [175], [180]];
    project.datasets.push(ds);
    project.referenceFiles.push({
      id: 'pdf-orig',
      name: 'notes.pdf',
      mimeType: 'application/pdf',
      size: 8,
      addedAt: '2026-12-01T10:02:00.000Z',
    });

    const image: StoredImageAsset = {
      id: 'img-1',
      projectId: project.id,
      name: 'diagram.png',
      mimeType: 'image/png',
      size: 4,
      width: 10,
      height: 10,
      dataUrl: 'data:image/png;base64,AAAA',
      createdAt: '2026-12-01T10:03:00.000Z',
    };
    const pdfData = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);
    const pdfAsset: StoredPdfAsset = {
      id: 'pdf-orig',
      projectId: project.id,
      name: 'notes.pdf',
      mimeType: 'application/pdf',
      size: pdfData.byteLength,
      data: pdfData.buffer,
      addedAt: '2026-12-01T10:02:00.000Z',
    };

    const packed = packMathspaceArchive({
      project,
      images: [image],
      pdfs: [pdfAsset],
      appName: 'MathSpace Studio',
    });
    expect(packed.manifest.format).toBe('mathspace');
    expect(packed.manifest.assetCounts).toEqual({ images: 1, pdfs: 1 });

    const unpacked = unpackMathspaceArchive(packed.bytes);
    expect(unpacked.project.title).toBe('Algebra & Stats Term 1');
    expect(unpacked.project.projectSettings.author).toBe('Ada Lovelace');
    expect(unpacked.project.canvasPages[0].strokes).toEqual(project.canvasPages[0].strokes);
    expect(unpacked.project.canvasPages[0].objects).toEqual(project.canvasPages[0].objects);
    expect(unpacked.project.datasets[0].rows).toEqual(ds.rows);
    expect(unpacked.images).toHaveLength(1);
    expect(new Uint8Array(unpacked.pdfs[0].data)).toEqual(pdfData);

    const rekeyed = rekeyUnpackedArchive(unpacked, 'proj-new-id');
    expect(rekeyed.project.id).toBe('proj-new-id');
    expect(rekeyed.pdfs[0].projectId).toBe('proj-new-id');
    expect(rekeyed.project.referenceFiles[0].id).toBe(rekeyed.pdfs[0].id);
  });

  it('rejects unsafe paths, corrupted zips, missing manifests, and broken JSON', () => {
    expect(isSafeArchivePath('../secret.txt')).toBe(false);
    expect(isSafeArchivePath('/etc/passwd')).toBe(false);
    expect(isSafeArchivePath('C:/windows/win.ini')).toBe(false);
    expect(isSafeArchivePath('assets\\evil.json')).toBe(false);
    expect(isSafeArchivePath('assets/good.json')).toBe(true);

    expect(() => unpackMathspaceArchive(new Uint8Array())).toThrow(/empty/i);
    expect(() => unpackMathspaceArchive(new Uint8Array([1, 2, 3, 4]))).toThrow(/not a valid/i);

    const traversalZip = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'mathspace', schemaVersion: 10 })),
      '../escape.txt': strToU8('bad'),
    });
    expect(() => unpackMathspaceArchive(traversalZip)).toThrow(/unsafe file path/i);

    const missingProjectZip = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'mathspace', schemaVersion: 10 })),
    });
    expect(() => unpackMathspaceArchive(missingProjectZip)).toThrow(/project\.json/i);

    const wrongFormatZip = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'other', schemaVersion: 1 })),
      'project.json': strToU8('{}'),
    });
    expect(() => unpackMathspaceArchive(wrongFormatZip)).toThrow(/not a MathSpace/i);

    const brokenJsonZip = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'mathspace', schemaVersion: 10 })),
      'project.json': strToU8('{not valid json'),
    });
    expect(() => unpackMathspaceArchive(brokenJsonZip)).toThrow(/valid JSON/i);
  });

  it('migrates older schemaVersion archives safely on unpack', () => {
    const oldZip = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'mathspace', schemaVersion: 2 })),
      'project.json': strToU8(
        JSON.stringify({
          schemaVersion: 2,
          id: 'legacy-proj',
          title: 'Old Maths Book',
          canvasPages: [
            {
              id: 'p1',
              title: 'Sheet 1',
              order: 0,
              template: 'grid',
              width: 794,
              height: 1123,
              strokes: [],
              viewport: { zoom: 1, panX: 397, panY: 561 },
              deletedAt: null,
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        }),
      ),
    });
    const unpacked = unpackMathspaceArchive(oldZip);
    expect(unpacked.migratedFromVersion).toBe(2);
    expect(unpacked.project.schemaVersion).toBe(10);
    expect(unpacked.project.canvasPages[0].template).toBe('square-grid');
  });
});

describe('Day 15: Offline PDF/SVG exporters and math fonts', () => {
  it('defines exact 1 cm = 72 / 2.54 pt physical scale and generates graph PDF and SVG', async () => {
    expect(CM_TO_PT).toBeCloseTo(28.3464567, 5);
    const project = createProjectRecord({ title: 'Graph Export Test' });
    const ds = createDataset('Scores', 'category-frequency');
    ds.rows = [
      ['Rice', 18],
      ['Beans', 12],
      ['Yam', 6],
    ];
    project.datasets.push(ds);
    const gPage = project.graphPages![0];
    gPage.graphConfig!.datasetId = ds.id;
    gPage.graphConfig!.graphType = 'bar';
    gPage.graphConfig!.title = 'Food Survey Σf = 36';

    const svg = buildGraphSvgString(gPage, project.datasets, DEFAULT_GRAPH_EXPORT_OPTIONS);
    expect(svg).toContain('<svg');
    expect(svg).toContain('Rice');
    expect(svg).toContain('Food Survey Σf = 36');

    const pdfBytes = await buildGraphPdfBytes(
      gPage,
      project.datasets,
      DEFAULT_GRAPH_EXPORT_OPTIONS,
      FONT_BYTES,
    );
    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBe(1);
    const [w, h] = [loaded.getPage(0).getWidth(), loaded.getPage(0).getHeight()];
    // A4 landscape in PDF points: 297 mm x 210 mm
    expect(w).toBeCloseTo((297 * 72) / 25.4, 1);
    expect(h).toBeCloseTo((210 * 72) / 25.4, 1);
  });

  it('expands Writing PDF bounds to include out-of-page handwriting so nothing is clipped', async () => {
    const project = createProjectRecord({ title: 'Writing Export Test' });
    const page = project.canvasPages[0];
    page.strokes.push({
      id: 'out-stroke',
      colour: '#1B2430',
      width: 4,
      points: [
        { x: -40, y: 20, pressure: 0.5 },
        { x: page.width + 120, y: page.height + 80, pressure: 0.6 },
      ],
      createdAt: '2026-12-01T10:00:00.000Z',
    });
    page.objects.push({
      id: 'txt-1',
      kind: 'text',
      x: 20,
      y: 20,
      width: 260,
      height: 50,
      text: 'Check σ ≤ √(Σx²/n), π ≈ 3.142',
      fontSize: 16,
      colour: '#1B2430',
      createdAt: '2026-12-01T10:00:00.000Z',
    });

    const bounds = computePageContentBounds(page);
    expect(bounds.minX).toBeLessThan(0);
    expect(bounds.maxX).toBeGreaterThan(page.width + 100);
    expect(bounds.maxY).toBeGreaterThan(page.height + 70);

    const bytes = await buildWritingPdfBytes(
      project.canvasPages,
      page.id,
      [],
      { ...DEFAULT_WRITING_EXPORT_OPTIONS, scope: 'current', pageSize: 'A4', orientation: 'portrait' },
      FONT_BYTES,
    );
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(1);
  });

  it('exports annotated Reference PDF as a new file without mutating original bytes', async () => {
    const origDoc = await PDFDocument.create();
    origDoc.addPage([595, 842]);
    const origBytes = await origDoc.save();
    const origCopy = new Uint8Array(origBytes);

    const outBytes = await buildAnnotatedReferencePdfBytes(
      origBytes,
      {
        pages: {
          '1': {
            strokes: [
              {
                id: 's1',
                colour: '#B93A30',
                width: 2,
                points: [
                  { x: 40, y: 40, pressure: 0.5 },
                  { x: 180, y: 90, pressure: 0.5 },
                ],
                createdAt: '2026-12-01T10:00:00.000Z',
              },
            ],
            shapes: [],
            markups: [
              {
                id: 'm1',
                kind: 'highlight',
                rects: [{ x: 60, y: 100, width: 120, height: 14 }],
                colour: '#F5D547',
                opacity: 0.35,
                text: 'Important theorem',
                createdAt: '2026-12-01T10:00:00.000Z',
              },
            ],
            notes: [
              {
                id: 'n1',
                x: 200,
                y: 120,
                text: 'Remember σ ≥ 0 and Σpᵢ = 1.',
                colour: '#E59F10',
                createdAt: '2026-12-01T10:00:00.000Z',
              },
            ],
          },
        },
      },
      'Handout.pdf',
      { includeNoteSummaryPages: true },
      FONT_BYTES,
    );

    expect(origBytes).toEqual(origCopy);
    const loaded = await PDFDocument.load(outBytes);
    // Original 1 page + 1 appended notes summary page
    expect(loaded.getPageCount()).toBe(2);
  });

  it('generates Statistics Report PDF with embedded DejaVu Sans maths glyphs', async () => {
    const ds = createDataset('Exam Marks', 'raw');
    ds.rows = [[45], [52], [60], [65], [70], [72], [80], [88]];
    const bytes = await buildStatsReportPdfBytes(
      ds,
      { ...DEFAULT_STATS_REPORT_OPTIONS, projectTitle: 'Year 11 Maths' },
      FONT_BYTES,
    );
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(bytes.byteLength).toBeGreaterThan(2000);
  });

  it('sanitises exportHistory cleanly in AppSettings', () => {
    const s = sanitiseSettings({
      exportHistory: [
        { id: '1', name: 'report.pdf', type: 'stats-pdf', createdAt: '2026-12-01T00:00:00.000Z' },
        { id: '2', name: 'bad.bin', type: 'unknown-type', createdAt: '2026-12-01T00:00:00.000Z' },
      ],
    });
    expect(s.exportHistory).toHaveLength(2);
    expect(s.exportHistory[0].type).toBe('stats-pdf');
    expect(s.exportHistory[1].type).toBe('graph-pdf');
  });
});
