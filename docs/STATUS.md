# Project Status

Last updated: Day 18 (Full Test and Polish — All 18 of 18 days complete)

## Finished Work

### Day 1 — Foundation and design system
- Created `AGENTS.md`, `docs/ROADMAP.md`, and `docs/STATUS.md`.
- Configured strict TypeScript (`"strict": true`) and added `typecheck` and `test` scripts.
- Created the agreed directory structure (`src/app`, `src/components`, `src/workspaces/{home,graph,data,writing,reference,settings}`, `src/engines/{statistics,graphs,ink,pdf}`, `src/storage`, `src/importers`, `src/exporters`, `src/settings`, `src/types`, `tests`).
- Installed and bundled `@fontsource/atkinson-hyperlegible` locally with no CDN links.
- Built CSS design tokens, tabular numerals, **Exercise Book** (light), **Chalkboard** (dark, dark text on primary buttons), **System** theme, and 10 customisable colour roles with WCAG 2.2 contrast checks and reset/undo.
- Built the responsive desktop app shell, per-studio error boundaries, custom confirmation dialogue, and undo toast.

### Day 2 — Projects, autosave and storage
- Added IndexedDB persistence using `idb` behind the single `StorageAdapter` interface with schema versioning and migration functions.
- Built New, Open, Open recent, Rename, Duplicate, Close, and Delete (confirmation + Undo + Recently deleted restore), plus **File** menu shortcuts (`Alt+N`, `Ctrl+O`, `Ctrl+S`).
- Implemented 1-second debounced autosave, immediate flush on `visibilitychange` (hidden) / `pagehide` / `beforeunload`, `Online`/`Offline` and `Saved locally` status bar readouts, session reopen, recovery snapshots (last 10, max 1 every 5 minutes), persistent storage request & usage readout, and multi-tab lock warning.

### Day 3 — Multiple canvas pages and ink engine
- Upgraded project schema to v2 (`PROJECT_SCHEMA_VERSION = 2`) with full per-page geometry, template, strokes (in page units), viewport (`zoom`, `panX`, `panY`), `deletedAt`, and `activeCanvasPageId`. Legacy Day 2 projects migrate cleanly to include `Page 1`.
- Built reusable `CanvasPages` system (`src/components/canvas/CanvasPages.tsx`) wired into Writing Studio and ready for Graph Studio on Day 9:
  - Scrollable page tab bar under the canvas with `+` button (adds page after current and opens it) and `"2 of 5"` counter.
  - `PageUp` / `PageDown` keyboard switching when the canvas has focus.
  - Tab menu via three-dot button, right-click, and long-press (`550ms` touch hold): Rename, Duplicate, Move left, Move right, Clear content (confirm by typing the exact page name; `Ctrl+Z` restores), Delete (confirm, opens neighbouring page, shows `"Page deleted."` + Undo for **10 seconds**, stores in Recently deleted pages modal; blocks deleting the only remaining page and offers Clear content).
  - Drag-and-drop tab reordering with drop indicator.
  - Per-page content, undo/redo history (up to 60 steps), zoom, and pan.
  - Toggleable page thumbnail strip showing live miniature previews.
- Built fast two-layer `InkCanvas` engine (`src/engines/ink/` + `src/components/canvas/InkCanvas.tsx`):
  - Pointer Events with `setPointerCapture`, `getCoalescedEvents`, pressure-sensitive quadratic curves, `pointercancel` cleanup, and `touch-action: none`.
  - Live stroke renders on its own top canvas at most once per `requestAnimationFrame` with zero React state updates per point; moves to the committed page layer on pen up and triggers non-blocking autosave.
  - Strokes stored strictly in page units; `ResizeObserver` redraws crisply with DPR capped at `2`.
  - Opaque background painted before every line and stroke so no canvas can show black.
  - Palm rejection ignores touch events while a stylus is active (plus 600ms cooldown).
  - Tools: pen (theme-aware swatches + custom colour picker + thickness), stroke eraser (grouped undo per drag), pan, zoom (buttons, wheel toward cursor, pinch), fit page, fit width.
  - Added Settings → Layout & Type toggle **Low-latency canvas (experimental)** using `desynchronized: true` on the live layer (off by default).
- Added contextual **Edit** menu (`Undo`, `Redo`, `Add page after current`, `Clear "<page>"…`) shown while a canvas studio is active.
- Added Day 3 unit tests (`tests/ink.test.ts`) and updated `tests/projects.test.ts` for schema v2 defaults.

### Day 4 — Pens, erasers, lasso and rectangle selection, shapes
- Upgraded project schema to v3 (`PROJECT_SCHEMA_VERSION = 3`) adding `shapes: CanvasShape[]` to `ProjectCanvasPage` and optional stroke properties (`penId`, `opacity`, `lineStyle`, `pressureEnabled`, `points[].time`). Legacy v1/v2 pages migrate cleanly with `shapes: []`.
- Added 7 distinct pens powered by `perfect-freehand` (`src/engines/ink/pens.ts`, `renderer.ts`, `ToolIcons.tsx`): **fountain pen** (pressure & speed), **ballpoint** (even width), **pencil** (soft with deterministic seeded grain), **brush** (strong start/end taper), **marker** (custom chisel icon), **highlighter** (single closed `Path2D` fill so self-crossings never darken), and **shape pen** (recognises freehand line, rectangle, circle, or triangle; first Undo restores raw freehand ink, second Undo removes it).
- Remembered per-pen settings (`colour`, `width`, `opacity`, `pressureEnabled`, `lineStyle` solid/dashed), palette + custom colour picker, and configurable pen-tip marker (`dot`, `size circle`, or `none`) persisted via `AppSettings`.
- Built **partial** (splits strokes at circular eraser intersections) and **whole object** erasers with adjustable sizes (`8`, `16`, `28`, `44`).
- Built **rectangle** and **lasso** selection with move, corner resize, top rotation handle, recolour, duplicate, delete, cut, copy, and cross-page paste (shared clipboard across pages, plus `Delete`/`Backspace`, `Escape`, `Ctrl+X/C/V`).
- Added 16 basic geometry and maths diagrams (`line`, `arrow`, `double-arrow`, `rectangle`, `square`, `circle`, `ellipse`, `triangle`, `polygon` 3–10 sides, `arc`, `curve`, `number-line`, `axes`, `cube`, `cylinder`, `cone`).
- Increased per-page undo/redo history to **120 steps** (`PageContentSnapshot` covering strokes and shapes) with `Ctrl+Z`, `Ctrl+Y`, and `Ctrl+Shift+Z`.
- Grouped the toolbar logically (Pens, Eraser, Selection, Shapes, History, View) with a **Collapse/Expand** toggle and viewport-clamped `ToolbarPopover` portals so settings pop-ups never clip off screen.
- Extended the contextual **Edit** menu in `TopMenuBar.tsx` with Cut, Copy, Paste, Duplicate, and Delete selection.
- Added `tests/day4.test.ts` (37/37 total tests passing).

