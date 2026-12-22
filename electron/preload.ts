/**
 * Aglaia — preload de Electron (sandbox: true, contextIsolation: true).
 * Expone la única superficie que el renderer puede tocar del proceso
 * principal: metadata de la app y la bóveda de secretos vía IPC. Sin Node,
 * sin fs, sin remote. Los valores de los secretos jamás regresan al renderer
 * (solo el estado "configurado" de cada clave).
 */
import { contextBridge, ipcRenderer } from 'electron';

const api = {
  /** Versión, puertos reales (asignados por el SO) y rutas de datos. */
  getInfo: () => ipcRenderer.invoke('aglaia:info'),

  /** ¿El SO ofrece cifrado (DPAPI/Keychain/libsecret) para la bóveda? */
  isEncryptionAvailable: () => ipcRenderer.invoke('aglaia:encryption-available'),

  /** { geminiApiKey: true, telegramBotToken: false, ... } — sin valores. */
  getSettingsConfigured: () => ipcRenderer.invoke('aglaia:settings-configured'),

  /** Guarda/actualiza secretos (cadena vacía borra la clave). Requiere reinicio
   *  para variables ya leídas por el servidor en el arranque. */
  saveSettings: (partial: Record<string, string>) =>
    ipcRenderer.invoke('aglaia:settings-save', partial),

  /** Notificación de actualización descargada (solo en app empaquetada;
   *  se instala al cerrar la app salvo que el usuario la lance antes). */
  onUpdateDownloaded: (cb: (info: { version?: string }) => void) => {
    ipcRenderer.on('aglaia://update-downloaded', (_event: unknown, info: { version?: string }) => cb(info));
  },
};

contextBridge.exposeInMainWorld('aglaiaDesktop', api);

export type AglaiaDesktopApi = typeof api;
