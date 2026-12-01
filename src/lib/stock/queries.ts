import "server-only";
import { sql } from "drizzle-orm";
import { callSql } from "@/db";

/** Purchase entry, stock count and stock value reads (Phase 8, ADR 0016). Owner screens only. */

export type PurchaseRow = {
  id: string;
  supplier: string;
  billNo: string | null;
  billDate: string;
  total: string;
  lines: number;
  pieces: number;
};

export async function listPurchases(opts: { q?: string; limit: number; offset: number }): Promise<{ rows: PurchaseRow[]; total: number }> {
  const q = opts.q?.trim();
  const where = q ? sql`where p.supplier ilike ${"%" + q.replace(/[\\%_]/g, (c) => "\\" + c) + "%"} or p.bill_no ilike ${q}` : sql``;
  const [rows, [count]] = await Promise.all([
    callSql<PurchaseRow>(sql`
      select p.id, p.supplier, p.bill_no as "billNo", p.bill_date::text as "billDate", p.total::text as total,
             count(i.id)::int as lines, coalesce(sum(i.qty), 0)::int as pieces
        from purchases p left join purchase_items i on i.purchase_id = p.id
        ${where}
       group by p.id
       order by p.bill_date desc, p.created_at desc
       limit ${opts.limit} offset ${opts.offset}`),
    callSql<{ n: number }>(sql`select count(*)::int as n from purchases p ${where}`),
  ]);
  return { rows, total: count.n };
}

export type PurchaseDetail = PurchaseRow & {
  note: string | null;
  createdAt: string;
  createdBy: string | null;
  items: { variantId: string; productId: string; name: string; color: string | null; size: string | null; sku: string; qty: number; cost: string }[];
};

export async function getPurchase(id: string): Promise<PurchaseDetail | null> {
  const [p] = await callSql<Omit<PurchaseDetail, "items" | "lines" | "pieces">>(sql`
    select p.id, p.supplier, p.bill_no as "billNo", p.bill_date::text as "billDate", p.total::text as total, p.note,
           p.created_at::text as "createdAt", u.name as "createdBy"
      from purchases p left join "user" u on u.id = p.created_by
     where p.id = ${id}::uuid`);
  if (!p) return null;
  const items = await callSql<PurchaseDetail["items"][number]>(sql`
    select i.variant_id as "variantId", v.product_id as "productId", pr.name, v.color, v.size, v.sku, i.qty, i.cost::text as cost
      from purchase_items i join product_variants v on v.id = i.variant_id join products pr on pr.id = v.product_id
     where i.purchase_id = ${id}::uuid
     order by pr.name, v.color nulls first, v.size nulls first`);
  return { ...p, items, lines: items.length, pieces: items.reduce((s, i) => s + i.qty, 0) };
}

/** Current cost price per size/colour (to pre-fill purchase lines). */
export async function costPrices(variantIds: string[]): Promise<Record<string, string | null>> {
  if (variantIds.length === 0) return {};
  const rows = await callSql<{ id: string; cost: string | null }>(sql`
    select id, cost_price::text as cost from product_variants
     where id in (${sql.join(variantIds.map((v) => sql`${v}::uuid`), sql`, `)})`);
  return Object.fromEntries(rows.map((r) => [r.id, r.cost]));
}

export type StockValue = {
  pieces: number;
  atSelling: string;
  atCost: string;
  /** Sizes/colours in stock with no cost price (not in the cost value). */
  noCost: number;
  belowZero: number;
};

/** Pieces in stock and what they are worth. Items below zero are not counted (they are owed, not held). */
export async function stockValue(): Promise<StockValue> {
  const [r] = await callSql<StockValue>(sql`
    select coalesce(sum(v.stock_qty) filter (where v.stock_qty > 0), 0)::int as pieces,
           coalesce(sum(v.stock_qty * v.selling_price) filter (where v.stock_qty > 0), 0)::text as "atSelling",
           coalesce(sum(v.stock_qty * v.cost_price) filter (where v.stock_qty > 0 and v.cost_price is not null), 0)::text as "atCost",
           (count(*) filter (where v.stock_qty > 0 and v.cost_price is null))::int as "noCost",
           (count(*) filter (where v.stock_qty < 0))::int as "belowZero"
      from product_variants v join products p on p.id = v.product_id
     where v.is_active and p.is_active`);
  return r;
}

/** For printing a purchase's labels: product ids and pieces per size/colour (no costs). */
export async function purchaseLabelCounts(id: string): Promise<{ productIds: string[]; counts: Record<string, number> }> {
  const rows = await callSql<{ variantId: string; productId: string; qty: number }>(sql`
    select i.variant_id as "variantId", v.product_id as "productId", i.qty
      from purchase_items i join product_variants v on v.id = i.variant_id
     where i.purchase_id = ${id}::uuid`);
  return { productIds: [...new Set(rows.map((r) => r.productId))], counts: Object.fromEntries(rows.map((r) => [r.variantId, r.qty])) };
}
