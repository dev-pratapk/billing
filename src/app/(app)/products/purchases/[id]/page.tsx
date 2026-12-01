import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Tag } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { requireOwner } from "@/lib/session";
import { getPurchase } from "@/lib/stock/queries";

export const metadata: Metadata = { title: "Purchase" };

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export default async function PurchasePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireOwner();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const p = await getPurchase(id);
  if (!p) notFound();
  const labels = (
    <Link href={`/products/labels?purchase=${p.id}`} className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-5 text-base text-primary-foreground">
      <Tag className="size-5" /> Print {p.pieces} label{p.pieces === 1 ? "" : "s"}
    </Link>
  );

  return (
    <>
      <Link href="/products/purchases" className="mb-4 inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-5" /> Purchases
      </Link>
      <PageHeader title={`${p.supplier}${p.billNo ? ` · bill ${p.billNo}` : ""}`} description={`Bill date ${day.format(new Date(p.billDate))}`} />

      {sp.saved && (
        <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-600/30 bg-emerald-600/5 p-3">
          <p className="text-base">Saved. {p.pieces} piece{p.pieces === 1 ? "" : "s"} added to stock. Stick labels on them?</p>
          {labels}
        </div>
      )}

      <ul className="divide-y rounded-xl border bg-card" aria-label="Purchase lines">
        {p.items.map((i) => (
          <li key={i.variantId} className="flex items-center justify-between gap-3 p-3">
            <Link href={`/products/${i.productId}`} className="min-w-0 hover:underline">
              <span className="block truncate font-medium">{i.name}</span>
              <span className="block text-sm text-muted-foreground">
                {[i.color, i.size].filter(Boolean).join(" · ") || "Standard"} · <span className="font-mono">{i.sku}</span>
              </span>
            </Link>
            <span className="shrink-0 text-right tabular-nums">
              <span className="block font-medium">{money.format(i.qty * Number(i.cost))}</span>
              <span className="block text-sm text-muted-foreground">{i.qty} × {money.format(Number(i.cost))}</span>
            </span>
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 bg-muted/40 p-3 font-semibold">
          <span>Total · {p.pieces} pc{p.pieces === 1 ? "" : "s"}</span>
          <span className="tabular-nums" data-testid="purchase-total">{money.format(Number(p.total))}</span>
        </li>
      </ul>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Entered {when.format(new Date(p.createdAt))}{p.createdBy ? ` by ${p.createdBy}` : ""}{p.note ? ` · ${p.note}` : ""}
        </p>
        {!sp.saved && labels}
      </div>
    </>
  );
}
