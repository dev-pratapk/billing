"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { callSql, dbErrorMessage, getDb, schema } from "@/db";
import { buildImport, IMPORT_MAX_ROWS, type ImportProduct } from "@/lib/products/import";
import { getCurrentUser, UnauthorizedError } from "@/lib/session";

const cell = z.string().max(500);
const rowsInput = z
  .array(
    z.object({
      line: z.number().int().min(1),
      name: cell, category: cell, description: cell, colour: cell, size: cell, price: cell,
      mrp: cell, cost: cell, stock: cell, low: cell, barcode: cell,
    }),
  )
  .min(1, "The file has no products")
  .max(IMPORT_MAX_ROWS, `Up to ${IMPORT_MAX_ROWS} rows at a time`);

export type ImportPreview = {
  name: string;
  category: string | null;
  sizes: number;
  stock: number;
  lines: number[];
  problems: string[];
};

async function owner() {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  return user.role === "owner" ? user : null;
}

/** Products in the file, checked against the database too (names that exist, barcodes in use). */
async function check(rows: z.infer<typeof rowsInput>): Promise<ImportProduct[]> {
  const names = [...new Set(rows.map((r) => r.name.trim().toLowerCase()).filter(Boolean))];
  const codes = [...new Set(rows.map((r) => r.barcode.trim().toUpperCase()).filter(Boolean))];
  const [existing, used] = await Promise.all([
    names.length
      ? getDb()
          .select({ n: sql<string>`lower(${schema.products.name})` })
          .from(schema.products)
          .where(and(eq(schema.products.isActive, true), inArray(sql`lower(${schema.products.name})`, names)))
      : Promise.resolve([]),
    codes.length
      ? getDb()
          .select({ barcode: schema.productVariants.barcode, sku: schema.productVariants.sku })
          .from(schema.productVariants)
          .where(inArray(sql`upper(${schema.productVariants.barcode})`, codes))
      : Promise.resolve([]),
  ]);
  const skuClash = codes.length
    ? await getDb()
        .select({ sku: schema.productVariants.sku })
        .from(schema.productVariants)
        .where(inArray(sql`upper(${schema.productVariants.sku})`, codes))
    : [];
  const usedSet = new Set([...used.map((u) => u.barcode.toUpperCase()), ...skuClash.map((u) => u.sku.toUpperCase())]);
  return buildImport(rows, new Set(existing.map((e) => e.n)), usedSet);
}

const toPreview = (p: ImportProduct): ImportPreview => ({
  name: p.name,
  category: p.category,
  sizes: p.variants.length,
  stock: p.variants.reduce((s, v) => s + v.openingStock, 0),
  lines: p.lines,
  problems: p.problems,
});

export async function checkImport(input: unknown): Promise<{ ok: true; products: ImportPreview[] } | { ok: false; error: string }> {
  if (!(await owner())) return { ok: false, error: "Only the owner can import products." };
  const parsed = rowsInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "The file could not be read." };
  return { ok: true, products: (await check(parsed.data)).map(toPreview) };
}

/** Saves every product without problems in one database call; the rest are reported back. */
export async function runImport(
  input: unknown,
): Promise<{ ok: true; products: number; variants: number; skipped: string[] } | { ok: false; error: string }> {
  const user = await owner();
  if (!user) return { ok: false, error: "Only the owner can import products." };
  const parsed = rowsInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "The file could not be read." };
  const all = await check(parsed.data);
  const good = all.filter((p) => p.problems.length === 0);
  if (good.length === 0) return { ok: false, error: "No product is ready to import. Fix the rows shown and upload again." };
  const payload = {
    products: good.map((p) => ({
      name: p.name,
      category: p.category,
      description: p.description,
      variants: p.variants.map((v) => ({
        size: v.size,
        color: v.color,
        selling_price: v.sellingPrice,
        mrp: v.mrp,
        cost_price: v.costPrice,
        opening_stock: v.openingStock,
        low_stock_threshold: v.lowStockThreshold,
        barcode: v.barcode,
      })),
    })),
  };
  try {
    const [row] = await callSql<{ r: { products: number; variants: number } }>(
      sql`select import_products(${JSON.stringify(payload)}::jsonb, ${user.id}) as r`,
    );
    revalidatePath("/products");
    revalidatePath("/settings");
    return { ok: true, products: row.r.products, variants: row.r.variants, skipped: all.filter((p) => p.problems.length).map((p) => p.name) };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}
