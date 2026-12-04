/**
 * Daily backup file on the counter laptop (ADR 0024, D4). Once a day, while the app is open and the owner
 * is logged in, it downloads the same full backup zip as Settings → Export & backup into
 * Documents\VGR Boutique backups and keeps the newest 30. With a staff login the app answers 403 and
 * the laptop simply tries again later.
 */
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { app, session } from "electron";
import type { Store } from "./store";

const KEEP = 30;
const HOUR = 60 * 60 * 1000;
export const istDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);

export type BackupStatus = { folder: string; lastOk: string | null; lastFile: string | null; lastError: string | null };

export class Backups {
  private busy = false;
  constructor(
    private readonly store: Store,
    private readonly shopUrl: () => string | null,
  ) {}

  get folder() {
    return process.env.VGR_BACKUP_DIR?.trim() || join(app.getPath("documents"), "VGR Boutique backups");
  }

  status(): BackupStatus {
    const b = this.store.get().backup;
    return { folder: this.folder, lastOk: b.lastOk, lastFile: b.lastFile, lastError: b.lastError };
  }

  /** Called every hour: backs up when today has no backup yet. */
  async daily() {
    const b = this.store.get().backup;
    if (b.lastOk && istDay(new Date(b.lastOk)) === istDay()) return;
    if (b.lastTry && Date.now() - new Date(b.lastTry).getTime() < HOUR - 60_000) return;
    await this.now();
  }

  /** Downloads a backup now. Returns an error message, or null. */
  async now(): Promise<string | null> {
    const shop = this.shopUrl();
    if (!shop || this.busy) return shop ? "A backup is already being made." : "No shop address yet.";
    this.busy = true;
    const tried = new Date().toISOString();
    const fail = (lastError: string) => {
      this.store.set({ backup: { ...this.store.get().backup, lastTry: tried, lastError } });
      return lastError;
    };
    try {
      // The window's session carries the login, so this is the same as the owner clicking Full backup
      const res = await session.defaultSession.fetch(`${shop}/api/export/backup`, { cache: "no-store" });
      if (res.status === 401) return fail("Not logged in. The backup is made when the owner is logged in.");
      if (res.status === 403) return fail("Only the owner's login can make a backup. It is made when the owner is logged in.");
      if (!res.ok) return fail(`The app answered ${res.status}.`);
      const zip = new Uint8Array(await res.arrayBuffer());
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1]?.replace(/[^\w.-]/g, "") || `vgr-backup_${istDay()}.zip`;
      await mkdir(this.folder, { recursive: true });
      await writeFile(join(this.folder, name), zip);
      // Keep the newest 30 (names sort by date)
      const old = (await readdir(this.folder)).filter((f) => /^vgr-backup_.*\.zip$/.test(f)).sort().slice(0, -KEEP);
      await Promise.all(old.map((f) => rm(join(this.folder, f), { force: true })));
      this.store.set({ backup: { lastOk: tried, lastTry: tried, lastFile: name, lastError: null } });
      return null;
    } catch (err) {
      return fail(`Could not reach the app: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.busy = false;
    }
  }
}
