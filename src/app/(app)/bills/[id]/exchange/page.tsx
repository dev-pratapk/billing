import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { getBillDocument } from "@/lib/billing/document";
import { getBillReturnState } from "@/lib/returns/queries";
import { canRefund } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { BillScreen } from "../../../_components/bill-screen";

export const metadata: Metadata = { title: "Exchange" };

/** Exchange (ADR 0012): pick what comes back from this bill, then bill the new items. */
export default async function ExchangePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [me, doc, state] = await Promise.all([requireUser(), getBillDocument(id), getBillReturnState(id)]);
  if (!doc || !state) notFound();

  const back = (
    <Link href={`/bills/${id}`} className="-ml-1 mb-3 inline-flex items-center gap-1 rounded-md px-1 py-1 text-sm text-muted-foreground hover:text-foreground">
      <ChevronLeft className="size-4" /> {doc.invoiceNo}
    </Link>
  );
  const left = state.items.some((it) => it.qty - it.returnedQty > 0);
  const blocked = !canRefund(me.role, state.refundPermission)
    ? "Only the owner can do exchanges. Ask the owner."
    : state.status !== "paid"
      ? "A cancelled bill cannot be exchanged."
      : !state.inWindow
        ? `The return window of ${state.windowDays} days for this bill has passed.`
        : !left
          ? "Everything on this bill has already come back."
          : null;
  if (blocked) {
    return (
      <>
        {back}
        <PageHeader title={`Exchange · ${doc.invoiceNo}`} />
        <p className="rounded-xl border border-dashed p-8 text-center text-base text-muted-foreground">{blocked}</p>
      </>
    );
  }

  return (
    <>
      {back}
      <div className="mb-4 md:mb-6">
        <PageHeader title={`Exchange · ${doc.invoiceNo}`} description="Pick what comes back, then add the new items. Only the difference is paid or given back." />
      </div>
      <BillScreen
        exchange={{
          invoiceId: id,
          invoiceNo: doc.invoiceNo,
          items: state.items,
          grandTotalPaise: state.grandTotalPaise,
          subtotalPaise: state.subtotalPaise,
          customer: doc.customer?.phone ? { name: doc.customer.name, phone: doc.customer.phone } : null,
        }}
      />
    </>
  );
}