### Day 5 — Text, visual equation editor, images, page templates, right-click menu
- Upgraded project schema to **v4** (`PROJECT_SCHEMA_VERSION = 4`) adding `objects: PageObject[]`, `pageSizePreset`, `orientation`, and optional `customTemplate` to `ProjectCanvasPage`, and `objects: PageObject[]` to `PageContentSnapshot`. Legacy template names migrate (`'lined'` → `'ruled'`, `'grid'` → `'square-grid'`); unsafe non-`http:`/`https:` link URLs are stripped during migration.
- Upgraded IndexedDB storage (`IDB_SCHEMA_VERSION = 2`) with an `images` object store (`by-project` index) behind `StorageAdapter` (`saveImage`, `getImage`, `listProjectImages`, `deleteImage`); permanent project deletion cleans up its stored images.
- Added **MathLive** (`mathlive` 0.111.4) bundled strictly offline: imported `mathlive/fonts.css` and `mathlive/static.css` in `src/main.tsx`, copied all 20 KaTeX `.woff2` fonts to `public/mathlive/fonts/`, and configured `MathfieldElement.fontsDirectory = '/mathlive/fonts'` and `MathfieldElement.soundsDirectory = null`.
- Built **PageObjectsLayer** (`src/components/canvas/PageObjectsLayer.tsx`) supporting move, bottom-right resize, selection toolbar, delete (`Delete`/`Backspace`), and editing across all 5 object types:
  - **Text boxes** with inline editing, size selector, palette + custom colour.
  - **Visual equation editor** (`EquationEditorModal.tsx`) with categorised palettes (Common/Structures, Matrices, Greek, Geometry & Logic, Sums & Calculus), colour and size controls, no LaTeX required, rendered read-only via `<math-field read-only>` (no `dangerouslySetInnerHTML`).
  - **Images** inserted by file picker, drag-and-drop, or clipboard paste; stored in IndexedDB and cached for offline display.
  - **Editable tables** (`TableEditorModal.tsx`, 1–10 rows × 1–8 columns, header row styling, text size and colour).
  - **Web links** (`LinkEditorModal.tsx`, validated `http://`/`https://` URLs, open only when clicked via `<a target="_blank" rel="noopener noreferrer">`).
- Built **13 page templates** (`src/engines/ink/templates.ts` + `TemplatesPanel.tsx`): `blank`, `ruled`, `wide-ruled`, `narrow-ruled`, `square-grid`, `small-graph`, `large-graph`, `dotted`, `isometric`, `coordinate-plane`, `maths-working`, `stats-graph`, and `custom` (pattern, spacing, page/line/margin colours). Templates draw on their own layer beneath ink/shapes so erasing cannot remove them. Added **Templates** to the sidebar.
- Added **page sizes** (`A4`, `A3`, `16:9`, `custom` 200–4000 px) and `portrait`/`landscape` orientation. Resizing never deletes content and warns if any strokes, shapes, or objects fall outside the new page bounds.
- Added **CanvasQuickMenu** (`src/components/canvas/CanvasQuickMenu.tsx`) triggered by right-click on the canvas, 550ms touch long-press, or toolbar button: Select, Pen, Eraser, Colour swatches, Undo, Redo, Copy, Paste, Delete, Insert text, Insert shape, Zoom controls, Fit page, and Add page. Normal browser context menus stay enabled inside text fields (`<input>`, `<textarea>`, `[contenteditable]`, `<math-field>`).
- Added contextual **Insert** menu in `TopMenuBar.tsx` and toolbar **Insert** popover in `CanvasPages.tsx`.
- Added `tests/day5.test.ts` and updated `tests/ink.test.ts`, `tests/day4.test.ts`, and `tests/projects.test.ts` for schema v4 (43/43 total tests passing).

### Day 6 — Data Studio and statistics engine (ungrouped)
- Upgraded project schema to **v5** (`PROJECT_SCHEMA_VERSION = 5`) extending `ProjectDataset` with `mode` (`raw`, `value-frequency`, `category-frequency`, `paired`), `quartileMethod`, `roundingPlaces`, `customPercentile`, and `updatedAt`. `Grouped` mode is intentionally omitted until Day 7.
- Added pure TypeScript statistics engine (`src/engines/statistics/`) with zero React/DOM/browser dependencies:
  - `format.ts`: display-only rounding (`formatStatNumber`), exact step display, linear equation formatting, strict observation and non-negative integer frequency parsers (allows negative observations; rejects empty, text, negative frequencies, and fractional frequencies), and smart spreadsheet paste parser (TSV, CSV, semicolon, space, comma lists).
  - `quantiles.ts`: `O(log k)` cumulative-frequency binary search (`valueAtRank`) so large frequency counts never expand giant arrays; three quartile methods — default `p(n + 1) linear interpolation` (clamped at 1 and `n`), `Median of halves` (explicitly noting that percentiles and deciles fall back to `p(n + 1)`), and `Excel inclusive (QUARTILE.INC)`.
  - `engine.ts`: `analyseDataset` and `sortDatasetRows` computing count, total, min, max, mean, median, mode/modes (`"no mode"` when all distinct values occur equally often), range, Q1, Q2, Q3, IQR, custom percentile, deciles D1–D9, frequency table, ordered lists, category summaries (percentages & modal category), and paired least-squares regression (`y = mx + c`), Pearson `r`, `R²`, `S_xx`, `S_yy`, `S_xy` with full `formula`, `substituted`, and `steps` on every result and clear undefined explanations. No rounding occurs during calculation.
- Rebuilt Data Studio (`src/workspaces/data/`):
  - Multi-dataset tabs with New, Rename (modal), Duplicate, and Delete (confirmation + Undo).
  - Mode selector (`Raw list`, `Value & frequency`, `Category & frequency`, `Paired (x, y)`), spreadsheet paste modal (`PasteDataModal.tsx`) with Append/Replace and live row count preview, Sort asc/desc, and Clear (confirmation + Undo).
  - Virtualised editable spreadsheet table (`VirtualDataTable.tsx`) rendering only visible rows so 10,000+ rows remain responsive, with keyboard navigation (`Enter`, `ArrowUp`, `ArrowDown`), direct multi-cell clipboard paste, column sort buttons, per-row delete, and invalid cell highlighting.
  - Worked results panel (`ResultsPanel.tsx`) with display-only rounding control (0–6 d.p.), quartile method selector explicitly named beside results, custom percentile input, Show all / Collapse working toggle, expandable Formula / Substituted / Steps per statistic, Deciles D1–D9, frequency table, ordered values preview, category percentages, paired regression/correlation with collapsible `x`/`y` summaries, and clickable validation issues that jump directly to the offending cell.
- Wired `updateActiveProjectDatasets` into `ProjectContext.tsx` so all dataset changes persist automatically via IndexedDB debounced autosave.
- Added **Vitest** (`tests/statistics.spec.ts`, 17 tests) covering all Day 6 `DONE WHEN` assertions, all three quartile methods, mode edge cases, huge frequencies, categories, undefined results, spreadsheet parsing, sorting, and a 10,000-row benchmark. Updated `tests/day4.test.ts` migration expectation to schema v5. Updated `package.json` `test` script to run both `node:test` and `vitest`.

### Day 7 — Grouped data
- Upgraded project schema to **v6** (`PROJECT_SCHEMA_VERSION = 6`) adding `'grouped'` to `DatasetMode`, `IntervalStyle` (`'inclusive' | 'continuous'`), and optional `intervalStyle` and `assumedMean` fields to `ProjectDataset`.
- Added pure TypeScript grouped statistics engine (`src/engines/statistics/groupedTypes.ts`, `grouped.ts`) with zero React/DOM/browser dependencies:
  - Supports **inclusive** intervals (moves limits outward by half the gap — e.g. `±0.5` for whole numbers, `±0.05` for 1 decimal place) and **continuous** intervals (boundaries equal limits; boundary observations join the higher class).
  - Calculates lower/upper boundaries, class width (`h`), class mark (`x`), `f × x`, `d = x − A`, `f × d`, frequency density (`f / h`), less-than cumulative frequency (`cf <`), and greater-than cumulative frequency (`cf >`).
  - Flags overlaps, gaps, open-ended classes, invalid ordering, and unsorted rows.
  - **Automatic grouping** of raw (or value & frequency) datasets via **Sturges' rule** with editable class count, start value, width, and interval style, guaranteeing total frequency equals the observation count.
  - **Direct mean** (`Σfx / Σf`) and **assumed mean** (`A + Σfd / Σf`, editable `A`).
  - **Median**, **quartiles**, **IQR**, **deciles D1–D9**, and **custom percentiles** using `N/2`, `kN/4`, `kN/10`, `kN/100` interpolated inside the first class with `cf ≥ target` and `f > 0` (`L` and `h` from that class).
  - **Modal class** chosen by highest frequency (equal widths) or highest frequency density (unequal widths).
  - **Mode estimate** (`L + ((f1 − f0) / (2f1 − f0 − f2)) × h`) computed only when a single modal class exists and it and its immediate neighbours share equal widths (missing first/last neighbour counts as `0`); otherwise explains why there is no mode estimate.
  - **Open-ended classes**: blocks mean unless missing limit(s) are supplied; computes other measures only when their class is closed.
  - Labels all grouped results as **estimates** with formula, substituted values, and step-by-step working.
