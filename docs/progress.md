# Progress log

Newest entry first. One entry per working session. Keep each entry short:
what changed, how it was verified, what's next, anything the next session must know.

---

## 2026-12-01 · Phase 1 (part 1): categories, add product, product list

- Plan: docs/phase-1-plan.md (order of P1-01..P1-10, decisions, open questions).
- Migration 0002_product_functions.sql: `create_product` (atomic product + variants + SKU +
  opening stock movement) and `adjust_stock` (one audited path for stock in / return / damage /
  adjustment; refuses negative stock and missing notes).
- Server actions: products/actions.ts (createProduct), settings/actions.ts (add / rename / delete
  category; delete refused while products use it).
- Screens: Products list with search (name, SKU, barcode, size, colour), category filter, stock
  totals and low-stock colouring; Add product form (variants added or removed live); Settings →
  Categories manager.
- Verified: `scripts/verify.sh` passes: typecheck, lint, 8 unit tests (product validation), 22 e2e
  (smoke 10 + categories 2 + products 4 + list 1, desktop + Pixel 7). SQL functions tested with psql
  including failure paths. 360px screenshots: no horizontal scroll.
- features.json: P1-01, P1-02, P1-03 marked passing.
- Not done yet (P1-04 … P1-10): edit product, stock in/adjust screens (functions exist), stock
  history, labels, shop settings, Phase 1 acceptance test.
- Note for next session: adjust_stock is in the database but has no UI yet. Low-stock default is
  hard-coded to 3 in products/page.tsx until P1-09 reads settings.

## 2026-11-30 · Docs and workflow setup (before Phase 1)

- Added PROJECT.md, docs/features.json (feature list with pass/fail), this log, ADRs in docs/adr/,
- Added Playwright e2e smoke tests (e2e/smoke.spec.ts) and scripts/verify.sh.
- Verified: `scripts/verify.sh` passes (typecheck, lint, unit, 10 e2e tests on desktop + mobile).
- Next: P1-01 Categories manager. Waiting for the user's go-ahead for Phase 1.
- Not done yet: no GitHub remote (code only in the session container), no Neon project, no
  Cloudflare deploy. Local dev uses Postgres on localhost.

## 2026-11-30 · Phase 0

- Next.js 16 + Tailwind + shadcn (Base UI), Drizzle schema, create_invoice / cancel_invoice / next_sku
  SQL functions, Better Auth (sign-up disabled) + owner seed script, layout, PWA.
- Verified: next build, typecheck, lint; SQL functions tested with psql; login/nav tested with
  Playwright on `pnpm dev` and in the Workers runtime (`pnpm preview`).
- Worker bundle 1.88 MB gzip (free plan limit 3 MB).
- Fixed on the way: pg pool reused across Worker requests hung the 2nd request (local-Postgres path only);
  offline page moved from /offline.html to /offline (Cloudflare assets redirect .html).
