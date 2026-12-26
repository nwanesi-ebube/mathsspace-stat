const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

const WEB_DIR = path.join(__dirname, 'web');
const HOME = 'app://bundle/';

// Serve the bundled web app from app:// so workers, fonts and storage behave as on a website.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

function serveWebFiles() {
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url);
    const file = path.normalize(path.join(WEB_DIR, decodeURIComponent(pathname)));
    if (!file.startsWith(WEB_DIR + path.sep)) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function fromApp(event) {
  return Boolean(event.senderFrame && event.senderFrame.url.startsWith(HOME));
}

function registerFileHandlers() {
  // The page never supplies a path: the person chooses it in the system dialog.
  ipcMain.handle('file:save', async (event, { suggestedName, data }) => {
    if (!fromApp(event)) throw new Error('Not allowed');
    const win = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      defaultPath: path.basename(String(suggestedName)),
    });
    if (canceled || !filePath) return null;
    const temp = `${filePath}.tmp`;
    await fs.writeFile(temp, Buffer.from(data));
    await fs.rename(temp, filePath);
    return path.basename(filePath);
  });

  ipcMain.handle('file:open', async (event) => {
    if (!fromApp(event)) throw new Error('Not allowed');
    const win = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePaths } = await dialog.showOpenDialog(win, { properties: ['openFile'] });
    if (canceled || filePaths.length === 0) return null;
    return { name: path.basename(filePaths[0]), data: await fs.readFile(filePaths[0]) };
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 360,
    minHeight: 560,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once('ready-to-show', () => win.show());

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(HOME)) event.preventDefault();
  });

  // Give the app up to 3 seconds to finish saving before the window closes.
  let closing = false;
  let readyToClose = false;
  win.on('close', (event) => {
    if (readyToClose) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    let timer = null;
    const finish = () => {
      clearTimeout(timer);
      ipcMain.removeListener('app:flushed', finish);
      readyToClose = true;
      win.close();
    };
    timer = setTimeout(finish, 3000);
    ipcMain.on('app:flushed', finish);
    win.webContents.send('app:flush');
  });

  win.loadURL(`${HOME}index.html`);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null); // the app has its own menu bar
    serveWebFiles();
    registerFileHandlers();
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
