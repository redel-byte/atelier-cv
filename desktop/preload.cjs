const { contextBridge, ipcRenderer } = require("electron");
const listen = (channel, callback) => {
  const handler = (_event, value) => callback(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};
contextBridge.exposeInMainWorld(
  "atelierDesktop",
  Object.freeze({
    isDesktop: true,
    platform: process.platform,
    version: "1.6.0",
    ai: Object.freeze({
      get: () => ipcRenderer.invoke("atelier:ai-get"),
      save: (input) => ipcRenderer.invoke("atelier:ai-save", input),
      test: (input) => ipcRenderer.invoke("atelier:ai-test", input),
      models: (input) => ipcRenderer.invoke("atelier:ai-models", input),
    }),
    storage: (operation, args) =>
      ipcRenderer.invoke("atelier:storage", { operation, args }),
    saveFile: (file) => ipcRenderer.invoke("atelier:save-file", file),
    copyText: (text) => ipcRenderer.invoke("atelier:copy-text", text),
    onMenuAction: (callback) => listen("atelier:menu-action", callback),
    onBeforeClose: (callback) =>
      listen("atelier:prepare-close", async (nonce) => {
        try {
          await callback();
          await ipcRenderer.invoke("atelier:close-ready", { nonce, ok: true });
        } catch (e) {
          await ipcRenderer.invoke("atelier:close-ready", {
            nonce,
            ok: false,
            error:
              e instanceof Error
                ? e.message
                : "Could not save the current document.",
          });
        }
      }),
  }),
);
