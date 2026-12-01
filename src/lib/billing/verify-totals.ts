import { paiseToDbString } from "./money";
import type { BillResult } from "./calc";

export type ShownTotals = {
  subtotal: string;
  grandTotal: string;
  roundOff: string;
  billDiscountAmount: string;
  saved: string;
};

/** True when every total on the screen equals what calc.ts gives on the server. */
export function totalsMatch(calc: BillResult, shown: ShownTotals): boolean {
  return (
    paiseToDbString(calc.subtotal) === shown.subtotal &&
    paiseToDbString(calc.grandTotal) === shown.grandTotal &&
    paiseToDbString(calc.roundOff) === shown.roundOff &&
    paiseToDbString(calc.billDiscountAmount) === shown.billDiscountAmount &&
    paiseToDbString(calc.saved) === shown.saved
  );
}
