import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  addPageAfter,
  clearPageContent,
  duplicatePage,
  getActivePages,
  getDeletedPages,
  renamePage,
  reorderPages,
  restoreDeletedPage,
  softDeletePage,
} from '../src/engines/ink/pages.ts';
import { isStorageQuotaError } from '../src/engines/media/geometry.ts';
import {
  computeVisiblePageWindow,
  isScannedPdf,
  pdfPointToViewPoint,
  searchPdfPages,
  viewPointToPdfPoint,
} from '../src/engines/pdf/index.ts';
import {
  analyseDataset,
  groupRawValues,
  sortDatasetRows,
} from '../src/engines/statistics/index.ts';
import { shouldRegisterServiceWorker } from '../src/pwa/environment.ts';
import { evaluateColourContrast, getContrastRatio } from '../src/settings/contrast.ts';
import { BASE_PALETTES, COLOUR_ROLE_LIST } from '../src/settings/themes.ts';
import {
  createProjectRecord,
  migrateProjectRecord,
} from '../src/storage/projectModel.ts';
import type { PdfPageTextEntry, PdfRotation } from '../src/engines/pdf/types.ts';
import type { DatasetMode } from '../src/types/index.ts';

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkSourceFiles(full));
    } else if (/\.(ts|tsx|css|html)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Day 18: Empty data and invalid data resilience', () => {
  const modes: DatasetMode[] = ['raw', 'value-frequency', 'category-frequency', 'paired'];

  for (const mode of modes) {
    it(`handles completely empty ${mode} datasets without throwing`, () => {
      const result = analyseDataset(mode, []);
      expect(result.mode).toBe(mode);
      expect(result.validRowCount).toBe(0);
      expect(result.invalidRowCount).toBe(0);
      if (mode === 'raw' || mode === 'value-frequency') {
        expect(result.numeric?.count).toBe(0);
        expect(result.numeric?.mean.status).toBe('undefined');
        expect(result.numeric?.median.status).toBe('undefined');
      } else if (mode === 'category-frequency') {
        expect(result.category?.total).toBe(0);
      } else {
        expect(result.paired?.count).toBe(0);
      }
    });
  }

  it('flags text, negative frequencies, fractional frequencies, and blank rows cleanly', () => {
    const rawResult = analyseDataset('raw', [[''], ['abc'], ['NaN'], ['Infinity'], ['12.5'], ['7.5']]);
    expect(rawResult.validRowCount).toBe(2);
    expect(rawResult.invalidRowCount).toBe(3);
    expect(rawResult.numeric?.count).toBe(2);
    expect(rawResult.numeric?.mean.value).toBe(10);

    const freqResult = analyseDataset('value-frequency', [
      ['5', '-2'],
      ['6', '1.5'],
      ['7', 'not-a-num'],
      ['8', '4'],
    ]);
    expect(freqResult.validRowCount).toBe(1);
    expect(freqResult.invalidRowCount).toBe(3);
    expect(freqResult.numeric?.count).toBe(4);
    expect(freqResult.numeric?.mean.value).toBe(8);
  });

  it('handles zero-variance paired data without NaN correlation or slope', () => {
    const res = analyseDataset('paired', [
      ['5', '2'],
      ['5', '4'],
      ['5', '6'],
    ]);
    expect(res.paired?.slope.status).toBe('undefined');
    expect(res.paired?.pearsonR.status).toBe('undefined');
  });
});

