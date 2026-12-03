"use server";

import { count, eq } from "drizzle-orm";
import { shopSettingsInput } from "@/lib/shop/settings";
import { DEFAULT_WHATSAPP_TEMPLATE } from "@/lib/bill-pdf/whatsapp";
import { returnSettingsInput, returnWindowToDays } from "@/lib/returns/settings";
import { revalidatePath } from "next/cache";
import { getDb, dbErrorMessage, schema } from "@/db";
import { getCurrentUser, UnauthorizedError } from "@/lib/session";
import { categoryName } from "@/lib/products/schema";
import type { ActionResult } from "../products/actions";

const db = () => getDb();

/** Settings change the whole shop: owner only (ADR 0013). */
async function ownerOnly(): Promise<ActionResult | null> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  return user.role === "owner" ? null : { ok: false, error: "Only the owner can change settings." };
}

function refresh() {
  revalidatePath("/settings");
  revalidatePath("/products");
}

export async function addCategory(name: string): Promise<ActionResult> {
  const denied = await ownerOnly();
  if (denied) return denied;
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
  const denied = await ownerOnly();
  if (denied) return denied;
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
  const denied = await ownerOnly();
  if (denied) return denied;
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

/**
 * Saves the shop details. The bill prefix only changes the prefix of future bills; the number
 * counter (settings.last_invoice_seq) is never touched here.
 */
export async function saveShopSettings(input: {
  shopName: string;
  address: string;
  phone1: string;
  phone2: string;
  billPrefix: string;
  billFooter: string;
  billTagline: string;
  whatsappTemplate: string;
  lowStockDefault: string;
}): Promise<ActionResult> {
  const denied = await ownerOnly();
  if (denied) return denied;
  const parsed = shopSettingsInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  }
  const s = parsed.data;
  try {
    await db()
      .update(schema.settings)
      .set({
        shopName: s.shopName,
        address: s.address,
        phone1: s.phone1,
        phone2: s.phone2,
        billPrefix: s.billPrefix,
        billFooter: s.billFooter,
        billTagline: s.billTagline,
        // The standard message is kept as empty, so a better standard message reaches the shop later
        whatsappTemplate: s.whatsappTemplate === DEFAULT_WHATSAPP_TEMPLATE ? null : s.whatsappTemplate,
        lowStockDefault: s.lowStockDefault,
      })
      .where(eq(schema.settings.id, 1));
    revalidatePath("/settings");
    revalidatePath("/products");
    revalidatePath("/products/labels");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}

/** Return window and who may record a refund. Both are owner-changeable settings. */
export async function saveReturnSettings(input: {
  returnWindow: string;
  refundPermission: string;
}): Promise<ActionResult> {
  const denied = await ownerOnly();
  if (denied) return denied;
  const parsed = returnSettingsInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  }
  try {
    await db()
      .update(schema.settings)
      .set({
        returnWindowDays: returnWindowToDays(parsed.data.returnWindow),
        refundPermission: parsed.data.refundPermission,
      })
      .where(eq(schema.settings.id, 1));
    revalidatePath("/settings");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}
