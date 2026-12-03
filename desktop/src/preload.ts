/**
 * Runs inside the shop page and the local setup/offline pages. Gives them a small, fixed set of
 * calls into the desktop app; nothing else from Node or Electron is reachable from the page.
 */
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("vgrDesktop", {
  isDesktop: true,
  version: (): Promise<string> => ipcRenderer.invoke("vgr:version"),
  /** Setup page: save the shop address and open it. Returns an error message, or null when it worked. */
  saveShopUrl: (url: string): Promise<string | null> => ipcRenderer.invoke("vgr:save-shop-url", url),
  /** Offline page: try the shop again. */
  retry: (): Promise<void> => ipcRenderer.invoke("vgr:retry"),
});
