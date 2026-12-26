# MathSpace Studio — Full Test Report (Day 18 of 18)

**Date:** 2026-12-26  
**Scope:** End-to-end audit, automated verification, stress testing, accessibility/contrast checks, performance optimisation, and honest status report for Days 1–18. **No new features were added on Day 18.**

---

## 1. Executive Summary

| Check | Result | Evidence |
| --- | --- | --- |
| TypeScript strict check (`npm run typecheck`) | **PASS** | `tsc --noEmit` exited `0` (0 errors, `strict: true`). |
| Automated tests (`npm test`) | **PASS** | **169 / 169 passing** — `node:test`: **43/43** (15 suites); `vitest`: **126/126** (13 test files). |
| Production build (`npm run build`) | **PASS** | `vite build` completed in `2.13s`, producing static `dist/` with `manifest.webmanifest`, `sw.js`, and **268 precached entries (`9,889.38 KiB`)**. |
| Forbidden API & offline hygiene scan | **PASS** | Zero `window.alert()`, `window.confirm()`, `window.prompt()`, `window.open()`, `dangerouslySetInnerHTML`, `console.log`/`debug`, `TODO`/`FIXME`, `@ts-ignore`/`@ts-nocheck`, or external CDN URLs in `src/` or `index.html`. |
| Event listener & resource leak audit | **PASS** | Every `ResizeObserver`, `IntersectionObserver`, `requestAnimationFrame`, `setInterval`, `setTimeout`, and `URL.createObjectURL` cleans up on unmount (`fileAccess.ts` creates ephemeral `<input type="file">` removed on `change`/`cancel`). |
| Studio code-splitting (on-demand loading) | **PASS** | All four studios emit separate lazy chunks (`GraphStudio`, `DataStudio`, `ReferenceStudio`, `WritingStudio`) and are all precached in `dist/sw.js`. |
| Live browser, visual, keyboard DOM & console checks | **NOT TESTED** | No headless browser is available in this environment. Concrete manual verification steps are provided in Section 5. |
| Desktop installer builds & execution (Windows/macOS/Linux) | **NOT TESTED** | No Electron/Windows/macOS runner in this environment. Built via `.github/workflows/release.yml` on tag push. |

---

## 2. Feature & Day-by-Day Test Matrix (Days 1–18)

