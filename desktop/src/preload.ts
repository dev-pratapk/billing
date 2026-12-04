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

  // WhatsApp sender on this laptop (D3). Shop page only.
  senderStatus: (): Promise<{
    configured: boolean;
    running: boolean;
    state: "ready" | "needs_qr" | "logged_out" | "error";
    detail: string | null;
    name: string | null;
    refused: string | null;
    hasQr: boolean;
  } | null> => ipcRenderer.invoke("vgr:sender-status"),
  /** Saves the sender key made in Settings and starts sending. Returns an error message, or null. */
  startSender: (key: string): Promise<string | null> => ipcRenderer.invoke("vgr:sender-start", key),
  /** Stops sending and forgets the key and the WhatsApp link on this laptop. */
  stopSender: (): Promise<void> => ipcRenderer.invoke("vgr:sender-stop"),

  // Daily backup file on this laptop (D4). Shop page only.
  backupStatus: (): Promise<{ folder: string; lastOk: string | null; lastFile: string | null; lastError: string | null } | null> =>
    ipcRenderer.invoke("vgr:backup-status"),
  /** Makes a backup file now. Returns an error message, or null. */
  backupNow: (): Promise<string | null> => ipcRenderer.invoke("vgr:backup-now"),
  openBackupFolder: (): Promise<void> => ipcRenderer.invoke("vgr:backup-open"),
});
