/**
 * Offline sync engine for a set-up laptop (ADR 0007). Browser only; one instance per tab.
 * - Sends waiting bills oldest first, one at a time; a bill leaves the laptop only after the
 *   server says ok (or "already saved").
 * - Runs on start, when the browser says it is online, every minute, and right after a save.
 * - Network or server trouble: retry later with backoff (5 s doubling to 5 min).
 * - Keeps reserved numbers topped up and the laptop copy fresh while online.
 */
import { BLOCK_SIZE_CLIENT } from "./constants";
import { needsTopUp } from "./numbers";
import * as store from "./store";
import type { NumberBlock, Snapshot, SyncAnswer } from "./types";

export type OfflineState = {
  /** This laptop is set up for offline billing. */
  configured: boolean;
  deviceName: string | null;
  /** Last contact with the server worked. null = not known yet. */
  online: boolean | null;
  syncing: boolean;
  waiting: number;
  stuck: number;
  numbersLeft: number;
  snapshotAt: string | null;
  /** Logged out, refused, etc.: a short message for the status bar. */
  problem: string | null;
  /** The offline screens' code is loaded in this tab, so they work if the internet drops now. */
  screensReady: boolean;
};

const SNAPSHOT_MAX_AGE_MS = 5 * 60 * 1000; // refresh the copy every few minutes while online
export const SNAPSHOT_LIMIT_MS = 24 * 60 * 60 * 1000; // ADR 0007: at most one day offline
const REQUEST_TIMEOUT_MS = 20_000;

let state: OfflineState = {
  configured: false,
  deviceName: null,
  online: null,
  syncing: false,
  waiting: 0,
  stuck: 0,
  numbersLeft: 0,
  snapshotAt: null,
  problem: null,
  screensReady: false,
};
const listeners = new Set<() => void>();
let started = false;
let running: Promise<void> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;

/** A reply that was already on its way must not undo the browser saying it went offline. */
const browserOnline = () => typeof navigator === "undefined" || navigator.onLine;

function set(patch: Partial<OfflineState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const getState = () => state;
export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function call(url: string, init?: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store", headers: { "content-type": "application/json", ...init?.headers } });
  } finally {
    clearTimeout(t);
  }
}

/** Counts from the local store (works with no internet). */
export async function refreshCounts() {
  const [device, outbox, blocks, used, snap] = await Promise.all([
    store.getDevice(),
    store.listOutbox(),
    store.getBlocks(),
    store.getUsedSeqs(),
    store.getSnapshot(),
  ]);
  const usedSet = new Set(used);
  let left = 0;
  for (const b of blocks) for (let s = b.fromSeq; s <= b.toSeq; s++) if (!usedSet.has(s)) left++;
  set({
    configured: Boolean(device),
    deviceName: device?.name ?? null,
    waiting: outbox.length,
    stuck: outbox.filter((o) => o.stuck).length,
    numbersLeft: left,
    snapshotAt: snap?.takenAt ?? null,
  });
  return device;
}

async function syncOutbox(): Promise<boolean> {
  const outbox = await store.listOutbox();
  for (const entry of outbox) {
    let res: Response;
    try {
      res = await call("/api/offline/sync", { method: "POST", body: JSON.stringify(entry.bill) });
    } catch {
      set({ online: false });
      return false; // no connection: stop, try again later
    }
    set({ online: browserOnline() });
    const answer = (await res.json().catch(() => ({ ok: false, error: "Unreadable answer from the server.", permanent: false }))) as SyncAnswer;
    if (answer.ok) {
      await store.removeFromOutbox(entry.clientId);
      await refreshCounts();
      continue;
    }
    if (res.status === 401) {
      set({ problem: "Log in again so waiting bills can sync." });
      await store.noteAttempt(entry.clientId, answer.error, false);
      return false;
    }
    await store.noteAttempt(entry.clientId, answer.error, answer.permanent);
    if (!answer.permanent) return false; // server trouble: keep order, retry later
    // A permanent refusal stays on the laptop (shown to staff); carry on with the others
  }
  return true;
}

