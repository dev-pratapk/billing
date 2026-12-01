import { calcBill, CalcError } from "@/lib/billing/calc";
import type { OfflineBill } from "./types";

const rupees = (p: number) => `₹${(p / 100).toFixed(2)}`;

/**
 * Should a synced offline bill be checked by the owner? (ADR 0007)
 * The customer already paid, so the bill is always saved; this only decides the CHECK flag.
 * - The laptop's totals don't match a fresh calculation from the same lines.
 * - A product's price changed between the laptop copy and now.
 */
export function reviewOfflineBill(
  bill: OfflineBill,
  currentPrices: Record<string, number>, // variant id → selling price in paise, now
): { needsReview: boolean; notes: string[] } {
  const notes: string[] = [];
  try {
    const calc = calcBill({
      items: bill.items.map((l) => ({
        qty: l.qty,
        rate: l.rate,
        mrp: l.mrp,
        discountType: l.discountValue === 0 ? null : l.discountType,
        discountValue: l.discountValue,
      })),
      billDiscountType: bill.billDiscountValue === 0 ? null : bill.billDiscountType,
      billDiscountValue: bill.billDiscountValue,
    });
    const lineMismatch = calc.lines.some((c, i) => c.lineTotal !== bill.items[i].lineTotal || c.discountAmount !== bill.items[i].discountAmount);
    if (
      lineMismatch ||
      calc.subtotal !== bill.subtotal ||
      calc.billDiscountAmount !== bill.billDiscountAmount ||
      calc.roundOff !== bill.roundOff ||
      calc.grandTotal !== bill.grandTotal
    ) {
      notes.push(`Totals on the laptop (${rupees(bill.grandTotal)}) differ from a fresh calculation (${rupees(calc.grandTotal)}).`);
    }
  } catch (err) {
    notes.push(`The bill could not be recalculated: ${err instanceof CalcError ? err.message : "unknown problem"}.`);
  }
  for (const l of bill.items) {
    if (!l.variantId || l.snapshotPrice === null) continue;
    const now = currentPrices[l.variantId];
    if (now === undefined) notes.push(`${l.itemName} is no longer in the product list.`);
    else if (now !== l.snapshotPrice) notes.push(`Price of ${l.itemName} was ${rupees(l.snapshotPrice)} on the laptop, now ${rupees(now)}.`);
  }
  return { needsReview: notes.length > 0, notes };
}
