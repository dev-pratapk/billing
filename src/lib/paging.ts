/** Page numbers from the URL (?page=3). Anything odd becomes page 1. */
export function parsePage(v: string | string[] | undefined): number {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n >= 1 && n <= 100_000 ? n : 1;
}

/**
 * Where one page starts and ends. A page past the end shows the last page, so an old link
 * after rows were removed still shows something.
 */
export function pageInfo(page: number, pageSize: number, total: number) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  const offset = (current - 1) * pageSize;
  return {
    page: current,
    pages,
    offset,
    first: total === 0 ? 0 : offset + 1,
    last: Math.min(offset + pageSize, total),
    hasPrev: current > 1,
    hasNext: current < pages,
  };
}

/** The same URL with a different page; page 1 drops the parameter. */
export function pageHref(path: string, params: Record<string, string | undefined>, page: number): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  if (page > 1) sp.set("page", String(page));
  else sp.delete("page");
  const qs = sp.toString();
  return qs ? `${path}?${qs}` : path;
}
