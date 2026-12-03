/** Pure helpers for the shop address and links (ADR 0024). No Electron imports, so they are easy to test. */

/** Turns what the owner typed into the shop address ("billing.vgr.in" → "https://billing.vgr.in"), or null. */
export function normaliseShopUrl(input: string): string | null {
  let s = input.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `${/^(localhost|127\.0\.0\.1)(:|$)/.test(s) ? "http" : "https"}://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))) return null;
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** True when the link stays inside the shop app (same scheme, host and port). */
export function isShopLink(link: string, shopOrigin: string): boolean {
  try {
    return new URL(link).origin === shopOrigin;
  } catch {
    return false;
  }
}

/** Links that leave the app open in the laptop's normal browser or app: web pages, WhatsApp, phone, mail. */
export function canOpenOutside(link: string): boolean {
  try {
    return ["https:", "http:", "whatsapp:", "tel:", "mailto:"].includes(new URL(link).protocol);
  } catch {
    return false;
  }
}
