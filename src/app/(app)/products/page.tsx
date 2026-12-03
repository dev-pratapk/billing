import type { Metadata } from "next";
import Link from "next/link";
import { Pencil, Plus, Tag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { countProducts, listCategories, listProducts } from "@/lib/products/queries";
import { pageInfo, parsePage } from "@/lib/paging";
import { requireUser } from "@/lib/session";
import { ProductFilters } from "./_components/product-filters";
import { getShopSettings } from "@/lib/shop/settings";

export const metadata: Metadata = { title: "Products" };

const PAGE_SIZE = 24; // cards
const LIST_PAGE_SIZE = 50; // list rows are small

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; sort?: string; stock?: string; view?: string; page?: string }>;
}) {
  const [sp, me] = await Promise.all([searchParams, requireUser()]);
  const q = sp.q ?? "";
  const category = sp.category ?? "";
  const sort = sp.sort === "name" ? "name" : "";
  const stock: "" | "low" | "out" = sp.stock === "low" || sp.stock === "out" ? sp.stock : "";
  const view = sp.view === "list" ? "list" : "";
  const shop = await getShopSettings();
  const DEFAULT_LOW_STOCK = shop.lowStockDefault;
  const filter = { q, categoryId: category || undefined, stock: stock || undefined, lowDefault: DEFAULT_LOW_STOCK };
  const [total, categories] = await Promise.all([countProducts(filter), listCategories()]);
  const pageSize = view === "list" ? LIST_PAGE_SIZE : PAGE_SIZE;
  const info = pageInfo(parsePage(sp.page), pageSize, total);
  // Newest first by default, so a product just saved is at the top of page 1
  const products = await listProducts({ ...filter, order: sort === "name" ? "name" : "newest", limit: pageSize, offset: info.offset });

  return (
    <>
      <PageHeader title="Products" description="Everything you sell, with stock per size and colour." />

      <div className="mb-4 flex flex-wrap gap-3">
        <Link href="/products/new" className="flex-1 sm:flex-none">
          <Button className="h-12 w-full px-5 text-base">
            <Plus className="size-5" />
            Add product
          </Button>
        </Link>
        <Link href="/products/stock" className="flex-1 sm:flex-none">
          <Button variant="outline" className="h-12 w-full px-5 text-base">Stock in / adjust</Button>
        </Link>
        {me.role === "owner" && (
          <Link href="/products/import" className="hidden sm:flex">
            <Button variant="outline" className="h-12 w-full px-5 text-base">Import</Button>
          </Link>
        )}
      </div>
      <div className="mb-6">
        <ProductFilters q={q} category={category} sort={sort} stock={stock} view={view} categories={categories} />
      </div>

      {products.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
          {q || category || stock ? (
            <p>No products match. Try a different search.</p>
          ) : (
            <>
              <p className="font-medium text-foreground">No products yet</p>
              <p className="mt-1">Add your first saree or item to start billing.</p>
            </>
          )}
        </div>
      ) : view === "list" ? (
        <ul aria-label="Products list" className="divide-y rounded-xl border bg-card">
          {products.map((p) => {
            const prices = p.variants.map((v) => Number(v.sellingPrice));
            const lo = Math.min(...prices);
            const hi = Math.max(...prices);
            const worst = p.variants.some((v) => v.stockQty < 0) ? "neg" : p.variants.some((v) => v.stockQty <= 0) ? "out" : p.variants.some((v) => v.stockQty <= (v.lowStockThreshold ?? DEFAULT_LOW_STOCK)) ? "low" : "ok";
            return (
              <li key={p.id} className="flex items-center gap-3 p-3">
                {p.imageKey ? (
                  // eslint-disable-next-line @next/next/no-img-element -- private image from our own route
                  <img src={`/api/products/${p.id}/photo?v=${encodeURIComponent(p.imageKey)}`} alt="" loading="lazy" className="size-10 shrink-0 rounded-md border object-cover" />
                ) : (
                  <span className="size-10 shrink-0 rounded-md border bg-muted" aria-hidden="true" />
                )}
                <Link href={`/products/${p.id}`} className="min-w-0 flex-1 hover:underline">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[p.categoryName, `${p.variants.length} size/colour`, lo === hi ? money.format(lo) : `${money.format(lo)} – ${money.format(hi)}`].filter(Boolean).join(" · ")}
                  </span>
                </Link>
                <span
                  className={`shrink-0 text-right font-semibold tabular-nums ${worst === "neg" ? "text-destructive" : worst === "ok" ? "" : "text-amber-700 dark:text-amber-400"}`}
                  title={worst === "ok" ? undefined : "Some size/colour is low or out"}
                >
                  {p.totalStock} pcs
                </span>
                <Link href={`/products/labels?product=${p.id}`} aria-label={`Labels for ${p.name}`} className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border hover:bg-muted">
                  <Tag className="size-4" />
                </Link>
                <Link href={`/products/${p.id}`} aria-label={`Edit ${p.name}`} className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border hover:bg-muted">
                  <Pencil className="size-4" />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {products.map((p) => {
            const lowCount = p.variants.filter(
              (v) => v.stockQty <= (v.lowStockThreshold ?? DEFAULT_LOW_STOCK),
            ).length;
            return (
              <li key={p.id} className="rounded-xl border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  {p.imageKey && (
                    // eslint-disable-next-line @next/next/no-img-element -- private image from our own route
                    <img src={`/api/products/${p.id}/photo?v=${encodeURIComponent(p.imageKey)}`} alt="" loading="lazy" className="size-14 shrink-0 rounded-lg border object-cover" />
                  )}
                  <div className="min-w-0 flex-1">
                    <Link href={`/products/${p.id}`} className="truncate text-lg font-semibold underline-offset-4 hover:underline">
                      {p.name}
                    </Link>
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
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  {lowCount > 0 ? (
                    <p className="text-sm font-medium text-amber-700 dark:text-amber-400">{lowCount} low on stock</p>
                  ) : (
                    <span />
                  )}
                  <div className="flex gap-2">
                    <Link href={`/products/labels?product=${p.id}`} className="inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:bg-muted">
                      <Tag className="size-4" /> Labels
                    </Link>
                    <Link href={`/products/${p.id}`} className="inline-flex h-10 items-center rounded-lg border px-3 text-sm font-medium hover:bg-muted">
                      Edit
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Pager info={info} total={total} path="/products" params={{ q, category, sort, stock, view }} noun="products" />
    </>
  );
}
