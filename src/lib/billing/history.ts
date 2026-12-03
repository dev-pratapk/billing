import "server-only";
import { and, asc, count, desc, eq, gte, ilike, inArray, lte, or, sql, max, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { istDayEnd, istDayStart } from "./dates";

const { customers, invoices, invoiceItems } = schema;

/** All refunds ever given on this customer's bills (ADR 0008: "total spent" is net of refunds). */
const refundsFor = (customerId: SQL) =>
  sql`coalesce((select sum(r.refund_amount) from returns r join invoices ri on ri.id = r.invoice_id where ri.customer_id = ${customerId}), 0)`;

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export type CustomerRow = {
  id: string;
  name: string | null;
  phone: string;
  billCount: number;
  totalSpent: string;
  lastVisit: Date | null;
};

/** Customers with their paid-bill totals, net of refunds. Cancelled bills are not counted. */
function customerFilter(q: string, awayDays?: number) {
  const term = q.trim();
  const conds = [];
  if (term) conds.push(or(ilike(customers.name, like(term)), sql`${customers.phone} like ${like(term)}`)!);
  // Customers who bought before but not in the last N days (to call or message them)
  if (awayDays) {
    conds.push(
      sql`exists (select 1 from invoices i where i.customer_id = ${customers.id} and i.status = 'paid')
          and not exists (select 1 from invoices i where i.customer_id = ${customers.id} and i.status = 'paid' and i.invoice_date >= now() - make_interval(days => ${awayDays}))`,
    );
  }
  return conds.length ? and(...conds) : undefined;
}

export async function countCustomers(q: string, awayDays?: number): Promise<number> {
  const [row] = await getDb().select({ n: sql<number>`count(*)::int` }).from(customers).where(customerFilter(q, awayDays));
  return Number(row?.n ?? 0);
}

export async function listCustomers(q: string, page: { limit: number; offset: number } = { limit: 50, offset: 0 }, awayDays?: number): Promise<CustomerRow[]> {
  const rows = await getDb()
    .select({
      id: customers.id,
      name: customers.name,
      phone: customers.phone,
      billCount: count(invoices.id),
      totalSpent: sql<string>`coalesce(sum(${invoices.grandTotal}), 0) - ${refundsFor(sql`${customers.id}`)}`,
      lastVisit: max(invoices.invoiceDate),
    })
    .from(customers)
    .leftJoin(invoices, and(eq(invoices.customerId, customers.id), eq(invoices.status, "paid")))
    .where(customerFilter(q, awayDays))
    .groupBy(customers.id)
    .orderBy(sql`max(${invoices.invoiceDate}) desc nulls last`, asc(customers.name), asc(customers.id))
    .limit(page.limit)
    .offset(page.offset);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    billCount: Number(r.billCount),
    totalSpent: String(r.totalSpent ?? "0.00"),
    lastVisit: r.lastVisit,
  }));
}

export async function getCustomerProfile(id: string) {
  const db = getDb();
  const [c] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
  if (!c) return null;
  const [agg] = await db
    .select({
      billCount: count(invoices.id),
      totalSpent: sql<string>`coalesce(sum(${invoices.grandTotal}), 0) - ${refundsFor(sql`${id}::uuid`)}`,
      lastVisit: max(invoices.invoiceDate),
    })
    .from(invoices)
    .where(and(eq(invoices.customerId, id), eq(invoices.status, "paid")));
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    address: c.address,
    notes: c.notes,
    billCount: Number(agg?.billCount ?? 0),
    totalSpent: String(agg?.totalSpent ?? "0.00"),
    lastVisit: agg?.lastVisit ?? null,
  };
}

export type BillFilters = {
  from?: string; // YYYY-MM-DD, Kolkata
  to?: string;
  paymentMode?: string;
  status?: string;
  customerId?: string;
  q?: string; // customer name, phone or bill number
};

