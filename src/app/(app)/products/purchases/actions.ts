"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { callSql, dbErrorMessage } from "@/db";
import { findVariantsForStock, type StockVariant } from "@/lib/products/queries";
import { requireOwnerOrThrow } from "@/lib/session";
import { costPrices } from "@/lib/stock/queries";
import type { ActionResult } from "../actions";

export type PurchaseVariant = StockVariant & { costPrice: string | null };

/** Item search for a purchase line, with the current cost price to pre-fill. Owner only. */
export async function searchPurchaseVariants(q: string): Promise<PurchaseVariant[]> {
  await requireOwnerOrThrow();
  const found = await findVariantsForStock(q);
  const costs = await costPrices(found.map((f) => f.variantId));
  return found.map((f) => ({ ...f, costPrice: costs[f.variantId] ?? null }));
}

const money = z
  .string()
  .trim()
  .transform((v) => v.replace(/[₹,\s]/g, ""))
  .refine((v) => /^\d{1,7}(\.\d{1,2})?$/.test(v), "Cost must be a number like 450 or 450.50.");

const purchaseInput = z.object({
  supplier: z.string().trim().min(1, "Write the supplier name.").max(120, "Supplier name is too long."),
  billNo: z.string().trim().max(60, "Bill no. is too long.").optional().default(""),
  billDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the bill date."),
  note: z.string().trim().max(300, "Keep the note under 300 characters.").optional().default(""),
  items: z
    .array(
      z.object({
        variantId: z.uuid(),
        qty: z
          .string()
          .trim()
          .regex(/^\d{1,5}$/, "Quantity must be a whole number on every line.")
          .transform(Number)
          .refine((n) => n >= 1, "Quantity must be 1 or more on every line."),
        cost: money,
      }),
    )
    .min(1, "Add at least one item.")
    .max(300, "Up to 300 lines per purchase."),
});

/** Saves a supplier bill: all stock in, cost prices updated, in one create_purchase call. */
export async function createPurchase(input: unknown): Promise<ActionResult<{ id: string; pieces: number }>> {
  const user = await requireOwnerOrThrow();
  const parsed = purchaseInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const d = parsed.data;
  try {
    const [row] = await callSql<{ r: { id: string; pieces: number } }>(sql`
      select create_purchase(${JSON.stringify({
        supplier: d.supplier,
        billNo: d.billNo,
        billDate: d.billDate,
        note: d.note,
        items: d.items.map((i) => ({ variantId: i.variantId, qty: i.qty, cost: i.cost })),
      })}::jsonb, ${user.id}) as r`);
    revalidatePath("/products");
    revalidatePath("/products/stock");
    revalidatePath("/products/purchases");
    return { ok: true, id: row.r.id, pieces: row.r.pieces };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}
