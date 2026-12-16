const { contextBridge, ipcRenderer } = require('electron');

/**
 * Безопасный мост между Windows-оболочкой Electron и веб-интерфейсом Pistachio-IR.
 */
contextBridge.exposeInMainWorld('pistachioDesktop', {
  isElectron: true,
  notifyReady: () => {
    ipcRenderer.send('pistachio:renderer-ready');
  },
  onOpenFiles: (callback) => {
    const listener = (_event, files) => {
      if (Array.isArray(files)) callback(files);
    };
    ipcRenderer.on('pistachio:open-files', listener);
    return () => {
      ipcRenderer.removeListener('pistachio:open-files', listener);
    };
  },
});
