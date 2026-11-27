const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('atelionDesktop', {
  platform: process.platform,
  arch: process.arch,
  getModelStatus: () => ipcRenderer.invoke('model:status'),
  startModelDownload: (url) => ipcRenderer.invoke('model:startDownload', url),
  cancelModelDownload: () => ipcRenderer.invoke('model:cancelDownload'),
  deleteModel: () => ipcRenderer.invoke('model:delete'),
  onModelProgress: (cb) => {
    const handler = (_, data) => cb(data);
    ipcRenderer.on('model:progress', handler);
    return () => ipcRenderer.removeListener('model:progress', handler);
  },
  getVaultInfo: () => ipcRenderer.invoke('vault:getInfo'),
  chooseVaultFolder: () => ipcRenderer.invoke('vault:chooseFolder'),
  openVaultFolder: () => ipcRenderer.invoke('vault:openFolder'),
  syncVaultNotes: (notes) => ipcRenderer.invoke('vault:syncNotes', notes),
  bindAgentMcp: (target) => ipcRenderer.invoke('agent:bindMcp', target),
  onVaultExternalChange: (cb) => {
    const handler = (_, data) => cb(data);
    ipcRenderer.on('vault:externalChange', handler);
    return () => ipcRenderer.removeListener('vault:externalChange', handler);
  },
});
