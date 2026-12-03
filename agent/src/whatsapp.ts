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
  /** Pairing code shown while waiting, when linking by phone number (WA_PAIR_PHONE). */
  private pairCode: string | null = null;

  constructor(
    private readonly authDir: string,
    private readonly onStatus: (s: WaStatus) => void,
    private readonly log: (m: string) => void,
    /** Shop number with country code (e.g. 919876543210): also offer an 8-letter code, easier than a QR from far away. */
    private readonly pairPhone: string | null = null,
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
    this.pairCode = null; // a code belongs to one connection
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
    const sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: state,
      // Baileys logs every incoming message it can't decrypt; we only send, so keep the log quiet
      logger: pino({ level: "fatal" }),
      // Linking with a code only works for a browser name WhatsApp knows (shows as "Chrome (Windows)")
      browser: Browsers.windows("Chrome"),
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });
    this.sock = sock;
    sock.ev.on("creds.update", saveCreds);
    sock.ev.on("connection.update", (u) => {
      if (u.qr) {
        if (this.pairPhone && !this.pairCode && !state.creds.registered) {
          this.pairCode = "…";
          sock
            .requestPairingCode(this.pairPhone)
            .then((c) => {
              this.pairCode = c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
              this.log(`Pairing code for +${this.pairPhone}: ${this.pairCode} (WhatsApp → Linked devices → Link a device → Link with phone number instead)`);
              this.set({ state: "needs_qr", detail: `Or link with phone number, code ${this.pairCode}`, qr: this.status.qr });
            })
            .catch((e) => {
              this.pairCode = null;
              this.log(`Could not get a pairing code: ${e?.message ?? e}`);
            });
        }
        const detail = this.pairCode && this.pairCode !== "…" ? `Or link with phone number, code ${this.pairCode}` : "Scan the QR with the shop's WhatsApp";
        this.set({ state: "needs_qr", detail, qr: u.qr });
      }
      if (u.connection === "open") {
        this.pairCode = null;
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
          // 515 = "restart required", normal right after linking: reconnect at once
          this.set({ state: "error", detail: `Reconnecting (${code ?? "connection lost"})`, qr: null });
          setTimeout(() => void this.start(), code === DisconnectReason.restartRequired ? 500 : 5000);
        }
      }
    });
  }

  /** Sends the message (with the bill link). Throws FinalError when the number has no WhatsApp. */
  async sendText(tenDigits: string, text: string): Promise<void> {
    const sock = this.sock;
    if (!sock || !this.ready()) throw new Error("WhatsApp is not connected");
    const jid = `91${tenDigits}@s.whatsapp.net`;
    const [found] = (await sock.onWhatsApp(jid)) ?? [];
    if (!found?.exists) throw new FinalError(`${tenDigits} is not on WhatsApp`);
    await sock.sendMessage(found.jid, { text });
  }

  stop() {
    this.stopped = true;
    this.sock?.end(undefined);
  }
}
