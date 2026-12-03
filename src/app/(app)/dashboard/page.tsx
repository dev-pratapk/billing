import Link from "next/link";
import { requireOwner } from "@/lib/session";
import type { Metadata } from "next";
import { Button, buttonVariants } from "@/components/ui/button";
import { DateField } from "@/components/date-field";
import { FilterSheet } from "@/components/filter-sheet";
import { PageHeader } from "@/components/page-header";
import { daysSince, istToday } from "@/lib/billing/dates";
import { getShopSettings } from "@/lib/shop/settings";
import { formatPaise } from "@/lib/billing/money";
import {
  dailySales,
  deadStock,
  paymentSplit,
  periodProfit,
  periodSummary,
  salesByCategory,
  stockAlerts,
  topCustomers,
  topProducts,
  type Period,
} from "@/lib/dashboard/queries";
import { HorizontalBars, SalesLine } from "./_components/charts-lazy";
import { ResetNegative } from "./_components/reset-negative";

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

  // The period just before this one, same length (for "vs yesterday / last week")
  const days = Math.round((Date.parse(`${period.to}T00:00:00Z`) - Date.parse(`${period.from}T00:00:00Z`)) / 86_400_000) + 1;
  const prevPeriod: Period = { from: addDays(period.from, -days), to: addDays(period.from, -1) };

  const [shop, monthSum, periodSum, prevSum, profit, todayPay, dead, daily, payments, categories, products, customers, stock] = await Promise.all([
    getShopSettings(),
    periodSummary(monthPeriod),
    periodSummary(period),
    periodSummary(prevPeriod),
    periodProfit(period),
    paymentSplit({ from: today, to: today }),
    deadStock(30),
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
  const prevName = label === "Today" ? "yesterday" : label === "This week" ? "last week" : label === "This month" ? "last month" : "the period before";
  const diff = Number(periodSum.sales) - Number(prevSum.sales);
  const pct = Number(prevSum.sales) > 0 ? Math.round((diff / Number(prevSum.sales)) * 100) : null;
  const vsPrev =
    Number(prevSum.sales) <= 0 && Number(periodSum.sales) <= 0
      ? `Nothing sold ${prevName} either`
      : pct === null
        ? `Nothing sold ${prevName}`
        : Math.abs(pct) >= 300
          ? // A huge percentage from a tiny base says nothing: show the rupees
            `${diff >= 0 ? "▲" : "▼"} ${rupees(Math.abs(diff))} ${diff >= 0 ? "more" : "less"} than ${prevName}`
          : `${diff >= 0 ? "▲" : "▼"} ${Math.abs(pct)}% vs ${prevName} (${rupees(prevSum.sales)})`;
  // Backup reminder: the owner should download a backup at least once a week
  const backupDays = shop.lastBackupAt ? daysSince(shop.lastBackupAt) : null;
  const backupDue = backupDays === null || backupDays >= 7;
  const cash = Number(todayPay.find((p) => p.mode === "cash")?.sales ?? 0);
  const upi = Number(todayPay.find((p) => p.mode === "upi")?.sales ?? 0);
  const card = Number(todayPay.find((p) => p.mode === "card")?.sales ?? 0);

  return (
    <>
      <PageHeader title="Dashboard" description="Sales and stock at a glance. Paid bills only; refunds are taken off on the day they were given." />

      <form id="dash-range" className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3 md:p-4" role="search" aria-label="Date range">
        <div className="flex flex-1 gap-2 md:flex-none" role="group" aria-label="Quick range">
          {[
            { v: "today", l: "Today" },
            { v: "week", l: "This week" },
            { v: "month", l: "This month" },
          ].map((o) => (
            <Button key={o.v} type="submit" name="range" value={o.v} variant={(sp.range ?? "today") === o.v ? "default" : "outline"} size="xl" className="flex-1 px-3 md:flex-none">
              {o.l}
            </Button>
          ))}
        </div>
        <div className="hidden items-end gap-3 md:flex">
          <div className="w-44 space-y-1 text-sm"><span className="font-medium">From</span><DateField form="dash-range" name="from" label="From" defaultValue={period.from} max={today} /></div>
          <div className="w-44 space-y-1 text-sm"><span className="font-medium">To</span><DateField form="dash-range" name="to" label="To" defaultValue={period.to} max={today} /></div>
          <Button type="submit" name="range" value="custom" variant="outline" size="xl">Show dates</Button>
        </div>
        <FilterSheet active={sp.range === "custom" ? 1 : 0} title="Pick dates">
          <form action="/dashboard" className="space-y-4">
            <input type="hidden" name="range" value="custom" />
            <div className="space-y-1 text-sm"><span className="font-medium">From</span><DateField name="from" label="From" defaultValue={period.from} max={today} /></div>
            <div className="space-y-1 text-sm"><span className="font-medium">To</span><DateField name="to" label="To" defaultValue={period.to} max={today} /></div>
            <Button type="submit" size="xl" className="w-full">Show dates</Button>
          </form>
        </FilterSheet>
      </form>

      {backupDue && (
        <div role="status" aria-label="Backup reminder" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
          <p className="text-base">
            <span className="font-semibold">{backupDays === null ? "No backup taken yet." : `Last backup was ${backupDays} days ago.`}</span>{" "}
            <span className="text-muted-foreground">Download one and keep it in Google Drive or on your phone. It takes a few seconds.</span>
          </p>
          <a href="/api/export/backup" download className={buttonVariants({ size: "xl" })}>Download backup</a>
        </div>
      )}

      <section aria-label="Key numbers" className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card title={`${label} · sales`} value={rupees(periodSum.sales)} sub={vsPrev} tone={diff > 0 ? "good" : diff < 0 ? "bad" : undefined} />
        <Card title={`${label} · bills`} value={String(periodSum.bills)} sub={`average ${rupees(periodSum.average)}${Number(periodSum.refunds) > 0 ? ` · ${rupees(periodSum.refunds)} refunded` : ""}`} />
        <Card
          title={`${label} · profit`}
          value={rupees(profit.profit)}
          sub={profit.coverage >= 100 ? "Sales minus what the items cost" : `Only ${profit.coverage}% of sales have a cost price. Enter purchases to fill the rest.`}
        />
        <Card title="Cash today" value={rupees(cash)} sub={`UPI ${rupees(upi)} · Card ${rupees(card)}`} />
      </section>
      <p className="mb-8 text-sm text-muted-foreground">{withRefunds(`This month: ${rupees(monthSum.sales)} from ${bills(monthSum.bills)}`, monthSum.refunds)}</p>

      {stock.negative.length > 0 && (
        <div role="alert" className="mb-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-base">
              <span className="font-semibold">{stock.negative.length} item{stock.negative.length === 1 ? " is" : "s are"} below zero.</span>{" "}
              <span className="text-muted-foreground">It happens when bills are made before the stock is entered.</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <ResetNegative count={stock.negative.length} />
              <Link href="/products/stock/count" className="inline-flex h-12 items-center rounded-lg border bg-background px-4 text-base hover:bg-muted">Count stock</Link>
            </div>
          </div>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer font-medium">Show the list</summary>
            <ul className="mt-2 space-y-0.5">
              {stock.negative.map((n) => (
                <li key={n.sku}>{n.name} {n.color ?? ""} {n.size ?? ""} · <span className="font-mono">{n.sku}</span> · {n.stock} pcs</li>
              ))}
            </ul>
          </details>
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

      <section className="mb-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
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

      <section className="mb-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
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

      <section className="mb-8 space-y-3">
        <h2 className="text-lg font-semibold">Not sold in 30 days ({dead.count})</h2>
        {dead.count === 0 ? (
          <p className="text-muted-foreground">Everything in stock has sold in the last 30 days.</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{rupees(dead.value)} of stock at selling price is sitting. Think of a discount or a festival offer for these.</p>
            <ul className="divide-y rounded-xl border">
              {dead.top.map((d) => (
                <li key={d.sku} className="flex items-center justify-between gap-3 p-3">
                  <span className="min-w-0 truncate">{d.name} {d.color ?? ""} {d.size ?? ""} <span className="font-mono text-xs text-muted-foreground">{d.sku}</span></span>
                  <span className="shrink-0 tabular-nums">{d.stock} pcs · {rupees(d.value)}</span>
                </li>
              ))}
            </ul>
            {dead.count > dead.top.length && <p className="text-sm text-muted-foreground">Showing the 10 with the most money in them.</p>}
          </>
        )}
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

function Card({ title, value, sub, tone }: { title: string; value: string; sub: string; tone?: "good" | "bad" }) {
  return (
    <div className="min-w-0 rounded-xl border bg-card p-3 sm:p-4">
      <p className="text-sm text-muted-foreground">{title}</p>
      <p className="mt-1 break-words text-xl font-semibold tabular-nums sm:text-2xl">{value}</p>
      <p className={`mt-1 text-xs sm:text-sm ${tone === "good" ? "font-medium text-emerald-700 dark:text-emerald-400" : tone === "bad" ? "font-medium text-destructive" : "text-muted-foreground"}`}>{sub}</p>
    </div>
  );
}