| Day | Area | Automated / Static | Live Browser / Runtime | Notes |
| --- | --- | --- | --- | --- |
| 1 | Foundation, design system, themes, 10 colour roles, contrast, Atkinson Hyperlegible offline font | **PASS** | NOT TESTED | WCAG AA checks pass for both Exercise Book and Chalkboard themes (`tests/day18.spec.ts` + `node:test`). |
| 2 | Projects, autosave, IndexedDB, session recovery, snapshots, multi-tab lock | **PASS** | NOT TESTED | Verified via `fake-indexeddb` tests (43/43 `node:test` incl. snapshot cap of 10, 5-min interval, soft-delete/restore, multi-tab conflict). |
| 3 | Multiple canvas pages & two-layer ink engine | **PASS** | NOT TESTED | Verified page add/rename/duplicate/reorder/clear/soft-delete/restore, 120-step undo history, and 50-page stress test (`tests/day18.spec.ts`). |
| 4 | 7 pens (`perfect-freehand`), partial/whole erasers, rectangle/lasso selection, 16 shapes | **PASS** | NOT TESTED | Verified via `tests/day4.test.ts` and ink geometry tests. |
| 5 | Text, MathLive equation editor, images, 13 page templates, page sizes, right-click menu | **PASS** | NOT TESTED | MathLive KaTeX `.woff2` fonts bundled locally in `public/mathlive/fonts/`; `soundsDirectory = null`. |
| 6 | Ungrouped statistics engine (raw, value-freq, category-freq, paired) with full working | **PASS** | NOT TESTED | Verified via `tests/statistics.spec.ts` (17 tests) + empty/invalid/10,000-row tests (`tests/day18.spec.ts`). |
| 7 | Grouped data (inclusive/continuous boundaries, Sturges auto-group, mean/median/mode/quartiles/deciles/percentiles) | **PASS** | NOT TESTED | Verified via `tests/grouped.spec.ts` (10 tests). |
| 8 | XLSX/XLS/CSV import & CSV/XLSX export (SheetJS 0.20.3 local tarball, Web Worker) | **PASS** | NOT TESTED | Verified via `tests/import-export.spec.ts` (10 tests), incl. formula-injection guard and 10 MB limit. |
| 9 | Core statistical graphs (bar, histogram, polygon, ogive, line) + graph pages | **PASS** | NOT TESTED | Verified via `tests/graphs.spec.ts` (9 tests). |
| 10 | Pie chart, pictogram, scatter plot, box plot, 12 overlays, ogive guide inversion | **PASS** | NOT TESTED | Verified via `tests/day10.spec.ts` (13 tests). |
| 11 | Movable/lockable axes, zoom/pan, data-coordinate graph annotations, presets | **PASS** | NOT TESTED | Verified via `tests/day11.spec.ts` (6 tests). |
| 12 | Reference Studio (PDF): local worker, virtual window, search, scanned warning, canonical PDF annotations | **PASS** | NOT TESTED | Verified via `tests/day12.spec.ts` (6 tests) + 100-page search & zoom/rotation round-trip (`tests/day18.spec.ts`). Live 100-page scroll FPS requires real browser. |
| 13 | Images, GIFs, audio & video viewer, canonical flip/rotate matrix, 200 MB warning, quota errors, writing background | **PASS** | NOT TESTED | Verified via `tests/day13.spec.ts` (10 tests). Live GIF animation & video playback/speed require real browser. |
| 14 | Split screen (4 layouts), draggable divider, phone tabs/stack, floating/dockable toolbar, editable shortcuts | **PASS** | NOT TESTED | Verified via `tests/day14.spec.ts` (8 tests). |
| 15 | `.mathspace` ZIP archive, exact 1 cm graph PDF/PNG/SVG, Writing PDF, Annotated Reference PDF, Statistics Report PDF, DejaVu Sans maths fonts | **PASS** | NOT TESTED | Verified via `tests/day15.spec.ts` (8 tests), incl. unsafe path rejection, legacy migration, and maths glyph embedding. Printed 1 cm ruler check requires real printer. |
| 16 | PWA (`vite-plugin-pwa`), original 192/512/maskable icons, manual update prompt, Electron/iframe SW guard | **PASS** | NOT TESTED | Verified via `tests/day16.spec.ts` (9 tests) + `dist/sw.js` inspection (268 entries, 0 external runtime requests, no auto-register script). HTTPS install & airplane-mode reload require published HTTPS URL. |
| 17 | Isolated `desktop/` Electron app (`app://studio`), atomic saves, IPC allowlist, `.github/workflows/release.yml`, `README.md` | **PASS** (static/unit) | **NOT TESTED** | Verified via `tests/day17.spec.ts` (7 tests). Windows/macOS/Linux installers must be built & tested via GitHub Actions on tag push. |
| 18 | Stress tests, leak/redraw audit, lazy-loaded studios, contrast & offline hygiene, documentation | **PASS** | NOT TESTED | Verified via `tests/day18.spec.ts` (13 tests) + bundle inspection. |

---

## 3. Stress Tests, Edge Cases & Hygiene Checks

