"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

/** Extra filters: always shown on wider screens, behind a "Filters" button on phones. */
export function MoreFilters({ active, children }: { active: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(active > 0);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex h-10 items-center gap-2 rounded-lg px-1 text-sm font-medium text-muted-foreground md:hidden"
      >
        <SlidersHorizontal className="size-4" /> Filters{active > 0 ? ` (${active})` : ""}
      </button>
      <div className={cn(open ? "grid" : "hidden", "gap-3 sm:grid-cols-2 md:grid md:grid-cols-4")}>{children}</div>
    </>
  );
}
