import "server-only";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getShopSettings } from "@/lib/shop/settings";
import { parseRupeesToPaise } from "@/lib/billing/money";

const { invoices, invoiceItems, returns, returnItems } = schema;

export type ReturnableItem = {
  id: string;
  name: string;
  qty: number;
  returnedQty: number;
  lineTotalPaise: number;
};

export type BillReturnState = {
  status: "paid" | "cancelled";
  invoiceDate: Date;
  subtotalPaise: number;
  grandTotalPaise: number;
  windowDays: number | null;
  refundPermission: string;
  items: ReturnableItem[];
  /** Whether the window is still open today (the SQL function checks it again). */
  inWindow: boolean;
  /** When this bill is the new bill of an exchange: the credit it got and the bill it came from. */
  exchangeFrom: { invoiceId: string; invoiceNo: string; creditPaise: number } | null;
  history: {
    id: string;
    createdAt: string;
    refundPaise: number;
    refundMode: string;
    note: string | null;
    /** For an exchange: the new bill the credit was used on. */
    exchangeBill: { id: string; invoiceNo: string } | null;
    lines: { name: string; qty: number; refundPaise: number }[];
  }[];
};

/** Money text such as "250.00" to whole paise. */
const toPaise = (v: string) => parseRupeesToPaise(v) ?? 0;

export async function getBillReturnState(invoiceId: string): Promise<BillReturnState | null> {
  const db = getDb();
  const [inv] = await db
    .select({
      status: invoices.status,
      invoiceDate: invoices.invoiceDate,
      subtotal: invoices.subtotal,
      grandTotal: invoices.grandTotal,
    })
    .from(invoices)
    .where(eq(invoices.id, invoiceId))
    .limit(1);
  if (!inv) return null;

  const shop = await getShopSettings();
  const items = await db
    .select()
    .from(invoiceItems)
    .where(eq(invoiceItems.invoiceId, invoiceId))
    .orderBy(asc(invoiceItems.id));

  const itemIds = items.map((i) => i.id);
  const returned = itemIds.length
    ? await db
        .select({ id: returnItems.invoiceItemId, qty: sql<number>`sum(${returnItems.qty})::int` })
        .from(returnItems)
        .where(inArray(returnItems.invoiceItemId, itemIds))
        .groupBy(returnItems.invoiceItemId)
    : [];
  const returnedBy = new Map(returned.map((r) => [r.id, Number(r.qty)]));

  const history = await db
    .select()
    .from(returns)
    .where(eq(returns.invoiceId, invoiceId))
    .orderBy(desc(returns.createdAt));
  const lines = history.length
    ? await db
        .select({
          returnId: returnItems.returnId,
          name: invoiceItems.itemName,
          qty: returnItems.qty,
          refundAmount: returnItems.refundAmount,
        })
        .from(returnItems)
        .innerJoin(invoiceItems, eq(invoiceItems.id, returnItems.invoiceItemId))
        .where(inArray(returnItems.returnId, history.map((h) => h.id)))
    : [];

  // Bill numbers for exchange links, both directions
  const exchangeIds = history.map((h) => h.exchangeInvoiceId).filter((v): v is string => Boolean(v));
  const exchangeNos = exchangeIds.length
    ? await db.select({ id: invoices.id, no: invoices.invoiceNo }).from(invoices).where(inArray(invoices.id, exchangeIds))
    : [];
  const noById = new Map(exchangeNos.map((r) => [r.id, r.no]));
  const fromRows = await db
    .select({ invoiceId: returns.invoiceId, invoiceNo: invoices.invoiceNo, credit: returns.refundAmount })
    .from(returns)
    .innerJoin(invoices, eq(invoices.id, returns.invoiceId))
    .where(eq(returns.exchangeInvoiceId, invoiceId));
  const exchangeFrom = fromRows[0]
    ? { invoiceId: fromRows[0].invoiceId, invoiceNo: fromRows[0].invoiceNo, creditPaise: fromRows.reduce((s, r) => s + toPaise(r.credit), 0) }
    : null;

  const windowDays = shop.returnWindowDays ?? null;
  const inWindow =
    windowDays === null || Date.now() <= inv.invoiceDate.getTime() + windowDays * 24 * 60 * 60 * 1000;

  return {
    status: inv.status as "paid" | "cancelled",
    invoiceDate: inv.invoiceDate,
    subtotalPaise: toPaise(inv.subtotal),
    grandTotalPaise: toPaise(inv.grandTotal),
    windowDays,
    refundPermission: shop.refundPermission,
    inWindow,
    exchangeFrom,
    items: items.map((i) => ({
      id: i.id,
      name: i.itemName,
      qty: i.qty,
      returnedQty: returnedBy.get(i.id) ?? 0,
      lineTotalPaise: toPaise(i.lineTotal),
    })),
    history: history.map((h) => ({
      id: h.id,
      createdAt: h.createdAt.toISOString(),
      refundPaise: toPaise(h.refundAmount),
      refundMode: h.refundMode,
      note: h.note,
      exchangeBill: h.exchangeInvoiceId ? { id: h.exchangeInvoiceId, invoiceNo: noById.get(h.exchangeInvoiceId) ?? "" } : null,
      lines: lines
        .filter((l) => l.returnId === h.id)
        .map((l) => ({ name: l.name, qty: l.qty, refundPaise: toPaise(l.refundAmount) })),
    })),
  };
}
