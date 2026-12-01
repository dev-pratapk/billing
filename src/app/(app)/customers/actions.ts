"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbErrorMessage, getDb, schema } from "@/db";
import { requireUserOrThrow } from "@/lib/session";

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
