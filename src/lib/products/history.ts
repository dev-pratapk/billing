import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";

export const MOVEMENT_LABELS: Record<string, string> = {
  stock_in: "Stock in",
  sale: "Sold",
  sale_cancel: "Bill cancelled",
  return: "Customer return",
  damage: "Damaged / lost",
  adjustment: "Count correction",
};

export type HistoryRow = {
  id: string;
  createdAt: Date;
  type: string;
  label: string;
  qtyChange: number;
  balance: number;
  note: string | null;
  invoiceNo: string | null;
  userName: string | null;
};

/**
 * Every movement for one variant, newest first, with the running balance worked out from the
 * first movement. `consistent` is false when the last balance differs from stock_qty, which
 * means stock was changed outside these functions (or before history existed).
 */
export async function getStockHistory(variantId: string) {
  const db = getDb();
  const [variant] = await db
    .select({ stockQty: schema.productVariants.stockQty })
    .from(schema.productVariants)
    .where(eq(schema.productVariants.id, variantId))
    .limit(1);
  if (!variant) return null;

  const rows = await db
    .select({
      id: schema.stockMovements.id,
      createdAt: schema.stockMovements.createdAt,
      type: schema.stockMovements.type,
      qtyChange: schema.stockMovements.qtyChange,
      note: schema.stockMovements.note,
      invoiceNo: schema.invoices.invoiceNo,
      userName: schema.user.name,
    })
    .from(schema.stockMovements)
    .leftJoin(schema.invoices, eq(schema.invoices.id, schema.stockMovements.refInvoiceId))
    .leftJoin(schema.user, eq(schema.user.id, schema.stockMovements.createdBy))
    .where(eq(schema.stockMovements.variantId, variantId))
    .orderBy(asc(schema.stockMovements.createdAt), asc(schema.stockMovements.id));

  let running = 0;
  const ascending = rows.map((r) => {
    running += r.qtyChange;
    return {
      id: r.id,
      createdAt: r.createdAt,
      type: r.type,
      label: MOVEMENT_LABELS[r.type] ?? r.type,
      qtyChange: r.qtyChange,
      balance: running,
      note: r.note,
      invoiceNo: r.invoiceNo,
      userName: r.userName,
    } satisfies HistoryRow;
  });

  return {
    stockQty: variant.stockQty,
    consistent: running === variant.stockQty,
    rows: ascending.reverse(),
  };
}

