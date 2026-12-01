import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { pageInfo, parsePage } from "@/lib/paging";
import { requireOwner } from "@/lib/session";
import { listPurchases } from "@/lib/stock/queries";

export const metadata: Metadata = { title: "Purchases" };

const PAGE_SIZE = 25;
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

/** Supplier bills entered so far, newest bill date first. Owner only (shows costs). */
export default async function PurchasesPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const [sp] = await Promise.all([searchParams, requireOwner()]);
  const q = sp.q ?? "";
  const first = await listPurchases({ q, limit: PAGE_SIZE, offset: 0 });
  const info = pageInfo(parsePage(sp.page), PAGE_SIZE, first.total);
  const { rows, total } = info.offset === 0 ? first : await listPurchases({ q, limit: PAGE_SIZE, offset: info.offset });

  return (
    <>
      <Link href="/products/stock" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Stock
      </Link>
      <PageHeader title="Purchases" description="Supplier bills. Saving one adds the stock and updates cost prices." />
      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <form role="search" className="flex flex-1 gap-2">
          <input
            name="q"
            defaultValue={q}
            placeholder="Supplier or bill no."
            aria-label="Search purchases"
            className="h-12 min-w-0 flex-1 rounded-lg border bg-background px-3 text-base"
          />
          <button className="h-12 rounded-lg border px-4 text-base hover:bg-muted">Search</button>
        </form>
        <Link href="/products/purchases/new" className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-base text-primary-foreground">
          <Plus className="size-5" /> New purchase
        </Link>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
          {q ? "No purchases match." : "No purchases yet. Enter a supplier bill to add its stock in one go."}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card" aria-label="Purchases">
          {rows.map((p) => (
            <li key={p.id}>
              <Link href={`/products/purchases/${p.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-muted">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.supplier}{p.billNo ? ` · bill ${p.billNo}` : ""}</span>
                  <span className="block text-sm text-muted-foreground">
                    {day.format(new Date(p.billDate))} · {p.lines} item{p.lines === 1 ? "" : "s"} · {p.pieces} pc{p.pieces === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{money.format(Number(p.total))}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager info={info} total={total} path="/products/purchases" params={{ q }} noun="purchases" />
    </>
  );
}
