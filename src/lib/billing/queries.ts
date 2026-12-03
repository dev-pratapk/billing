import "server-only";
import { and, asc, count, eq, ilike, or, sql, sum, max } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { normalisePhone } from "@/lib/phone";

const { products, productVariants, invoices, customers } = schema;

export type SellableVariant = {
  variantId: string;
  sku: string;
  productName: string;
  size: string | null;
  color: string | null;
  sellingPrice: string;
  mrp: string | null;
  stockQty: number;
  /** For the photo in search results (null offline or when there is none). */
  productId?: string;
  imageKey?: string | null;
};

const sellableColumns = {
  variantId: productVariants.id,
  sku: productVariants.sku,
  productName: products.name,
  size: productVariants.size,
  color: productVariants.color,
  sellingPrice: productVariants.sellingPrice,
  mrp: productVariants.mrp,
  stockQty: productVariants.stockQty,
  productId: products.id,
  imageKey: products.imageKey,
};

/** Exact SKU/barcode match (what a scanner sends). Returns null when nothing matches. */
export async function findSellableByCode(code: string): Promise<SellableVariant | null> {
  const c = code.trim();
  if (!c) return null;
  const [row] = await getDb()
    .select(sellableColumns)
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(
      and(
        eq(sql`upper(${productVariants.barcode})`, c.toUpperCase()),
        eq(productVariants.isActive, true),
        eq(products.isActive, true),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Name, SKU, size or colour search for the cart. Active items only. */
export async function searchSellable(q: string): Promise<SellableVariant[]> {
  const term = q.trim();
  if (!term) return [];
  const p = `%${term.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  return getDb()
    .select(sellableColumns)
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(
      and(
        eq(productVariants.isActive, true),
        eq(products.isActive, true),
        or(
          ilike(products.name, p),
          ilike(productVariants.sku, p),
          ilike(productVariants.size, p),
          ilike(productVariants.color, p),
        ),
      ),
    )
    .orderBy(asc(products.name), asc(productVariants.color), asc(productVariants.size))
    .limit(25);
}

export type CustomerLookup =
  | { found: false; phone: string }
  | { found: true; phone: string; name: string | null; billCount: number; totalSpent: string; lastVisit: string | null };

export async function lookupCustomerByPhone(raw: string): Promise<CustomerLookup | null> {
  const phone = normalisePhone(raw);
  if (!phone) return null;
  const db = getDb();
  const [c] = await db.select().from(customers).where(eq(customers.phone, phone)).limit(1);
  if (!c) return { found: false, phone };
  const [agg] = await db
    .select({
      billCount: count(invoices.id),
      totalSpent: sum(invoices.grandTotal),
      lastVisit: max(invoices.invoiceDate),
    })
    .from(invoices)
    .where(and(eq(invoices.customerId, c.id), eq(invoices.status, "paid")));
  return {
    found: true,
    phone,
    name: c.name,
    billCount: Number(agg?.billCount ?? 0),
    totalSpent: String(agg?.totalSpent ?? "0.00"),
    lastVisit: agg?.lastVisit ? agg.lastVisit.toISOString() : null,
  };
}


/**
 * Items to show as one-tap tiles on an empty New Bill: the most sold in the last 30 days; while the
 * shop is new (nothing sold yet) the newest items instead.
 */
export async function quickItems(limit = 12): Promise<SellableVariant[]> {
  const sold = await getDb()
    .select({ ...sellableColumns, qty: sum(schema.invoiceItems.qty) })
    .from(schema.invoiceItems)
    .innerJoin(invoices, eq(invoices.id, schema.invoiceItems.invoiceId))
    .innerJoin(productVariants, eq(productVariants.id, schema.invoiceItems.variantId))
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(and(eq(invoices.status, "paid"), eq(productVariants.isActive, true), eq(products.isActive, true), sql`${invoices.invoiceDate} >= now() - interval '30 days'`))
    .groupBy(productVariants.id, products.id)
    .orderBy(sql`sum(${schema.invoiceItems.qty}) desc`)
    .limit(limit);
  if (sold.length >= 4) {
    return sold.map((row) => {
      const v: Partial<typeof row> = { ...row };
      delete v.qty;
      return v as SellableVariant;
    });
  }
  return getDb()
    .select(sellableColumns)
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(and(eq(productVariants.isActive, true), eq(products.isActive, true)))
    .orderBy(sql`${products.createdAt} desc`)
    .limit(limit);
}
