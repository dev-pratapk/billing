import "server-only";
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";

const { categories, products, productVariants } = schema;

export async function listCategories() {
  return getDb().select().from(categories).orderBy(asc(categories.name));
}

/** Escapes LIKE wildcards so a search for "50%" or "a_b" matches literally. */
function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export type ProductListRow = {
  id: string;
  name: string;
  categoryName: string | null;
  imageKey: string | null;
  totalStock: number;
  variants: {
    id: string;
    sku: string;
    size: string | null;
    color: string | null;
    sellingPrice: string;
    mrp: string | null;
    stockQty: number;
    lowStockThreshold: number | null;
    /** What a scanner reads: the maker's barcode, or the VGR code. */
    barcode: string;
  }[];
};

export type ProductListOptions = {
  q?: string;
  categoryId?: string;
  /** Only these products (e.g. a deep link to print one product's labels). */
  ids?: string[];
  /** "name" (A–Z, default) or "newest" first. */
  order?: "name" | "newest";
  /** Only products with a size/colour at or below its alert level ("low", includes out) or at 0 or less ("out"). */
  stock?: "low" | "out";
  /** The shop's default low-stock alert (used when an item has none of its own). */
  lowDefault?: number;
  limit?: number;
  offset?: number;
};

/** WHERE conditions shared by listProducts and countProducts. Only active products. */
function productFilters(opts: ProductListOptions) {
  const q = opts.q?.trim() ?? "";
  const filters = [eq(products.isActive, true)];
  if (opts.categoryId) filters.push(eq(products.categoryId, opts.categoryId));
  if (opts.stock) {
    const level = opts.stock === "out" ? sql`0` : sql`coalesce(v.low_stock_threshold, ${opts.lowDefault ?? 3})`;
    filters.push(sql`exists (select 1 from ${productVariants} v where v.product_id = ${products.id} and v.is_active and v.stock_qty <= ${level})`);
  }
  if (opts.ids) filters.push(inArray(products.id, opts.ids.length ? opts.ids : ["00000000-0000-0000-0000-000000000000"]));
  if (q) {
    const p = likePattern(q);
    // Matches the product name, or any variant's SKU/barcode, size or colour.
    filters.push(
      or(
        ilike(products.name, p),
        sql`exists (
          select 1 from ${productVariants} v
          where v.product_id = ${products.id}
            and (v.sku ilike ${p} or v.barcode ilike ${p} or v.size ilike ${p} or v.color ilike ${p})
        )`,
      )!,
    );
  }
  return and(...filters);
}

/** How many products match (for "Showing 1–24 of 312" and the page links). */
export async function countProducts(opts: ProductListOptions): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(products)
    .where(productFilters(opts));
  return Number(row?.n ?? 0);
}

export async function listProducts(opts: ProductListOptions): Promise<ProductListRow[]> {
  const db = getDb();
  let query = db
    .select({ id: products.id, name: products.name, categoryName: categories.name, imageKey: products.imageKey })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(productFilters(opts))
    .orderBy(...(opts.order === "newest" ? [desc(products.createdAt), asc(products.name)] : [asc(products.name)]))
    .$dynamic();
  if (opts.limit !== undefined) query = query.limit(opts.limit);
  if (opts.offset) query = query.offset(opts.offset);
  const found = await query;

  if (found.length === 0) return [];

  const variantRows = await db
    .select()
    .from(productVariants)
    .where(
      and(
        inArray(
          productVariants.productId,
          found.map((f) => f.id),
        ),
        eq(productVariants.isActive, true),
      ),
    )
    .orderBy(asc(productVariants.size), asc(productVariants.color));

  return found.map((p) => {
    const variants = variantRows
      .filter((v) => v.productId === p.id)
      .map((v) => ({
        id: v.id,
        sku: v.sku,
        size: v.size,
        color: v.color,
        sellingPrice: v.sellingPrice,
        mrp: v.mrp,
        stockQty: v.stockQty,
        lowStockThreshold: v.lowStockThreshold,
        barcode: v.barcode,
      }));
    return {
      id: p.id,
      name: p.name,
      categoryName: p.categoryName,
      imageKey: p.imageKey,
      totalStock: variants.reduce((sum, v) => sum + v.stockQty, 0),
      variants,
    };
  });
}

/** Everything the edit form needs, including inactive variants (so they can be switched back on). */
export async function getProductForEdit(id: string) {
  const db = getDb();
  const [p] = await db
    .select()
    .from(products)
    .where(eq(products.id, id))
    .limit(1);
  if (!p) return null;
  const vs = await db
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, id))
    .orderBy(asc(productVariants.sku));
  return {
    id: p.id,
    name: p.name,
    categoryId: p.categoryId,
    description: p.description,
    isActive: p.isActive,
    imageKey: p.imageKey,
    variants: vs.map((v) => ({
      id: v.id,
      sku: v.sku,
      size: v.size,
      color: v.color,
      mrp: v.mrp,
      sellingPrice: v.sellingPrice,
      costPrice: v.costPrice,
      stockQty: v.stockQty,
      lowStockThreshold: v.lowStockThreshold,
      isActive: v.isActive,
      barcode: v.barcode,
    })),
  };
}

export type StockVariant = {
  variantId: string;
  sku: string;
  productName: string;
  size: string | null;
  color: string | null;
  stockQty: number;
  /** What a scanner reads: the maker's barcode, or the VGR code. */
  barcode: string;
};

/** Finds selling variants by SKU/barcode, name, size or colour. Used by the Stock screen. */
export async function findVariantsForStock(q: string): Promise<StockVariant[]> {
  const term = q.trim();
  if (!term) return [];
  const rows = await listProducts({ q: term, limit: 30 });
  return rows
    .flatMap((p) =>
      p.variants.map((v) => ({
        variantId: v.id,
        sku: v.sku,
        productName: p.name,
        size: v.size,
        color: v.color,
        stockQty: v.stockQty,
        barcode: v.barcode,
      })),
    )
    .slice(0, 30);
}

/** The product a size/colour belongs to (for "print labels for this item"). */
export async function productIdForVariant(variantId: string): Promise<string | null> {
  const [r] = await getDb()
    .select({ id: productVariants.productId })
    .from(productVariants)
    .where(eq(productVariants.id, variantId))
    .limit(1);
  return r?.id ?? null;
}
