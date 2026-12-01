import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { istToday } from "@/lib/billing/dates";
import { formatPaise } from "@/lib/billing/money";
import { pageInfo, parsePage } from "@/lib/paging";
import { listReturns, returnsSummary } from "@/lib/returns/list";

export const metadata: Metadata = { title: "Returns" };

const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PAGE_SIZE = 50;
const rupees = (v: string) => formatPaise(Math.round(Number(v) * 100));

/** Every return, newest first, with how much was refunded in the chosen days. */
export default async function ReturnsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; page?: string }> }) {
  const sp = await searchParams;
  const today = istToday();
  const from = sp.from && DATE.test(sp.from) ? sp.from : "";
  const to = sp.to && DATE.test(sp.to) ? sp.to : "";
  const filter = { from, to };
  const summary = await returnsSummary(filter);
  const info = pageInfo(parsePage(sp.page), PAGE_SIZE, summary.count);
  const rows = await listReturns(filter, { limit: PAGE_SIZE, offset: info.offset });

  return (
    <>
      <Link href="/bills" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Bills
      </Link>
      <PageHeader title="Returns" description="Items customers brought back and the money refunded. Refund days are IST." />

      <form className="mb-4 grid grid-cols-2 items-end gap-3 rounded-xl border bg-card p-4 sm:flex sm:flex-wrap" role="search">
        <label className="space-y-1 text-sm">
          <span className="font-medium">From</span>
          <Input type="date" name="from" defaultValue={from} max={today} className="h-12 text-base" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">To</span>
          <Input type="date" name="to" defaultValue={to} max={today} className="h-12 text-base" />
        </label>
        <Button type="submit" className="h-12 text-base">Show</Button>
        <Link href="/bills/returns" className="inline-flex h-12 items-center justify-center rounded-lg border px-4 text-base hover:bg-muted">Clear</Link>
      </form>

      <p className="mb-4 text-base">
        <span className="font-semibold tabular-nums">{rupees(summary.refunded)}</span> refunded in{" "}
        {summary.count} return{summary.count === 1 ? "" : "s"}
        {from || to ? "" : " (all time)"}.
      </p>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">No returns in these days.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/bills/${r.invoiceId}`} className="flex items-start justify-between gap-3 p-4 hover:bg-muted">
                <div className="min-w-0">
                  <p className="font-medium tabular-nums">{r.invoiceNo}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {when.format(r.createdAt)} · {r.customerName ?? r.customerPhone ?? "Walk-in"}
                  </p>
                  <p className="truncate text-sm">{r.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}</p>
                  {r.note && <p className="truncate text-sm text-muted-foreground">Reason: {r.note}</p>}
                </div>
                <p className="shrink-0 text-right">
                  <span className="block text-lg font-semibold tabular-nums">− {rupees(r.refundAmount)}</span>
                  <span className="text-sm uppercase text-muted-foreground">{r.refundMode === "exchange" ? "exchange credit" : r.refundMode}</span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager info={info} total={summary.count} path="/bills/returns" params={{ from, to }} noun="returns" />
    </>
  );
}
