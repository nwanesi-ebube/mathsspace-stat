# MathSpace Studio

An offline-first mathematics workspace for teachers and students, featuring **Graph Studio**, **Data Studio**, **Writing Studio**, and **Reference Studio** (PDF). Everything runs locally on your device with no accounts, cloud databases, or external CDNs.

---

## Development

### Web app

The root project builds the static web app into `dist/`.

```bash
npm install
npm run dev        # Start local dev server
npm run typecheck  # Strict TypeScript check
npm test           # Run unit and Vitest suites
npm run build      # Produce static dist/ folder
```

---

## Desktop app

The Windows desktop wrapper lives in `desktop/` with its **own `package.json`** so web installs and previews never download Electron. It bundles `dist/` into `desktop/web/` and serves it offline over `app://bundle/index.html` with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.

### Local testing and packaging

```bash
# 1. Build the web app first from the project root
npm run build

# 2. Install desktop dependencies and start or package for Windows
cd desktop
npm install
npm start          # Copies dist/ to desktop/web, builds icon, launches Electron
npm run dist:win   # Builds NSIS installer and portable EXE in desktop/release/
```

### How to release (via GitHub Desktop)

1. Commit and push your latest changes to GitHub using **GitHub Desktop**. Make sure generated folders (`node_modules/`, `dist/`, `desktop/node_modules/`, `desktop/web/`, `desktop/build/`, `desktop/release/`) are not committed.
2. Click the **History** tab in GitHub Desktop.
3. Right-click the commit you want to release and choose **Create Tag…**.
4. Enter a version tag matching `v*.*.*` (for example `v1.0.0`) and click **Create Tag**.
5. Click **Push origin** to push the tag to GitHub.

Pushing a `v*.*.*` tag triggers `.github/workflows/release.yml`:
- **`build-windows`** (on `windows-latest`): installs web dependencies, runs `typecheck`, `test`, and `build`, updates `desktop/package.json` version to match the tag, installs desktop dependencies, runs `npm run dist:win`, and uploads the `.exe` installer and portable app.
- **`release`** (on `ubuntu-latest`): publishes a **GitHub Release** titled `MathSpace Studio <tag>` with automatically generated release notes and attaches both `.exe` files.

### Unsigned installer warning

The Windows installer (`MathSpace-Studio-Setup-*.exe`) and portable app (`MathSpace-Studio-Portable-*.exe`) are **unsigned** (no paid code-signing certificate is configured in this repository). Windows Defender SmartScreen may display *"Windows protected your PC"* with *"Unknown publisher"* the first time you run them. Click **More info**, confirm you downloaded the file from your repository's GitHub Releases page, and click **Run anyway**.

### Desktop data is separate from browser data

Your projects, datasets, drawings, and settings are stored locally inside Electron's own profile folder (separate IndexedDB and local storage from Chrome, Edge, Firefox, or Safari). To move a project between the web app and the desktop app, use **File → Save As (.mathspace)…** and **File → Open .mathspace file…**.

### Desktop security design

- `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
- Serves bundled files strictly via `app://bundle/` with path traversal protection (`403 Forbidden` outside `desktop/web`).
- Blocks in-app navigation outside `app://bundle/`; `https://` popups open in your system browser instead of inside Electron.
- Uses a minimal `window.desktop` bridge (`saveFile`, `openFile`, `onBeforeClose`). The renderer never passes filesystem paths; saves use the system dialog and write atomically via a `.tmp` file then rename.
- Waits up to 3 seconds on close for pending autosave writes to finish.
- Removes the native OS menu bar (keeping the app's own menu bar, `Ctrl+N`, `Ctrl+S`, `Ctrl+O`, and a **Full screen** button).
- Service worker registration is completely skipped whenever `window.desktop` is present.
