"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { callSql, dbErrorMessage } from "@/db";
import { requireOwnerOrThrow } from "@/lib/session";

/**
 * Sets every item that is below zero back to 0, as "Stock count" adjustments (one apply_stock_count
 * call). For a shop that sold before it entered its stock: the owner counts later and corrects then.
 */
export async function resetNegativeStock(): Promise<{ ok: true; changed: number } | { ok: false; error: string }> {
  const user = await requireOwnerOrThrow();
  try {
    const items = await callSql<{ id: string }>(sql`
      select pv.id from product_variants pv join products p on p.id = pv.product_id
       where pv.is_active and p.is_active and pv.stock_qty < 0 limit 2000`);
    if (items.length === 0) return { ok: true, changed: 0 };
    const payload = { note: "Below zero set to 0", items: items.map((i) => ({ variantId: i.id, counted: 0 })) };
    const [row] = await callSql<{ r: { changed: number } }>(sql`select apply_stock_count(${JSON.stringify(payload)}::jsonb, ${user.id}) as r`);
    revalidatePath("/dashboard");
    revalidatePath("/products");
    revalidatePath("/products/stock");
    return { ok: true, changed: row.r.changed };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}
