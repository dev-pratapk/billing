"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { callSql, dbErrorMessage } from "@/db";
import { findVariantsForStock } from "@/lib/products/queries";
import { requireUserOrThrow } from "@/lib/session";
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