async function topUpAndRefresh(device: store.Device) {
  // Still set up? (The owner may have turned it off from Settings on another screen.)
  const st = await call(`/api/offline/device?id=${device.id}`);
  if (st.status === 401) {
    set({ online: browserOnline(), problem: "Log in again so waiting bills can sync." });
    return;
  }
  set({ online: browserOnline() });
  const info = (await st.json()) as { ok: boolean; active?: boolean };
  if (info.ok && info.active === false) {
    if ((await store.listOutbox()).length === 0) await store.clearDevice();
    await refreshCounts();
    return;
  }
  const [blocks, used] = await Promise.all([store.getBlocks(), store.getUsedSeqs()]);
  if (needsTopUp(blocks, used, BLOCK_SIZE_CLIENT)) {
    const r = await call("/api/offline/numbers", { method: "POST", body: JSON.stringify({ deviceId: device.id }) });
    const j = (await r.json()) as { ok: boolean; block?: NumberBlock };
    if (j.ok && j.block) await store.addBlock(j.block);
  }
  const snap = await store.getSnapshot();
  const stale = !snap || Date.now() - Date.parse(snap.takenAt) > SNAPSHOT_MAX_AGE_MS;
  if (stale) await refreshSnapshot();
  // Once per tab, and after each new copy: keep /offline-bill and its files for a reload with no internet
  if (stale || !askedWorker) {
    askedWorker = true;
    askWorkerToKeepOfflinePage();
  }
}

let askedWorker = false;

/** The service worker keeps /offline-bill and its files (production only; no worker in dev). */
function askWorkerToKeepOfflinePage() {
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    void navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage("cache-offline-bill")).catch(() => undefined);
  }
}

/** Downloads a fresh laptop copy (products, prices, stock, customers). */
export async function refreshSnapshot() {
  const r = await call("/api/offline/snapshot");
  if (!r.ok) return;
  const j = (await r.json()) as { ok: boolean; snapshot?: Snapshot };
  if (j.ok && j.snapshot) await store.saveSnapshot(j.snapshot);
}

/** One full round: counts, sync, numbers, copy. Never runs twice at the same time. */
export function runOnce(): Promise<void> {
  running ??= (async () => {
    try {
      const device = await refreshCounts();
      if (!device) return;
      set({ syncing: state.waiting > 0, problem: null });
      const ok = await syncOutbox();
      if (ok && state.online !== false) await topUpAndRefresh(device);
      await refreshCounts();
      failures = ok ? 0 : failures + 1;
    } catch {
      set({ online: false });
      failures += 1;
    } finally {
      set({ syncing: false });
      running = null;
      if (retryTimer) clearTimeout(retryTimer);
      if (failures > 0 && state.waiting > 0) {
        const delay = Math.min(5_000 * 2 ** (failures - 1), 300_000);
        retryTimer = setTimeout(() => void runOnce(), delay);
      }
    }
  })();
  return running;
}

/** Starts the engine once per tab. Safe to call from several components. */
export function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  void runOnce();
  window.addEventListener("online", () => {
    failures = 0;
    void runOnce();
  });
  window.addEventListener("offline", () => set({ online: false }));
  setInterval(() => void runOnce(), 60_000);
}

/** The offline screens' code is loaded in this tab (called by the status bar's preloader). */
export function markScreensReady() {
  if (!state.screensReady) set({ screensReady: true });
}

/** A server call just failed: show Offline at once (the next round checks again). */
export function markOffline() {
  if (state.configured) set({ online: false });
}

/** Is the laptop copy fresh enough to bill offline? (one-day limit) */
export function snapshotTooOld(takenAt: string | null): boolean {
  return !takenAt || Date.now() - Date.parse(takenAt) > SNAPSHOT_LIMIT_MS;
}