| Scenario | Result | Details |
| --- | --- | --- |
| Empty datasets (`raw`, `value-frequency`, `category-frequency`, `paired`) | **PASS** | No throws; returns `validRowCount: 0`, `status: 'undefined'` where applicable (`tests/day18.spec.ts`). |
| Invalid data (blank rows, text, `NaN`, `Infinity`, negative/fractional frequencies, zero-variance paired `x`) | **PASS** | Issues flagged cleanly per cell; invalid rows excluded from calculations; zero-variance slope/correlation return `'undefined'` instead of `NaN`. |
| **10,000-row dataset** (analyse, sort descending, group into 10 classes) | **PASS** | Exact count `10,000`, mean `50.5`, median `50.5`, grouped frequency total `10,000`, completed in `< 5 s` (test suite total `316 ms` for all 13 tests). |
| **50 canvas pages** (create 50, rename, duplicate, reorder, clear, soft-delete, restore, schema migrate) | **PASS** | All 51 pages preserved identically across `migrateProjectRecord` with zero lost pages or metadata. |
| **100-page PDF** (window virtualisation, full-text search, zoom × rotation coordinate round-trip) | **PASS** | `computeVisiblePageWindow` bounds mounted pages (`< 10`), search finds exact page 73 match, round-trip accuracy `< 1e-4 pt` across all 4 rotations × 4 zoom levels. |
| Full storage (`QuotaExceededError` / `NS_ERROR_DOM_QUOTA_REACHED`) | **PASS** | `isStorageQuotaError` identifies browser quota errors accurately so Reference Studio reports full storage clearly without overwriting existing data; `desktop/fileStore.cjs` writes atomically (temp → `fsync` → `rename`). |
| Offline & zero external requests | **PASS** | `src/` and `index.html` contain zero external CDN/font URLs. `dist/sw.js` contains only Apache/Workbox license comments — zero runtime external caching rules. |
| Keyboard/contrast automated checks | **PASS** | Core text, muted text, and primary button text pass WCAG AA (`≥ 4.5:1`) on both Exercise Book and Chalkboard themes. |
| Responsive viewport range (`360×640` to `3440×1440`) | **NOT TESTED** | Code includes narrow-screen `< 768px` tabbed/stacked layout in `SplitWorkspace`, `ResizeObserver` viewport clamping in `QuickToolbar`, and `ToolbarPopover` clamping; visual verification requires a real browser. |

---

## 4. Day 18 Performance, Leak & Polish Changes

1. **On-demand studio loading (`src/components/layout/SplitWorkspace.tsx`)**: Converted `GraphStudio`, `DataStudio`, `WritingStudio`, and `ReferenceStudio` to `React.lazy(...)` wrapped in `<Suspense>` with an accessible `role="status"` loading fallback inside each panel's `ErrorBoundary`.
   - Separate emitted production chunks (`dist/assets/`):
     - `GraphStudio-R4yz9B_H.js` — `105.28 kB` (`19.54 kB` gzip)
     - `DataStudio-n7_lOmp4.js` — `481.11 kB` (`134.69 kB` gzip)
     - `ReferenceStudio-CWVsdvph.js` — `571.17 kB` (`161.97 kB` gzip)
     - `WritingStudio-BX7YE_Or.js` — `958.51 kB` (`253.88 kB` gzip)
     - Main shell bundle `index-BVziw1sp.js` — `2,059.54 kB` (`754.39 kB` gzip)
   - All four lazy studio chunks, both workers (`pdf.worker.min-*.mjs`, `spreadsheet.worker-*.js`), fonts, and icons are precached in `dist/sw.js` for airplane-mode use.
2. **Prevented unnecessary PDF redraws (`src/workspaces/reference/PdfPageView.tsx`, `PdfThumbnailItem.tsx`)**: Wrapped both components in `React.memo(...)` so active-page indicator or tool changes do not re-render unchanged page/thumbnail shells in large multi-page PDFs.
3. **Cleaner PDF unmount disposal (`src/workspaces/reference/ReferenceStudio.tsx`)**: Tracked `pdfDoc` via `pdfDocRef` so unmount destroys the active PDF.js proxy directly without dispatching `setPdfDoc` on an unmounted component.
4. **Removed Vite 8 warning (`vite.config.ts`)**: Replaced `__dirname` with `import.meta.dirname`.
5. **Updated stage labels (`src/components/AboutDialog.tsx`, `src/workspaces/settings/SettingsWorkspace.tsx`)**: Updated build stage text to `Days 1–18 of 18 (Complete)` / `(Tested & Polished)`.
6. **Dead button & console audit**: Zero empty `onClick={() => {}}` / `onChange={() => {}}` handlers, zero `disabled={true}` placeholders, and zero `console.log`/`console.debug` statements found in `src/` (only intentional `ErrorBoundary` error logging and IndexedDB version-upgrade warning).

---

## 5. Manual Verification Steps (Required in a Real Browser / Runner)

