"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { callSql, dbErrorMessage } from "@/db";
import { buildReturnItems } from "@/lib/returns/build";
import { getBillReturnState } from "@/lib/returns/queries";
import { requireUserOrThrow } from "@/lib/session";
import { canRefund } from "@/lib/roles";

const returnInput = z.object({
  invoiceId: z.uuid({ message: "Bill not found." }),
  refundMode: z.enum(["cash", "upi", "card"], { message: "Pick how the refund is paid" }),
  note: z.string().trim().max(200, "The note is too long").optional(),
  // qty per invoice item id; 0 means "not returning this one"
  quantities: z.record(z.uuid(), z.number().int().min(0).max(9999)),
});

export type ReturnResult = { ok: true; refundAmount: string } | { ok: false; error: string };

/**
 * Records a return. The SQL function create_return does the real work atomically (checks, rows,
 * stock). Here the refund per item is worked out from the bill's own totals, so the refund is
 * always the paid share of those items, never a number typed in by staff.
 */
export async function recordReturn(input: unknown): Promise<ReturnResult> {
  const user = await requireUserOrThrow();
  const parsed = returnInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const { invoiceId, refundMode, note, quantities } = parsed.data;

  const state = await getBillReturnState(invoiceId);
  if (!state) return { ok: false, error: "Bill not found." };
  if (!canRefund(user.role, state.refundPermission)) return { ok: false, error: "Only the owner can give refunds. Ask the owner." };
  const built = buildReturnItems(state, quantities);
  if (!built.ok) return built;
  const items = built.items;

  const payload = { invoice_id: invoiceId, refund_mode: refundMode, note: note || null, items };

  try {
    const [row] = await callSql<{ result: { refund_amount: string | number } }>(
      sql`select create_return(${JSON.stringify(payload)}::jsonb, ${user.id}) as result`,
    );
    revalidatePath(`/bills/${invoiceId}`);
    revalidatePath("/bills");
    revalidatePath("/products");
    revalidatePath("/dashboard");
    return { ok: true, refundAmount: String(row.result.refund_amount) };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}
