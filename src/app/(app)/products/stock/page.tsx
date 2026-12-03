import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { ReceiptText } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { StockNav } from "./_components/stock-nav";
import { PageHeader } from "@/components/page-header";
import { callSql } from "@/db";
import { getShopSettings } from "@/lib/shop/settings";
import { requireUser } from "@/lib/session";
import { stockValue } from "@/lib/stock/queries";
import { StockForm } from "./_components/stock-form";

export const metadata: Metadata = { title: "Stock" };

const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const TYPE: Record<string, string> = {
  stock_in: "Stock in", sale: "Sold", sale_cancel: "Bill cancelled", return: "Returned", damage: "Damaged", adjustment: "Count fixed",
};

/** Stock in / adjust, plus what needs attention now and the latest changes. */
export default async function StockPage() {
  const me = await requireUser();
  const owner = me.role === "owner";
  const [shop, value] = await Promise.all([getShopSettings(), owner ? stockValue() : null]);
  const [low, recent] = await Promise.all([
    callSql<{ product_id: string; name: string; color: string | null; size: string | null; sku: string; stock: number; threshold: number }>(sql`
      select p.id as product_id, p.name, v.color, v.size, v.sku, v.stock_qty as stock,
             coalesce(v.low_stock_threshold, ${shop.lowStockDefault}) as threshold
      from product_variants v join products p on p.id = v.product_id
      where v.is_active and p.is_active and v.stock_qty <= coalesce(v.low_stock_threshold, ${shop.lowStockDefault})
      order by v.stock_qty asc, p.name asc
      limit 20`),
    callSql<{ product_id: string; name: string; color: string | null; size: string | null; type: string; qty: number; note: string | null; at: string }>(sql`
      select p.id as product_id, p.name, v.color, v.size, m.type, m.qty_change as qty, m.note, m.created_at::text as at
      from stock_movements m join product_variants v on v.id = m.variant_id join products p on p.id = v.product_id
      where m.type <> 'sale'
      order by m.created_at desc
      limit 10`),
  ]);
  const variantName = (r: { color: string | null; size: string | null }) => [r.color, r.size].filter(Boolean).join(" · ") || "Standard";

  return (
    <>
      <StockNav current="stock" role={me.role} />
      <PageHeader
        title="Stock"
        description="Add stock, record returns and damage, or correct a count."
        actions={
          owner && (
            <Link href="/products/purchases/new" className={buttonVariants({ size: "xl" })}>
              <ReceiptText /> New purchase
            </Link>
          )
        }
      />
      {owner && (
        <div className="mb-6 space-y-4">
          {value && (
            <section aria-label="Stock value" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border bg-card p-3">
                <p className="text-sm text-muted-foreground">Pieces in stock</p>
                <p className="text-xl font-semibold tabular-nums">{value.pieces.toLocaleString("en-IN")}</p>
              </div>
              <div className="rounded-xl border bg-card p-3">
                <p className="text-sm text-muted-foreground">Value at selling price</p>
                <p className="text-xl font-semibold tabular-nums">{rupees.format(Number(value.atSelling))}</p>
              </div>
              <div className="rounded-xl border bg-card p-3">
                <p className="text-sm text-muted-foreground">Value at cost</p>
                <p className="text-xl font-semibold tabular-nums">{rupees.format(Number(value.atCost))}</p>
              </div>
              <div className="rounded-xl border bg-card p-3">
                <p className="text-sm text-muted-foreground">Items without cost price</p>
                <p className={`text-xl font-semibold tabular-nums ${value.noCost > 0 ? "text-amber-700 dark:text-amber-400" : ""}`}>{value.noCost}</p>
                {value.noCost > 0 && <p className="text-xs text-muted-foreground">Not in the cost value. A purchase entry fills it in.</p>}
              </div>
            </section>
          )}
        </div>
      )}
      <section aria-label="Stock in or adjust" className="space-y-2">
        <h2 className="text-lg font-semibold">Stock in or adjust one item</h2>
        <StockForm />
      </section>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section aria-label="Low stock" className="min-w-0 space-y-3">
          <h2 className="text-lg font-semibold">Low stock now</h2>
          {low.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">Nothing is low. Good.</p>
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {low.map((r) => (
                <li key={r.sku}>
                  <Link href={`/products/${r.product_id}`} className="flex items-center justify-between gap-3 p-3 hover:bg-muted">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{r.name}</span>
                      <span className="block text-sm text-muted-foreground">{variantName(r)} · <span className="font-mono">{r.sku}</span></span>
                    </span>
                    <span className={`shrink-0 font-semibold tabular-nums ${r.stock < 0 ? "text-destructive" : "text-amber-700 dark:text-amber-400"}`}>
                      {r.stock} pcs
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Recent stock changes" className="min-w-0 space-y-3">
          <h2 className="text-lg font-semibold">Recent stock changes</h2>
          {recent.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">No stock changes yet.</p>
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {recent.map((r, i) => (
                <li key={i}>
                  <Link href={`/products/${r.product_id}`} className="flex items-center justify-between gap-3 p-3 hover:bg-muted">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{r.name} <span className="font-normal text-muted-foreground">· {variantName(r)}</span></span>
                      <span className="block truncate text-sm text-muted-foreground">
                        {TYPE[r.type] ?? r.type} · {when.format(new Date(r.at))}{r.note ? ` · ${r.note}` : ""}
                      </span>
                    </span>
                    <span className={`shrink-0 font-semibold tabular-nums ${r.qty < 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}>
                      {r.qty > 0 ? `+${r.qty}` : r.qty}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
