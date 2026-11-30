# Progress log

Newest entry first. One entry per working session. Keep each entry short:
what changed, how it was verified, what's next, anything the next session must know.

---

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
