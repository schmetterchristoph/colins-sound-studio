const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studio', {
  info: () => ipcRenderer.invoke('app:info'),
  saveSong: (name, data) => ipcRenderer.invoke('file:saveSong', { name, data }),
  saveProject: (name, json) => ipcRenderer.invoke('file:saveProject', { name, json }),
  openProject: () => ipcRenderer.invoke('file:openProject'),
  openAudio: () => ipcRenderer.invoke('file:openAudio'),
  openScore: () => ipcRenderer.invoke('file:openScore'),
  saveBytes: (name, ext, label, data) => ipcRenderer.invoke('file:saveBytes', { name, ext, label, data }),
  showInFolder: (p) => ipcRenderer.invoke('share:showInFolder', p),
  copyFile: (p) => ipcRenderer.invoke('share:copyFile', p),
  openExternal: (url) => ipcRenderer.invoke('share:open', url),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdate: (cb) => ipcRenderer.on('update:status', (_e, s) => cb(s))
});
