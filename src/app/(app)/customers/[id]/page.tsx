import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
            <li key={b.id}>
              <Link href={`/bills/${b.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-muted">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-medium tabular-nums">
                    {b.invoiceNo}
                    {b.status === "cancelled" && <Badge variant="destructive">CANCELLED</Badge>}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {when.format(b.invoiceDate)} · {counts[b.id] ?? 0} item{(counts[b.id] ?? 0) === 1 ? "" : "s"} · {b.paymentMode.toUpperCase()}
                  </p>
                </div>
                <p className={`shrink-0 font-semibold tabular-nums ${b.status === "cancelled" ? "text-muted-foreground line-through" : ""}`}>
                  {formatPaise(Math.round(Number(b.grandTotal) * 100))}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager info={info} total={total} path={`/customers/${id}`} params={{}} noun="bills" />
    </>
  );
}
