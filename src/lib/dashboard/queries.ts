import "server-only";
import { sql } from "drizzle-orm";
import { callSql } from "@/db";
import { istDayEnd, istDayStart } from "@/lib/billing/dates";
import { getShopSettings } from "@/lib/shop/settings";

/**
 * Dashboard numbers come from SQL aggregates (CLAUDE.md, PLAN 6.6). Only paid bills count,
 * and refunds are taken off on the day they were given (ADR 0008).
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

/**
 * Money in for a period: paid bills by bill date, minus refunds by the day they were given
 * (ADR 0008). Bill counts only count bills.
 */
export async function periodSummary(p: Period) {
  const b = bounds(p);
  const [row] = await callSql<{ bills: string; sales: string; returns: string; refunds: string }>(sql`
    select
      (select count(*) from invoices
        where status = 'paid' and invoice_date >= ${b.from}::timestamptz and invoice_date <= ${b.to}::timestamptz)::text as bills,
      (select coalesce(sum(grand_total), 0) from invoices
        where status = 'paid' and invoice_date >= ${b.from}::timestamptz and invoice_date <= ${b.to}::timestamptz)::text as sales,
      (select count(*) from returns
        where created_at >= ${b.from}::timestamptz and created_at <= ${b.to}::timestamptz)::text as returns,
      (select coalesce(sum(refund_amount), 0) from returns
        where created_at >= ${b.from}::timestamptz and created_at <= ${b.to}::timestamptz)::text as refunds`);
  const bills = Number(row?.bills ?? 0);
  const gross = Number(row?.sales ?? 0);
  const refunds = Number(row?.refunds ?? 0);
  return {
    bills,
    gross: gross.toFixed(2),
    refunds: refunds.toFixed(2),
    returns: Number(row?.returns ?? 0),
    /** What the shop kept: sales minus refunds. */
    sales: (gross - refunds).toFixed(2),
    average: bills ? (gross / bills).toFixed(2) : "0.00",
  };
}

