"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/**
 * Phone only: a "Filters" button that opens the filters in a bottom sheet, so the list starts near
 * the top of the screen. Wide screens show the filters inline (the page renders those itself).
 * `active` is how many filters are set. A link or a [data-close] button inside closes the sheet.
 */
export function FilterSheet({ children, active, title = "Filters" }: { children: React.ReactNode; active: number; title?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="outline" size="xl" className="md:hidden" />}>
        <SlidersHorizontal />
        {title}
        {active > 0 && <span className="rounded-full bg-primary px-2 text-xs text-primary-foreground tabular-nums">{active}</span>}
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-2xl pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <SheetHeader>
          <SheetTitle className="text-lg">{title}</SheetTitle>
          <SheetDescription className="sr-only">Choose what to show in the list.</SheetDescription>
        </SheetHeader>
        <div
          className="space-y-4 px-4"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a,[data-close]")) setOpen(false);
          }}
          onSubmit={() => setOpen(false)}
        >
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
