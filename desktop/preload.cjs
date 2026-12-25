'use strict';

/**
 * Sandboxed Electron preload bridge.
 * Exposes only validated, minimal IPC operations — never raw Node or fs APIs.
 */

const { contextBridge, ipcRenderer } = require('electron');

const ALLOWED_MENU_ACTIONS = new Set([
  'new-project',
  'open-project',
  'save-project',
  'save-as-project',
  'about',
]);

contextBridge.exposeInMainWorld('mathspaceDesktop', Object.freeze({
  isDesktop: true,
  platform: process.platform,
  openFile: (options) => ipcRenderer.invoke('desktop:open-file', options ?? {}),
  openRecentFile: (id) => ipcRenderer.invoke('desktop:open-recent-file', String(id ?? '')),
  saveFile: (payload) => ipcRenderer.invoke('desktop:save-file', payload),
  saveAsFile: (payload) => ipcRenderer.invoke('desktop:save-as-file', payload),
  getRecentFiles: () => ipcRenderer.invoke('desktop:get-recent-files'),
  clearRecentFiles: () => ipcRenderer.invoke('desktop:clear-recent-files'),
  onMenuAction: (listener) => {
    if (typeof listener !== 'function') {
      return () => undefined;
    }
    const wrapped = (_event, action) => {
      if (typeof action === 'string' && ALLOWED_MENU_ACTIONS.has(action)) {
        listener(action);
      }
    };
    ipcRenderer.on('desktop:menu-action', wrapped);
    return () => {
      ipcRenderer.removeListener('desktop:menu-action', wrapped);
    };
  },
}));
