import "server-only";
import { and, asc, eq, ilike, inArray, or, sql } from "drizzle-orm";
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
  totalStock: number;
  variants: {
    id: string;
    sku: string;
    size: string | null;
    color: string | null;
    sellingPrice: string;
    stockQty: number;
    lowStockThreshold: number | null;
  }[];
};

export async function listProducts(opts: { q?: string; categoryId?: string }): Promise<ProductListRow[]> {
  const db = getDb();
  const q = opts.q?.trim() ?? "";
  const filters = [eq(products.isActive, true)];

  if (opts.categoryId) filters.push(eq(products.categoryId, opts.categoryId));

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

  const found = await db
    .select({ id: products.id, name: products.name, categoryName: categories.name })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(and(...filters))
    .orderBy(asc(products.name));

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
        stockQty: v.stockQty,
        lowStockThreshold: v.lowStockThreshold,
      }));
    return {
      id: p.id,
      name: p.name,
      categoryName: p.categoryName,
      totalStock: variants.reduce((sum, v) => sum + v.stockQty, 0),
      variants,
    };
  });
}
