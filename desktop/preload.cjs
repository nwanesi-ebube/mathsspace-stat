const { contextBridge, ipcRenderer } = require('electron');

let beforeClose = null;
ipcRenderer.on('app:flush', async () => {
  try {
    if (beforeClose) await beforeClose();
  } finally {
    ipcRenderer.send('app:flushed');
  }
});

contextBridge.exposeInMainWorld('desktop', {
  saveFile: (suggestedName, data) => ipcRenderer.invoke('file:save', { suggestedName, data }),
  openFile: () => ipcRenderer.invoke('file:open'),
  onBeforeClose: (handler) => {
    beforeClose = handler;
  },
});
