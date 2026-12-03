import { payModeLabel } from "@/lib/billing/payments";
import type { Metadata } from "next";
import Link from "next/link";
import { BillAmount, BillStatusBadge } from "@/components/bill-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { istToday } from "@/lib/billing/dates";
import { Pager } from "@/components/pager";
import { MoreFilters } from "./_components/more-filters";
import { billsPaidTotal, countBills, itemCounts, listBills } from "@/lib/billing/history";
import { formatPaise } from "@/lib/billing/money";
import { pageInfo, parsePage } from "@/lib/paging";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Bills" };

const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PAGE_SIZE = 50;

export default async function BillsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; pay?: string; status?: string; q?: string; page?: string }>;
}) {
  const [sp, me] = await Promise.all([searchParams, requireUser()]);
  const from = sp.from && DATE.test(sp.from) ? sp.from : "";
  const to = sp.to && DATE.test(sp.to) ? sp.to : "";
  const filters = { from, to, paymentMode: sp.pay ?? "", status: sp.status ?? "", q: sp.q ?? "" };
  const activeFilters = [from, to, filters.paymentMode, filters.status].filter(Boolean).length;
  const [total, paidTotal] = await Promise.all([countBills(filters), billsPaidTotal(filters)]);
  const info = pageInfo(parsePage(sp.page), PAGE_SIZE, total);
  const bills = await listBills(filters, { limit: PAGE_SIZE, offset: info.offset });
  const counts = await itemCounts(bills.map((b) => b.id));
  const today = istToday();
  // Quick date chips keep the other filters
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const day = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const chips: { label: string; from: string; to: string }[] = [
    { label: "Today", from: today, to: today },
    { label: "Yesterday", from: day(-1), to: day(-1) },
    { label: "This week", from: day(-((dow + 6) % 7)), to: today },
    { label: "This month", from: `${today.slice(0, 8)}01`, to: today },
  ];
  const chipHref = (from: string, to: string) => {
    const p = new URLSearchParams();
    p.set("from", from);
    p.set("to", to);
    for (const [k, v] of [["pay", filters.paymentMode], ["status", filters.status], ["q", filters.q]] as const) if (v) p.set(k, v);
    return `/bills?${p.toString()}`;
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Bills" description="Every bill, newest first. Open one to print, resend, return items or cancel." />
        <div className="flex flex-wrap gap-2">
          {me.role === "owner" && (
            <Link href="/bills/day-end" className="inline-flex h-12 items-center rounded-lg border px-4 text-base hover:bg-muted">Day end</Link>
          )}
          <Link href="/bills/returns" className="inline-flex h-12 items-center rounded-lg border px-4 text-base hover:bg-muted">Returns</Link>
          <Link href="/bills/void" className="inline-flex h-12 items-center rounded-lg border px-4 text-base hover:bg-muted">Missing numbers</Link>
        </div>
      </div>

      <nav aria-label="Quick dates" className="mb-3 flex flex-wrap gap-2">
        {chips.map((c) => {
          const on = from === c.from && to === c.to;
          return (
            <Link
              key={c.label}
              href={on ? "/bills" : chipHref(c.from, c.to)}
              aria-current={on ? "true" : undefined}
              className={`inline-flex h-11 items-center rounded-full border px-4 text-base font-medium ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
            >
              {c.label}
            </Link>
          );
        })}
      </nav>

      <form className="mb-4 space-y-3 rounded-xl border bg-card p-4" role="search" aria-label="Find bills">
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="sm:flex-1">
            <span className="sr-only">Search</span>
            <Input name="q" defaultValue={filters.q} placeholder="Search: customer name, phone or bill no." aria-label="Search bills" className="h-12 text-base" />
          </label>
          <div className="flex gap-2">
            <Button type="submit" className="h-12 flex-1 px-6 text-base sm:flex-none">Show</Button>
            <Link href="/bills" className="inline-flex h-12 items-center justify-center rounded-lg border px-4 text-base hover:bg-muted">Clear</Link>
          </div>
        </div>
        {/* Phones: more filters fold away; desktop: always shown */}
        <MoreFilters active={activeFilters}>
            <label className="space-y-1 text-sm">
              <span className="font-medium">From</span>
              <Input type="date" name="from" defaultValue={from} max={today} className="h-12 text-base" />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">To</span>
              <Input type="date" name="to" defaultValue={to} max={today} className="h-12 text-base" />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Payment</span>
              <select name="pay" defaultValue={filters.paymentMode} className="h-12 w-full rounded-lg border bg-background px-3 text-base">
                <option value="">All</option>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="mixed">Split</option>
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Status</span>
              <select name="status" defaultValue={filters.status} className="h-12 w-full rounded-lg border bg-background px-3 text-base">
                <option value="">All</option>
                <option value="paid">Paid</option>
                <option value="cancelled">Cancelled</option>
                <option value="review">Needs check (offline)</option>
              </select>
            </label>
        </MoreFilters>
      </form>
      <p className="mb-4 text-base text-muted-foreground" data-testid="bills-total">
        {total === 0 ? "No bills here." : <><span className="font-semibold text-foreground">{total.toLocaleString("en-IN")} bill{total === 1 ? "" : "s"}</span> · {formatPaise(Math.round(Number(paidTotal) * 100))} paid{activeFilters > 0 || from || to || filters.q ? "" : " in all"}</>}
      </p>

      {bills.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">No bills match these filters.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {bills.map((b) => (
            <li key={b.id}>
              <Link href={`/bills/${b.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-muted">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    <span className="tabular-nums">{b.invoiceNo}</span>
                    <BillStatusBadge status={b.status} refunded={b.refunded} needsReview={b.needsReview} />
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {when.format(b.invoiceDate)} · {b.customerName ?? b.customerPhone ?? "Walk-in"} · {counts[b.id] ?? 0} item{(counts[b.id] ?? 0) === 1 ? "" : "s"} · {payModeLabel(b.paymentMode)}
                  </p>
                </div>
                <BillAmount status={b.status} grandTotal={b.grandTotal} refunded={b.refunded} className="text-lg" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager
        info={info}
        total={total}
        path="/bills"
        params={{ from, to, pay: filters.paymentMode, status: filters.status, q: filters.q }}
        noun="bills"
      />
    </>
  );
}
