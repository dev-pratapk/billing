"use server";

import { eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { callSql, dbErrorMessage, getDb, schema } from "@/db";
import { buildInvoicePayload, saveBillInput } from "@/lib/billing/build-invoice";
import { paiseToDbString } from "@/lib/billing/money";
import { buildReturnItems } from "@/lib/returns/build";
import { getBillReturnState } from "@/lib/returns/queries";
import { requireUserOrThrow } from "@/lib/session";
import { canRefund } from "@/lib/roles";
import { queueAfterSave, type Queued } from "@/lib/agents/server";

const exchangeInput = z.object({
  invoiceId: z.uuid({ message: "Bill not found." }),
  quantities: z.record(z.uuid(), z.number().int().min(0).max(9999)),
  note: z.string().trim().max(200, "The note is too long").optional(),
  bill: saveBillInput,
});

export type ExchangeResult =
  | {
      ok: true;
      invoiceId: string;
      invoiceNo: string;
      grandTotal: string;
      shareToken: string;
      negativeStock: { sku: string; productName: string; stockQty: number }[];
      queued: Queued | null;
      credit: string;
      /** New bill minus credit: above 0 the customer paid this, below 0 the shop gave it back. */
      difference: string;
    }
  | { ok: false; error: string };

/**
 * Exchange (ADR 0012): items come back from one bill and new items are sold on a new bill, in one
 * step. The returned items' paid share is a credit against the new bill; only the difference moves,
 * in the payment mode picked. The new bill is always for the original bill's customer.
 */
export async function saveExchange(input: unknown): Promise<ExchangeResult> {
  const user = await requireUserOrThrow();
  const parsed = exchangeInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the exchange." };
  const { invoiceId, quantities, note, bill } = parsed.data;
  if (bill.paymentMode === "mixed") return { ok: false, error: "An exchange is paid in one mode. Pick cash, UPI or card." };

  const state = await getBillReturnState(invoiceId);
  if (!state) return { ok: false, error: "Bill not found." };
  if (!canRefund(user.role, state.refundPermission)) return { ok: false, error: "Only the owner can do exchanges. Ask the owner." };
  const ret = buildReturnItems(state, quantities);
  if (!ret.ok) return ret;

  // The new bill belongs to the same customer as the original (walk-in stays walk-in)
  const [orig] = await getDb()
    .select({ phone: schema.customers.phone, name: schema.customers.name })
    .from(schema.invoices)
    .leftJoin(schema.customers, eq(schema.customers.id, schema.invoices.customerId))
    .where(eq(schema.invoices.id, invoiceId))
    .limit(1);
  const built = buildInvoicePayload({ ...bill, customerPhone: orig?.phone ?? "", customerName: orig?.name ?? "" });
  if (!built.ok) return built;

  const returnPayload = { invoice_id: invoiceId, note: note || null, items: ret.items };
  try {
    const [row] = await callSql<{ result: { credit: string | number; bill: { id: string; invoice_no: string; share_token: string } } }>(
      sql`select create_exchange(${JSON.stringify(returnPayload)}::jsonb, ${JSON.stringify(built.payload)}::jsonb, ${user.id}) as result`,
    );
    const variantIds = built.payload.items.map((i) => i.variant_id).filter((v): v is string => Boolean(v));
    const negativeStock = variantIds.length
      ? await getDb()
          .select({ sku: schema.productVariants.sku, productName: schema.products.name, stockQty: schema.productVariants.stockQty })
          .from(schema.productVariants)
          .innerJoin(schema.products, eq(schema.products.id, schema.productVariants.productId))
          .where(inArray(schema.productVariants.id, variantIds))
          .then((rows) => rows.filter((r) => r.stockQty < 0))
      : [];
    const queued = await queueAfterSave(row.result.bill.id, bill.send, user.id);
    revalidatePath(`/bills/${invoiceId}`);
    revalidatePath("/bills");
    revalidatePath("/products");
    revalidatePath("/dashboard");
    return {
      ok: true,
      invoiceId: row.result.bill.id,
      invoiceNo: row.result.bill.invoice_no,
      grandTotal: paiseToDbString(built.calc.grandTotal),
      shareToken: row.result.bill.share_token,
      negativeStock,
      queued,
      credit: paiseToDbString(ret.creditPaise),
      difference: paiseToDbString(built.calc.grandTotal - ret.creditPaise),
    };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err) };
  }
}
