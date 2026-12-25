'use strict';

/**
 * MathSpace Studio — Electron main process.
 *
 * Security invariants:
 * - contextIsolation: true, nodeIntegration: false, sandbox: true
 * - Loads bundled ../dist exclusively through the privileged app://studio protocol
 * - Blocks navigation and popups to any external origin
 * - Validates sender origin and every IPC argument; renderer never passes OS file paths
 * - Saves files atomically (temporary sibling file -> fsync -> rename)
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { BrowserWindow, Menu, app, dialog, ipcMain, protocol, session } = require('electron');
const {
  MAX_DESKTOP_FILE_BYTES,
  getMimeType,
  isAllowedExtension,
  loadRecentFiles,
  resolveBundledAssetPath,
  sanitiseFilename,
  sanitiseFilters,
  saveRecentFiles,
  toPublicRecentFiles,
  upsertRecentEntry,
  writeFileAtomically,
} = require('./fileStore.cjs');

const APP_SCHEME = 'app';
const APP_HOST = 'studio';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const APP_ENTRY_URL = `${APP_ORIGIN}/index.html`;
const APP_DISPLAY_NAME = 'MathSpace Studio';
const WINDOW_STATE_FILENAME = 'window-state.json';
const RECENT_FILES_FILENAME = 'recent-files.json';

const ALLOWED_MENU_ACTIONS = new Set([
  'new-project',
  'open-project',
  'save-project',
  'save-as-project',
  'about',
]);

// Must be registered BEFORE app.whenReady().
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

app.setName(APP_DISPLAY_NAME);

/** Maps opaque renderer tokens to absolute OS paths opened or saved in this session. */
const sessionFileTokens = new Map();

/** @type {BrowserWindow | null} */
let mainWindow = null;

function getDistDirectory() {
  // Packaged ASAR layout places ../dist at <app>/dist; local dev uses ../dist.
  const bundledDist = path.join(__dirname, 'dist');
  if (fs.existsSync(bundledDist)) return path.resolve(bundledDist);
  return path.resolve(__dirname, '..', 'dist');
}

function getIconPath() {
  const icon = path.join(__dirname, 'assets', 'icon.png');
  return fs.existsSync(icon) ? icon : undefined;
}

function getRecentStorePath() {
  return path.join(app.getPath('userData'), RECENT_FILES_FILENAME);
}

function getWindowStatePath() {
  return path.join(app.getPath('userData'), WINDOW_STATE_FILENAME);
}

function registerSessionToken(filePath) {
  const resolved = path.resolve(filePath);
  for (const [token, existing] of sessionFileTokens.entries()) {
    if (existing === resolved) return token;
  }
  const token = crypto.randomUUID();
  sessionFileTokens.set(token, resolved);
  return token;
}

function isTrustedSender(event) {
  try {
    const senderUrl = event?.senderFrame?.url || event?.sender?.getURL?.() || '';
    const parsed = new URL(senderUrl);
    return parsed.protocol === `${APP_SCHEME}:` && parsed.host === APP_HOST;
  } catch {
    return false;
  }
}

function assertTrustedSender(event) {
  if (!isTrustedSender(event)) {
    throw new Error('Blocked untrusted IPC sender.');
  }
}

function loadWindowState() {
  const defaults = { width: 1280, height: 800, isMaximized: false };
  try {
    const file = getWindowStatePath();
    if (!fs.existsSync(file)) return defaults;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const width = Number.isFinite(raw?.width) ? Math.max(720, Math.min(4096, raw.width)) : 1280;
    const height = Number.isFinite(raw?.height) ? Math.max(520, Math.min(2560, raw.height)) : 800;
    const x = Number.isFinite(raw?.x) ? raw.x : undefined;
    const y = Number.isFinite(raw?.y) ? raw.y : undefined;
    return { width, height, x, y, isMaximized: Boolean(raw?.isMaximized) };
  } catch {
    return defaults;
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    const payload = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized,
    };
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getWindowStatePath(), JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // Non-fatal preference write failure.
  }
}

function sendMenuAction(action) {
  if (!ALLOWED_MENU_ACTIONS.has(action)) return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('desktop:menu-action', action);
}