- Built **GroupedWorkspace** (`src/workspaces/data/GroupedWorkspace.tsx`) and **AutoGroupModal** (`src/workspaces/data/AutoGroupModal.tsx`), updated `PasteDataModal.tsx` and `parseSpreadsheetText` (supporting 3-column and `"1-10\t3"` shorthand paste), and wired **Grouped data** mode and **Group into classes** directly into `DataStudio.tsx`.
- Added Vitest suite `tests/grouped.spec.ts` (10 tests) covering all Day 7 `DONE WHEN` assertions plus decimal inclusive boundaries, overlaps/gaps, open-ended classes, missing neighbours, tied modal classes, Sturges' rule auto-grouping, and shorthand parsing. Updated `tests/day4.test.ts` migration expectation to schema v6 and scoped `package.json` Vitest script to `tests/*.spec.ts`.

### Day 8 — Import and data export
- Downloaded official **SheetJS 0.20.3** (`xlsx-0.20.3.tgz`) into `vendor/xlsx-0.20.3.tgz` and installed it locally as a bundled dependency (`file:./vendor/xlsx-0.20.3.tgz`; confirmed `node_modules/xlsx` is `0.20.3`) — no npm-registry `xlsx` package and zero runtime CDN requests.
- Built spreadsheet importers (`src/importers/`):
  - `types.ts`: shared limits (`MAX_IMPORT_FILE_BYTES = 10 MB`), worksheet/workbook/range types, and worker message contracts.
  - `spreadsheetParser.ts`: pure parser using SheetJS 0.20.3 supporting `.xlsx`/`.xlsm`, legacy BIFF8 `.xls`, and `.csv`/`.tsv` (UTF-8 BOM handling, negative number preservation, unescaping of formula-guard apostrophes on CSV re-import), plus A1 range parsing and worksheet slicing.
  - `spreadsheet.worker.ts` & `parseSpreadsheetFile.ts`: parses files off the main thread in a dedicated module Web Worker with zero-copy `ArrayBuffer` transfer and immediate worker termination. Refuses files over 10 MB, empty files, and unsupported extensions with clear messages.
- Built spreadsheet exporters (`src/exporters/`):
  - `spreadsheetExporter.ts`: `sanitiseCsvCell` protects text cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading apostrophe while leaving numeric values (including negative numbers) untouched; `exportDatasetToCsv` (RFC 4180), `exportDatasetToXlsxBuffer` (SheetJS 0.20.3 with proper numeric cells), and `buildPrintableFrequencyTableHtml` (HTML-escaped, zero external resources, printed via a hidden `iframe.srcdoc` without `window.open`).
- Built **ImportSpreadsheetModal** (`src/workspaces/data/ImportSpreadsheetModal.tsx`) and wired it into **Data Studio** (`src/workspaces/data/DataStudio.tsx`) and **File** menu (`src/app/TopMenuBar.tsx` via `ProjectContext.tsx`):
  - File picker and workspace drag-and-drop import.
  - Preview screen with worksheet selector, A1 cell range input, header row toggle, blank row removal, target data mode selector, column mapping dropdowns, and live editable validation table (highlights bad cells so they can be fixed before import).
  - Explicit **Add as a new dataset** vs **Replace current dataset** choice (never overwrites silently; Replace supports Undo). Cancel leaves existing data unchanged.
  - **Export** menu offering CSV, XLSX, and printable frequency table.
- Added Vitest suite `tests/import-export.spec.ts` (10 tests) covering 10 MB limit refusal, two-sheet XLSX, legacy BIFF8 XLS, UTF-8/BOM CSV & TSV parsing, CSV formula-injection protection, CSV & XLSX round-trip export/import with negative numbers, bad-cell detection/fixing before import, and HTML-escaped printable frequency tables across all modes.
- Updated stage labels in `AboutDialog.tsx` and `SettingsWorkspace.tsx` to Day 8 of 18.

### Day 9 — Core statistical graphs
- Upgraded project schema to **v7** (`PROJECT_SCHEMA_VERSION = 7`) adding `graphPages`, `activeGraphPageId`, and optional `graphConfig` on `ProjectCanvasPage` (reusing the Day 3 `ProjectCanvasPage` model and `src/engines/ink/pages.ts` helpers without interfering with Writing Studio pages or deleting datasets).
- Added `pixelsPerCm` screen-centimetre calibration setting to `AppSettings` (`DEFAULT_PIXELS_PER_CM = 96 / 2.54`, sanitised and persisted locally).
- Built pure TypeScript graph calculation engine (`src/engines/graphs/` — zero React/DOM/browser/network imports):
  - `types.ts` & `compute.ts`: bar charts (with gaps), histograms (touching bars on exact class boundaries; switches automatically to **frequency density** when widths differ), frequency polygons (equal-width grouped data only, plotted at class marks and closed at zero one class width beyond each end), cumulative frequency curves (less-than from `(first lower boundary, 0)` through upper boundaries; greater-than from lower boundaries down to `(last upper boundary, 0)`), and line graphs (`paired`, `value-frequency`, `category-frequency`).
  - **Fritsch–Carlson monotone cubic Hermite interpolation** for smooth ogives so cumulative frequency curves never overshoot or turn back, plus straight-segment option.
  - Validation refusing unsuitable dataset/graph combinations with clear explanations and tips.
  - Deterministic dataset signature (`computeDatasetSignature`) powering **Linked** (auto-updating) vs **Frozen copy** (`"Data changed. Update graph"` banner with Update button).
  - Scale presets (`Auto fit`, `1 cm to 1 unit`, `2 cm to 1 unit`, `1 cm to 2 units`, `2 cm to 5 units`, `Custom` with start, end, interval, divisions, label interval), major/minor grid options, paper sizes (`A4`, `A3`, `custom`, landscape/portrait), and snapping helpers.
- Built **Graph Studio** (`src/workspaces/graph/`):
  - `StatisticalGraphSvg.tsx`: pure SVG renderer with theme-aware graph paper, grids, ticks, titles, touching histogram bars vs gapped bar charts, closed frequency polygon, smooth monotone or straight ogives, line graphs, hover coordinate readouts, and interactive **Manual plotting** (click to place, drag points/bars/edges with minor-grid snapping).
  - `GraphPageBar.tsx`: scrollable tabs, `+` add after current, `"2 of 5"` counter, context/three-dot menu (Rename, Duplicate, Move left/right, Clear graph confirming by exact page name with Undo, Delete page with 10s Undo & Recently deleted restore; blocks deleting the only page), drag-to-reorder, and `PageUp`/`PageDown` navigation. Clearing/deleting never deletes any dataset.
  - `ScaleCalibrationModal.tsx`: interactive 10 cm real-ruler matching bar with slider, fine ± buttons, and 96 dpi reset.
