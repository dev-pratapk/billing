"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { callSql, dbErrorMessage } from "@/db";
import { paiseToDbString } from "@/lib/billing/money";
import { refundFor } from "@/lib/returns/calc";
import { getBillReturnState } from "@/lib/returns/queries";
import { requireUserOrThrow } from "@/lib/session";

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
  if (state.status !== "paid") return { ok: false, error: "A cancelled bill cannot be returned." };
  if (!state.inWindow) {
    return { ok: false, error: `The return window of ${state.windowDays} days for this bill has passed.` };
  }
  // Refund permission: there are no staff accounts yet, so every login is the owner. Staff roles
  // (Phase 6) will be checked here when refundPermission is "owner".

  const chosen = state.items.filter((it) => (quantities[it.id] ?? 0) > 0);
  if (chosen.length === 0) return { ok: false, error: "Pick at least one item to return." };

  const items: { invoice_item_id: string; qty: number; refund_amount: string }[] = [];
  for (const it of chosen) {
    const qty = quantities[it.id];
    const left = it.qty - it.returnedQty;
    if (qty > left) return { ok: false, error: `${it.name} can only return ${left} more.` };
    const refund = refundFor({
      lineTotal: it.lineTotalPaise,
      qty: it.qty,
      returnQty: qty,
      grandTotal: state.grandTotalPaise,
      subtotal: state.subtotalPaise,
    });
    items.push({ invoice_item_id: it.id, qty, refund_amount: paiseToDbString(refund) });
  }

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