function buildContentSecurityPolicy() {
  return [
    `default-src 'self' ${APP_ORIGIN} data: blob:`,
    `script-src 'self' ${APP_ORIGIN} 'wasm-unsafe-eval'`,
    `style-src 'self' ${APP_ORIGIN} 'unsafe-inline'`,
    `font-src 'self' ${APP_ORIGIN} data: blob:`,
    `img-src 'self' ${APP_ORIGIN} data: blob:`,
    `connect-src 'self' ${APP_ORIGIN} data: blob:`,
    `worker-src 'self' ${APP_ORIGIN} blob:`,
    `frame-src 'self' ${APP_ORIGIN} blob:`,
    `object-src 'none'`,
    `base-uri 'self' ${APP_ORIGIN}`,
  ].join('; ');
}

function registerAppProtocol() {
  const distDir = getDistDirectory();
  const csp = buildContentSecurityPolicy();

  protocol.handle(APP_SCHEME, async (request) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(request.url);
    } catch {
      return new Response('Bad request', { status: 400 });
    }

    if (parsedUrl.host !== APP_HOST) {
      return new Response('Forbidden host', { status: 403 });
    }

    let filePath = resolveBundledAssetPath(distDir, parsedUrl.pathname);
    if (!filePath) {
      return new Response('Forbidden path', { status: 403 });
    }

    // Serve SPA index.html for extensionless client routes or missing directory index.
    let exists = fs.existsSync(filePath);
    if (exists && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      exists = fs.existsSync(filePath);
    }
    if (!exists && !path.extname(filePath)) {
      filePath = path.join(distDir, 'index.html');
      exists = fs.existsSync(filePath);
    }
    if (!exists) {
      return new Response('Not found', { status: 404 });
    }

    try {
      const data = await fs.promises.readFile(filePath);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': getMimeType(filePath),
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': csp,
        },
      });
    } catch {
      return new Response('Internal read error', { status: 500 });
    }
  });
}

async function readFileForRenderer(filePath) {
  const resolved = path.resolve(filePath);
  if (!isAllowedExtension(resolved)) {
    throw new Error('This file type is not supported.');
  }
  const stat = await fs.promises.stat(resolved);
  if (!stat.isFile()) {
    throw new Error('Selected path is not a regular file.');
  }
  if (stat.size > MAX_DESKTOP_FILE_BYTES) {
    throw new Error('File exceeds the 100 MB safety limit.');
  }
  const buffer = await fs.promises.readFile(resolved);
  const storePath = getRecentStorePath();
  const updated = upsertRecentEntry(loadRecentFiles(storePath), resolved);
  await saveRecentFiles(storePath, updated);

  const token = registerSessionToken(resolved);
  return {
    token,
    name: path.basename(resolved),
    mimeType: getMimeType(resolved),
    size: buffer.byteLength,
    data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
  };
}

function coerceBytes(raw) {
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  throw new Error('Invalid binary payload.');
}

async function performSaveAs(parentWindow, payload) {
  const bytes = coerceBytes(payload?.bytes);
  if (bytes.byteLength > MAX_DESKTOP_FILE_BYTES) {
    throw new Error('File exceeds the 100 MB safety limit.');
  }
  const suggested = sanitiseFilename(payload?.filename, 'project.mathspace');
  const filters = sanitiseFilters(payload?.filters);

  const result = await dialog.showSaveDialog(parentWindow, {
    title: `Save — ${APP_DISPLAY_NAME}`,
    defaultPath: suggested,
    filters,
  });

  if (result.canceled || !result.filePath) {
    return { saved: false, cancelled: true, name: null, token: null };
  }

  let targetPath = path.resolve(result.filePath);
  if (!path.extname(targetPath)) {
    const fallbackExt = filters[0]?.extensions?.[0] || 'mathspace';
    targetPath = `${targetPath}.${fallbackExt}`;
  }
  if (!isAllowedExtension(targetPath)) {
    throw new Error('Selected file extension is not allowed.');
  }

  await writeFileAtomically(targetPath, bytes);
  const storePath = getRecentStorePath();
  const updated = upsertRecentEntry(loadRecentFiles(storePath), targetPath);
  await saveRecentFiles(storePath, updated);
  const token = registerSessionToken(targetPath);

  return {
    saved: true,
    cancelled: false,
    name: path.basename(targetPath),
    token,
  };
}