- Added **Graph preview** button and **`SendToGraphModal`** (`src/workspaces/data/SendToGraphModal.tsx`) in Data Studio with graph type selection, live SVG preview, Linked/Frozen choice, and **Send to Graph Studio**.
- Added Vitest suite `tests/graphs.spec.ts` (9 tests) covering every Day 9 `DONE WHEN` check on Day 7's grouped data (`0.5`–`50.5` histogram, `-4.5` to `55.5` polygon, exact `(0.5,0)..(50.5,40)` ogive, monotone sweep, unequal-width frequency density, validation refusals, linked vs frozen edits, scale presets, and graph page lifecycle without deleting datasets). Updated `tests/day4.test.ts` migration expectation to schema v7 and stage labels in `AboutDialog.tsx` and `SettingsWorkspace.tsx`.

### Day 10 — More graphs and statistical overlays
- Extended pure graph engine (`src/engines/graphs/types.ts`, `compute.ts`, `overlays.ts`, `index.ts`) — zero React/DOM/browser/network imports:
  - **Pie chart (`'pie'`)**: draws sectors from exact unrounded angles (`angle = f / total × 360°`), rejects negative frequencies and zero totals, computes `pieRoundedAngleSum` from 1 d.p. angle labels, and warns whenever rounded labels do not total 360°.
  - **Pictogram (`'pictogram'`)**: computes full, half, and quarter symbols from `1 symbol = k` (`computePictogramSymbolSplit`), rejecting negative frequencies.
  - **Scatter plot (`'scatter'`)**: pairs `(x, y)` coordinates with least-squares regression line, equation, `r`, and `R²` from the statistics engine marked **calculated**.
  - **Box plot (`'box-plot'`)**: exact 5-number summary (`min`, `Q1`, `median`, `Q3`, `max`, `IQR`) with optional `1.5 × IQR` outliers for raw and value-frequency datasets; grouped datasets use outer class boundaries and are clearly marked as an **estimate**.
  - **Overlays engine (`overlays.ts`)**: `createDefaultOverlaysConfig()` starts all 12 overlay toggles **off**. `computeOverlaySummary()` computes availability, disabled reasons, modal labels (including safe comma-containing category names), and exact statistical values strictly from `analyseDataset` / `analyseGroupedDataset` (never from SVG pixel positions).
  - **Ogive guide inversion (`findXOnCurveForY`)**: solves `y(x) = targetY` exactly via piecewise-linear interpolation for straight ogives and 50-iteration bisection on Fritsch–Carlson monotone cubic Hermite interpolation for smooth ogives, keeping **read from graph** and **calculated** labelled separately.
- Updated `src/storage/projectModel.ts` to validate and sanitise `'pie'`, `'pictogram'`, `'scatter'`, `'box-plot'`, and `pie`/`pictogram`/`scatter`/`boxPlot`/`overlays` fields (backward-compatible with schema v7).
- Built `src/workspaces/graph/SpecialChartsSvg.tsx` (`PieChartSvg` with frequency/percentage/angle toggles and rounding note, `PictogramSvg` with 6 inline SVG symbols + `<clipPath>` half/quarter symbols + always-visible key, `ScatterPlotSvg` with hover/tap coordinates, calculated line & draggable hand-placed estimate line, and `BoxPlotSvg` with optional outliers and grouped estimate badge).
- Built `src/workspaces/graph/OverlayPanel.tsx` (12 independent checkboxes all off initially, disabled explanations, inline percentile/decile pickers, and ogive `read from graph` vs `calculated` readout).
- Extended `src/workspaces/graph/StatisticalGraphSvg.tsx` to render modal bar highlights, vertical mean/median/Q1/Q3/percentile/decile lines, IQR bracket, class boundaries, class marks, cumulative frequency labels, total badge, and horizontal-to-vertical ogive guide lines.
- Wired all 4 new chart types, type-specific inspector controls, `OverlayPanel`, and `SpecialChartsSvg` into `src/workspaces/graph/GraphStudio.tsx` and `src/workspaces/data/SendToGraphModal.tsx` (defaulting paired data preview to scatter).
- Updated build stage labels in `AboutDialog.tsx` and `SettingsWorkspace.tsx` to Day 10 of 18.
- Added Vitest suite `tests/day10.spec.ts` (13 tests) covering Rice 18 / Beans 12 / Yam 6 → 180°/120°/60°, negative frequency rejections, pie rounding mismatch warning, pictogram half/quarter splits, scatter regression & `r`, box plot outliers & grouped estimate, default-off overlays, category bar chart disabling mean with explanation, Day 7 straight-segment ogive median guide reading **28.83**, smooth ogive inversion, and independent overlay toggling.

### Day 11 — Axes, navigation and graph annotation
- Upgraded project schema to **v8** (`PROJECT_SCHEMA_VERSION = 8`) adding `axes`, `style`, `labelOffsets`, `annotations`, and `annotationsVisible` on `GraphPageConfig`, plus `graphPresets: GraphPreset[]` on `AppSettings` (sanitised in `src/storage/projectModel.ts` and `src/settings/defaults.ts`; save/delete actions in `SettingsContext.tsx`).
- Added pure TypeScript annotation, axis, zoom, and preset engine (`src/engines/graphs/annotations.ts`, re-exported from `src/engines/graphs/index.ts`) — zero React/DOM/browser/network imports:
  - **Movable & lockable axes**: `moveAxisIntersection` strictly blocks dragging locked axes (`yLocked` locks horizontal x-axis vertical position `yIntersection`; `xLocked` locks vertical y-axis horizontal position `xIntersection`), while `resetAxesConfig` restores `(0, 0)`.
  - **Data-coordinate layer**: `dataToPlotPoint` / `plotToDataPoint` bijection stores all annotations in graph (data) coordinates so marks stay attached across zoom, window resize, and scale changes without ever affecting statistical calculations or overlays.
  - **Navigation & zoom maths**: `clampGraphZoom`, `computeZoomAroundAnchor`, `computeFitGraphView` (`reset`, `fit-screen`, `fit-width`, `fit-page`, `actual-size`, `centre`), and `computeZoomToRect`.
  - **Hit-testing & helpers**: `computeMeasurementStats`, `pointInPolygon`, `hitTestAnnotation` (axis-normalised tolerances), `selectAnnotationsInLasso`, `translateAnnotation`, `extractGraphPresetFromConfig`, `applyGraphPresetToConfig`, `getGridStrokeDashArray`, and sanitisation helpers.
- Built **`GraphAnnotationLayer.tsx`** (SVG layer rendering all 16 annotation kinds mapped through `mapX`/`mapY`, plus selection highlights, active lasso polygon, and zoom-to-selection box) and **`GraphAnnotationToolbar.tsx`** (all 23 navigation & drawing tools, colour swatches + picker, thickness, opacity, undo/redo, hide/show, and clear annotations).
- Extended **`StatisticalGraphSvg.tsx`** with vector-sharp zoom sizing (`width/height = svgWidth/svgHeight * zoom` without bitmap scaling), movable/lockable axis drag handles, selectable/draggable graph & axis titles, custom grid line styles (`solid`/`dashed`/`dotted`) and colours, live cursor `(x, y)` reporting, and mounted `GraphAnnotationLayer`.
- Wired Day 11 into **`GraphStudio.tsx`**:
  - Navigation strip with zoom in/out, `%` readout, Reset, Fit screen, Fit width, Fit page, Actual size, Centre, Full screen toggle (`requestFullscreen` + CSS fallback), and live cursor `(x, y)` readout.
  - Non-passive wheel zoom toward cursor, two-finger Pointer Events pinch zoom, drag-to-pan (`pan` tool or middle mouse), and drag-box zoom to selection (`zoom` tool).
  - Inspector controls for **Axes & origin** (numeric inputs disabled when locked, independent lock/unlock toggles, Move axes button, Reset origin), **Grid style & colours** (with theme reset), **Selected label / annotation editor** (edit text via `Modal`, recolour, width, reset offset, delete with Undo), and **Saved presets** (save, apply, delete with Undo).
  - Per-page annotation undo/redo (`Ctrl+Z`/`Ctrl+Y`/`Ctrl+Shift+Z`), `Delete`/`Backspace` to remove selected annotations, `Escape` to clear selection/return to pointer, and **Clear annotations** custom confirmation dialogue + 10-second Undo toast affecting only annotations.
