const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadData: () => ipcRenderer.invoke('data:load'),
  saveData: (data) => ipcRenderer.invoke('data:save', data),
  resetData: () => ipcRenderer.invoke('data:reset'),
  dataFilePath: () => ipcRenderer.invoke('data:filePath'),
  exportExcel: (data) => ipcRenderer.invoke('excel:export', data),
  importExcel: () => ipcRenderer.invoke('excel:import'),
  printQuote: (html) => ipcRenderer.invoke('quote:print', html),
  saveQuotePdf: (html) => ipcRenderer.invoke('quote:savePdf', html),
  openPath: (p) => ipcRenderer.invoke('shell:openPath', p),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, action) => cb(action))
});
