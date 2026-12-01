/**
 * Split payment (ADR 0017). Pure helpers shared by the bill screen, the server check, the offline
 * bill and the bill PDF. Amounts in paise.
 */

export const PAY_MODES = ["cash", "upi", "card"] as const;
export type PayMode = (typeof PAY_MODES)[number];
export type Payment = { mode: PayMode; amount: number };

const LABEL: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", mixed: "Split" };
export const payModeLabel = (m: string) => LABEL[m] ?? m.toUpperCase();

/** The parts of a split that carry money, in a fixed order (cash, UPI, card). */
export function splitParts(amounts: Partial<Record<PayMode, number>>): Payment[] {
  return PAY_MODES.filter((m) => (amounts[m] ?? 0) > 0).map((m) => ({ mode: m, amount: amounts[m]! }));
}

/** 50000 → "500", 70050 → "700.50" (Indian grouping). */
const rupees = (paise: number) =>
  (paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: paise % 100 ? 2 : 0 });

/** Plain reason why a split can't be saved, or null. */
export function checkSplit(parts: Payment[], grandTotal: number): string | null {
  if (parts.some((p) => !Number.isInteger(p.amount) || p.amount <= 0)) return "Each split amount must be above ₹0.";
  if (new Set(parts.map((p) => p.mode)).size !== parts.length) return "Use each payment mode once.";
  const sum = parts.reduce((s, p) => s + p.amount, 0);
  if (sum !== grandTotal) {
    const diff = grandTotal - sum;
    const r = (p: number) => `₹${rupees(Math.abs(p))}`;
    return diff > 0 ? `Split is ${r(diff)} short of the bill.` : `Split is ${r(diff)} more than the bill.`;
  }
  if (parts.length < 2) return "A split needs amounts in two or more modes. Otherwise pick Cash, UPI or Card.";
  return null;
}

/** "Cash ₹500 + UPI ₹700" for a split; "UPI" for one mode. */
export function paymentText(mode: string, parts: Payment[] = [], rupee = "₹"): string {
  if (mode !== "mixed" || parts.length === 0) return payModeLabel(mode);
  return parts
    .map((p) => `${payModeLabel(p.mode)} ${rupee}${rupees(p.amount)}`)
    .join(" + ");
}
