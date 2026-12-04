/**
 * The VGR desktop app for the Windows counter laptop (ADR 0024) gives the page `window.vgrDesktop`.
 * In a normal browser or on a phone it is not there and everything works as before.
 */
export type PrintSize = "thermal80" | "a4";

export type VgrDesktop = {
  isDesktop: true;
  version: () => Promise<string>;
  print: (pdf: Uint8Array, size: PrintSize) => Promise<{ ok: true } | { ok: false; reason: "not-set" | "failed"; error?: string }>;
  printers: () => Promise<{ list: { name: string; label: string }[]; chosen: Record<PrintSize, string | null> }>;
  setPrinter: (size: PrintSize, name: string | null) => Promise<void>;
  testPrint: (size: PrintSize) => Promise<string | null>;
  /** WhatsApp sender on this laptop (D3). Missing in desktop apps older than D3. */
  senderStatus?: () => Promise<DesktopSenderStatus | null>;
  startSender?: (key: string) => Promise<string | null>;
  stopSender?: () => Promise<void>;
  /** Daily backup file on this laptop (D4). Missing in desktop apps older than D4. */
  backupStatus?: () => Promise<DesktopBackupStatus | null>;
  backupNow?: () => Promise<string | null>;
  openBackupFolder?: () => Promise<void>;
};

export type DesktopBackupStatus = { folder: string; lastOk: string | null; lastFile: string | null; lastError: string | null };

/** The desktop app, when it saves a backup file every day. */
export function desktopBackup(): (VgrDesktop & Required<Pick<VgrDesktop, "backupStatus" | "backupNow" | "openBackupFolder">>) | null {
  const d = desktopApp();
  return d && d.backupStatus && d.backupNow && d.openBackupFolder ? (d as ReturnType<typeof desktopBackup> & object) : null;
}

export type DesktopSenderStatus = {
  configured: boolean;
  running: boolean;
  state: "ready" | "needs_qr" | "logged_out" | "error";
  detail: string | null;
  name: string | null;
  refused: string | null;
  hasQr: boolean;
};

/** The desktop app, when it can run the WhatsApp sender. */
export function desktopSender(): (VgrDesktop & Required<Pick<VgrDesktop, "senderStatus" | "startSender" | "stopSender">>) | null {
  const d = desktopApp();
  return d && d.senderStatus && d.startSender && d.stopSender ? (d as ReturnType<typeof desktopSender> & object) : null;
}

/** The desktop app's calls, or null in a normal browser. Only call from the browser (effects, clicks). */
export function desktopApp(): VgrDesktop | null {
  if (typeof window === "undefined") return null;
  const d = (window as unknown as { vgrDesktop?: Partial<VgrDesktop> }).vgrDesktop;
  // An older desktop app without printing behaves like a browser
  return d?.isDesktop && typeof d.print === "function" ? (d as VgrDesktop) : null;
}
