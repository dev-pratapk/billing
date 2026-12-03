"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { LayoutGrid, List, Search } from "lucide-react";
import { FilterSheet } from "@/components/filter-sheet";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";

/**
 * Search box and category filter that update the list as you type (after a short pause).
 * The form still works with Enter, and the URL keeps the filters so Back and refresh work.
 */
export function ProductFilters({
  q,
  category,
  sort,
  stock,
  view,
  categories,
}: {
  q: string;
  category: string;
  sort: string;
  stock: string;
  view: string;
  categories: { id: string; name: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [text, setText] = useState(q);
  const [cat, setCat] = useState(category);
  const [order, setOrder] = useState(sort);
  const [stockF, setStockF] = useState(stock);
  const [viewF, setViewF] = useState(view);
  const [pending, startTransition] = useTransition();
  // Only change the URL when a filter really differs from it. (A "skip the first run" flag is not
  // enough: React runs effects twice in development, and a late replace would undo a page change.)
  useEffect(() => {
    if (text.trim() === q.trim() && cat === category && order === sort && stockF === stock && viewF === view) return;
    const t = setTimeout(() => {
      const sp = new URLSearchParams();
      if (text.trim()) sp.set("q", text.trim());
      if (cat) sp.set("category", cat);
      if (order) sp.set("sort", order);
      if (stockF) sp.set("stock", stockF);
      if (viewF) sp.set("view", viewF);
      const qs = sp.toString();
      startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname));
    }, 300);
    return () => clearTimeout(t);
  }, [text, cat, order, stockF, viewF, q, category, sort, stock, view, pathname, router]);

  const category_ = (
    <NativeSelect name="category" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by category">
      <option value="">All categories</option>
      {categories.map((c) => (
        <option key={c.id} value={c.id}>{c.name}</option>
      ))}
    </NativeSelect>
  );
  const sort_ = (
    <NativeSelect name="sort" value={order} onChange={(e) => setOrder(e.target.value)} aria-label="Sort products">
      <option value="">Newest first</option>
      <option value="name">Name A–Z</option>
    </NativeSelect>
  );
  const view_ = (
    <div role="group" aria-label="View" className="inline-flex h-12 w-full overflow-hidden rounded-lg border md:w-auto">
      {(
        [
          ["", "Cards", LayoutGrid],
          ["list", "List", List],
        ] as const
      ).map(([v, l, I]) => (
        <button
          key={v}
          type="button"
          aria-pressed={viewF === v}
          onClick={() => setViewF(v)}
          className={`inline-flex flex-1 items-center justify-center gap-1.5 px-4 text-base font-medium ${viewF === v ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}
        >
          <I className="size-4" /> {l}
        </button>
      ))}
    </div>
  );
  const active = (cat ? 1 : 0) + (order ? 1 : 0);

  return (
    <form className="space-y-3" role="search" onSubmit={(e) => e.preventDefault()}>
      <div className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search name, barcode, size or colour"
            aria-label="Search products"
            className="h-12 w-full pl-10 text-base"
            aria-busy={pending}
          />
        </label>
        <FilterSheet active={active} title="Filters">
          <label className="block space-y-1 text-sm"><span className="font-medium">Category</span>{category_}</label>
          <label className="block space-y-1 text-sm"><span className="font-medium">Order</span>{sort_}</label>
          <div className="space-y-1 text-sm"><span className="font-medium">Show as</span>{view_}</div>
          <button type="button" data-close className="h-12 w-full rounded-lg bg-primary text-base font-medium text-primary-foreground">Done</button>
        </FilterSheet>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Stock filter" className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0 [scrollbar-width:none]">
          {[
            ["", "All"],
            ["low", "Low stock"],
            ["out", "Out of stock"],
          ].map(([v, l]) => (
            <button
              key={v}
              type="button"
              aria-pressed={stockF === v}
              onClick={() => setStockF(v)}
              className={`inline-flex h-10 shrink-0 items-center rounded-full border px-4 text-base font-medium ${stockF === v ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="hidden flex-1 items-center justify-end gap-3 md:flex">
          <div className="w-48">{category_}</div>
          <div className="w-44">{sort_}</div>
          {view_}
        </div>
      </div>
    </form>
  );
}
