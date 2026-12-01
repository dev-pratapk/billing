"use client";

/**
 * Held bills (Phase 8, P8-11): a bill put aside on this device while the next customer is billed.
 * Kept in localStorage for 2 days; not a sale, nothing on the server, no bill number.
 */

export type HeldBill<Line = unknown> = {
  id: string;
  heldAt: string;
  cart: Line[];
  phone: string;
  customerName: string;
  walkIn: boolean;
  billDiscountType: "amount" | "percent";
  billDiscountValue: string;
  /** For the list: "3 items · ₹2,400 · Priya" */
  summary: string;
};

const KEY = "vgr-held-bills";
const MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000;
const EVENT = "vgr-held-change";
const EMPTY: HeldBill[] = [];

let cacheRaw: string | null = null;
let cache: HeldBill[] = EMPTY;

function read(): HeldBill[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cacheRaw) return cache;
  cacheRaw = raw;
  try {
    const list = JSON.parse(raw ?? "[]");
    const now = Date.now();
    cache = Array.isArray(list) ? list.filter((b: HeldBill) => now - Date.parse(b.heldAt) < MAX_AGE_MS) : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache;
}

function write(list: HeldBill[]) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {
    throw new Error("This browser can't keep a held bill (private window?).");
  }
  window.dispatchEvent(new Event(EVENT));
}

/** For useSyncExternalStore: the held bills, newest first (same array while nothing changed). */
export const heldSnapshot = (): HeldBill[] => read();
export const heldServerSnapshot = (): HeldBill[] => EMPTY;
export function subscribeHeld(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb); // another tab
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function holdBill<Line>(bill: Omit<HeldBill<Line>, "id" | "heldAt">): void {
  const entry = { ...bill, id: crypto.randomUUID(), heldAt: new Date().toISOString() } as HeldBill;
  write([entry, ...read()].slice(0, 20));
}

/** Takes a held bill off the list and returns it (to load into the screen). */
export function takeHeld<Line>(id: string): HeldBill<Line> | null {
  const list = read();
  const found = list.find((b) => b.id === id) ?? null;
  if (found) write(list.filter((b) => b.id !== id));
  return found as HeldBill<Line> | null;
}

export function dropHeld(id: string): void {
  write(read().filter((b) => b.id !== id));
}
