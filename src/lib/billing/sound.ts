"use client";

/**
 * Scan sounds for the counter: a short high beep when an item is added, a low double beep when the
 * code is not found. Made with the browser's audio (no files). On by default; a button on New Bill
 * turns it off for this device.
 */

const KEY = "vgr-scan-sound";
const EVENT = "vgr-scan-sound-change";

let ctx: AudioContext | null = null;

export function soundSnapshot(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}
export const soundServerSnapshot = () => true;
export function subscribeSound(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
export function setSound(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private window: not remembered */
  }
  window.dispatchEvent(new Event(EVENT));
}

function tone(freq: number, start: number, length: number, volume = 0.12) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
  gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + length + 0.02);
}

/** "ok": item added. "miss": code not found. Never throws (no sound is better than a broken scan). */
export function playScan(kind: "ok" | "miss") {
  try {
    if (!soundSnapshot()) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    if (kind === "ok") tone(1480, 0, 0.09);
    else {
      tone(330, 0, 0.14, 0.16);
      tone(262, 0.17, 0.2, 0.16);
    }
  } catch {
    /* ignore */
  }
}