- Updated stage labels in `AboutDialog.tsx` and `SettingsWorkspace.tsx` to Day 11 of 18.
- Added Vitest suite `tests/day11.spec.ts` (6 tests) covering axis lock enforcement, data-coordinate attachment across scale/viewport changes, annotation independence from stats/overlays, zoom/fit/zoom-to-rect math, hit-testing/lasso/translation/measurement stats, preset round-trip, and sanitisation. Updated `tests/day4.test.ts` migration expectation to schema v8.

### Day 12 — Reference Studio (PDF)
- Installed `pdfjs-dist` (`6.5.438`) locally with its worker bundled via Vite `?url` (`dist/assets/pdf.worker.min-*.mjs`) and copied `cmaps/` and `standard_fonts/` into `public/pdfjs/` (`dist/pdfjs/`) for 100% offline reading with zero CDN requests.
- Upgraded **IndexedDB** schema to **v3** (`IDB_SCHEMA_VERSION = 3`) adding the `pdfFiles` object store (`by-project` index) behind `StorageAdapter` (`savePdf`, `getPdf`, `listProjectPdfs`, `deletePdf`, copying `ArrayBuffer`s safely and cleaning up on permanent project deletion). Implemented matching fallback methods in `localStorageAdapter.ts`.
- Upgraded project schema to **v9** (`PROJECT_SCHEMA_VERSION = 9`) adding `activeReferenceFileId` and extending `ProjectReferenceFile` with `pageCount`, `lastPage`, `rotation`, and a separate non-destructive `annotations: PdfAnnotationStore` (sanitised in `src/storage/projectModel.ts`). Original PDF bytes are never uploaded or altered.
- Added `updateActiveProjectReferenceFiles` to `ProjectContext.tsx` so reference file metadata and separate annotations persist automatically through debounced autosave.
- Built pure PDF engine (`src/engines/pdf/` — zero React/DOM/browser/network imports):
  - `types.ts`: types for `PdfRotation`, `PdfToolId`, `PdfTextMarkup`, `PdfTextNote`, `PdfPageAnnotations`, `PdfAnnotationStore`, `StoredPdfAsset`, and search entries.
  - `coordinates.ts`: canonical unrotated PDF page coordinate transforms (`getPdfToViewMatrix`, `pdfPointToViewPoint`, `viewPointToPdfPoint`, `pdfRectToViewRect`, `viewRectToPdfRect`), zoom clamping, rotation helpers, `getRotatedPageSize`, `computePdfFitZoom`, and `sanitisePdfAnnotationStore`.
  - `search.ts`: `searchPdfPages`, `isScannedPdf`, `computeVisiblePageWindow` (bounded window calculation for 100+ page PDFs), and `classifyPdfLoadError` (clear messages for password-protected, incorrect password, and damaged/invalid PDFs).
- Built Reference Studio UI (`src/workspaces/reference/`):
  - `pdfLoader.ts`: offline `pdfjs-dist` setup + `destroyPdfDocument` WeakMap cleanup helper.
  - `PdfThumbnailItem.tsx`: lazy `IntersectionObserver` thumbnails with rotation and annotation count badges.
  - `PdfContextMenu.tsx`: right-click menu with Highlight/Underline/Copy selection, Add text note, ink tools, Zoom in/out, Fit width/page, Rotate clockwise, and Hide/Show toolbar.
  - `PdfPageView.tsx`: lazy-rendered page view (`IntersectionObserver` with `850px` overscan, exact placeholder sizing for 100-page PDFs), DPR-capped PDF canvas, selectable text layer with search match highlights, canonical PDF-space text markups (highlight/underline), sticky text notes, and **Writing Studio's exact ink/shape/eraser/lasso engine** (`drawStroke`, `drawCanvasShape`, `applyPartialEraser`, `hitTestStroke`, `selectInLasso`, `translateSelection`) rendered via `getPdfToViewMatrix` and `requestAnimationFrame` with zero React state updates per pointer sample.
  - `ReferenceStudio.tsx`: file picker & drag-and-drop import, multi-PDF switcher + removal confirmation, password unlock form & damaged-PDF error cards, page navigation, toggleable thumbnails, zoom/fit/rotate/full screen, search bar clearly warning when a scanned PDF has no searchable text, Highlight/Underline actions, ink tool controls + per-page undo/redo (`Ctrl+Z`/`Ctrl+Y`) + Clear page confirmation/Undo, sticky note `Modal`, and a **Hide toolbar** mode leaving only a single small floating **Show toolbar** button for uninterrupted reading.
- Updated build stage labels in `AboutDialog.tsx` and `SettingsWorkspace.tsx` to Day 12 of 18.
- Added Vitest suite `tests/day12.spec.ts` (6 tests) covering coordinate & rectangle bijections across all 4 rotations and zoom levels, fit/rotation helpers, search & scanned-PDF detection, 100-page visible-window math, password/damaged error classification, annotation sanitisation, and IndexedDB v3 storage round-trip + cleanup. Updated `tests/day4.test.ts` migration expectation to schema v9.

### Day 14 — Split screen and floating dockable toolbar, shortcuts
- Upgraded project schema to **v10** (`PROJECT_SCHEMA_VERSION = 10`) adding per-project `workspaceLayout?: WorkspaceSplitLayout` (sanitised in `src/storage/projectModel.ts` and persisted via `updateActiveProjectLayout` in `src/app/ProjectContext.tsx`).
- Extended `AppSettings` (`src/settings/defaults.ts`, `SettingsContext.tsx`) with persisted `quickToolbar: QuickToolbarConfig`, `keyboardShortcuts: KeyboardShortcutBinding[]`, active split-panel tracking (`activeStudioPanel`), and modal toggles for Customise Quick Toolbar and Keyboard Shortcuts.
- Created pure TypeScript layout & shortcuts engine (`src/engines/layout/` — zero React/DOM/browser/network imports):
  - `types.ts`: types for split presets, directions, maximised panes, phone modes (`tabs`/`stack`), quick toolbar docking/orientation/setups, and editable keyboard shortcuts.
  - `layout.ts`: all 4 split presets (`Graph + Data`, `Graph + Reference`, `Graph + Writing`, `Writing + Reference`) plus `Single`, ratio clamping (`0.15`–`0.85`), swap, equalise (`50/50`), maximise/minimise/restore, `clampToolbarPosition` (strictly keeps floating toolbar inside viewport), edge snapping (`floating`/`top`/`bottom`/`left`/`right`), favourites, deduped recents, hidden tools, custom ordering, saved setups, and restore default.
  - `shortcuts.ts`: editable shortcut catalogue with **zero browser-reserved defaults**, `isReservedBrowserShortcut` validator blocking browser-reserved combos (`Ctrl+T`, `Ctrl+W`, `Ctrl+N`, `Ctrl+R`, `Ctrl+Tab`, `F5`, `F11`, etc.), conflict detection, sanitisation, and typing-safe event matching.
