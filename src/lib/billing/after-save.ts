"use client";

/**
 * What happens after Save on this device (ADR 0018): print on the counter printer and/or send on
 * WhatsApp, automatically. Remembered per device in localStorage. Bills from New Bill always print
 * on the 80 mm counter printer; A4 is only on the bill page.
 */

export type AfterSave = { print: boolean; whatsapp: boolean };

const KEY = "vgr-after-save";
const EVENT = "vgr-after-save-change";
const DEFAULT: AfterSave = { print: false, whatsapp: true };

let cacheRaw: string | null | undefined;
let cache: AfterSave = DEFAULT;

export function afterSaveSnapshot(): AfterSave {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return DEFAULT;
  }
  if (raw === cacheRaw) return cache;
  cacheRaw = raw;
  try {
    const v = JSON.parse(raw ?? "null") as Partial<AfterSave> | null;
    cache = {
      print: typeof v?.print === "boolean" ? v.print : DEFAULT.print,
      whatsapp: typeof v?.whatsapp === "boolean" ? v.whatsapp : DEFAULT.whatsapp,
    };
  } catch {
    cache = DEFAULT;
  }
  return cache;
}

export const afterSaveServerSnapshot = (): AfterSave => DEFAULT;

export function subscribeAfterSave(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function setAfterSave(patch: Partial<AfterSave>) {
  const next = { ...afterSaveSnapshot(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    cacheRaw = undefined;
    cache = next; // private window: kept for this page only
  }
  window.dispatchEvent(new Event(EVENT));
}
