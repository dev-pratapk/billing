"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useOffline } from "@/components/offline-status";
import { refreshCounts, refreshSnapshot, runOnce } from "@/lib/offline/engine";
import * as store from "@/lib/offline/store";
import type { NumberBlock } from "@/lib/offline/types";

type Device = { id: string; name: string; lastSeenAt: string | null };

/** Settings → Offline billing (owner). Turn it on for this laptop, or off for this or another laptop. */
export function OfflineSetup({ devices }: { devices: Device[] }) {
  const router = useRouter();
  const s = useOffline();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("Counter laptop");
  const [thisId, setThisId] = useState<string | null>(null);

  useEffect(() => {
    store.getDevice().then((d) => setThisId(d?.id ?? null)).catch(() => undefined);
  }, [s.configured]);

  function turnOn() {
    setError(null);
    start(async () => {
      const res = await fetch("/api/offline/device", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
      const j = (await res.json().catch(() => ({ ok: false, error: "Could not reach the server." }))) as {
        ok: boolean; error?: string; device?: { id: string; name: string }; blocks?: NumberBlock[];
      };
      if (!j.ok || !j.device || !j.blocks) return setError(j.error ?? "Could not set up offline billing.");
      try {
        await store.setDevice(j.device, j.blocks);
        await refreshSnapshot();
        await refreshCounts();
        void runOnce();
      } catch (err) {
        return setError(err instanceof Error ? err.message : "This browser cannot store bills offline.");
      }
      toast.success("This laptop can now bill without internet.");
      router.refresh();
    });
  }

  function turnOff(deviceId: string, here: boolean) {
    setError(null);
    start(async () => {
      if (here && (await store.listOutbox()).length > 0) {
        return setError("Bills are still waiting on this laptop. Connect to the internet and let them sync first.");
      }
      const res = await fetch("/api/offline/device", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ deviceId }) });
      const j = (await res.json().catch(() => ({ ok: false, error: "Could not reach the server." }))) as { ok: boolean; error?: string; voided?: number };
      if (!j.ok) return setError(j.error ?? "Could not turn offline billing off.");
      if (here) {
        await store.clearDevice();
        await refreshCounts();
      }
      toast.success(`Offline billing turned off. ${j.voided ?? 0} unused bill numbers are now void.`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">
        For the counter laptop only. When the internet is down it keeps billing with numbers saved for it, and sends the
        bills to the server when the internet is back. Phones stay online-only.
      </p>
      {s.configured ? (
        <div className="space-y-2">
          <p className="text-base">
            <span className="font-medium">This laptop is set up</span> as &ldquo;{s.deviceName}&rdquo; · {s.numbersLeft} offline numbers ready
            {s.waiting > 0 && ` · ${s.waiting} bill${s.waiting === 1 ? "" : "s"} waiting`}
          </p>
          <Button variant="outline" className="h-12 text-base" disabled={pending || !thisId} onClick={() => thisId && turnOff(thisId, true)}>
            Turn off offline billing on this laptop
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="space-y-1.5 sm:flex-1">
            <Label htmlFor="device-name" className="text-base">Name for this laptop</Label>
            <Input id="device-name" value={name} onChange={(e) => setName(e.target.value)} className="h-12 text-base" />
          </div>
          <Button className="h-12 text-base" disabled={pending} onClick={turnOn}>
            {pending ? "Setting up…" : "Use this laptop for offline billing"}
          </Button>
        </div>
      )}
      {devices.filter((d) => d.id !== thisId).length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-sm font-medium">Other laptops set up</p>
          <ul className="divide-y rounded-lg border">
            {devices.filter((d) => d.id !== thisId).map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span>{d.name}{d.lastSeenAt && <span className="text-sm text-muted-foreground"> · last seen {new Date(d.lastSeenAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</span>}</span>
                <Button variant="outline" className="h-12 text-base" disabled={pending} onClick={() => turnOff(d.id, false)}>
                  Turn off (lost or replaced)
                </Button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">If that laptop still has waiting bills, they are still saved when it syncs, and marked for checking.</p>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">{error}</p>}
    </div>
  );
}