- Built **`SplitWorkspace`** (`src/components/layout/SplitWorkspace.tsx`):
  - Seamless single or split views routed from `src/App.tsx`; switching layouts never resets work.
  - Accessible draggable divider (`role="separator"`, mouse/touch via Pointer Events, keyboard arrows, `Home`/`End`, double-click to equalise).
  - Per-panel frame with active-panel focus tracking, Hide/Minimise, Maximise/Restore, plus shared controls for presets, side-by-side / top-and-bottom, Equalise, Swap, and Full screen (`requestFullscreen` + CSS fallback).
  - Narrow/phone viewport (`< 768px`) switcher supporting **Tabs** or **Stack** mode.
  - Memoised studio bodies (`React.memo` + `contain: layout style`) so typing/inking in Writing Studio does not trigger re-renders in an adjacent PDF panel.
- Built **`QuickToolbar`** & **`QuickToolbarCustomiseModal`** (`src/components/layout/QuickToolbar.tsx`):
  - Floating mode (draggable handle, clamped inside viewport via `ResizeObserver`, `resize`, and `orientationchange`) and docked modes (`top`, `bottom`, `left`, `right`) mounted inside the flex shell so docked toolbars take their own space instead of covering work.
  - Horizontal/vertical orientation, collapse toggle, tooltips, active-panel tool switching, Favourites & Recent tools, right-click tool settings popover, and Customise modal (show/hide, favourites, reorder, named saved setups, **Restore default** with Undo).
- Built **`ShortcutsDialog`** (`src/components/layout/ShortcutsDialog.tsx`): editable shortcuts grouped by category with live key capture, browser-reserved blocking, conflict warnings, per-action Reset, and Reset all defaults.
- Integrated Split Screen, Quick Toolbar, and Keyboard Shortcuts controls into `AppShell.tsx` and the **View** menu (`TopMenuBar.tsx`), syncing menu shortcut labels with user-edited bindings.
- Updated stage labels in `AboutDialog.tsx` and `SettingsWorkspace.tsx` to Day 14 of 18 (Split Screen & Floating Toolbar).
- Added Vitest suite `tests/day14.spec.ts` (8 tests) covering all 4 split presets, divider clamping, swap/maximise/minimise/equalise, schema v10 migration, viewport clamping on shrink/rotate, edge snapping/favourites/recents/hidden/order/setups/restore default, browser-reserved shortcut blocking & conflict detection, and `sanitiseSettings` round-trip. Updated `tests/day4.test.ts` migration expectation to schema v10.

### Day 15 — Project files, export and print
- Installed `fflate`, `pdf-lib`, `@pdf-lib/fontkit`, and `dejavu-fonts-ttf` locally; copied `DejaVuSans.ttf` (740 KB) and `DejaVuSans-Bold.ttf` (690 KB) into `public/fonts/pdf/` (bundled into `dist/fonts/pdf/`) with zero CDN dependencies so Unicode maths glyphs (`Σ`, `σ`, `√`, `≤`, `≥`, `π`, superscripts, `×`, `÷`, `−`, `±`, `≠`, `≈`) embed reliably.
- Built `.mathspace` archive engine (`src/exporters/mathspaceArchive.ts`):
  - ZIP container (`fflate`) holding `manifest.json` with `schemaVersion`, complete project data, and binary assets (images and PDFs).
  - Supports Save As, Save a copy, Open, and Import (with re-keying on import and automatic migration of older schema versions via `migrateProjectRecord`).
  - Rejects unsafe archive paths (`..`, leading `/`, drive letters, backslashes, null bytes, control characters), excessive sizes/entry counts, corrupted ZIPs, missing manifests, and broken JSON without harming the active project.
- Built cross-browser file access helper (`src/storage/fileAccess.ts`) using `showSaveFilePicker` / `showOpenFilePicker` when allowed, falling back cleanly to download/upload (inside preview iframes, Firefox, and Safari).
- Built offline export engines (`src/exporters/`):
  - `pdfFonts.ts`: exact physical units (`CM_TO_PT = 72 / 2.54`), paper presets (`A4`/`A3`, portrait/landscape), subsetted DejaVu Sans embedding via `@pdf-lib/fontkit`, and wrapped text drawing.
  - `graphExporter.ts`: standalone SVG, high-resolution PNG rasteriser, and vector PDF with page size, orientation, margins, background, grid, annotations, and statistics options. When `exactCentimetreGrid` is enabled, major grid squares are drawn at exactly `1 cm = 28.3464567 pt` (with 2 mm minor subdivisions) when printed at 100%.
  - `writingPdfExporter.ts`: current, selected, or all pages (`A4`/`A3`, portrait/landscape), expanding content bounds via `computePageContentBounds` to include out-of-page strokes, shapes, and objects so handwriting and labels are never clipped.
  - `referencePdfExporter.ts`: exports an annotated PDF as a new file using `pdf-lib` (preserving the original bytes untouched), drawing highlights, underlines, ink, shapes, sticky note badges, and optional note summary pages.
  - `statsReportPdfExporter.ts`: full Statistics Report PDF with chosen method, raw/grouped frequency tables, summary statistics, formulas, substituted values, working steps, deciles, raw data, and an embedded vector graph using DejaVu Sans maths fonts.
- Added `exportHistory` (capped at 50 entries; sanitised and persisted in `AppSettings`), optional `author`/`subject`/`description` on `ProjectSpecificSettings` (backward-compatible with schema v10), and `ExportHistoryKind` / `ExportHistoryEntry` types.
- Built `ProjectExportDialogs.tsx` (Graph, Writing PDF, Reference PDF, Statistics Report PDF, `.mathspace` File tabs, plus embedded `<iframe src={blobUrl}>` **Print preview** modal without `window.open`) and `ProjectPropertiesDialog`.
- Completed the `File` menu (`Save As`, `Save a copy`, `Open .mathspace`, `Import .mathspace`, `Export & print…`, `Export graph…`, `Export writing…`, `Export annotated PDF…`, `Export statistics report PDF…`, `Project properties…`), added **Export history** (name, type, date, clear with confirmation + Undo) to `Sidebar.tsx`, and updated stage labels in `AboutDialog.tsx` and `SettingsWorkspace.tsx` to Day 15 of 18 (Project Files, Export & Print).
- Re-exported `generateId` from `src/storage/index.ts` and aligned graph engine signatures/property names (`computeGraphFromManualItems`, `computeGraphFromDataset`, `resolveEffectiveAxisScale`, `computeOverlaySummary`, `slice.angle`, `bar.x0`/`bar.x1`) and nullable grouped boundary guards in `graphExporter.ts` and `statsReportPdfExporter.ts`.
- Added Vitest suite `tests/day15.spec.ts` (8 tests) covering `.mathspace` round-trip with images/PDFs & re-keying, unsafe path & broken file rejection, legacy v2 → v10 migration, exact `CM_TO_PT` graph PDF/SVG export, out-of-page Writing PDF bounds, non-destructive Reference PDF export, Statistics Report PDF with embedded DejaVu Sans fonts, and `exportHistory` sanitisation.

