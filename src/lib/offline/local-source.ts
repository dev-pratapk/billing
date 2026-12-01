/**
 * Billing without the server: scan, search and customer lookup from the laptop copy (ADR 0007).
 * Returns the same shapes as the server actions, so New Bill works the same offline. Browser only.
 */
import type { CustomerLookup, SellableVariant } from "@/lib/billing/queries";
import { paiseToDbString } from "@/lib/billing/money";
import { normalisePhone } from "@/lib/phone";
import * as store from "./store";
import type { Snapshot } from "./types";

type V = Snapshot["variants"][number];

const toSellable = (v: V): SellableVariant => ({
  variantId: v.id,
  sku: v.sku,
  productName: v.productName,
  size: v.size,
  color: v.color,
  sellingPrice: paiseToDbString(v.sellingPrice),
  mrp: v.mrp === null ? null : paiseToDbString(v.mrp),
  stockQty: v.stockQty,
});

async function snap(): Promise<Snapshot> {
  const s = await store.getSnapshot();
  if (!s) throw new Error("This laptop has no copy of the products yet. Connect to the internet once.");
  return s;
}

/** Stock on the laptop: the copy's stock minus what waiting offline bills sold. */
async function pendingSold(): Promise<Map<string, number>> {
  const sold = new Map<string, number>();
  for (const e of await store.listOutbox()) {
    for (const l of e.bill.items) if (l.variantId) sold.set(l.variantId, (sold.get(l.variantId) ?? 0) + l.qty);
  }
  return sold;
}

export async function localScan(code: string): Promise<{ ok: true; item: SellableVariant | null }> {
  const c = code.trim().toUpperCase();
  const [s, sold] = await Promise.all([snap(), pendingSold()]);
  const v = s.variants.find((x) => x.barcode.toUpperCase() === c || x.sku.toUpperCase() === c);
  return { ok: true, item: v ? { ...toSellable(v), stockQty: v.stockQty - (sold.get(v.id) ?? 0) } : null };
}

export async function localSearch(q: string): Promise<{ ok: true; items: SellableVariant[] }> {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { ok: true, items: [] };
  const [s, sold] = await Promise.all([snap(), pendingSold()]);
  const items = s.variants
    .filter((v) => {
      const hay = `${v.productName} ${v.size ?? ""} ${v.color ?? ""} ${v.sku}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .slice(0, 20)
    .map((v) => ({ ...toSellable(v), stockQty: v.stockQty - (sold.get(v.id) ?? 0) }));
  return { ok: true, items };
}

export async function localLookup(raw: string): Promise<{ ok: true; customer: CustomerLookup | null }> {
  const phone = normalisePhone(raw);
  if (!phone) return { ok: true, customer: null };
  const s = await snap();
  const c = s.customers.find((x) => x.phone === phone);
  if (c) {
    return {
      ok: true,
      customer: { found: true, phone, name: c.name, billCount: c.billCount, totalSpent: paiseToDbString(c.totalSpent), lastVisit: c.lastVisit },
    };
  }
  // A customer first billed offline (still waiting to sync)
  const waiting = (await store.listOutbox()).filter((e) => e.bill.customer?.phone === phone);
  if (waiting.length) {
    const last = waiting[waiting.length - 1].bill;
    return {
      ok: true,
      customer: {
        found: true,
        phone,
        name: last.customer?.name ?? null,
        billCount: waiting.length,
        totalSpent: paiseToDbString(waiting.reduce((sum, e) => sum + e.bill.grandTotal, 0)),
        lastVisit: last.createdAt,
      },
    };
  }
  return { ok: true, customer: { found: false, phone } };
}
