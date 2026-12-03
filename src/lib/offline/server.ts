import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { callSql, dbErrorMessage, getDb, schema } from "@/db";
import { paiseToDbString } from "@/lib/billing/money";
import { checkSplit } from "@/lib/billing/payments";
import { queueAfterSave } from "@/lib/agents/server";
import type { CurrentUser } from "@/lib/session";
import { DEFAULT_WHATSAPP_TEMPLATE, getShopSettings } from "@/lib/shop/settings";
import { getLogoDataUrl } from "@/lib/shop/logo";
import { BLOCK_SIZE_CLIENT } from "./constants";
import { reviewOfflineBill } from "./review";
import { type NumberBlock, type OfflineBill, type Snapshot, type SyncAnswer } from "./types";

const { offlineDevices, productVariants, products } = schema;

/** How many numbers to reserve at a time; the laptop tops up when fewer than this are left. */
export const BLOCK_SIZE = BLOCK_SIZE_CLIENT;

/** SQLSTATE of a database error, looking through wrapped causes. */
function sqlState(err: unknown): string | undefined {
  let e: unknown = err;
  while ((e as { cause?: unknown })?.cause) e = (e as { cause: unknown }).cause;
  return (e as { code?: string })?.code;
}

const toPaise = (v: string | null) => (v === null ? null : Math.round(Number(v) * 100));

async function reserve(deviceId: string, count: number): Promise<NumberBlock> {
  const [row] = await callSql<{ r: { block_id: string; prefix: string; from_seq: number; to_seq: number } }>(
    sql`select reserve_bill_numbers(${deviceId}::uuid, ${count}) as r`,
  );
  return { blockId: row.r.block_id, prefix: row.r.prefix, fromSeq: row.r.from_seq, toSeq: row.r.to_seq };
}

/** Owner sets up this laptop: a device row and the first reserved numbers. */
export async function createDevice(name: string, user: CurrentUser) {
  const [d] = await getDb().insert(offlineDevices).values({ name, createdBy: user.id }).returning({ id: offlineDevices.id, name: offlineDevices.name });
  const block = await reserve(d.id, BLOCK_SIZE);
  return { device: d, blocks: [block] };
}

export async function deviceStatus(deviceId: string) {
  const [d] = await getDb()
    .select({ id: offlineDevices.id, name: offlineDevices.name, retiredAt: offlineDevices.retiredAt })
    .from(offlineDevices)
    .where(eq(offlineDevices.id, deviceId))
    .limit(1);
  return d ?? null;
}

