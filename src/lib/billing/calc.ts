import { percentOf } from "./money";

/**
 * PLAN.md section 5. Pure functions, integers only (paise; percent in hundredths).
 * Shared by the New Bill screen and the saveBill Server Action.
 */

export type DiscountType = "amount" | "percent" | null;

export type LineInput = {
  qty: number; // whole number, >= 1
  rate: number; // paise, >= 0
  mrp: number | null; // paise, for "You saved"; null = no MRP
  discountType: DiscountType;
  discountValue: number; // paise for amount; hundredths of a percent for percent
};

export type LineResult = LineInput & {
  gross: number;
  discountAmount: number;
  lineTotal: number;
  mrpSaving: number;
};

export type BillInput = {
  items: LineInput[];
  billDiscountType: DiscountType;
  billDiscountValue: number;
};

export type BillResult = {
  lines: LineResult[];
  subtotal: number;
  billDiscountAmount: number;
  afterDiscount: number;
  grandTotal: number;
  roundOff: number;
  saved: number;
};

export class CalcError extends Error {}

function assertWhole(n: number, what: string) {
  if (!Number.isInteger(n)) throw new CalcError(`${what} must be a whole number`);
}

function discountFor(gross: number, type: DiscountType, value: number, what: string): number {
  if (type === null) {
    if (value !== 0) throw new CalcError(`${what}: pick ₹ or % for the discount`);
    return 0;
  }
  if (!Number.isInteger(value) || value < 0) throw new CalcError(`${what}: discount cannot be negative`);
  if (type === "amount") return Math.min(value, gross);
  if (type === "percent") return Math.min(percentOf(gross, value), gross);
  throw new CalcError(`${what}: unknown discount type`);
}

/** Rounds to the nearest rupee, half up. Works on paise. */
export function roundToRupee(paise: number): number {
  return Math.floor((paise + 50) / 100) * 100;
}

export function calcLine(line: LineInput): LineResult {
  assertWhole(line.qty, "Quantity");
  if (line.qty < 1) throw new CalcError("Quantity must be 1 or more");
  assertWhole(line.rate, "Rate");
  if (line.rate < 0) throw new CalcError("Rate cannot be negative");
  if (line.mrp !== null) assertWhole(line.mrp, "MRP");

  const gross = line.qty * line.rate;
  const discountAmount = discountFor(gross, line.discountType, line.discountValue, "Item discount");
  const lineTotal = gross - discountAmount;
  const mrpSaving = line.mrp !== null && line.mrp > line.rate ? (line.mrp - line.rate) * line.qty : 0;
  return { ...line, gross, discountAmount, lineTotal, mrpSaving };
}

export function calcBill(bill: BillInput): BillResult {
  if (bill.items.length === 0) throw new CalcError("Add at least one item");
  const lines = bill.items.map(calcLine);
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const billDiscountAmount = discountFor(subtotal, bill.billDiscountType, bill.billDiscountValue, "Bill discount");
  const afterDiscount = subtotal - billDiscountAmount;
  const grandTotal = roundToRupee(afterDiscount);
  const roundOff = grandTotal - afterDiscount;
  const saved =
    lines.reduce((s, l) => s + l.mrpSaving + l.discountAmount, 0) + billDiscountAmount;
  return { lines, subtotal, billDiscountAmount, afterDiscount, grandTotal, roundOff, saved };
}
