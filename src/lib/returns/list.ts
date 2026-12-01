import "server-only";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { istDayEnd, istDayStart } from "@/lib/billing/dates";

const { returns, returnItems, invoices, invoiceItems, customers } = schema;

export type ReturnsFilter = { from?: string; to?: string }; // YYYY-MM-DD, Kolkata

function conds(f: ReturnsFilter) {
  const c = [];
  const from = f.from ? istDayStart(f.from) : null;
  const to = f.to ? istDayEnd(f.to) : null;
  if (from) c.push(gte(returns.createdAt, from));
  if (to) c.push(lte(returns.createdAt, to));
  return c.length ? and(...c) : undefined;
}

/** Number of returns and total refunded in the filter (for the header and the pager). */
export async function returnsSummary(f: ReturnsFilter) {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int`, refunded: sql<string>`coalesce(sum(${returns.refundAmount}), 0)::text` })
    .from(returns)
    .where(conds(f));
  return { count: Number(row?.n ?? 0), refunded: row?.refunded ?? "0.00" };
}

/** Returns newest first, each with its bill, customer and returned items. */
export async function listReturns(f: ReturnsFilter, page: { limit: number; offset: number }) {
  const db = getDb();
  const rows = await db
    .select({
      id: returns.id,
      createdAt: returns.createdAt,
      refundAmount: returns.refundAmount,
      refundMode: returns.refundMode,
      note: returns.note,
      invoiceId: invoices.id,
      invoiceNo: invoices.invoiceNo,
      customerName: customers.name,
      customerPhone: customers.phone,
    })
    .from(returns)
    .innerJoin(invoices, eq(invoices.id, returns.invoiceId))
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(conds(f))
    .orderBy(desc(returns.createdAt))
    .limit(page.limit)
    .offset(page.offset);
  const ids = rows.map((r) => r.id);
  const lines = ids.length
    ? await db
        .select({ returnId: returnItems.returnId, name: invoiceItems.itemName, qty: returnItems.qty })
        .from(returnItems)
        .innerJoin(invoiceItems, eq(invoiceItems.id, returnItems.invoiceItemId))
        .where(inArray(returnItems.returnId, ids))
    : [];
  return rows.map((r) => ({ ...r, lines: lines.filter((l) => l.returnId === r.id) }));
}
