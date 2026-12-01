import { payModeLabel } from "@/lib/billing/payments";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BillAmount, BillStatusBadge } from "@/components/bill-status";
import { BillWhatsAppButton } from "../_components/bill-whatsapp-button-lazy";
import { CustomerEdit } from "../_components/customer-edit";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { countBills, getCustomerProfile, itemCounts, listBills } from "@/lib/billing/history";
import { pageInfo, parsePage } from "@/lib/paging";
import { formatPaise } from "@/lib/billing/money";

export const metadata: Metadata = { title: "Customer" };

const PAGE_SIZE = 50;

const day = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await getCustomerProfile(id);
  if (!c) notFound();
  const total = await countBills({ customerId: id });
  const info = pageInfo(parsePage(sp.page), PAGE_SIZE, total);
  const bills = await listBills({ customerId: id }, { limit: PAGE_SIZE, offset: info.offset });
  const counts = await itemCounts(bills.map((b) => b.id));

  return (
    <>
      <Link href="/customers" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Customers
      </Link>
      <PageHeader title={c.name ?? "No name"} description={c.phone} />
      <CustomerEdit customer={{ id: c.id, name: c.name, phone: c.phone, address: c.address, notes: c.notes }} />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Total spent</p>
          <p className="text-2xl font-semibold tabular-nums">{formatPaise(Math.round(Number(c.totalSpent) * 100))}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Bills</p>
          <p className="text-2xl font-semibold tabular-nums">{c.billCount}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Last visit</p>
          <p className="text-2xl font-semibold">{c.lastVisit ? day.format(c.lastVisit) : "—"}</p>
        </div>
      </div>

      <h2 className="mb-3 text-lg font-semibold">Bills</h2>
      {bills.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">No bills yet.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {bills.map((b) => (
            <li key={b.id} className="flex items-center gap-2 pr-3">
              <Link href={`/bills/${b.id}`} className="flex min-w-0 flex-1 items-center justify-between gap-3 p-4 hover:bg-muted">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium tabular-nums">
                    {b.invoiceNo}
                    <BillStatusBadge status={b.status} refunded={b.refunded} needsReview={b.needsReview} />
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {when.format(b.invoiceDate)} · {counts[b.id] ?? 0} item{(counts[b.id] ?? 0) === 1 ? "" : "s"} · {payModeLabel(b.paymentMode)}
                  </p>
                </div>
                <BillAmount status={b.status} grandTotal={b.grandTotal} refunded={b.refunded} />
              </Link>
              {b.status === "paid" && (
                <BillWhatsAppButton invoiceId={b.id} invoiceNo={b.invoiceNo} customerPhone={c.phone} hasPdf={Boolean(b.pdfKey)} />
              )}
            </li>
          ))}
        </ul>
      )}
      <Pager info={info} total={total} path={`/customers/${id}`} params={{}} noun="bills" />
    </>
  );
}
