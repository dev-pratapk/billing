import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageHref, type pageInfo } from "@/lib/paging";

type Info = ReturnType<typeof pageInfo>;

/** "Showing 25–48 of 312" with Previous / Next links that keep the current filters. */
export function Pager({
  info,
  total,
  path,
  params,
  noun,
}: {
  info: Info;
  total: number;
  path: string;
  params: Record<string, string | undefined>;
  noun: string;
}) {
  if (total === 0) return null;
  const link = "inline-flex h-12 items-center gap-1 rounded-lg border px-4 text-base hover:bg-muted";
  const off = "inline-flex h-12 items-center gap-1 rounded-lg border px-4 text-base text-muted-foreground opacity-50";
  return (
    <nav aria-label={`${noun} pages`} className="mt-6 flex flex-wrap items-center justify-between gap-3">
      <p className="text-base text-muted-foreground">
        Showing {info.first}–{info.last} of {total.toLocaleString("en-IN")} {total === 1 ? noun.replace(/s$/, "") : noun}
      </p>
      {info.pages > 1 && (
        <div className="flex items-center gap-2">
          {info.hasPrev ? (
            <Link href={pageHref(path, params, info.page - 1)} className={link} rel="prev">
              <ChevronLeft className="size-5" /> Previous
            </Link>
          ) : (
            <span className={off} aria-disabled="true"><ChevronLeft className="size-5" /> Previous</span>
          )}
          <span className="px-2 text-base tabular-nums">Page {info.page} of {info.pages}</span>
          {info.hasNext ? (
            <Link href={pageHref(path, params, info.page + 1)} className={link} rel="next">
              Next <ChevronRight className="size-5" />
            </Link>
          ) : (
            <span className={off} aria-disabled="true">Next <ChevronRight className="size-5" /></span>
          )}
        </div>
      )}
    </nav>
  );
}