/** Net daily sales (bills minus refunds) for the 30 days ending on `endDay` (Kolkata). */
export async function dailySales(endDay: string, days = 30) {
  const end = istDayEnd(endDay);
  const first = istDayStart(endDay);
  if (!end || !first) throw new Error("Bad date");
  const start = new Date(first.getTime() - (days - 1) * 86_400_000);
  const rows = await callSql<{ day: string; sales: string; bills: string }>(sql`
    with m as (
      select invoice_date as at, grand_total as amount, 1 as bill from invoices
       where status = 'paid' and invoice_date >= ${start.toISOString()}::timestamptz and invoice_date <= ${end.toISOString()}::timestamptz
      union all
      select created_at, -refund_amount, 0 from returns
       where created_at >= ${start.toISOString()}::timestamptz and created_at <= ${end.toISOString()}::timestamptz
    )
    select to_char(date_trunc('day', at at time zone 'Asia/Kolkata'), 'YYYY-MM-DD') as day,
           coalesce(sum(amount), 0)::text as sales,
           sum(bill)::text as bills
    from m group by 1 order by 1`);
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

/** Money in per payment mode, with refunds taken off the mode they were paid back in (exchanges: the new bill's mode). */
export async function paymentSplit(p: Period) {
  const b = bounds(p);
  const rows = await callSql<{ mode: string; sales: string; bills: string }>(sql`
    with m as (
      -- Money per mode from invoice_payments (a split bill counts in each of its modes, ADR 0017)
      select ip.mode, ip.amount, 1 as bill from invoice_payments ip join invoices i on i.id = ip.invoice_id
       where i.status = 'paid' and i.invoice_date >= ${b.from}::timestamptz and i.invoice_date <= ${b.to}::timestamptz
      union all
      -- An exchange credit was not paid out: take it off the exchange bill's payment mode,
      -- so each mode shows only the money that changed hands (ADR 0012).
      select coalesce(nullif(r.refund_mode, 'exchange'), xi.payment_mode), -r.refund_amount, 0
        from returns r left join invoices xi on xi.id = r.exchange_invoice_id
       where r.created_at >= ${b.from}::timestamptz and r.created_at <= ${b.to}::timestamptz
    )
    select mode, coalesce(sum(amount), 0)::text as sales, sum(bill)::text as bills
    from m group by mode order by mode`);
  return rows.map((r) => ({ mode: r.mode, sales: Number(r.sales), bills: Number(r.bills) }));
}

/**
 * Sold lines in the period (by bill date) and returned lines (by return date, as negatives).
 * Shared by the category and top-product lists.
 */
const linesInPeriod = (b: { from: string; to: string }) => sql`
  select ii.variant_id, ii.item_name, ii.line_total as amount, ii.qty as qty
    from invoice_items ii join invoices i on i.id = ii.invoice_id
   where i.status = 'paid' and i.invoice_date >= ${b.from}::timestamptz and i.invoice_date <= ${b.to}::timestamptz
  union all
  select ii.variant_id, ii.item_name, -ri.refund_amount, -ri.qty
    from return_items ri
    join returns r on r.id = ri.return_id
    join invoice_items ii on ii.id = ri.invoice_item_id
   where r.created_at >= ${b.from}::timestamptz and r.created_at <= ${b.to}::timestamptz`;

export async function salesByCategory(p: Period) {
  const b = bounds(p);
  const rows = await callSql<{ category: string; sales: string; qty: string }>(sql`
    with l as (${linesInPeriod(b)})
    select coalesce(c.name, case when l.variant_id is null then 'Custom items' else 'Uncategorised' end) as category,
           coalesce(sum(l.amount), 0)::text as sales,
           coalesce(sum(l.qty), 0)::text as qty
    from l
    left join product_variants pv on pv.id = l.variant_id
    left join products p on p.id = pv.product_id
    left join categories c on c.id = p.category_id
    group by 1 order by sum(l.amount) desc`);
  return rows.map((r) => ({ category: r.category, sales: Number(r.sales), qty: Number(r.qty) }));
}

export async function topProducts(p: Period, limit = 10) {
  const b = bounds(p);
  const rows = await callSql<{ name: string; qty: string; sales: string }>(sql`
    with l as (${linesInPeriod(b)})
    select coalesce(p.name, l.item_name) as name,
           coalesce(sum(l.qty), 0)::text as qty,
           coalesce(sum(l.amount), 0)::text as sales
    from l
    left join product_variants pv on pv.id = l.variant_id
    left join products p on p.id = pv.product_id
    group by coalesce(p.name, l.item_name)
    having sum(l.amount) > 0
    order by sum(l.amount) desc
    limit ${limit}`);
  return rows.map((r) => ({ name: r.name, qty: Number(r.qty), sales: money(r.sales) }));
}

export async function topCustomers(p: Period, limit = 10) {
  const b = bounds(p);
  const rows = await callSql<{ name: string | null; phone: string; bills: string; spent: string }>(sql`
    with m as (
      select customer_id, grand_total as amount, 1 as bill from invoices
       where status = 'paid' and customer_id is not null
         and invoice_date >= ${b.from}::timestamptz and invoice_date <= ${b.to}::timestamptz
      union all
      select i.customer_id, -r.refund_amount, 0 from returns r join invoices i on i.id = r.invoice_id
       where i.customer_id is not null and r.created_at >= ${b.from}::timestamptz and r.created_at <= ${b.to}::timestamptz
    )
    select c.name, c.phone, sum(m.bill)::text as bills, coalesce(sum(m.amount), 0)::text as spent
    from m join customers c on c.id = m.customer_id
    group by c.id, c.name, c.phone
    having sum(m.amount) > 0
    order by sum(m.amount) desc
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

/**
 * Profit for a period: what the sold lines brought in minus what they cost (the cost price kept on
 * the item, updated by purchase entries). Returned lines count negatively. Lines whose item has no
 * cost price are left out and reported as `uncovered` (their sales), so the owner sees how complete
 * the number is.
 */
export async function periodProfit(p: Period) {
  const b = bounds(p);
  const [row] = await callSql<{ covered: string; cost: string; uncovered: string }>(sql`
    with l as (${linesInPeriod(b)})
    select coalesce(sum(l.amount) filter (where pv.cost_price is not null), 0)::text as covered,
           coalesce(sum(l.qty * pv.cost_price) filter (where pv.cost_price is not null), 0)::text as cost,
           coalesce(sum(l.amount) filter (where pv.cost_price is null), 0)::text as uncovered
      from l left join product_variants pv on pv.id = l.variant_id`);
  const covered = Number(row?.covered ?? 0);
  const cost = Number(row?.cost ?? 0);
  const uncovered = Number(row?.uncovered ?? 0);
  const total = covered + uncovered;
  return {
    profit: (covered - cost).toFixed(2),
    /** Share (0–100) of the period's sales that has a cost price. */
    coverage: total > 0 ? Math.round((covered / total) * 100) : 100,
  };
}

/** In stock but not sold for `days` days (items newer than that are not counted). */
export async function deadStock(days = 30) {
  const cond = sql`
    pv.is_active and p.is_active and pv.stock_qty > 0
    and p.created_at < now() - make_interval(days => ${days})
    and not exists (
      select 1 from invoice_items ii join invoices i on i.id = ii.invoice_id
       where ii.variant_id = pv.id and i.status = 'paid' and i.invoice_date >= now() - make_interval(days => ${days}))`;
  const [[tot], rows] = await Promise.all([
    callSql<{ n: string; value: string }>(sql`
      select count(*)::text as n, coalesce(sum(pv.stock_qty * pv.selling_price), 0)::text as value
        from product_variants pv join products p on p.id = pv.product_id where ${cond}`),
    callSql<{ name: string; color: string | null; size: string | null; sku: string; stock: number; value: string }>(sql`
      select p.name, pv.color, pv.size, pv.sku, pv.stock_qty as stock, (pv.stock_qty * pv.selling_price)::text as value
        from product_variants pv join products p on p.id = pv.product_id
       where ${cond}
       order by pv.stock_qty * pv.selling_price desc limit 10`),
  ]);
  return { count: Number(tot?.n ?? 0), value: money(tot?.value), top: rows.map((r) => ({ ...r, value: money(r.value) })) };
}
