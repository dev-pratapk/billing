/**
 * Refund for returned items. The refund is the share of what was actually paid for those items:
 *   refund = lineTotal × returnQty ÷ qty × grandTotal ÷ subtotal, rounded half up to the paisa.
 * This keeps bill discounts and round-off in the refund. Integers only (BigInt), so no float drift.
 */
export function refundFor(args: {
  lineTotal: number; // paise, what this line cost after its own discount
  qty: number; // qty bought on the bill
  returnQty: number;
  grandTotal: number; // paise, paid on the bill
  subtotal: number; // paise, before the bill discount and round-off
}): number {
  const { lineTotal, qty, returnQty, grandTotal, subtotal } = args;
  if (![lineTotal, qty, returnQty, grandTotal, subtotal].every(Number.isInteger)) {
    throw new Error("Refund inputs must be whole paise and quantities");
  }
  if (qty < 1 || returnQty < 1 || returnQty > qty) throw new Error("Return quantity is not valid");
  if (subtotal <= 0) return 0;
  const num = BigInt(lineTotal) * BigInt(returnQty) * BigInt(grandTotal);
  const den = BigInt(qty) * BigInt(subtotal);
  const two = BigInt(2);
  return Number((num * two + den) / (two * den)); // half up
}
