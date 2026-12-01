import "server-only";
import { sql } from "drizzle-orm";
import { callSql } from "@/db";
import { istDayEnd, istDayStart } from "@/lib/billing/dates";
import { getShopSettings } from "@/lib/shop/settings";

/**
 * Dashboard numbers come from SQL aggregates (PROJECT.md, PLAN 6.6). Only paid bills count.
 * Business days are Asia/Kolkata. Money is returned as "1234.50" strings.
 */

export type Period = { from: string; to: string }; // YYYY-MM-DD, inclusive, Kolkata

const money = (v: unknown) => String(v ?? "0.00");

function bounds(p: Period) {
  const from = istDayStart(p.from);
  const to = istDayEnd(p.to);
  if (!from || !to) throw new Error("Bad date range");
  return { from: from.toISOString(), to: to.toISOString() };
}

export async function periodSummary(p: Period) {
  const b = bounds(p);
  const [row] = await callSql<{ bills: string; sales: string }>(sql`
    select count(*)::text as bills, coalesce(sum(grand_total), 0)::text as sales
    from invoices
    where status = 'paid'
      and invoice_date >= ${b.from}::timestamptz and invoice_date <= ${b.to}::timestamptz`);
  const bills = Number(row?.bills ?? 0);
  const sales = money(row?.sales);
  return { bills, sales, average: bills ? (Number(sales) / bills).toFixed(2) : "0.00" };
}

/** Daily sales for the 30 days ending on `endDay` (Kolkata). Days with no sales are 0. */
export async function dailySales(endDay: string, days = 30) {
  const end = istDayEnd(endDay);
  const first = istDayStart(endDay);
  if (!end || !first) throw new Error("Bad date");
  const start = new Date(first.getTime() - (days - 1) * 86_400_000);
  const rows = await callSql<{ day: string; sales: string; bills: string }>(sql`
    select to_char(date_trunc('day', invoice_date at time zone 'Asia/Kolkata'), 'YYYY-MM-DD') as day,
           coalesce(sum(grand_total), 0)::text as sales,
           count(*)::text as bills
    from invoices
    where status = 'paid' and invoice_date >= ${start.toISOString()}::timestamptz
      and invoice_date <= ${end.toISOString()}::timestamptz
    group by 1 order by 1`);
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out: { day: string; sales: number; bills: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 86_400_000);
    const key = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
    const r = byDay.get(key);
    out.push({ day: key, sales: Number(r?.sales ?? 0), bills: Number(r?.bills ?? 0) });
  }
  return out;
}

export async function paymentSplit(p: Period) {
  const b = bounds(p);
  const rows = await callSql<{ mode: string; sales: string; bills: string }>(sql`
    select payment_mode as mode, coalesce(sum(grand_total), 0)::text as sales, count(*)::text as bills
    from invoices
    where status = 'paid' and invoice_date >= ${b.from}::timestamptz and invoice_date <= ${b.to}::timestamptz
    group by payment_mode order by payment_mode`);
  return rows.map((r) => ({ mode: r.mode, sales: Number(r.sales), bills: Number(r.bills) }));
}

export async function salesByCategory(p: Period) {
  const b = bounds(p);
  const rows = await callSql<{ category: string; sales: string; qty: string }>(sql`
    select coalesce(c.name, case when ii.variant_id is null then 'Custom items' else 'Uncategorised' end) as category,
           coalesce(sum(ii.line_total), 0)::text as sales,
           coalesce(sum(ii.qty), 0)::text as qty
    from invoice_items ii
    join invoices i on i.id = ii.invoice_id
    left join product_variants pv on pv.id = ii.variant_id
    left join products p on p.id = pv.product_id
    left join categories c on c.id = p.category_id
    where i.status = 'paid' and i.invoice_date >= ${b.from}::timestamptz and i.invoice_date <= ${b.to}::timestamptz
    group by 1 order by sum(ii.line_total) desc`);
  return rows.map((r) => ({ category: r.category, sales: Number(r.sales), qty: Number(r.qty) }));
}

export async function topProducts(p: Period, limit = 10) {
  const b = bounds(p);
  const rows = await callSql<{ name: string; qty: string; sales: string }>(sql`
    select coalesce(p.name, ii.item_name) as name,
           coalesce(sum(ii.qty), 0)::text as qty,
           coalesce(sum(ii.line_total), 0)::text as sales
    from invoice_items ii
    join invoices i on i.id = ii.invoice_id
    left join product_variants pv on pv.id = ii.variant_id
    left join products p on p.id = pv.product_id
    where i.status = 'paid' and i.invoice_date >= ${b.from}::timestamptz and i.invoice_date <= ${b.to}::timestamptz
    group by coalesce(p.name, ii.item_name)
    order by sum(ii.line_total) desc
    limit ${limit}`);
  return rows.map((r) => ({ name: r.name, qty: Number(r.qty), sales: money(r.sales) }));
}

export async function topCustomers(p: Period, limit = 10) {
  const b = bounds(p);
  const rows = await callSql<{ name: string | null; phone: string; bills: string; spent: string }>(sql`
    select c.name, c.phone, count(i.id)::text as bills, coalesce(sum(i.grand_total), 0)::text as spent
    from invoices i join customers c on c.id = i.customer_id
    where i.status = 'paid' and i.invoice_date >= ${b.from}::timestamptz and i.invoice_date <= ${b.to}::timestamptz
    group by c.id, c.name, c.phone
    order by sum(i.grand_total) desc
    limit ${limit}`);
  return rows.map((r) => ({ name: r.name, phone: r.phone, bills: Number(r.bills), spent: money(r.spent) }));
}

export async function stockAlerts() {
  const settings = await getShopSettings();
  const def = settings.lowStockDefault;
  const rows = await callSql<{ sku: string; name: string; size: string | null; color: string | null; stock: number; threshold: number }>(sql`
    select pv.sku, p.name, pv.size, pv.color, pv.stock_qty as stock,
           coalesce(pv.low_stock_threshold, ${def}) as threshold
    from product_variants pv join products p on p.id = pv.product_id
    where pv.is_active and p.is_active
    order by pv.stock_qty asc, p.name asc`);
  const negative = rows.filter((r) => r.stock < 0);
  const low = rows.filter((r) => r.stock >= 0 && r.stock <= r.threshold);
  return { negative, low: low.slice(0, 50), lowCount: low.length };
}
