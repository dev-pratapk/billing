import "server-only";
import { z } from "zod";
import { calcBill, type BillResult as BillCalc, type DiscountType, type LineInput } from "./calc";
import { paiseToDbString, parsePercentToBasis, parseRupeesToPaise } from "./money";
import { totalsMatch } from "./verify-totals";
import { checkSplit, splitParts, type PayMode } from "./payments";
import { normalisePhone } from "@/lib/phone";

const money = z.string().trim();
const discountType = z.enum(["amount", "percent"]).nullable();

const itemInput = z.object({
  variantId: z.uuid().nullable(),
  itemName: z.string().trim().min(1, "Every item needs a name").max(120),
  mrp: money.nullable(),
  qty: z.number().int().min(1, "Quantity must be 1 or more").max(9999),
  rate: money,
  discountType,
  discountValue: money,
});

export const saveBillInput = z.object({
  /** One id per bill from the screen, so a retried save never makes a second bill (ADR 0007). */
  clientId: z.uuid().optional(),
  items: z.array(itemInput).min(1, "Add at least one item"),
  customerPhone: z.string().trim(),
  customerName: z.string().trim().max(80),
  billDiscountType: discountType,
  billDiscountValue: money,
  paymentMode: z.enum(["cash", "upi", "card", "mixed"], { message: "Pick cash, UPI, card or split" }),
  /** Split payment amounts in rupees (paymentMode "mixed"). */
  payments: z.array(z.object({ mode: z.enum(["cash", "upi", "card"]), amount: money })).max(3).optional(),
  /** After saving: print on the counter printer and/or send on WhatsApp, automatically (ADR 0018). */
  send: z.object({ print: z.enum(["a4", "thermal80"]).nullable(), whatsapp: z.boolean() }).optional(),
  shown: z.object({
    subtotal: money,
    grandTotal: money,
    roundOff: money,
    billDiscountAmount: money,
    saved: money,
  }),
});

export type SaveBillInput = z.infer<typeof saveBillInput>;

/** Rupees string → paise, or null. `percent` values are parsed as hundredths of a percent. */
function valueToUnits(value: string, type: DiscountType, what: string): number {
  if (type === null) {
    if (value.trim() === "" || value.trim() === "0") return 0;
    throw new Error(`${what}: pick ₹ or %`);
  }
  const units = type === "percent" ? parsePercentToBasis(value) : parseRupeesToPaise(value);
  if (units === null) throw new Error(`${what}: enter a valid ${type === "percent" ? "percent" : "amount"}`);
  return units;
}

export type InvoicePayload = Record<string, unknown> & { items: { variant_id: string | null }[] };

/**
 * Checks a bill from the screen and turns it into the create_invoice payload. Every number is
 * recalculated with calc.ts; if the totals on the screen differ, the bill is refused, so a stale or
 * edited form can never store wrong money. Shared by saveBill and saveExchange.
 */
export function buildInvoicePayload(
  b: SaveBillInput,
): { ok: true; payload: InvoicePayload; calc: BillCalc } | { ok: false; error: string } {
  let phone: string | null = null;
  if (b.customerPhone.trim()) {
    phone = normalisePhone(b.customerPhone);
    if (!phone) return { ok: false, error: "Customer phone: type 10 digits, e.g. 9787698830" };
  }

  let calc: BillCalc;
  try {
    const lines: LineInput[] = b.items.map((it) => ({
      qty: it.qty,
      rate: parseRupeesToPaise(it.rate) ?? Number.NaN,
      mrp: it.mrp === null || it.mrp === "" ? null : (parseRupeesToPaise(it.mrp) ?? Number.NaN),
      discountType: it.discountType,
      discountValue: valueToUnits(it.discountValue, it.discountType, `Discount on ${it.itemName}`),
    }));
    if (lines.some((l) => Number.isNaN(l.rate) || (l.mrp !== null && Number.isNaN(l.mrp)))) {
      return { ok: false, error: "A rate is not a valid amount." };
    }
    calc = calcBill({
      items: lines,
      billDiscountType: b.billDiscountType,
      billDiscountValue: valueToUnits(b.billDiscountValue, b.billDiscountType, "Bill discount"),
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Please check the bill." };
  }

  if (!totalsMatch(calc, b.shown)) {
    return { ok: false, error: "The prices or totals changed since you last looked. Check the bill and save again." };
  }

  // Split payment: amounts must add up to the recalculated bill (ADR 0017)
  let payments: { mode: PayMode; amount: string }[] | undefined;
  if (b.paymentMode === "mixed") {
    const typed: Partial<Record<PayMode, number>> = {};
    for (const p of b.payments ?? []) {
      const v = parseRupeesToPaise(p.amount);
      if (v === null) return { ok: false, error: "Split: type amounts like 500 or 500.50." };
      if (typed[p.mode] !== undefined) return { ok: false, error: "Use each payment mode once." };
      typed[p.mode] = v;
    }
    const parts = splitParts(typed);
    const problem = checkSplit(parts, calc.grandTotal);
    if (problem) return { ok: false, error: problem };
    payments = parts.map((p) => ({ mode: p.mode, amount: paiseToDbString(p.amount) }));
  }

  const items = calc.lines.map((l, i) => {
    const it = b.items[i];
    return {
      variant_id: it.variantId,
      item_name: it.itemName,
      mrp: l.mrp === null ? null : paiseToDbString(l.mrp),
      qty: l.qty,
      rate: paiseToDbString(l.rate),
      discount_type: l.discountType,
      discount_value: l.discountType === "percent" ? (l.discountValue / 100).toFixed(2) : paiseToDbString(l.discountValue),
      discount_amount: paiseToDbString(l.discountAmount),
      line_total: paiseToDbString(l.lineTotal),
    };
  });

  const payload: InvoicePayload = {
    client_id: b.clientId ?? null,
    customer: phone ? { phone, name: b.customerName || null } : null,
    subtotal: paiseToDbString(calc.subtotal),
    bill_discount_type: b.billDiscountType,
    bill_discount_value:
      b.billDiscountType === "percent"
        ? (valueToUnits(b.billDiscountValue, "percent", "Bill discount") / 100).toFixed(2)
        : paiseToDbString(valueToUnits(b.billDiscountValue, b.billDiscountType, "Bill discount")),
    bill_discount_amount: paiseToDbString(calc.billDiscountAmount),
    round_off: paiseToDbString(calc.roundOff),
    grand_total: paiseToDbString(calc.grandTotal),
    payment_mode: b.paymentMode,
    payments: payments ?? null,
    items,
  };
  return { ok: true, payload, calc };
}
