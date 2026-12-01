"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Input } from "@/components/ui/input";

/**
 * Search box and category filter that update the list as you type (after a short pause).
 * The form still works with Enter, and the URL keeps the filters so Back and refresh work.
 */
export function ProductFilters({
  q,
  category,
  sort,
  categories,
}: {
  q: string;
  category: string;
  sort: string;
  categories: { id: string; name: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [text, setText] = useState(q);
  const [cat, setCat] = useState(category);
  const [order, setOrder] = useState(sort);
  const [pending, startTransition] = useTransition();
  // Only change the URL when a filter really differs from it. (A "skip the first run" flag is not
  // enough: React runs effects twice in development, and a late replace would undo a page change.)
  useEffect(() => {
    if (text.trim() === q.trim() && cat === category && order === sort) return;
    const t = setTimeout(() => {
      const sp = new URLSearchParams();
      if (text.trim()) sp.set("q", text.trim());
      if (cat) sp.set("category", cat);
      if (order) sp.set("sort", order);
      const qs = sp.toString();
      startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname));
    }, 300);
    return () => clearTimeout(t);
  }, [text, cat, order, q, category, sort, pathname, router]);

  return (
    <form className="grid flex-1 grid-cols-2 gap-3 sm:flex sm:flex-row" role="search" onSubmit={(e) => e.preventDefault()}>
      <Input
        name="q"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Search name, barcode, size or colour"
        aria-label="Search products"
        className="col-span-2 h-12 text-base sm:flex-1"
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
    </form>
  );
}