### Day 17 — Desktop app and GitHub release
- Created isolated `desktop/` folder with its own `package.json` using `electron` `45.8.2` and `electron-builder` `26.18.0` so the web preview never installs Electron.
- Generated a crisp local `512×512` PNG app icon at `desktop/assets/icon.png` matching the Exercise Book MathSpace Studio emblem (zero external assets).
- Built pure Node helper `desktop/fileStore.cjs` with:
  - Strict `app://studio` asset path confinement (`resolveBundledAssetPath` blocking `..`, encoded traversal, backslashes, and null bytes).
  - Extension allowlist, filename sanitisation, and MIME type mapping.
  - Atomic saves (`writeFileAtomically`: sibling temp file → `fsync` → `rename`, cleaning up temp files on error so existing files cannot be corrupted).
  - Sanitised recent files persistence stripping raw OS paths before returning entries to the renderer (`toPublicRecentFiles`).
- Built hardened Electron main process (`desktop/main.cjs`) and sandboxed preload (`desktop/preload.cjs`):
  - `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `allowRunningInsecureContent: false`.
  - Loads bundled `../dist` exclusively through the custom privileged `app://studio` protocol (never a hosted address), with strict CSP and `X-Content-Type-Options: nosniff`.
  - Blocks navigation (`will-navigate`) and popups (`setWindowOpenHandler` deny) to any external origin; denies sensitive permissions and `<webview>` attachment by default.
  - Minimal, sender-validated IPC bridge (`openFile`, `openRecentFile`, `saveFile`, `saveAsFile`, `getRecentFiles`, `clearRecentFiles`, `onMenuAction`) using opaque session tokens so the renderer never passes raw OS file paths.
  - Application name, icon, version (`1.0.0`), single-instance lock, persisted window bounds, and native desktop menu with `CmdOrCtrl+N` (New Project), `CmdOrCtrl+O` (Open), `CmdOrCtrl+S` (Save), `CmdOrCtrl+Shift+S` (Save As), Edit, View, and Help → About.
- Built `DesktopStorageAdapter` (`src/storage/desktopAdapter.ts`) implementing `StorageAdapter` (`kind: 'desktop'`) over IndexedDB + validated Electron IPC, auto-selected in `src/storage/index.ts` only when running in Electron. Routed `saveBytesWithFallback`/`openFileWithFallback` (`src/storage/fileAccess.ts`) and desktop menu actions (`src/app/AppShell.tsx`) through the bridge without altering web behaviour.
- Added `.github/workflows/release.yml` triggered by `v*` tags with `permissions: contents: write` and zero secrets in code:
  - `windows` (primary job on `windows-latest`, no `needs`, no `continue-on-error`): install, typecheck, test, build web, check desktop scripts, install desktop deps, package Windows x64 NSIS installer + portable EXE, publish GitHub Release with generated release notes.
  - `macos` (`macos-latest`, `continue-on-error: true`) and `linux` (`ubuntu-latest`, `continue-on-error: true`) run as separate parallel jobs uploading DMG and AppImage artefacts; `attach-optional-platforms` uploads whichever optional builds succeeded after Windows publishes so neither platform can ever block Windows.
- Added `README.md` covering development (web & desktop), GitHub Desktop commits, creating `v*` tags, GitHub Releases, and unsigned installer warnings (Windows SmartScreen, macOS Gatekeeper, Linux AppImage).
- Updated `.gitignore` to ignore `desktop/node_modules/` and `desktop/release/`, and updated stage labels in `AboutDialog.tsx` and `SettingsWorkspace.tsx` to Day 17 of 18 (Desktop App & Release).
- Added Vitest suite `tests/day17.spec.ts` (7 tests) verifying isolated `desktop/package.json` & icon, Electron security invariants, path traversal blocking, atomic writes, `DesktopStorageAdapter` IPC contract, `.github/workflows/release.yml` structure/paths/no-secrets, and `README.md` contents.

### Day 13 — Images, audio and video
- Built pure TypeScript media engine (`src/engines/media/types.ts`, `geometry.ts`, `index.ts`) with zero React/DOM/browser/network imports:
  - File classification (`classifyReferenceMedia`) covering PDF, PNG, JPEG, GIF, WebP, SVG, BMP, MP4 (H.264), WebM, OGG, MP3, WAV, M4A, AAC, and FLAC, with helpful conversion hints for unsupported formats (AVI, WMV, MKV, MOV, HEIC, TIFF, PSD, WMA, DOCX, PPTX, and unknown binaries).
  - Exact invertible 2D affine matrix (`getImageToViewMatrix`, `imageToViewPoint`, `viewToImagePoint`) mapping canonical unrotated/unflipped image coordinates into transformed display coordinates across zoom, 0°/90°/180°/270° rotation, and horizontal/vertical flips.
  - Storage quota error detection (`isStorageQuotaError`), `LARGE_MEDIA_WARNING_BYTES` (`200 MB`), `formatMediaTime`, `computeMediaFitZoom`, and `sanitiseMediaAnnotations`.
- Extended `ProjectCanvasPage` with optional `backgroundImageId?: string | null` and `ProjectReferenceFile` with optional `mediaKind`, `naturalWidth`, `naturalHeight`, `flipH`, `flipV`, and `mediaAnnotations` (`src/types/index.ts` and backward-compatible migration in `src/storage/projectModel.ts`, keeping `PROJECT_SCHEMA_VERSION = 10`).
- Added transparent background-layer rendering support in `src/engines/ink/renderer.ts` (`transparentBackground = false`) and `src/components/canvas/InkCanvas.tsx` so Writing Studio pages with `backgroundImageId` render the real `<img>` (including animated GIFs) beneath a transparent committed ink canvas while leaving standard pages untouched.
- Built `ImageMediaViewer` (`src/workspaces/reference/ImageMediaViewer.tsx`):
  - Renders the original image or GIF in a live `<img>` element under transparent committed + live Writing Studio ink canvases so animated GIFs keep animating while drawing.
  - Exact CSS `matrix(...)` + canvas `setTransform(...)` alignment keeps drawings, shapes, and readable HTML labels pinned to the image after zoom, rotate (CW/CCW), and flip (H/V).
  - Zoom (`%`, in/out, Ctrl/Meta+wheel, Fit screen, Fit width, 100%), Pan, Rotate, Flip, Reset, Full screen, Pen/Pencil/Highlighter/Eraser (partial/whole)/Lasso/Shape/Line/Arrow/Label, colours, size, opacity, Undo/Redo (`Ctrl+Z`/`Ctrl+Y`), Clear annotations (confirm + 10s Undo), and **Use as writing page background**.
- Built `AudioVideoViewer` (`src/workspaces/reference/AudioVideoViewer.tsx`) supporting MP4 (H.264), WebM, MP3, WAV, OGG, M4A, and FLAC with accessible play/pause (Space), seek timeline scrubber with formatted timestamps, skip ±10s, volume/mute, speed (`0.25×`–`2×`), full-screen video, and helpful codec/playback error messages.
- Updated `ReferenceStudio` (`src/workspaces/reference/ReferenceStudio.tsx`) while preserving all Day 12 PDF capabilities:
  - Accepts PDFs, images, GIFs, audio, and video via file picker and drag-and-drop; reuses the existing IndexedDB `pdfFiles` store so stored media reopens after reload and travels with `.mathspace` archives.
  - Displays clear non-destructive messages for unsupported files, warns with a confirmation dialogue before storing files larger than **200 MB**, and reports full storage (`QuotaExceededError`) clearly.
  - Added a toggleable **Reference files** list sidebar with file type icons, sizes, annotation counts, and Remove (confirmation + 10-second Undo restoring both metadata and binary bytes).
- Scoped PDF keyboard shortcuts (`Ctrl+F`, `Ctrl+Z`, `Ctrl+Y`, `PageUp`/`PageDown`) strictly to PDF mode so `ImageMediaViewer` handles its own Undo/Redo stack cleanly.
- Added Vitest suite `tests/day13.spec.ts` (10 tests) covering media classification, unsupported hints, 200 MB threshold, quota error detection, exact affine round-trips across all 4 rotations × 4 flip states × 5 zoom levels, dimension swapping, fit zoom, timestamp formatting, annotation sanitisation, and migration preserving Day 13 metadata and `backgroundImageId`.

