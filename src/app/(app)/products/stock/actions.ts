"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { callSql, dbErrorMessage } from "@/db";
import { findVariantsForStock } from "@/lib/products/queries";
import { requireOwnerOrThrow, requireUserOrThrow } from "@/lib/session";
import type { ActionResult } from "../actions";

const changeInput = z.object({
  variantId: z.uuid({ message: "Pick a size or colour first." }),
  kind: z.enum(["in", "return", "damaged", "count"], { message: "Pick what happened." }),
  qty: z
    .string()
    .trim()
    .regex(/^\d{1,6}$/, "Quantity must be a whole number, 1 or more.")
    .transform(Number)
    .refine((n) => n >= 1, "Quantity must be 1 or more."),
  direction: z.enum(["add", "remove"]).default("add"),
  note: z
    .string()
    .trim()
    .min(2, "Write a short note: supplier, bill no. or reason.")
    .max(200, "Keep the note under 200 characters."),
});

/**
 * Stock In, customer return, damage or count correction. One audited call to adjust_stock.
 * The sign comes from the kind (and direction for counts), never from a typed minus sign.
 */
export async function changeStock(input: {
  variantId: string;
  kind: string;
  qty: string;
  direction: string;
  note: string;
}): Promise<ActionResult<{ stockQty: number }>> {
  const user = await requireUserOrThrow();
  const parsed = changeInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  }
  const { variantId, kind, qty, direction, note } = parsed.data;

  const map = {
    in: { type: "stock_in", sign: 1 },
    return: { type: "return", sign: 1 },
    damaged: { type: "damage", sign: -1 },
    count: { type: "adjustment", sign: direction === "remove" ? -1 : 1 },
  } as const;
  const { type, sign } = map[kind];

  try {
    const [row] = await callSql<{ result: { stock_qty: number } }>(
      sql`select adjust_stock(${variantId}::uuid, ${type}, ${sign * qty}, ${note}, ${user.id}) as result`,
    );
    revalidatePath("/products");
    revalidatePath("/products/stock");
    return { ok: true, stockQty: row.result.stock_qty };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}

/** Looks up variants for the Stock screen. A scanned code that matches a SKU exactly is returned first. */
export async function searchStockVariants(q: string) {
  await requireUserOrThrow();
  return findVariantsForStock(q);
}

const countInput = z.object({
  note: z.string().trim().max(100, "Keep the note under 100 characters.").optional().default(""),
  items: z
    .array(z.object({ variantId: z.uuid(), counted: z.number().int().min(0, "Counted can't be below 0.").max(999_999) }))
    .min(1, "Count at least one item.")
    .max(2000, "Up to 2000 items per count. Apply this part first."),
});

/** Sets each counted item's stock to the counted number (one apply_stock_count call). Owner only. */
export async function applyStockCount(input: unknown): Promise<ActionResult<{ changed: number; same: number }>> {
  const user = await requireOwnerOrThrow();
  const parsed = countInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the count." };
  try {
    const [row] = await callSql<{ r: { changed: number; same: number } }>(
      sql`select apply_stock_count(${JSON.stringify(parsed.data)}::jsonb, ${user.id}) as r`,
    );
    revalidatePath("/products");
    revalidatePath("/products/stock");
    return { ok: true, ...row.r };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}

/** Fresh system quantities for items already on a count (they may have sold since). */
export async function currentStock(variantIds: string[]): Promise<Record<string, number>> {
  await requireOwnerOrThrow();
  const ids = z.array(z.uuid()).max(2000).safeParse(variantIds);
  if (!ids.success || ids.data.length === 0) return {};
  const rows = await callSql<{ id: string; qty: number }>(
    sql`select id, stock_qty as qty from product_variants where id in (${sql.join(ids.data.map((v) => sql`${v}::uuid`), sql`, `)})`,
  );
  return Object.fromEntries(rows.map((r) => [r.id, r.qty]));
}
