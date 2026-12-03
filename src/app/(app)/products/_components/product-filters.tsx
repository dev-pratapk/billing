"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { LayoutGrid, List } from "lucide-react";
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

  return (
    <form className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center" role="search" onSubmit={(e) => e.preventDefault()}>
      <Input
        name="q"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Search name, barcode, size or colour"
        aria-label="Search products"
        className="col-span-2 h-12 w-full text-base sm:basis-full"
        aria-busy={pending}
      />
      <select
        name="category"
        value={cat}
        onChange={(e) => setCat(e.target.value)}
        aria-label="Filter by category"
        className="h-12 min-w-0 rounded-lg border bg-background px-3 text-base"
      >
        <option value="">All categories</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      <select
        name="sort"
        value={order}
        onChange={(e) => setOrder(e.target.value)}
        aria-label="Sort products"
        className="h-12 min-w-0 rounded-lg border bg-background px-3 text-base"
      >
        <option value="">Newest first</option>
        <option value="name">Name A–Z</option>
      </select>
      <div role="group" aria-label="Stock filter" className="col-span-2 inline-flex overflow-hidden rounded-lg border sm:col-span-1">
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
            className={`h-12 flex-1 px-3 text-base font-medium sm:flex-none ${stockF === v ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}
          >
            {l}
          </button>
        ))}
      </div>
      <div role="group" aria-label="View" className="col-span-2 inline-flex overflow-hidden rounded-lg border sm:col-span-1 sm:ml-auto">
        {[
          ["", "Cards", LayoutGrid],
          ["list", "List", List],
        ].map(([v, l, Icon]) => {
          const I = Icon as typeof List;
          return (
            <button
              key={v as string}
              type="button"
              aria-pressed={viewF === v}
              onClick={() => setViewF(v as string)}
              className={`inline-flex h-12 flex-1 items-center justify-center gap-1.5 px-3 text-base font-medium sm:flex-none ${viewF === v ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}
            >
              <I className="size-4" /> {l as string}
            </button>
          );
        })}
      </div>
    </form>
  );
}
