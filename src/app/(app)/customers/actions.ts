"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbErrorMessage, getDb, schema } from "@/db";
import { requireUserOrThrow } from "@/lib/session";
import { normalisePhone } from "@/lib/phone";

const text = (max: number, label: string) =>
  z.string().trim().max(max, `${label} is too long`).transform((v) => v || null);

const customerInput = z.object({
  id: z.uuid({ message: "Customer not found." }),
  name: text(80, "Name"),
  address: text(200, "Address"),
  notes: text(500, "Notes"),
});

/** Name, address and notes. The phone number is the customer's identity and is not changed here. */
export async function updateCustomer(input: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireUserOrThrow();
  const parsed = customerInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const { id, ...values } = parsed.data;
  try {
    const rows = await getDb()
      .update(schema.customers)
      .set(values)
      .where(eq(schema.customers.id, id))
      .returning({ id: schema.customers.id });
    if (rows.length === 0) return { ok: false, error: "Customer not found." };
    revalidatePath(`/customers/${id}`);
    revalidatePath("/customers");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}

const newCustomerInput = z.object({
  phone: z.string().trim().min(1, "Type the phone number."),
  name: text(80, "Name"),
  address: text(200, "Address"),
  notes: text(500, "Notes"),
});

/**
 * Adds a customer without a bill (e.g. someone who wants offers on WhatsApp). The phone number
 * is the identity: a number already saved opens that customer instead.
 */
export async function createCustomer(
  input: unknown,
): Promise<{ ok: true; id: string } | { ok: false; error: string; existingId?: string }> {
  await requireUserOrThrow();
  const parsed = newCustomerInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const phone = normalisePhone(parsed.data.phone);
  if (!phone) return { ok: false, error: "Phone: type 10 digits, e.g. 9787698830" };
  try {
    const [existing] = await getDb()
      .select({ id: schema.customers.id, name: schema.customers.name })
      .from(schema.customers)
      .where(eq(schema.customers.phone, phone))
      .limit(1);
    if (existing) {
      return { ok: false, error: `${phone} is already saved${existing.name ? ` as ${existing.name}` : ""}.`, existingId: existing.id };
    }
    const [row] = await getDb()
      .insert(schema.customers)
      .values({ phone, name: parsed.data.name, address: parsed.data.address, notes: parsed.data.notes })
      .onConflictDoNothing()
      .returning({ id: schema.customers.id });
    if (!row) return { ok: false, error: `${phone} was just saved by someone else. Search for it.` };
    revalidatePath("/customers");
    return { ok: true, id: row.id };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}
