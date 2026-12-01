"use server";

import { eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { callSql, dbErrorMessage, getDb, schema } from "@/db";
import { calcBill, type DiscountType, type LineInput } from "@/lib/billing/calc";
import { paiseToDbString, parsePercentToBasis, parseRupeesToPaise } from "@/lib/billing/money";
import {
  findSellableByCode,
  lookupCustomerByPhone,
  searchSellable,
  type CustomerLookup,
  type SellableVariant,
} from "@/lib/billing/queries";
import { normalisePhone } from "@/lib/phone";
import { totalsMatch } from "@/lib/billing/verify-totals";
import { getBillDocument } from "@/lib/billing/document";
import type { BillDocument } from "@/lib/bill-pdf/types";
import { requireUserOrThrow } from "@/lib/session";
import { getLogoDataUrl } from "@/lib/shop/logo";
import { revalidatePath } from "next/cache";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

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

const saveInput = z.object({
  items: z.array(itemInput).min(1, "Add at least one item"),
  customerPhone: z.string().trim(),
  customerName: z.string().trim().max(80),
  billDiscountType: discountType,
  billDiscountValue: money,
  paymentMode: z.enum(["cash", "upi", "card"], { message: "Pick cash, UPI or card" }),
  shown: z.object({
    subtotal: money,
    grandTotal: money,
    roundOff: money,
    billDiscountAmount: money,
    saved: money,
  }),
});

export type SaveBillInput = z.infer<typeof saveInput>;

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

/**
 * Saves a bill. The server recalculates every number with calc.ts and refuses the bill if the
 * totals on the screen differ, so a stale or edited form can never store wrong money.
 */
export async function saveBill(input: SaveBillInput): Promise<
  ActionResult<{
    invoiceId: string;
    invoiceNo: string;
    grandTotal: string;
    shareToken: string;
    negativeStock: { sku: string; productName: string; stockQty: number }[];
  }>
> {
  const user = await requireUserOrThrow();
  const parsed = saveInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the bill." };
  }
  const b = parsed.data;

  let phone: string | null = null;
  if (b.customerPhone.trim()) {
    phone = normalisePhone(b.customerPhone);
    if (!phone) return { ok: false, error: "Customer phone: type 10 digits, e.g. 9787698830" };
  }

  let calc;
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

  // Totals on the screen must match what the server calculated.
  if (!totalsMatch(calc, b.shown)) {
    return {
      ok: false,
      error: "The prices or totals changed since you last looked. Check the bill and save again.",
    };
  }

  const dbItems = calc.lines.map((l, i) => {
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

  const payload = {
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
    items: dbItems,
  };

  try {
    const [row] = await callSql<{ result: { id: string; invoice_no: string; share_token: string } }>(
      sql`select create_invoice(${JSON.stringify(payload)}::jsonb, ${user.id}) as result`,
    );

    // Stock may be negative after a sale. That is a warning on the success screen, not an error.
    const variantIds = b.items.map((i) => i.variantId).filter((v): v is string => Boolean(v));
    const negativeStock = variantIds.length
      ? await getDb()
          .select({ sku: schema.productVariants.sku, productName: schema.products.name, stockQty: schema.productVariants.stockQty })
          .from(schema.productVariants)
          .innerJoin(schema.products, sql`${schema.products.id} = ${schema.productVariants.productId}`)
          .where(inArray(schema.productVariants.id, variantIds))
          .then((rows) => rows.filter((r) => r.stockQty < 0))
      : [];

    revalidatePath("/products");
    return {
      ok: true,
      invoiceId: row.result.id,
      invoiceNo: row.result.invoice_no,
      grandTotal: paiseToDbString(calc.grandTotal),
      shareToken: row.result.share_token,
      negativeStock,
    };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}

/** Exact barcode lookup for the scan box. */
export async function scanCode(code: string): Promise<ActionResult<{ item: SellableVariant | null }>> {
  await requireUserOrThrow();
  return { ok: true, item: await findSellableByCode(code) };
}

/** Phone lookup for the customer section: fills the name and shows the history. */
export async function lookupCustomer(phone: string): Promise<ActionResult<{ customer: CustomerLookup | null }>> {
  await requireUserOrThrow();
  return { ok: true, customer: await lookupCustomerByPhone(phone) };
}

/** Name / SKU / size / colour search for the cart. */
export async function searchItems(q: string): Promise<ActionResult<{ items: SellableVariant[] }>> {
  await requireUserOrThrow();
  return { ok: true, items: await searchSellable(q) };
}

/** Everything the success screen needs to draw the bill (PDF, print, WhatsApp text). */
export async function prepareBill(invoiceId: string): Promise<ActionResult<{ doc: BillDocument }>> {
  await requireUserOrThrow();
  if (!z.uuid().safeParse(invoiceId).success) return { ok: false, error: "Bill not found." };
  const [doc, logo] = await Promise.all([getBillDocument(invoiceId), getLogoDataUrl()]);
  if (!doc) return { ok: false, error: "Bill not found." };
  return { ok: true, doc: { ...doc, logo } };
}

/** Records the WhatsApp send time on the bill (PLAN.md section 4: whatsapp_sent_at). */
export async function markWhatsAppSent(invoiceId: string): Promise<ActionResult> {
  await requireUserOrThrow();
  if (!z.uuid().safeParse(invoiceId).success) return { ok: false, error: "Bill not found." };
  try {
    await getDb()
      .update(schema.invoices)
      .set({ whatsappSentAt: new Date() })
      .where(eq(schema.invoices.id, invoiceId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}

/** Cancels a bill: marks it cancelled, puts stock back and logs it. The bill is kept, never deleted. */
export async function cancelBill(invoiceId: string): Promise<ActionResult> {
  const user = await requireUserOrThrow();
  if (!z.uuid().safeParse(invoiceId).success) return { ok: false, error: "Bill not found." };
  try {
    await callSql(sql`select cancel_invoice(${invoiceId}::uuid, ${user.id})`);
    revalidatePath("/bills");
    revalidatePath("/customers");
    revalidatePath("/products");
    revalidatePath(`/bills/${invoiceId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}
