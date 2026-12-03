import Link from "next/link";
import { cn } from "@/lib/utils";

export type SectionLink = { href: string; label: string; key: string; count?: number };

/**
 * Tabs that are links: each section of a screen (Bills · Returns · Day end) has its own address, so
 * the back button and a reload keep the place. Scrolls sideways on a phone instead of wrapping.
 */
export function SectionNav({ items, current, label }: { items: SectionLink[]; current: string; label: string }) {
  return (
    <nav aria-label={label} className="-mx-4 mb-6 overflow-x-auto border-b px-4 md:mx-0 md:px-0 [scrollbar-width:none]">
      <ul className="flex min-w-max gap-1">
        {items.map((i) => {
          const on = i.key === current;
          return (
            <li key={i.key}>
              <Link
                href={i.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "relative inline-flex h-11 items-center gap-2 px-3 text-base font-medium transition-colors",
                  on ? "text-primary after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {i.label}
                {i.count ? <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground tabular-nums">{i.count}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
