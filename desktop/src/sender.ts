/**
 * Runs the shop's WhatsApp sender inside the desktop app (ADR 0024, D3), with the same code as the
 * server program (agent/src/sender.ts). The key from Settings is kept on this laptop, encrypted by
 * Windows when it can be; the WhatsApp link is kept in the app's folder so a restart needs no QR.
 * Bills saved while the app is closed wait on the server and go out when it is opened again.
 */
import { appendFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { safeStorage } from "electron";
import { startSender, type Sender, type SenderStatus } from "../../agent/src/sender";

export type HostStatus = Omit<SenderStatus, "qr"> & { configured: boolean; running: boolean; hasQr: boolean };

type Saved = { key: string; encrypted: boolean };

export class SenderHost {
  private sender: Sender | null = null;
  private last: SenderStatus | null = null;

  constructor(
    private readonly dir: string,
    private readonly shopUrl: () => string | null,
  ) {}

  private get keyFile() {
    return join(this.dir, "sender.json");
  }
  private get authDir() {
    return join(this.dir, "whatsapp-auth");
  }
  private get logFile() {
    return join(this.dir, "logs", "whatsapp-sender.log");
  }

  private async log(msg: string) {
    const line = `${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}  ${msg}\n`;
    try {
      await mkdir(dirname(this.logFile), { recursive: true });
      // Keep the log small: start again past 1 MB
      const big = await stat(this.logFile).then((s) => s.size > 1_000_000, () => false);
      await (big ? writeFile(this.logFile, line) : appendFile(this.logFile, line));
    } catch {
      // logging must never stop sending
    }
  }

  private async readKey(): Promise<string | null> {
    try {
      const saved = JSON.parse(await readFile(this.keyFile, "utf8")) as Saved;
      if (!saved.key) return null;
      return saved.encrypted ? safeStorage.decryptString(Buffer.from(saved.key, "base64")) : saved.key;
    } catch {
      return null;
    }
  }

  private async saveKey(key: string) {
    await mkdir(this.dir, { recursive: true });
    const encrypted = safeStorage.isEncryptionAvailable();
    const saved: Saved = { key: encrypted ? safeStorage.encryptString(key).toString("base64") : key, encrypted };
    await writeFile(this.keyFile, JSON.stringify(saved));
  }

  /** Starts with the saved key, if there is one (app start). */
  async resume() {
    const key = await this.readKey();
    if (key) this.run(key);
  }

  /** Saves a new key from Settings and starts sending. */
  async begin(key: string) {
    await this.end(true);
    await this.saveKey(key);
    this.run(key);
  }

  private run(key: string) {
    const url = this.shopUrl();
    if (!url) return;
    const sender = startSender({
      url,
      key,
      authDir: this.authDir,
      fakeDir: process.env.VGR_AGENT_FAKE_DIR?.trim() || null,
      log: (m) => void this.log(m),
      onStatus: (s) => (this.last = s),
    });
    this.sender = sender;
    void sender.done.then(async () => {
      if (this.sender !== sender) return;
      this.last = sender.status();
      this.sender = null;
      // Turned off in Settings: forget the key so it is not tried again at every start
      if (this.last.refused) await rm(this.keyFile, { force: true });
    });
  }

  /** Stops sending. forget: also drop the key and the WhatsApp link (the owner turned it off). */
  async end(forget: boolean) {
    const s = this.sender;
    this.sender = null;
    await s?.stop();
    if (forget) {
      this.last = null;
      await rm(this.keyFile, { force: true });
      await rm(this.authDir, { recursive: true, force: true });
    }
  }

  async status(): Promise<HostStatus> {
    const s = this.sender?.status() ?? this.last;
    return {
      configured: Boolean(this.sender) || (await this.readKey()) !== null,
      running: Boolean(this.sender),
      state: s?.state ?? "error",
      detail: s?.detail ?? null,
      name: s?.name ?? null,
      refused: s?.refused ?? null,
      hasQr: Boolean(s?.qr),
    };
  }
}
