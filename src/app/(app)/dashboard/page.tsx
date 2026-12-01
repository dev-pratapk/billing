import Link from "next/link";
import { requireOwner } from "@/lib/session";
import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { istToday } from "@/lib/billing/dates";
import { formatPaise } from "@/lib/billing/money";
import {
  dailySales,
  paymentSplit,
  periodSummary,
  salesByCategory,
  stockAlerts,
  topCustomers,
  topProducts,
  type Period,
} from "@/lib/dashboard/queries";
import { HorizontalBars, SalesLine } from "./_components/charts-lazy";

export const metadata: Metadata = { title: "Dashboard" };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const bills = (n: number) => `${n} bill${n === 1 ? "" : "s"}`;
const rupees = (v: string | number) => formatPaise(Math.round(Number(v) * 100));

/** Day arithmetic on YYYY-MM-DD strings (calendar days, no timezone shift). */
function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function resolvePeriod(range: string, from?: string, to?: string): { period: Period; label: string } {
  const today = istToday();
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  switch (range) {
    case "week":
      return { period: { from: addDays(today, -((dow + 6) % 7)), to: today }, label: "This week" };
    case "month":
      return { period: { from: `${today.slice(0, 8)}01`, to: today }, label: "This month" };
    case "custom":
      if (from && to && DAY.test(from) && DAY.test(to) && from <= to) {
        return { period: { from, to }, label: `${from} to ${to}` };
      }
      return { period: { from: today, to: today }, label: "Today" };
    default:
      return { period: { from: today, to: today }, label: "Today" };
  }
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  await requireOwner();
  const sp = await searchParams;
  const today = istToday();
  const { period, label } = resolvePeriod(sp.range ?? "today", sp.from, sp.to);
  const monthPeriod: Period = { from: `${today.slice(0, 8)}01`, to: today };

  const [todaySum, monthSum, periodSum, daily, payments, categories, products, customers, stock] = await Promise.all([
    periodSummary({ from: today, to: today }),
    periodSummary(monthPeriod),
    periodSummary(period),
    dailySales(today, 30),
    paymentSplit(period),
    salesByCategory(period),
    topProducts(period, 10),
    topCustomers(period, 10),
    stockAlerts(),
  ]);

  const withRefunds = (text: string, refunds: string) =>
    Number(refunds) > 0 ? `${text} · ${rupees(refunds)} refunded` : text;
  const paymentLabel = (m: string) => ({ cash: "Cash", upi: "UPI", card: "Card", mixed: "Mixed" })[m] ?? m;

  return (
    <>
      <PageHeader title="Dashboard" description="Sales and stock at a glance. Paid bills only; refunds are taken off on the day they were given." />

      <form className="mb-6 grid grid-cols-2 items-end gap-3 rounded-xl border bg-card p-4 sm:flex sm:flex-wrap" role="search" aria-label="Date range">
        <div className="col-span-2 flex flex-wrap gap-2" role="group" aria-label="Quick range">
          {[
            { v: "today", l: "Today" },
            { v: "week", l: "This week" },
            { v: "month", l: "This month" },
          ].map((o) => (
            <Button
              key={o.v}
              type="submit"
              name="range"
              value={o.v}
              variant={(sp.range ?? "today") === o.v ? "default" : "outline"}
              className="h-12 px-4 text-base"
            >
              {o.l}
            </Button>
          ))}
        </div>
        <label className="space-y-1 text-sm">
          <span className="font-medium">From</span>
          <Input type="date" name="from" defaultValue={period.from} max={today} className="h-12 text-base" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">To</span>
          <Input type="date" name="to" defaultValue={period.to} max={today} className="h-12 text-base" />
        </label>
        <Button type="submit" name="range" value="custom" variant="outline" className="h-12 px-4 text-base">Show dates</Button>
      </form>

      <section aria-label="Key numbers" className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card title="Today's sales" value={rupees(todaySum.sales)} sub={withRefunds(`${todaySum.bills} bill${todaySum.bills === 1 ? "" : "s"} today`, todaySum.refunds)} />
        <Card title="Today's bills" value={String(todaySum.bills)} sub={`average ${rupees(todaySum.average)}`} />
        <Card title="This month's sales" value={rupees(monthSum.sales)} sub={withRefunds(`${bills(monthSum.bills)} so far`, monthSum.refunds)} />
        <Card title="Average bill" value={rupees(periodSum.average)} sub={`${label}: ${bills(periodSum.bills)}, ${rupees(periodSum.sales)}`} />
      </section>

      {stock.negative.length > 0 && (
        <div role="alert" className="mb-6 rounded-xl border border-destructive/40 bg-destructive/10 p-4">
          <p className="font-medium">Fix stock: {stock.negative.length} item{stock.negative.length === 1 ? " is" : "s are"} below zero.</p>
          <ul className="mt-2 text-sm">
            {stock.negative.slice(0, 5).map((n) => (
              <li key={n.sku}>{n.name} {n.color ?? ""} {n.size ?? ""} · <span className="font-mono">{n.sku}</span> · {n.stock} pcs</li>
            ))}
          </ul>
          {stock.negative.length > 5 && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer font-medium">Show all {stock.negative.length}</summary>
              <ul className="mt-2">
                {stock.negative.slice(5).map((n) => (
                  <li key={n.sku}>{n.name} {n.color ?? ""} {n.size ?? ""} · <span className="font-mono">{n.sku}</span> · {n.stock} pcs</li>
                ))}
              </ul>
            </details>
          )}
          <Link href="/products/stock" className="mt-3 inline-flex h-12 items-center rounded-lg border bg-background px-4 text-base hover:bg-muted">Go to stock in / adjust</Link>
        </div>
      )}

      <section className="mb-8 space-y-3">
        <h2 className="text-lg font-semibold">Sales, last 30 days</h2>
        <SalesLine data={daily} />
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Show as table</summary>
          <table className="mt-2 w-full text-left">
            <thead><tr><th className="py-1">Day</th><th>Bills</th><th className="text-right">Sales</th></tr></thead>
            <tbody>
              {daily.map((d) => (
                <tr key={d.day} className="border-t"><td className="py-1">{d.day}</td><td>{d.bills}</td><td className="text-right tabular-nums">{rupees(d.sales)}</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      <section className="mb-8 grid gap-8 lg:grid-cols-2">
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Payment split · {label}</h2>
          {payments.length === 0 ? (
            <p className="text-muted-foreground">No bills in this period.</p>
          ) : (
            <>
              <HorizontalBars label="Sales by payment mode" data={payments.map((p) => ({ name: paymentLabel(p.mode), value: p.sales }))} />
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">Show as table</summary>
                <ul className="mt-2">{payments.map((p) => <li key={p.mode}>{paymentLabel(p.mode)}: {rupees(p.sales)} ({bills(p.bills)})</li>)}</ul>
              </details>
            </>
          )}
        </div>
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Sales by category · {label}</h2>
          {categories.length === 0 ? (
            <p className="text-muted-foreground">No sales in this period.</p>
          ) : (
            <>
              <HorizontalBars label="Sales by category" data={categories.map((c) => ({ name: c.category, value: c.sales }))} />
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">Show as table</summary>
                <ul className="mt-2">{categories.map((c) => <li key={c.category}>{c.category}: {rupees(c.sales)} · {c.qty} pcs</li>)}</ul>
              </details>
            </>
          )}
        </div>
      </section>

      <section className="mb-8 grid gap-8 lg:grid-cols-2">
        <div>
          <h2 className="mb-3 text-lg font-semibold">Top 10 products · {label}</h2>
          {products.length === 0 ? (
            <p className="text-muted-foreground">Nothing sold in this period.</p>
          ) : (
            <ol className="divide-y rounded-xl border">
              {products.map((p, i) => (
                <li key={`${p.name}-${i}`} className="flex items-center justify-between gap-3 p-3">
                  <span className="min-w-0 truncate">{i + 1}. {p.name}</span>
                  <span className="shrink-0 text-right tabular-nums">{p.qty} pcs · {rupees(p.sales)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div>
          <h2 className="mb-3 text-lg font-semibold">Top customers · {label}</h2>
          {customers.length === 0 ? (
            <p className="text-muted-foreground">No customers in this period.</p>
          ) : (
            <ol className="divide-y rounded-xl border">
              {customers.map((c, i) => (
                <li key={c.phone} className="flex items-center justify-between gap-3 p-3">
                  <span className="min-w-0 truncate">{i + 1}. {c.name ?? "No name"} <span className="text-muted-foreground tabular-nums">{c.phone}</span></span>
                  <span className="shrink-0 text-right tabular-nums">{c.bills} bill{c.bills === 1 ? "" : "s"} · {rupees(c.spent)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Low stock ({stock.lowCount})</h2>
        {stock.low.length === 0 ? (
          <p className="text-muted-foreground">Nothing at or below its alert level.</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {stock.low.map((s) => (
              <li key={s.sku} className="flex items-center justify-between gap-3 p-3">
                <span className="min-w-0 truncate">{s.name} {s.color ?? ""} {s.size ?? ""} <span className="font-mono text-xs text-muted-foreground">{s.sku}</span></span>
                <span className="shrink-0 font-semibold tabular-nums text-amber-700 dark:text-amber-400">{s.stock} pcs · alert at {s.threshold}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Card({ title, value, sub }: { title: string; value: string; sub: string }) {
  return (
    <div className="min-w-0 rounded-xl border bg-card p-3 sm:p-4">
      <p className="text-sm text-muted-foreground">{title}</p>
      <p className="mt-1 break-words text-xl font-semibold tabular-nums sm:text-2xl">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{sub}</p>
    </div>
  );
}