export type BillRow = {
  id: string;
  invoiceNo: string;
  invoiceDate: Date;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  grandTotal: string;
  paymentMode: string;
  status: string;
  pdfKey: string | null;
  /** Total refunded on this bill so far ("0.00" when nothing was returned). */
  refunded: string;
  /** Saved from offline with a difference to check (ADR 0007). */
  needsReview: boolean;
};

function billConds(f: BillFilters) {
  const conds = [];
  const from = f.from ? istDayStart(f.from) : null;
  const to = f.to ? istDayEnd(f.to) : null;
  if (from) conds.push(gte(invoices.invoiceDate, from));
  if (to) conds.push(lte(invoices.invoiceDate, to));
  // A mode finds bills paid only that way and splits that include it (ADR 0017)
  if (f.paymentMode === "mixed") conds.push(eq(invoices.paymentMode, "mixed"));
  else if (f.paymentMode && ["cash", "upi", "card"].includes(f.paymentMode)) {
    conds.push(
      or(
        eq(invoices.paymentMode, f.paymentMode),
        sql`exists (select 1 from invoice_payments ip where ip.invoice_id = ${invoices.id} and ip.mode = ${f.paymentMode})`,
      )!,
    );
  }
  if (f.status === "paid" || f.status === "cancelled") conds.push(eq(invoices.status, f.status));
  if (f.status === "review") conds.push(eq(invoices.needsReview, true));
  if (f.customerId) conds.push(eq(invoices.customerId, f.customerId));
  if (f.q?.trim()) {
    const p = like(f.q.trim());
    conds.push(or(ilike(customers.name, p), sql`${customers.phone} like ${p}`, ilike(invoices.invoiceNo, p))!);
  }
  return conds.length ? and(...conds) : undefined;
}

/** What the paid bills in this filter add up to (all pages, cancelled bills left out). */
export async function billsPaidTotal(f: BillFilters): Promise<string> {
  const [row] = await getDb()
    .select({ sales: sql<string>`coalesce(sum(${invoices.grandTotal}) filter (where ${invoices.status} = 'paid'), 0)::text` })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(billConds(f));
  return row?.sales ?? "0.00";
}

export async function countBills(f: BillFilters): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(billConds(f));
  return Number(row?.n ?? 0);
}

export async function listBills(f: BillFilters, page: { limit: number; offset: number } = { limit: 50, offset: 0 }): Promise<BillRow[]> {
  return getDb()
    .select({
      id: invoices.id,
      invoiceNo: invoices.invoiceNo,
      invoiceDate: invoices.invoiceDate,
      customerId: invoices.customerId,
      customerName: customers.name,
      customerPhone: customers.phone,
      grandTotal: invoices.grandTotal,
      paymentMode: invoices.paymentMode,
      status: invoices.status,
      pdfKey: invoices.pdfKey,
      needsReview: invoices.needsReview,
      refunded: sql<string>`coalesce((select sum(r.refund_amount) from returns r where r.invoice_id = ${invoices.id}), 0)::text`,
    })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(billConds(f))
    .orderBy(desc(invoices.invoiceDate), desc(invoices.invoiceNo))
    .limit(page.limit)
    .offset(page.offset);
}

/** Number of items on each of these bills (for the list). */
export async function itemCounts(invoiceIds: string[]): Promise<Record<string, number>> {
  if (invoiceIds.length === 0) return {};
  const rows = await getDb()
    .select({ invoiceId: invoiceItems.invoiceId, n: count() })
    .from(invoiceItems)
    .where(inArray(invoiceItems.invoiceId, invoiceIds))
    .groupBy(invoiceItems.invoiceId);
  return Object.fromEntries(rows.map((r) => [r.invoiceId, Number(r.n)]));
}


/** The offline review flag and note of one bill (ADR 0007). */
export async function getBillReview(invoiceId: string) {
  const [r] = await getDb()
    .select({ needsReview: invoices.needsReview, note: invoices.reviewNote, offline: sql<boolean>`${invoices.offlineDeviceId} is not null` })
    .from(invoices)
    .where(eq(invoices.id, invoiceId))
    .limit(1);
  return r ?? null;
}
