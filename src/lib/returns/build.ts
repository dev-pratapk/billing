import "server-only";
import { paiseToDbString } from "@/lib/billing/money";
import { refundFor } from "./calc";
import type { BillReturnState } from "./queries";

export type ReturnItemRow = { invoice_item_id: string; qty: number; refund_amount: string };

/**
 * The items coming back and what each one is worth (its paid share, ADR 0008), checked against
 * what is left to return. Used by recordReturn and saveExchange; create_return checks it again.
 */
export function buildReturnItems(
  state: BillReturnState,
  quantities: Record<string, number>,
): { ok: true; items: ReturnItemRow[]; creditPaise: number } | { ok: false; error: string } {
  if (state.status !== "paid") return { ok: false, error: "A cancelled bill cannot be returned." };
  if (!state.inWindow) return { ok: false, error: `The return window of ${state.windowDays} days for this bill has passed.` };
  const chosen = state.items.filter((it) => (quantities[it.id] ?? 0) > 0);
  if (chosen.length === 0) return { ok: false, error: "Pick at least one item to return." };
  const items: ReturnItemRow[] = [];
  let creditPaise = 0;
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
    creditPaise += refund;
    items.push({ invoice_item_id: it.id, qty, refund_amount: paiseToDbString(refund) });
  }
  return { ok: true, items, creditPaise };
}