describe('Day 18: 10,000-row dataset stress test', () => {
  it('analyses, sorts, and groups 10,000 numeric rows accurately and rapidly', () => {
    const rows: string[][] = Array.from({ length: 10_000 }, (_, i) => [String((i % 100) + 1)]);
    const t0 = performance.now();
    const res = analyseDataset('raw', rows);
    const elapsedMs = performance.now() - t0;

    expect(res.validRowCount).toBe(10_000);
    expect(res.invalidRowCount).toBe(0);
    expect(res.numeric?.count).toBe(10_000);
    expect(res.numeric?.min).toBe(1);
    expect(res.numeric?.max).toBe(100);
    expect(res.numeric?.mean.value).toBeCloseTo(50.5, 6);
    expect(res.numeric?.median.value).toBeCloseTo(50.5, 6);
    expect(elapsedMs).toBeLessThan(5_000);

    const sortedDesc = sortDatasetRows('raw', rows, 'desc');
    expect(sortedDesc[0]?.[0]).toBe('100');
    expect(sortedDesc[9_999]?.[0]).toBe('1');

    const numericValues = rows.map((r) => Number(r[0]));
    const grouped = groupRawValues(numericValues, {
      start: 1,
      width: 10,
      classCount: 10,
      intervalStyle: 'inclusive',
      decimalPlaces: 0,
    });
    const totalFreq = grouped.reduce((sum, row) => sum + Number(row[2]), 0);
    expect(totalFreq).toBe(10_000);
  });
});

describe('Day 18: 50 canvas pages stress and persistence check', () => {
  it('creates, duplicates, renames, reorders, soft-deletes, restores, clears, and migrates 50 pages without loss', () => {
    const project = createProjectRecord({ title: '50-page Stress Project' });
    let pages = project.canvasPages;

    for (let i = 1; i < 50; i += 1) {
      const lastId = pages[pages.length - 1]?.id ?? null;
      pages = addPageAfter(pages, lastId, i % 2 === 0 ? 'square-grid' : 'ruled').pages;
    }
    expect(getActivePages(pages)).toHaveLength(50);

    const tenthId = getActivePages(pages)[9]!.id;
    pages = renamePage(pages, tenthId, 'Renamed Page 10');
    expect(getActivePages(pages).find((p) => p.id === tenthId)?.title).toBe('Renamed Page 10');

    const dup = duplicatePage(pages, tenthId);
    pages = dup.pages;
    expect(getActivePages(pages)).toHaveLength(51);
    expect(dup.duplicated).not.toBeNull();

    // Move duplicated page before the first page
    const firstId = getActivePages(pages)[0]!.id;
    pages = reorderPages(pages, dup.duplicated!.id, firstId);
    expect(getActivePages(pages)[0]?.id).toBe(dup.duplicated!.id);

    // Clear content safely preserves page and returns snapshot for undo
    const cleared = clearPageContent(pages, dup.duplicated!.id);
    pages = cleared.pages;
    expect(getActivePages(pages).find((p) => p.id === dup.duplicated!.id)?.strokes).toEqual([]);

    // Soft-delete and restore
    const deleted = softDeletePage(pages, dup.duplicated!.id);
    pages = deleted.pages;
    expect(getActivePages(pages)).toHaveLength(50);
    expect(getDeletedPages(pages)).toHaveLength(1);

    const restored = restoreDeletedPage(pages, dup.duplicated!.id);
    pages = restored.pages;
    expect(getActivePages(pages)).toHaveLength(51);
    expect(getDeletedPages(pages)).toHaveLength(0);

    // Migrate round-trip must preserve every single page
    const migrated = migrateProjectRecord({
      ...project,
      canvasPages: pages,
    });
    expect(migrated.canvasPages).toHaveLength(51);
    expect(migrated.canvasPages.find((p) => p.id === tenthId)?.title).toBe('Renamed Page 10');
  });
});

