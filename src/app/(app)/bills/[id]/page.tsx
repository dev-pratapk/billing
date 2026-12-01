import { jobsForBill } from "@/lib/agents/server";
import { waNumber } from "@/lib/bill-pdf/whatsapp";
import { BillSending } from "../_components/bill-sending";
import { paymentText } from "@/lib/billing/payments";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/page-header";
import { getBillDocument } from "@/lib/billing/document";
import { formatPaise } from "@/lib/billing/money";
import { getBillReturnState } from "@/lib/returns/queries";
import { canCancelBill, canRefund } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { formatPaise as rupees } from "@/lib/billing/money";
import { BillActions } from "../_components/bill-actions-lazy";
import { ReviewNote } from "../_components/review-note";
import { getBillReview } from "@/lib/billing/history";
import { ReturnForm } from "../_components/return-form";

export const metadata: Metadata = { title: "Bill" };

const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const paise = (v: string) => formatPaise(Math.round(Number(v) * 100));

export default async function BillDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [me, doc] = await Promise.all([requireUser(), getBillDocument(id)]);
  if (!doc) notFound();
  const [returns, review, jobs] = await Promise.all([getBillReturnState(id), getBillReview(id), jobsForBill(id)]);
  const refundedPaise = returns?.history.reduce((sum, r) => sum + r.refundPaise, 0) ?? 0;
  const grandPaise = Math.round(Number(doc.grandTotal) * 100);

  return (
    <>
      <Link href="/bills" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Bills
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <PageHeader title={doc.invoiceNo} description={when.format(new Date(doc.invoiceDate))} />
        {doc.status === "cancelled" && <Badge variant="destructive">CANCELLED</Badge>}
        {doc.status === "paid" && refundedPaise > 0 && <Badge variant="secondary">RETURNED</Badge>}
      </div>

      {review && (
        <ReviewNote invoiceId={id} note={review.note} needsReview={review.needsReview} offline={review.offline} canMark={me.role === "owner"} />
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 text-lg font-semibold">Items</h2>
          <ul className="divide-y">
            {doc.items.map((it, i) => (
              <li key={i} className="flex items-start justify-between gap-3 py-3 text-base">
                <div className="min-w-0">
                  <p className="truncate">{it.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {it.qty} × {paise(it.rate)}
                    {Number(it.discountAmount) > 0 && ` · discount ${paise(it.discountAmount)}`}
                  </p>
                </div>
                <p className="shrink-0 tabular-nums">{paise(it.lineTotal)}</p>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-1 border-t pt-4 text-base">
            <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="tabular-nums">{paise(doc.subtotal)}</dd></div>
            {Number(doc.billDiscountAmount) > 0 && (
              <div className="flex justify-between"><dt className="text-muted-foreground">Bill discount</dt><dd className="tabular-nums">− {paise(doc.billDiscountAmount)}</dd></div>
            )}
            {Number(doc.roundOff) !== 0 && (
              <div className="flex justify-between"><dt className="text-muted-foreground">Round off</dt><dd className="tabular-nums">{paise(doc.roundOff)}</dd></div>
            )}
            <div className="flex justify-between text-lg font-semibold"><dt>Grand total</dt><dd className="tabular-nums">{paise(doc.grandTotal)}</dd></div>
            {Number(doc.saved) > 0 && (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400"><dt>You saved</dt><dd className="tabular-nums">{paise(doc.saved)}</dd></div>
            )}
            <div className="flex justify-between"><dt className="text-muted-foreground">Payment</dt><dd>{paymentText(doc.paymentMode, doc.payments)}</dd></div>
            {returns?.exchangeFrom && (
              <>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">
                    Exchange credit from{" "}
                    <Link href={`/bills/${returns.exchangeFrom.invoiceId}`} className="underline">{returns.exchangeFrom.invoiceNo}</Link>
                  </dt>
                  <dd className="tabular-nums">− {rupees(returns.exchangeFrom.creditPaise)}</dd>
                </div>
                <div className="flex justify-between font-semibold">
                  <dt>{grandPaise - returns.exchangeFrom.creditPaise >= 0 ? "Customer paid" : "Given back"}</dt>
                  <dd className="tabular-nums">{rupees(Math.abs(grandPaise - returns.exchangeFrom.creditPaise))}</dd>
                </div>
              </>
            )}
            {refundedPaise > 0 && (
              <>
                <div className="flex justify-between text-destructive"><dt>Refunded</dt><dd className="tabular-nums">− {rupees(refundedPaise)}</dd></div>
                <div className="flex justify-between font-semibold"><dt>Net paid</dt><dd className="tabular-nums">{rupees(grandPaise - refundedPaise)}</dd></div>
              </>
            )}
          </dl>
        </section>

        <aside className="space-y-6">
          <section className="space-y-2 rounded-xl border bg-card p-4">
            <h2 className="text-lg font-semibold">Customer</h2>
            {doc.customer ? (
              <>
                <p className="text-base">{doc.customer.name ?? "No name"}</p>
                {doc.customer.phone && <p className="text-base tabular-nums">{doc.customer.phone}</p>}
              </>
            ) : (
              <p className="text-muted-foreground">Walk-in</p>
            )}
          </section>
          <BillActions
            invoiceId={doc.invoiceId}
            invoiceNo={doc.invoiceNo}
            status={doc.status}
            customerPhone={doc.customer?.phone ?? null}
            hasPdf={Boolean(doc.pdfKey)}
            shareToken={doc.shareToken}
            hasReturns={(returns?.history.length ?? 0) > 0}
            canCancel={canCancelBill(me.role)}
          />
          {doc.status === "paid" && (
            <BillSending
              invoiceId={doc.invoiceId}
              canWhatsApp={Boolean(waNumber(doc.customer?.phone))}
              jobs={jobs.map((j) => ({ id: j.id, kind: j.kind, printSize: j.printSize, status: j.status, lastError: j.lastError, at: (j.doneAt ?? j.createdAt).toISOString() }))}
            />
          )}
        </aside>
      </div>

      {returns && (
        <section className="mt-6 space-y-4 rounded-xl border bg-card p-4">
          <h2 className="text-lg font-semibold">Returns</h2>
          {returns.history.length === 0 ? (
            <p className="text-base text-muted-foreground">No items returned on this bill.</p>
          ) : (
            <ul className="space-y-3">
              {returns.history.map((r) => (
                <li key={r.id} className="rounded-lg border p-3 text-base">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="text-muted-foreground">{when.format(new Date(r.createdAt))}</span>
                    {r.exchangeBill ? (
                      <span className="tabular-nums">
                        Exchanged · credit {rupees(r.refundPaise)} used on{" "}
                        <Link href={`/bills/${r.exchangeBill.id}`} className="underline">{r.exchangeBill.invoiceNo}</Link>
                      </span>
                    ) : (
                      <span className="tabular-nums">Refund {rupees(r.refundPaise)} · {r.refundMode.toUpperCase()}</span>
                    )}
                  </div>
                  <ul className="mt-1 text-sm text-muted-foreground">
                    {r.lines.map((l, i) => (
                      <li key={i}>{l.qty} × {l.name} ({rupees(l.refundPaise)})</li>
                    ))}
                  </ul>
                  {r.note && <p className="mt-1 text-sm">Reason: {r.note}</p>}
                </li>
              ))}
            </ul>
          )}

          {returns.status === "paid" && returns.inWindow && !canRefund(me.role, returns.refundPermission) ? (
            <p className="border-t pt-4 text-base text-muted-foreground">Only the owner can record returns and exchanges. Ask the owner.</p>
          ) : returns.status === "paid" && returns.inWindow ? (
            <div className="border-t pt-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-medium">Record a return</h3>
                <Link href={`/bills/${id}/exchange`} className="inline-flex h-12 items-center rounded-lg border px-4 text-base hover:bg-muted">
                  Exchange for other items
                </Link>
              </div>
              <ReturnForm
                invoiceId={id}
                items={returns.items}
                grandTotalPaise={returns.grandTotalPaise}
                subtotalPaise={returns.subtotalPaise}
              />
            </div>
          ) : returns.status === "paid" ? (
            <p className="text-base text-muted-foreground">
              The return window of {returns.windowDays} days for this bill has passed.
            </p>
          ) : null}
        </section>
      )}
    </>
  );
}
