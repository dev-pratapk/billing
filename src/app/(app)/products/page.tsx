import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { listCategories, listProducts } from "@/lib/products/queries";

export const metadata: Metadata = { title: "Products" };

// Until Phase 1 P1-09 reads the shop setting, this is the default alert level.
const DEFAULT_LOW_STOCK = 3;
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string }>;
}) {
  const { q = "", category = "" } = await searchParams;
  const [products, categories] = await Promise.all([
    listProducts({ q, categoryId: category || undefined }),
    listCategories(),
  ]);

  return (
    <>
      <PageHeader title="Products" description="Everything you sell, with stock per size and colour." />

      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <form className="flex flex-1 flex-col gap-3 sm:flex-row" role="search">
          <Input
            name="q"
            defaultValue={q}
            placeholder="Search name, barcode, size or colour"
            aria-label="Search products"
            className="h-12 flex-1 text-base"
          />
          <select
            name="category"
            defaultValue={category}
            aria-label="Filter by category"
            className="h-12 rounded-lg border bg-background px-3 text-base"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <Button type="submit" variant="outline" className="h-12 px-5 text-base">Search</Button>
        </form>
        <Link href="/products/new" className="sm:shrink-0">
          <Button className="h-12 w-full px-5 text-base sm:w-auto">
            <Plus className="size-5" />
            Add product
          </Button>
        </Link>
      </div>

      {products.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
          {q || category ? (
            <p>No products match. Try a different search.</p>
          ) : (
            <>
              <p className="font-medium text-foreground">No products yet</p>
              <p className="mt-1">Add your first saree or item to start billing.</p>
            </>
          )}
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {products.map((p) => {
            const lowCount = p.variants.filter(
              (v) => v.stockQty <= (v.lowStockThreshold ?? DEFAULT_LOW_STOCK),
            ).length;
            return (
              <li key={p.id} className="rounded-xl border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-lg font-semibold">{p.name}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      {p.categoryName && <Badge variant="secondary">{p.categoryName}</Badge>}
                      <span>{p.variants.length} size/colour</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-2xl font-semibold tabular-nums">{p.totalStock}</p>
                    <p className="text-xs text-muted-foreground">in stock</p>
                  </div>
                </div>

                <ul className="mt-3 divide-y text-base">
                  {p.variants.map((v) => {
                    const low = v.stockQty <= (v.lowStockThreshold ?? DEFAULT_LOW_STOCK);
                    return (
                      <li key={v.id} className="flex items-center justify-between gap-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate">
                            {[v.color, v.size].filter(Boolean).join(" · ") || "Standard"}
                          </p>
                          <p className="font-mono text-xs text-muted-foreground">{v.sku}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <span className="tabular-nums">{money.format(Number(v.sellingPrice))}</span>
                          <span
                            className={
                              v.stockQty < 0
                                ? "min-w-14 text-right font-semibold text-destructive"
                                : low
                                  ? "min-w-14 text-right font-semibold text-amber-700 dark:text-amber-400"
                                  : "min-w-14 text-right tabular-nums"
                            }
                          >
                            {v.stockQty} pcs
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {lowCount > 0 && (
                  <p className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-400">
                    {lowCount} low on stock
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
