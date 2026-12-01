"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { CloudOff, Loader2, RefreshCw, TriangleAlert, Wifi } from "lucide-react";
import { getState, markScreensReady, runOnce, start, subscribe, type OfflineState } from "@/lib/offline/engine";
import { OfflineBillDoneLazy } from "./offline-bill-done-lazy";
import { listOutbox, type OutboxEntry } from "@/lib/offline/store";
import { formatPaise } from "@/lib/billing/money";
import { cn } from "@/lib/utils";

const SERVER_STATE: OfflineState = {
  configured: false, deviceName: null, online: null, syncing: false, waiting: 0, stuck: 0, numbersLeft: 0, snapshotAt: null, problem: null, screensReady: false,
};

/** Use the engine's state in a component (and start the engine once). */
export function useOffline(): OfflineState {
  useEffect(() => start(), []);
  return useSyncExternalStore(subscribe, getState, () => SERVER_STATE);
}

/**
 * Status bar for a laptop set up for offline billing (ADR 0007): Online / Offline (N waiting) /
 * Syncing, plus bills the server refused. Shows nothing on phones and other devices.
 */
export function OfflineStatusBar() {
  const s = useOffline();
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<OutboxEntry[]>([]);

  useEffect(() => {
    if (open) void listOutbox().then(setEntries);
  }, [open, s.waiting, s.stuck]);

  if (!s.configured) return null;

  const tone = s.stuck > 0 || s.online === false ? "bad" : s.syncing || s.waiting > 0 ? "busy" : "ok";
  const text =
    s.stuck > 0
      ? `${s.stuck} bill${s.stuck === 1 ? "" : "s"} could not be saved on the server. Tap to see why.`
      : s.online === false
        ? s.waiting > 0
          ? `Offline · ${s.waiting} bill${s.waiting === 1 ? "" : "s"} waiting on this laptop`
          : "Offline · you can still bill on this laptop"
        : s.syncing
          ? `Syncing ${s.waiting} bill${s.waiting === 1 ? "" : "s"}…`
          : s.waiting > 0
            ? `${s.waiting} bill${s.waiting === 1 ? "" : "s"} waiting to sync`
            : s.screensReady
              ? `Online · offline billing ready (${s.numbersLeft} numbers)`
              : "Online · getting offline billing ready…";
  const Icon = s.stuck > 0 ? TriangleAlert : s.online === false ? CloudOff : s.syncing ? Loader2 : Wifi;

  return (
    <div className="mb-4 print:hidden" role="status" aria-live="polite" aria-label="Offline billing status">
      {/* Load the offline success screen while online, so it works if the internet drops */}
      {!s.screensReady && <OfflineBillDoneLazy preloadOnly onReady={markScreensReady} />}
      <div
        className={cn(
          "flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm",
          tone === "bad" && "border-destructive/40 bg-destructive/10 text-destructive",
          tone === "busy" && "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
          tone === "ok" && "border-emerald-600/30 bg-emerald-600/5 text-emerald-800 dark:text-emerald-300",
        )}
      >
        <Icon className={cn("size-4 shrink-0", s.syncing && "animate-spin")} aria-hidden="true" />
        <button type="button" className="min-w-0 flex-1 text-left font-medium" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {text}
        </button>
        {s.problem && <span className="w-full text-sm">{s.problem}</span>}
        {(s.waiting > 0 || s.online === false) && (
          <button type="button" className="inline-flex h-9 items-center gap-1 rounded-md border bg-background px-3 text-foreground" onClick={() => void runOnce()}>
            <RefreshCw className="size-4" /> Try now
          </button>
        )}
      </div>
      {open && entries.length > 0 && (
        <ul className="mt-2 divide-y rounded-lg border bg-card text-sm" aria-label="Bills waiting on this laptop">
          {entries.map((e) => (
            <li key={e.clientId} className="flex flex-wrap justify-between gap-2 p-2">
              <span className="font-medium tabular-nums">{e.bill.invoiceNo}</span>
              <span className="tabular-nums">{formatPaise(e.bill.grandTotal)}</span>
              {e.lastError && <span className={cn("w-full", e.stuck ? "text-destructive" : "text-muted-foreground")}>{e.stuck ? "Refused: " : "Last try: "}{e.lastError}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
