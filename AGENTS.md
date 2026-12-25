# AGENTS.md

Standing rules for building **MathSpace Studio** across all 18 days.

## Product

- Four studios: **Graph Studio**, **Data Studio**, **Writing Studio**, and **Reference Studio**.
- One codebase for web, installable PWA, and Windows desktop (Electron).
- The app name is editable in **Settings** and propagates across the interface and document title.

## Stack

- React, TypeScript (`strict: true`), and Vite.
- Client side only: no Gemini API, API keys, Firebase, sign-in, or server database.
- Any server file only serves the built app.
- `npm run build` must produce a static `dist/` folder that works on any static host.

## Offline

- No CDN scripts, styles, fonts, images, or workers.
- Install every dependency through npm and bundle everything locally.

## Quality

- Every visible control must work.
- Do not show a control until its feature is built; when it is built, add it to the matching menu (`File`, `Edit`, `View`, `Insert`, `Tools`, or `Settings`).
- No fake or hard-coded results.
- Never remove working features.

## User Work

- Never lose or reset work when changing views.
- Destructive actions need a custom confirmation dialogue and an undo option.
- Never use `window.alert()`, `window.confirm()`, or `window.prompt()`.

## Structure

- `src/app` — application shell, menus, panels, error boundaries.
- `src/components` — shared accessible UI primitives.
- `src/workspaces/(home, graph, data, writing, reference, settings)` — workspace views.
- `src/engines/(statistics, graphs, ink, pdf)` — pure calculation and rendering engines.
- `src/storage` — storage and file access adapter interface and implementations.
- `src/importers` — data and file importers (CSV, XLS, XLSX, project files).
- `src/exporters` — data and document exporters (CSV, XLSX, PDF, PNG, SVG).
- `src/settings` — themes, design tokens, contrast checks, and settings provider.
- `src/types` — shared strict TypeScript types.
- `tests` — automated unit and integration tests.

All storage and file access goes through one adapter interface (`src/storage/StorageAdapter.ts`) so a desktop adapter can be added later without refactoring workspaces or engines.

## Language

- Use British spelling throughout the interface (`colour`, `customise`, `centre`, `behaviour`, `organise`, `dialogue`, `optimised`, `recognised`, `favourites`).

## End-of-day routine

1. Run type check (`npm run typecheck`), tests (`npm test`), and production build (`npm run build`); fix all errors.
2. Check the browser console for errors or warnings.
3. Report each `DONE WHEN` line as `PASS`, `FAIL`, or `NOT TESTED` with a reason. Never claim a test you could not run.
4. Update `docs/STATUS.md` with finished work, unfinished work, and known bugs.
5. Ask the user to test, then type `NEXT`.

## NEXT command

When the user's whole message is `NEXT`, change no code. Write the full prompt for the next unfinished day in `docs/ROADMAP.md` inside ONE fenced code block: day title, carry-over items from `docs/STATUS.md`, build list, `DONE WHEN` checks, and `Follow the End-of-day routine in AGENTS.md`. Write nothing outside the block.
