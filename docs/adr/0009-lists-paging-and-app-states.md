# 0009 · Paged lists, newest-first products, and loading / error / not-found pages

**Status:** Accepted (2026-12-01).

## Context
The products and label pages loaded every product. With about 1,000 products the products page
took 6–9 seconds and the full page was over 100,000 px tall. Bills and customers stopped silently
at 200 rows, so older bills could only be found with filters. There were no loading, error or
not-found screens: slow pages showed nothing, failures showed Next's default pages.

## Decision
- **Page-number paging in the URL** (`?page=3`), with filters kept in the URL. Products 24 per page
  (a 2-column grid), bills and customers 50 per page, a customer's bills 50 per page.
  A shared `Pager` shows "Showing 25–48 of 312 products" with Previous / Next.
  `src/lib/paging.ts` parses the page number and clamps a page past the end to the last page.
- **Counts come from SQL** (`count(*)` with the same filter as the list).
- **Products are newest first by default**, with "Name A–Z" as an option. A product just saved is
  then at the top of page 1, which is where staff look for it.
- **Products search updates as you type** (300 ms pause) instead of needing a Search button.
- **Label picker searches on the server** (30 results, newest first when the box is empty) and keeps
  every picked item across searches in a "Picked" strip. A product page links to
  `/products/labels?product=<id>`, which picks one label per piece in stock.
- **App states:** `(app)/loading.tsx` (grey placeholder shapes), `(app)/error.tsx` (plain message,
  Try again, Go to New Bill, error code for the logs), `(app)/not-found.tsx` and a root
  `not-found.tsx` with links back, and `global-error.tsx` for a failed main layout.

## Rejected
- **Infinite scroll / "Load more".** Harder to come back to the same place after opening a bill;
  page numbers survive Back and can be shared.
- **Cursor (keyset) paging.** Faster on very large tables, but the shop has thousands of rows, not
  millions, and page numbers are easier for staff.
- **Loading every product into the label page and filtering in the browser.** That was the old way
  and is what made the page slow.

## Consequences
- A product page counts once per request plus one page of rows; the old full load is gone.
- Tests that find "the product just saved" rely on newest-first order.
- Data that changes between page loads can shift a row onto the next page; acceptable for this shop.