/** Turn offline billing off for a laptop; its unused reserved numbers become void. */
export async function retireDevice(deviceId: string): Promise<{ ok: true; voided: number } | { ok: false; error: string }> {
  try {
    const [row] = await callSql<{ r: { voided: number } }>(sql`select retire_offline_device(${deviceId}::uuid) as r`);
    return { ok: true, voided: row.r.voided };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}

export async function topUpNumbers(deviceId: string, count: number) {
  const d = await deviceStatus(deviceId);
  if (!d || d.retiredAt) return { ok: false as const, error: "This laptop is not set up for offline billing." };
  try {
    return { ok: true as const, block: await reserve(deviceId, count) };
  } catch (err) {
    return { ok: false as const, error: dbErrorMessage(err) };
  }
}

/** Everything the laptop needs to bill without the server. Active products only. */
export async function buildSnapshot(user: CurrentUser): Promise<Snapshot> {
  const db = getDb();
  const [shop, logo, variants, customers] = await Promise.all([
    getShopSettings(),
    getLogoDataUrl(),
    db
      .select({
        id: productVariants.id,
        productName: products.name,
        size: productVariants.size,
        color: productVariants.color,
        sku: productVariants.sku,
        barcode: productVariants.barcode,
        mrp: productVariants.mrp,
        sellingPrice: productVariants.sellingPrice,
        stockQty: productVariants.stockQty,
      })
      .from(productVariants)
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(and(eq(productVariants.isActive, true), eq(products.isActive, true))),
    callSql<{ phone: string; name: string | null; bills: number; spent: string; last: string | null }>(sql`
      select c.phone, c.name, count(i.id)::int as bills,
             (coalesce(sum(i.grand_total), 0)
               - coalesce((select sum(r.refund_amount) from returns r join invoices ri on ri.id = r.invoice_id where ri.customer_id = c.id), 0))::text as spent,
             max(i.invoice_date)::text as last
      from customers c left join invoices i on i.customer_id = c.id and i.status = 'paid'
      group by c.id`),
  ]);
  return {
    takenAt: new Date().toISOString(),
    user: { id: user.id, name: user.name, role: user.role },
    shop: {
      name: shop.shopName ?? "VGR Boutique",
      address: shop.address,
      phone1: shop.phone1,
      phone2: shop.phone2,
      footer: shop.billFooter,
      tagline: shop.billTagline,
      whatsappTemplate: shop.whatsappTemplate ?? DEFAULT_WHATSAPP_TEMPLATE,
      logo,
    },
    variants: variants.map((v) => ({
      ...v,
      mrp: toPaise(v.mrp),
      sellingPrice: toPaise(v.sellingPrice) ?? 0,
    })),
    customers: customers.map((c) => ({
      phone: c.phone,
      name: c.name,
      billCount: Number(c.bills),
      totalSpent: Math.round(Number(c.spent) * 100),
      lastVisit: c.last ? new Date(c.last).toISOString() : null,
    })),
  };
}

/**
 * Saves one offline bill (idempotent by clientId). Never refuses for money: a mismatch or price
 * change sets needs_review with a note (ADR 0007). Only a bad number or broken data is refused.
 */
export async function syncBill(bill: OfflineBill, user: CurrentUser): Promise<SyncAnswer> {
  const variantIds = bill.items.map((l) => l.variantId).filter((v): v is string => Boolean(v));
  const prices = variantIds.length
    ? await getDb()
        .select({ id: productVariants.id, price: productVariants.sellingPrice })
        .from(productVariants)
        .where(inArray(productVariants.id, variantIds))
    : [];
  const review = reviewOfflineBill(bill, Object.fromEntries(prices.map((p) => [p.id, toPaise(p.price) ?? 0])));
  // A split that does not add up is saved as typed (never refuse a paid bill) and flagged
  if (bill.paymentMode === "mixed") {
    const problem = checkSplit(bill.payments ?? [], bill.grandTotal);
    if (problem) {
      review.needsReview = true;
      review.notes.push(`Split payment: ${problem}`);
    }
  }

  // The person who made the bill on the laptop, if that login still exists; otherwise whoever syncs
  let createdBy = user.id;
  if (bill.userId && bill.userId !== user.id) {
    const [u] = await getDb().select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.id, bill.userId)).limit(1);
    if (u) createdBy = u.id;
  }

  const payload = {
    client_id: bill.clientId,
    device_id: bill.deviceId,
    seq: bill.seq,
    invoice_date: bill.createdAt,
    customer: bill.customer,
    subtotal: paiseToDbString(bill.subtotal),
    bill_discount_type: bill.billDiscountValue === 0 ? null : bill.billDiscountType,
    bill_discount_value:
      bill.billDiscountType === "percent" ? (bill.billDiscountValue / 100).toFixed(2) : paiseToDbString(bill.billDiscountValue),
    bill_discount_amount: paiseToDbString(bill.billDiscountAmount),
    round_off: paiseToDbString(bill.roundOff),
    grand_total: paiseToDbString(bill.grandTotal),
    payment_mode: bill.paymentMode,
    payments: bill.paymentMode === "mixed" ? (bill.payments ?? []).map((p) => ({ mode: p.mode, amount: paiseToDbString(p.amount) })) : null,
    needs_review: review.needsReview,
    review_note: review.notes.join(" ") || null,
    items: bill.items.map((l) => ({
      variant_id: l.variantId,
      item_name: l.itemName,
      mrp: l.mrp === null ? null : paiseToDbString(l.mrp),
      qty: l.qty,
      rate: paiseToDbString(l.rate),
      discount_type: l.discountValue === 0 ? null : l.discountType,
      discount_value: l.discountType === "percent" ? (l.discountValue / 100).toFixed(2) : paiseToDbString(l.discountValue),
      discount_amount: paiseToDbString(l.discountAmount),
      line_total: paiseToDbString(l.lineTotal),
    })),
  };

  try {
    const [row] = await callSql<{ r: { id: string; invoice_no: string; duplicate: boolean } }>(
      sql`select sync_offline_invoice(${JSON.stringify(payload)}::jsonb, ${createdBy}) as r`,
    );
    // WhatsApp goes when the bill reaches the server; it was printed on the laptop already (ADR 0018)
    if (!row.r.duplicate && bill.send?.whatsapp) await queueAfterSave(row.r.id, { whatsapp: true }, createdBy);
    return { ok: true, invoiceId: row.r.id, invoiceNo: row.r.invoice_no, duplicate: row.r.duplicate, needsReview: review.needsReview };
  } catch (err) {
    const message = dbErrorMessage(err);
    // SQLSTATE 22023 = our own refusal (bad number etc.): retrying the same bill will not help
    return { ok: false, error: message, permanent: sqlState(err) === "22023" };
  }
}

/** Unused reserved numbers per device, for the owner's view. */
export async function activeDevices() {
  return getDb()
    .select({ id: offlineDevices.id, name: offlineDevices.name, createdAt: offlineDevices.createdAt, lastSeenAt: offlineDevices.lastSeenAt })
    .from(offlineDevices)
    .where(isNull(offlineDevices.retiredAt));
}
