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

### Desktop app (Electron)

The desktop wrapper lives in `desktop/` with its **own `package.json`** so web installs and previews never download Electron.

```bash
# 1. Build the web app first from the project root
npm run build

# 2. Install desktop dependencies and launch Electron
cd desktop
npm install
npm run check      # Check syntax of main, preload, and file helper scripts
npm start          # Opens MathSpace Studio from ../dist via app://studio
```

To build desktop installers locally:

```bash
cd desktop
npm run dist:win    # Windows x64 NSIS installer + portable EXE
npm run dist:mac    # macOS DMG
npm run dist:linux  # Linux x64 AppImage
```

Output installers are written to `desktop/release/` (ignored by Git).

### Desktop security design

- `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
- Loads the bundled `dist/` folder strictly through the custom privileged `app://studio` protocol — never a hosted URL.
- Blocks in-app navigation and popups to external websites.
- Uses a minimal, validated IPC bridge (`open`, `openRecent`, `save`, `saveAs`, `getRecentFiles`, `clearRecentFiles`, and menu actions). The renderer never sends raw filesystem paths to the main process.
- Writes files atomically (temporary sibling file, `fsync`, then atomic rename) so a crash cannot corrupt an existing `.mathspace` project.
- No API keys, tokens, or secrets are stored in the source code.

---

## Committing changes with GitHub Desktop

1. Open **GitHub Desktop** and select your MathSpace Studio repository.
2. Check the changed files list on the left to make sure build outputs (`dist/`, `desktop/release/`, `node_modules/`) are not included.
3. Write a short **Summary** (for example: `Day 17: add Electron desktop app and release workflow`) and optional description.
4. Click **Commit to main**.
5. Click **Push origin** in the top toolbar to upload your commit to GitHub.

---

## Creating a version tag

The release workflow runs automatically whenever you push a version tag starting with `v` (such as `v1.0.0`).

### Option A — In GitHub Desktop

1. Make sure your latest commit is pushed (`Push origin`).
2. Click the **History** tab at the top left.
3. Right-click the commit you want to release and choose **Create Tag…**.
4. Type the version tag (for example `v1.0.0`) — match the `version` field in `desktop/package.json` — and click **Create Tag**.
5. Click **Push origin** to push the new tag to GitHub.

### Option B — In a terminal

```bash
git tag v1.0.0
git push origin v1.0.0
```

---

## GitHub Releases

Once a `v*` tag is pushed, `.github/workflows/release.yml` runs automatically on GitHub Actions:

1. **Windows x64 (primary job)**: runs `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, packages the **NSIS installer** and **portable EXE**, and publishes the **GitHub Release** with automatically generated release notes.
2. **macOS (DMG)** and **Linux (AppImage)** run as separate jobs on their own runners (`macos-latest` and `ubuntu-latest`). If either fails, the Windows release is **not** affected.
3. If macOS or Linux succeed, a final step attaches their installers to the same release page.

You can monitor builds under **Actions** on GitHub and download finished installers under **Releases**.

---

## Unsigned installer warnings

Release installers built by the default workflow are **not code-signed** (no commercial code-signing certificate is embedded in this repository). Operating systems show a standard warning the first time you run an unsigned app:

- **Windows (Microsoft Defender SmartScreen)**: You may see *"Windows protected your PC"* with *"Unknown publisher"*. Click **More info**, verify the file came from your trusted GitHub Release page, and click **Run anyway**.
- **macOS (Gatekeeper)**: You may see *"MathSpace Studio cannot be opened because the developer cannot be verified"*. Right-click (or Control-click) the app in Applications and choose **Open**, then confirm **Open** — or allow it under **System Settings → Privacy & Security**.
- **Linux (AppImage)**: Mark the file executable (`chmod +x MathSpace*.AppImage`) or enable *"Allow executing file as program"* in the file's Properties before running it.

These warnings disappear only if you later sign releases with a paid Windows Authenticode or Apple Developer certificate configured as repository secrets.
