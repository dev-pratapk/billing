"use server";

import { eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { callSql, dbErrorMessage, getDb, schema } from "@/db";
import { buildInvoicePayload, saveBillInput, type SaveBillInput } from "@/lib/billing/build-invoice";
import { paiseToDbString } from "@/lib/billing/money";
import {
  findSellableByCode,
  lookupCustomerByPhone,
  quickItems,
  searchSellable,
  type CustomerLookup,
  type SellableVariant,
} from "@/lib/billing/queries";
import { getBillDocument } from "@/lib/billing/document";
import type { BillDocument } from "@/lib/bill-pdf/types";
import { requireUserOrThrow } from "@/lib/session";
import { canCancelBill } from "@/lib/roles";
import { getLogoDataUrl } from "@/lib/shop/logo";
import { revalidatePath } from "next/cache";
import { enqueueBillJobs, queueAfterSave, type Queued } from "@/lib/agents/server";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export type { SaveBillInput } from "@/lib/billing/build-invoice";

export type { Queued } from "@/lib/agents/server";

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
    /** What was queued for the agents; null when nothing was asked or queueing failed. */
    queued: Queued | null;
  }>
> {
  const user = await requireUserOrThrow();
  const parsed = saveBillInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the bill." };
  }
  const b = parsed.data;
  const built = buildInvoicePayload(b);
  if (!built.ok) return built;
  const { payload, calc } = built;

  try {
    const [row] = await callSql<{ result: { id: string; invoice_no: string; share_token: string; duplicate?: boolean } }>(
      sql`select create_invoice(${JSON.stringify(payload)}::jsonb, ${user.id}) as result`,
    );
    // A retried save returns the same bill: it was already queued the first time
    const queued = row.result.duplicate ? null : await queueAfterSave(row.result.id, b.send, user.id);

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
      queued,
    };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}

/** One-tap items for an empty New Bill (recently sold, or the newest while the shop is new). */
export async function loadQuickItems(): Promise<ActionResult<{ items: SellableVariant[] }>> {
  await requireUserOrThrow();
  return { ok: true, items: await quickItems(12) };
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
  if (!canCancelBill(user.role)) return { ok: false, error: "Only the owner can cancel a bill." };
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

/** Owner: the offline bill's difference was checked (ADR 0007). Clears the CHECK flag; the note stays. */
export async function markBillChecked(invoiceId: string): Promise<ActionResult> {
  const user = await requireUserOrThrow();
  if (user.role !== "owner") return { ok: false, error: "Only the owner can mark a bill as checked." };
  if (!z.uuid().safeParse(invoiceId).success) return { ok: false, error: "Bill not found." };
  await getDb().update(schema.invoices).set({ needsReview: false }).where(eq(schema.invoices.id, invoiceId));
  revalidatePath(`/bills/${invoiceId}`);
  revalidatePath("/bills");
  return { ok: true };
}

/** Send on WhatsApp again (automatic) from the bill page (ADR 0018). */
export async function queueBillAgain(input: { invoiceId: string; kind: "whatsapp" }): Promise<ActionResult> {
  const user = await requireUserOrThrow();
  const parsed = z.object({ invoiceId: z.uuid(), kind: z.literal("whatsapp") }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Bill not found." };
  const { invoiceId } = parsed.data;
  const [inv] = await getDb().select({ status: schema.invoices.status }).from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).limit(1);
  if (!inv) return { ok: false, error: "Bill not found." };
  if (inv.status !== "paid") return { ok: false, error: "This bill is cancelled." };
  try {
    const q = await enqueueBillJobs(invoiceId, { whatsapp: true }, user.id);
    if (!q.whatsapp) return { ok: false, error: "This bill has no customer mobile number." };
    revalidatePath(`/bills/${invoiceId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}
