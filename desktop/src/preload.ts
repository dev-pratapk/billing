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

  // Printing with no print window (D2). Shop page only; the app checks where the call comes from.
  /** Prints the PDF on the printer chosen for that size. "not-set": no printer chosen yet. */
  print: (pdf: Uint8Array, size: "thermal80" | "a4"): Promise<{ ok: true } | { ok: false; reason: "not-set" | "failed"; error?: string }> =>
    ipcRenderer.invoke("vgr:print", pdf, size),
  /** Printers on this laptop and the ones chosen for the 80 mm receipt and A4. */
  printers: (): Promise<{ list: { name: string; label: string }[]; chosen: { thermal80: string | null; a4: string | null } }> =>
    ipcRenderer.invoke("vgr:printers"),
  setPrinter: (size: "thermal80" | "a4", name: string | null): Promise<void> => ipcRenderer.invoke("vgr:set-printer", size, name),
  /** Prints a short test page on the chosen printer. Returns an error message, or null. */
  testPrint: (size: "thermal80" | "a4"): Promise<string | null> => ipcRenderer.invoke("vgr:test-print", size),
});