Because this build environment has no headless browser, printer, HTTPS deployment, or Electron/Windows runner, please verify the following manually:

1. **Browser Console & Navigation**: Open DevTools Console and navigate Home → Graph → Data → Writing → Reference → Settings. Confirm zero uncaught errors, zero 404s, and zero external requests in the Network tab.
2. **Responsive Sizes (`360×640`, `768×1024`, `1280×720`, `1920×1080`, `3440×1440`)**: Resize DevTools across each size. Confirm split screen switches cleanly to Tabs/Stack under `768px`, no horizontal overflow occurs, popovers stay inside the viewport, and the floating Quick Toolbar remains visible after rotating/shrinking.
3. **Keyboard-Only & Focus**: Navigate menus, Home cards, modal dialogues, split divider (`ArrowLeft`/`ArrowRight`/`Enter`), Data Studio cells (`Enter`/`ArrowUp`/`ArrowDown`), and Writing pages (`PageUp`/`PageDown`) using only the keyboard. Confirm visible focus rings and `Escape` closes dialogues cleanly.
4. **Large PDF & Media (Days 12–13)**: Open a 100-page PDF and scroll smoothly; add ink/highlight/note annotations, zoom, rotate, hide/restore toolbar, and reload to confirm alignment. Open an animated GIF, draw over it, and verify it keeps animating. Rotate/flip an image and confirm annotations stay aligned. Play, seek, and change speed on MP4/WebM/MP3/WAV/OGG; try an unsupported file (e.g. `.avi` or `.heic`) and check the guidance message.
5. **Split Screen Performance (Day 14)**: Open `Writing + Reference` with a PDF visible, write rapidly in Writing Studio, swap panels, equalise, maximise, minimise, and reload to confirm layout and toolbar position persist.
6. **Exports & 1 cm Print Check (Day 15)**: Export a `.mathspace` project, delete the original, re-import, and compare. Export a Graph PDF with `1 cm grid`, print at 100% scale, and measure a grid square with a ruler. Verify `Σ`, `σ`, `√`, `≤`, `≥`, `π`, and superscripts render crisply in Statistics Report PDFs.
7. **PWA Install & Airplane Mode (Day 16)**: On the published **HTTPS** URL (not an embedded preview iframe), click **Install app**, disconnect the network / turn on Airplane Mode, reopen the installed app, create a project, write, insert an equation, plot a graph, open a stored PDF, and export. Confirm zero external network requests.
8. **Desktop Installers (Day 17)**: Push a test tag (e.g. `v1.0.0`) to trigger `.github/workflows/release.yml`, verify Windows x64 NSIS + portable EXE (plus optional macOS DMG / Linux AppImage) succeed and install cleanly, and test `Ctrl+N`, `Ctrl+S`, offline launch, and `.mathspace` save/open.

---

## 6. Honest List of Limitations

- **Main entry bundle size**: Even after splitting all four studios into separate lazy chunks, `dist/assets/index-*.js` is `~2.06 MB` minified (`~754 kB` gzip) because shared React, UI shell, storage, project model, `fflate`, `pdf-lib`, and export helpers reside in the core bundle. It emits a standard Vite chunk-size advisory warning (non-fatal).
- **Large media memory**: Browser IndexedDB quotas vary by device and browser; files over `200 MB` trigger a confirmation warning, and very large videos may hit `QuotaExceededError` or slow `.mathspace` ZIP export in RAM.
- **No OCR for scanned PDFs**: Scanned PDFs with no embedded text layer are clearly detected and reported, but text search requires embedded PDF text.
- **Unsigned desktop installers**: GitHub Actions builds unsigned installers by default, so Windows SmartScreen, macOS Gatekeeper, and Linux AppImage runners may display security warnings until signed (documented in `README.md`).
- **`Tools` menu intentionally hidden**: Per `AGENTS.md`, no menu is displayed until its dedicated features exist.
- **No automated visual regression / E2E Playwright tests**: Automated coverage runs under Node (`node:test` + `vitest`), so live rendering, pointer latency, audio/video codecs, native fullscreen, printer scale accuracy, and HTTPS service-worker installation require manual testing.