### Day 16 — Installable offline web app (PWA)
- Installed `vite-plugin-pwa` as a dev dependency and configured it in `vite.config.ts`:
  - `registerType: 'prompt'` so updates never reload the page automatically while the user is working.
  - `injectRegister: false` so registration runs strictly through our guarded `PwaProvider`.
  - Complete Web App Manifest (`id: '/'`, `name: 'MathSpace Studio'`, `short_name: 'MathSpace'`, `description`, `display: 'standalone'`, `start_url: '/'`, `scope: '/'`, `theme_color: '#1F4E8C'`, `background_color: '#F7F5EF'`).
  - Separate icon purposes (`any` for 192×192 and 512×512; `maskable` for 512×512) with zero `"any maskable"` overlap.
  - Workbox precaching (`globPatterns` including `js, mjs, css, html, ico, png, svg, woff, woff2, ttf, bcmap, pfb, wasm`, `maximumFileSizeToCacheInBytes: 12 MiB`, `navigateFallback: 'index.html'`, `cleanupOutdatedCaches: true`, and `runtimeCaching: []` with zero external URLs).
  - Enabled `devOptions: { enabled: true, type: 'module' }` and added `"vite-plugin-pwa/client"` to `tsconfig.json`.
- Created original Exercise Book brand icons locally (zero external assets): `public/icon.svg`, `public/pwa-192x192.png` (`192×192`), `public/pwa-512x512.png` (`512×512`), `public/pwa-maskable-512x512.png` (`512×512` with safe-zone margin on `#1F4E8C` full-bleed background), and `public/apple-touch-icon.png` (`180×180` PNG for iOS Safari).
- Added PWA metadata tags to `index.html` (`theme-color`, `mobile-web-app-capable`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`, `apple-mobile-web-app-title`, `apple-touch-icon`, `icon.svg`).
- Added pure, unit-testable guard `src/pwa/environment.ts` (`shouldRegisterServiceWorker`, `detectPwaEnvironment`, `isStandaloneDisplayMode`, `isIOSDevice`) that skips service worker registration cleanly inside Electron (bridge or userAgent), non-HTTP(S) protocols (`app:`, `file:`), insecure remote hosts, browsers without `serviceWorker`, and cross-origin/AI Studio preview frames without errors.
- Added `PwaProvider` / `usePwa` (`src/pwa/PwaContext.tsx`) mounted in `src/App.tsx`:
  - Flushes unsaved project edits via `saveNow()` before any user-triggered update reload.
  - Handles `beforeinstallprompt`, `appinstalled`, standalone detection, iOS Safari detection, manual `checkForUpdates()`, and Cache Storage entry counting.
- Added `PwaHeaderActions` and `OfflineSettingsSection` (`src/components/PwaControls.tsx`):
  - **New version available** button shown in `TopMenuBar` (and in `StatusBar` when the menu bar is hidden) only when a new service worker is waiting — never auto-reloads.
  - **Install app** button shown when supported (or iOS Safari Share → Add to Home Screen instructions modal) and hidden once installed or inside Electron.
  - Added **Offline** tab to `SettingsWorkspace.tsx` showing live connection status, service worker status/reason, cached offline file count, local storage quota & persistent storage request button, Install & Check for updates controls, zero-external-requests statement, and checklist of precached airplane-mode components.
- Updated stage labels in `AboutDialog.tsx` and `SettingsWorkspace.tsx` to Days 1–17 of 18.
- Added Vitest suite `tests/day16.spec.ts` (9 tests) covering registration guards, exact PNG IHDR icon dimensions, `vite-plugin-pwa` config invariants, `index.html` metadata, zero forbidden dialogues, and zero external requests.

### Day 18 — Full test and polish (No new features)
- Completed static leak, dead-button, console, forbidden-API, and external-URL audits across `src/` and `index.html`:
  - Zero `window.alert`/`confirm`/`prompt`/`open`, zero `dangerouslySetInnerHTML`, zero `console.log`/`debug`, zero `TODO`/`FIXME`, zero `@ts-ignore`/`@ts-nocheck`, and zero external CDN/font URLs.
  - Confirmed every `ResizeObserver`, `IntersectionObserver`, `requestAnimationFrame`, `setInterval`, `setTimeout`, and `URL.createObjectURL` cleans up cleanly on unmount.
- Lazy-loaded all four studios on demand in `src/components/layout/SplitWorkspace.tsx` (`React.lazy` + `<Suspense>` with accessible `role="status"` fallback inside `ErrorBoundary`), producing separate precached production chunks (`GraphStudio`: `105.28 kB`, `DataStudio`: `481.11 kB`, `ReferenceStudio`: `571.17 kB`, `WritingStudio`: `958.51 kB`).
- Memoised `PdfPageView` and `PdfThumbnailItem` (`React.memo`) to avoid unnecessary redraws across large multi-page PDFs, and moved PDF proxy unmount disposal in `ReferenceStudio.tsx` to a ref (`pdfDocRef`).
- Replaced `__dirname` with `import.meta.dirname` in `vite.config.ts` to eliminate the Vite 8 warning.
- Updated stage labels in `AboutDialog.tsx` and `SettingsWorkspace.tsx` to Days 1–18 of 18.
- Added Vitest suite `tests/day18.spec.ts` (13 tests) covering empty data, invalid data, zero-variance paired regression, 10,000-row dataset stress test, 50-page canvas lifecycle & migration, 100-page PDF windowing/search/coordinate round-trip, `QuotaExceededError` detection, Electron/iframe SW guards, WCAG AA contrast checks on both themes, and forbidden-API/offline source hygiene.
- Wrote complete, honest report in `docs/TEST_REPORT.md` including feature matrix, stress results, manual verification steps, and honest limitations.

## Unfinished Work

- All 18 roadmap days are checked `[x]` in `docs/ROADMAP.md`.
- Menu `Tools` remains intentionally hidden per `AGENTS.md` (no dedicated standalone tools requested beyond studio controls).

## Verification Summary (Day 18)

- `npm run typecheck` (`tsc --noEmit` with `strict: true`): **PASS** (0 errors).
- `npm test` (`tsx --test tests/*.test.ts && vitest run tests/*.spec.ts`): **PASS** (**43/43** `node:test` across 15 suites + **126/126** Vitest across 13 files = **169/169 total**).
- `npm run build` (`vite build`): **PASS** (`2.13s`; static `dist/` with `manifest.webmanifest`, `sw.js`, **268 precached entries / `9,889.38 KiB`** covering all 4 lazy studio chunks, `pdf.worker`, `spreadsheet.worker`, fonts, and icons; zero runtime external URLs; no auto-register script).
- Live browser visual/responsive (`360×640`–`3440×1440`), keyboard DOM navigation, console, live GIF/video, printer 1 cm scale, HTTPS PWA install, and airplane-mode reload: **NOT TESTED** (no headless browser in this environment; manual checklist in `docs/TEST_REPORT.md`).
- Desktop installer builds & tests (Day 17): **NOT TESTED** (run via `.github/workflows/release.yml` on tag push).

## Known Bugs / Limitations

- No known bug can lose or corrupt user work; static checks and all 169 automated tests pass.
- See `docs/TEST_REPORT.md` Section 6 for the full honest list of limitations (main bundle size advisory, browser IndexedDB media limits, no OCR for scanned PDFs, unsigned desktop installers, no Playwright visual E2E suite).



