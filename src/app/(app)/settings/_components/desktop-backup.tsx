"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { FolderOpen, HardDriveDownload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { desktopBackup, type DesktopBackupStatus } from "@/lib/desktop";

const noSubscribe = () => () => {};
const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Settings → Export & backup, inside the desktop app only: the backup file it saves every day (ADR 0024). */
export function DesktopBackup() {
  const desk = useSyncExternalStore(noSubscribe, desktopBackup, () => null);
  const [st, setSt] = useState<DesktopBackupStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (desk) void desk.backupStatus().then(setSt);
  }, [desk]);

  if (!desk) return null;

  const now = async () => {
    setBusy(true);
    const err = await desk.backupNow().catch((e: unknown) => String(e));
    setSt(await desk.backupStatus());
    setBusy(false);
    if (err) toast.error(err);
    else toast.success("Backup saved on this laptop.");
  };

  return (
    <section aria-label="Backup on this laptop" className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <HardDriveDownload className="mt-0.5 size-6 shrink-0 text-primary" />
        <div className="min-w-0 space-y-1">
          <h2 className="text-base font-semibold">Backup on this laptop</h2>
          <p className="text-sm text-muted-foreground">
            Every day, while the app is open with the owner&apos;s login, a full backup is saved in{" "}
            <span className="break-all font-mono text-xs">{st?.folder ?? "Documents\\VGR Boutique backups"}</span>. The newest 30 are kept.
          </p>
        </div>
      </div>
      {st && (
        <p className="text-sm" data-testid="laptop-backup-status">
          {st.lastOk ? (
            <>
              Last backup: <span className="font-medium">{when.format(new Date(st.lastOk))}</span>
              {st.lastFile ? ` · ${st.lastFile}` : ""}
            </>
          ) : (
            "No backup saved on this laptop yet."
          )}
        </p>
      )}
      {st?.lastError && <p className="text-sm text-destructive">{st.lastError}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="xl" disabled={busy} onClick={() => void now()}>
          <HardDriveDownload />
          {busy ? "Saving…" : "Back up now"}
        </Button>
        <Button type="button" variant="outline" size="xl" onClick={() => void desk.openBackupFolder()}>
          <FolderOpen />
          Open folder
        </Button>
      </div>
    </section>
  );
}
