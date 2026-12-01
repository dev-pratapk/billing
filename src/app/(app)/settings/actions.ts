"use server";

import { count, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, dbErrorMessage, schema } from "@/db";
import { requireUserOrThrow } from "@/lib/session";
import { categoryName } from "@/lib/products/schema";
import type { ActionResult } from "../products/actions";

const db = () => getDb();

function refresh() {
  revalidatePath("/settings");
  revalidatePath("/products");
}

export async function addCategory(name: string): Promise<ActionResult> {
  await requireUserOrThrow();
  const parsed = categoryName.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  try {
    await db().insert(schema.categories).values({ name: parsed.data });
    refresh();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}

export async function renameCategory(id: string, name: string): Promise<ActionResult> {
  await requireUserOrThrow();
  const parsed = categoryName.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  try {
    await db().update(schema.categories).set({ name: parsed.data }).where(eq(schema.categories.id, id));
    refresh();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}

/** A category with products can't be deleted: staff move the products first. */
export async function deleteCategory(id: string): Promise<ActionResult> {
  await requireUserOrThrow();
  const [{ n }] = await db()
    .select({ n: count() })
    .from(schema.products)
    .where(eq(schema.products.categoryId, id));
  if (n > 0) {
    return {
      ok: false,
      error: `${n} product${n === 1 ? " uses" : "s use"} this category. Change those products to another category first.`,
    };
  }
  try {
    await db().delete(schema.categories).where(eq(schema.categories.id, id));
    refresh();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}
