/**
 * WhatsApp through Baileys (unofficial, linked like WhatsApp Web; ADR 0018).
 * The link is kept in AUTH_DIR so a restart does not ask for the QR again. If WhatsApp logs this
 * device out, the link is wiped and a new QR is shown in Settings.
 */
import { rm } from "node:fs/promises";
import makeWASocket, { Browsers, DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState as loadAuthState, type WASocket } from "@whiskeysockets/baileys";
import pino from "pino";
import { FinalError } from "./runner";

export type WaStatus = { state: "ready" | "needs_qr" | "logged_out" | "error"; detail: string | null; qr: string | null };

export class WhatsApp {
  private sock: WASocket | null = null;
  private status: WaStatus = { state: "error", detail: "Starting…", qr: null };
  private stopped = false;

  constructor(
    private readonly authDir: string,
    private readonly onStatus: (s: WaStatus) => void,
    private readonly log: (m: string) => void,
  ) {}

  ready() {
    return this.status.state === "ready" && this.sock !== null;
  }

  private set(s: WaStatus) {
    this.status = s;
    this.onStatus(s);
  }

  async start(): Promise<void> {
    if (this.stopped) return;
    const { state, saveCreds } = await loadAuthState(this.authDir);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
    const sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: state,
      logger: pino({ level: "warn" }),
      browser: Browsers.windows("VGR Billing"),
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });
    this.sock = sock;
    sock.ev.on("creds.update", saveCreds);
    sock.ev.on("connection.update", (u) => {
      if (u.qr) this.set({ state: "needs_qr", detail: "Scan the QR with the shop's WhatsApp", qr: u.qr });
      if (u.connection === "open") {
        const me = sock.user?.id?.split(":")[0]?.split("@")[0];
        this.set({ state: "ready", detail: me ? `Linked to +${me}` : "Linked", qr: null });
        this.log("WhatsApp connected");
      }
      if (u.connection === "close") {
        this.sock = null;
        const code = (u.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        if (code === DisconnectReason.loggedOut) {
          this.log("WhatsApp logged this device out; a new QR will be shown");
          this.set({ state: "logged_out", detail: "Logged out from the phone. Scan the new QR.", qr: null });
          void rm(this.authDir, { recursive: true, force: true }).then(() => setTimeout(() => void this.start(), 2000));
        } else {
          this.set({ state: "error", detail: `Reconnecting (${code ?? "connection lost"})`, qr: null });
          setTimeout(() => void this.start(), 5000);
        }
      }
    });
  }

  /** Sends the bill PDF with the message as its caption. Throws FinalError when the number has no WhatsApp. */
  async sendPdf(tenDigits: string, pdf: Uint8Array, fileName: string, caption: string): Promise<void> {
    const sock = this.sock;
    if (!sock || !this.ready()) throw new Error("WhatsApp is not connected");
    const jid = `91${tenDigits}@s.whatsapp.net`;
    const [found] = (await sock.onWhatsApp(jid)) ?? [];
    if (!found?.exists) throw new FinalError(`${tenDigits} is not on WhatsApp`);
    await sock.sendMessage(found.jid, { document: Buffer.from(pdf), mimetype: "application/pdf", fileName, caption });
  }

  stop() {
    this.stopped = true;
    this.sock?.end(undefined);
  }
}
