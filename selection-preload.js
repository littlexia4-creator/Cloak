const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('areaSelection', { finish: rectangle => ipcRenderer.send('area-selection', rectangle) });
