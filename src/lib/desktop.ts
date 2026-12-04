/**
 * The VGR desktop app for the Windows counter laptop (ADR 0024) gives the page `window.vgrDesktop`.
 * In a normal browser or on a phone it is not there and everything works as before.
 */
export type PrintSize = "thermal80" | "a4";

export type VgrDesktop = {
  isDesktop: true;
  version: () => Promise<string>;
  print: (pdf: Uint8Array, size: PrintSize) => Promise<{ ok: true } | { ok: false; reason: "not-set" | "failed"; error?: string }>;
  printers: () => Promise<{ list: { name: string; label: string }[]; chosen: Record<PrintSize, string | null> }>;
  setPrinter: (size: PrintSize, name: string | null) => Promise<void>;
  testPrint: (size: PrintSize) => Promise<string | null>;
};

/** The desktop app's calls, or null in a normal browser. Only call from the browser (effects, clicks). */
export function desktopApp(): VgrDesktop | null {
  if (typeof window === "undefined") return null;
  const d = (window as unknown as { vgrDesktop?: Partial<VgrDesktop> }).vgrDesktop;
  // An older desktop app without printing behaves like a browser
  return d?.isDesktop && typeof d.print === "function" ? (d as VgrDesktop) : null;
}