describe('Day 18: 100-page PDF coordinate, windowing, and search stress check', () => {
  it('virtualises visible page windows, searches 100 pages, and preserves coordinates at all zoom/rotation combinations', () => {
    const windowPages = computeVisiblePageWindow(100, 48, 50, 2);
    expect(windowPages).toEqual([46, 47, 48, 49, 50, 51, 52]);
    expect(windowPages.length).toBeLessThan(10);

    const entries: PdfPageTextEntry[] = Array.from({ length: 100 }, (_, i) => ({
      pageNumber: i + 1,
      hasText: true,
      fullText:
        i === 72
          ? 'Quadratic formula derivation and discriminant check on page 73.'
          : `Section ${i + 1}: algebraic identities and worked examples.`,
    }));
    expect(isScannedPdf(entries)).toBe(false);
    const result = searchPdfPages(entries, 'discriminant');
    expect(result.scannedNoText).toBe(false);
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0]?.pageNumber).toBe(73);

    const rotations: PdfRotation[] = [0, 90, 180, 270];
    const zooms = [0.5, 1, 1.5, 2.75];
    const pt = { x: 142.5, y: 318.25 };
    for (const rot of rotations) {
      for (const zoom of zooms) {
        const view = pdfPointToViewPoint(pt, 595.28, 841.89, rot, zoom);
        const back = viewPointToPdfPoint(view, 595.28, 841.89, rot, zoom);
        expect(back.x).toBeCloseTo(pt.x, 4);
        expect(back.y).toBeCloseTo(pt.y, 4);
      }
    }
  });
});

describe('Day 18: Full storage error handling and PWA/offline guards', () => {
  it('recognises browser storage quota errors cleanly', () => {
    const domQuota = new DOMException('Quota exceeded', 'QuotaExceededError');
    expect(isStorageQuotaError(domQuota)).toBe(true);
    expect(isStorageQuotaError(new Error('NS_ERROR_DOM_QUOTA_REACHED'))).toBe(true);
    expect(isStorageQuotaError(new Error('Something unrelated'))).toBe(false);
  });

  it('skips service worker registration in Electron and unsupported frames without throwing', () => {
    expect(
      shouldRegisterServiceWorker({
        hasWindow: true,
        hasServiceWorker: true,
        isSecureContext: true,
        protocol: 'app:',
        hostname: 'app',
        userAgent: 'Electron/35.0',
        hasElectronBridge: true,
        isInsideIframe: false,
        isCrossOriginTop: false,
      }).allowed,
    ).toBe(false);

    expect(
      shouldRegisterServiceWorker({
        hasWindow: true,
        hasServiceWorker: true,
        isSecureContext: true,
        protocol: 'https:',
        hostname: 'example.com',
        userAgent: 'Mozilla/5.0',
        hasElectronBridge: false,
        isInsideIframe: true,
        isCrossOriginTop: true,
      }).allowed,
    ).toBe(false);
  });
});

describe('Day 18: Theme contrast and offline source hygiene', () => {
  it('verifies core text and primary colours meet WCAG AA contrast across both built-in themes', () => {
    for (const themeKey of ['exercise-book', 'chalkboard'] as const) {
      const palette = BASE_PALETTES[themeKey];
      expect(getContrastRatio(palette.text, palette.surface)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(palette.text, palette.background)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(palette.mutedText, palette.surface)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(palette.primary, palette.primaryText)).toBeGreaterThanOrEqual(4.5);
      for (const { role } of COLOUR_ROLE_LIST) {
        const check = evaluateColourContrast(role, palette);
        expect(Number.isFinite(check.ratio)).toBe(true);
      }
    }
  });

  it('confirms zero forbidden browser dialogues, raw HTML injection, or external CDN URLs in src/ and index.html', () => {
    const srcFiles = walkSourceFiles(path.resolve(process.cwd(), 'src'));
    const allFiles = [...srcFiles, path.resolve(process.cwd(), 'index.html')];

    for (const file of allFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content, `${file} uses window.alert`).not.toMatch(/window\.alert\s*\(/);
      expect(content, `${file} uses window.confirm`).not.toMatch(/window\.confirm\s*\(/);
      expect(content, `${file} uses window.prompt`).not.toMatch(/window\.prompt\s*\(/);
      expect(content, `${file} uses dangerouslySetInnerHTML`).not.toMatch(/dangerouslySetInnerHTML/);
      expect(content, `${file} loads Google Fonts CDN`).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
      expect(content, `${file} loads external CDN`).not.toMatch(/cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com/);
    }
  });
});
