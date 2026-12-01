"use server";

import { sql } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { callSql, dbErrorMessage } from "@/db";
import { requireUserOrThrow } from "@/lib/session";
import { productInput, type ProductInput } from "@/lib/products/schema";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

type CreateProductOk = { productId: string; skus: string[] };

/**
 * Creates a product with all its size/colour variants in one database call.
 * `payloadJson` is the form state as JSON (strings, as typed); it is validated here, never trusted.
 */
export async function createProduct(payloadJson: string): Promise<ActionResult<CreateProductOk>> {
  const user = await requireUserOrThrow();

  let raw: unknown;
  try {
    raw = JSON.parse(payloadJson);
  } catch {
    return { ok: false, error: "The form did not send properly. Please try again." };
  }

  const parsed = productInput.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  }
  const p = parsed.data;

  const dbPayload = {
    name: p.name,
    category_id: p.categoryId,
    description: p.description,
    variants: p.variants.map((v) => ({
      size: v.size,
      color: v.color,
      mrp: v.mrp,
      selling_price: v.sellingPrice,
      cost_price: v.costPrice,
      opening_stock: v.openingStock,
      low_stock_threshold: v.lowStockThreshold,
      barcode: v.barcode,
    })),
  };

  try {
    const [row] = await callSql<{ result: { product_id: string; variants: { sku: string }[] } }>(
      sql`select create_product(${JSON.stringify(dbPayload)}::jsonb, ${user.id}) as result`,
    );
    revalidatePath("/products");
    return {
      ok: true,
      productId: row.result.product_id,
      skus: row.result.variants.map((v) => v.sku),
    };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}

/** Maps validated form data to the snake_case JSON the SQL functions read. */
function toDbPayload(p: ProductInput) {
  return {
    name: p.name,
    category_id: p.categoryId,
    description: p.description,
    is_active: p.isActive,
    variants: p.variants.map((v) => ({
      id: v.id,
      is_active: v.isActive,
      size: v.size,
      color: v.color,
      mrp: v.mrp,
      selling_price: v.sellingPrice,
      cost_price: v.costPrice,
      low_stock_threshold: v.lowStockThreshold,
      barcode: v.barcode,
    })),
  };
}

/**
 * Edits a product and its variants in one call. Stock is never changed here: it moves only through
 * Stock In / adjustments, so every change is in the stock history.
 */
export async function updateProduct(
  productId: string,
  payloadJson: string,
): Promise<ActionResult<{ productId: string }>> {
  const user = await requireUserOrThrow();
  if (!z.uuid().safeParse(productId).success) return { ok: false, error: "Product not found." };

  let raw: unknown;
  try {
    raw = JSON.parse(payloadJson);
  } catch {
    return { ok: false, error: "The form did not send properly. Please try again." };
  }
  const parsed = productInput.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  }

  try {
    await callSql(
      sql`select update_product(${productId}::uuid, ${JSON.stringify(toDbPayload(parsed.data))}::jsonb, ${user.id})`,
    );
    revalidatePath("/products");
    revalidatePath(`/products/${productId}`);
    return { ok: true, productId };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}