function registerIpcHandlers() {
  ipcMain.handle('desktop:open-file', async (event, options) => {
    assertTrustedSender(event);
    const filters = sanitiseFilters(options?.filters);
    const parent = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const result = await dialog.showOpenDialog(parent, {
      title: `Open — ${APP_DISPLAY_NAME}`,
      properties: ['openFile'],
      filters,
    });
    if (result.canceled || !result.filePaths?.[0]) {
      return null;
    }
    return readFileForRenderer(result.filePaths[0]);
  });

  ipcMain.handle('desktop:open-recent-file', async (event, id) => {
    assertTrustedSender(event);
    if (typeof id !== 'string' || !id.trim()) {
      throw new Error('Invalid recent file identifier.');
    }
    const entries = loadRecentFiles(getRecentStorePath());
    const match = entries.find((entry) => entry.id === id);
    if (!match) {
      throw new Error('Recent file entry was not found.');
    }
    return readFileForRenderer(match.path);
  });

  ipcMain.handle('desktop:save-file', async (event, payload) => {
    assertTrustedSender(event);
    const parent = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const token = typeof payload?.token === 'string' ? payload.token : '';
    const mappedPath = token ? sessionFileTokens.get(token) : undefined;

    if (!mappedPath) {
      return performSaveAs(parent, payload);
    }

    const bytes = coerceBytes(payload?.bytes);
    await writeFileAtomically(mappedPath, bytes);
    const storePath = getRecentStorePath();
    const updated = upsertRecentEntry(loadRecentFiles(storePath), mappedPath);
    await saveRecentFiles(storePath, updated);

    return {
      saved: true,
      cancelled: false,
      name: path.basename(mappedPath),
      token,
    };
  });

  ipcMain.handle('desktop:save-as-file', async (event, payload) => {
    assertTrustedSender(event);
    const parent = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    return performSaveAs(parent, payload);
  });

  ipcMain.handle('desktop:get-recent-files', async (event) => {
    assertTrustedSender(event);
    return toPublicRecentFiles(loadRecentFiles(getRecentStorePath()));
  });

  ipcMain.handle('desktop:clear-recent-files', async (event) => {
    assertTrustedSender(event);
    await saveRecentFiles(getRecentStorePath(), []);
    sessionFileTokens.clear();
    return [];
  });
}

function buildApplicationMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: APP_DISPLAY_NAME,
            submenu: [
              { label: `About ${APP_DISPLAY_NAME}`, click: () => sendMenuAction('about') },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'New Project',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendMenuAction('new-project'),
        },
        {
          label: 'Open…',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendMenuAction('open-project'),
        },
        { type: 'separator' },
        {
          label: 'Save',
          accelerator: 'CmdOrCtrl+S',
          click: () => sendMenuAction('save-project'),
        },
        {
          label: 'Save As…',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => sendMenuAction('save-as-project'),
        },
        ...(!isMac ? [{ type: 'separator' }, { role: 'quit', label: 'Exit' }] : []),
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(!app.isPackaged ? [{ type: 'separator' }, { role: 'toggleDevTools' }] : []),
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: `About ${APP_DISPLAY_NAME}`,
          click: () => sendMenuAction('about'),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow() {
  const state = loadWindowState();
  const win = new BrowserWindow({
    title: APP_DISPLAY_NAME,
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 720,
    minHeight: 520,
    show: false,
    backgroundColor: '#FAFAF7',
    icon: getIconPath(),
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: true,
    },
  });

  // Strict navigation lock: only app://studio is allowed inside this window.
  win.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol !== `${APP_SCHEME}:` || parsed.host !== APP_HOST) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  // Block all popups / new windows from renderer content.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.once('ready-to-show', () => {
    if (state.isMaximized) {
      win.maximize();
    }
    win.show();
  });

  win.on('close', () => saveWindowState(win));
  win.on('closed', () => {
    mainWindow = null;
  });

  mainWindow = win;
  void win.loadURL(APP_ENTRY_URL);
  return win;
}

// Restrict browser permissions by default (offline mathematics workspace).
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
      callback(false);
    });

    registerAppProtocol();
    registerIpcHandlers();
    buildApplicationMenu();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
