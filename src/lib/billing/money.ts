/**
 * Money in paise (integers). ₹1 = 100 paise. Never use floats for money in calculations.
 */

/** "1200", "1200.5", "1,200.50", "₹1200" → paise. Returns null if not a valid amount with at most 2 decimals. */
export function parseRupeesToPaise(input: string): number | null {
  const cleaned = input.trim().replace(/[₹,\s]/g, "");
  if (cleaned === "") return null;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  return Number(whole) * 100 + Number((frac + "00").slice(0, 2));
}

/** Paise → "1200.50" (2 decimals, no symbol): the form the database and JSON use. */
export function paiseToDbString(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 2 });

/** Paise → "₹1,200.50" for screens. */
export function formatPaise(paise: number): string {
  return inr.format(paise / 100);
}

/** Percent input "12.5" → hundredths of a percent (1250). null if invalid. */
export function parsePercentToBasis(input: string): number | null {
  const cleaned = input.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  return Number(whole) * 100 + Number((frac + "00").slice(0, 2));
}

/** gross (paise) × percent (hundredths) / 100, rounded half up to the nearest paisa. */
export function percentOf(gross: number, percentHundredths: number): number {
  return Math.floor((gross * percentHundredths + 5000) / 10000);
}
