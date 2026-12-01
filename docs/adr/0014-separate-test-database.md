# 0014 · End-to-end tests use their own fresh database

**Status:** Accepted (2026-12-01).

## Context
The e2e tests ran against the developer's own app and dev database. Every run added products, bills
and customers: after a few days the dev database had about 1,000 test products and 600 bills a day.
That made pages slow, made some tests depend on leftovers ("top 10 today"), and buried real dev data.

## Decision
- **A separate test database**, named in `E2E_DATABASE_URL` (in the git-ignored `.env.e2e`; template
  `.env.e2e.example`). Locally a Postgres database `vgr_e2e`; on Neon a branch made only for tests.
- **Fresh every run:** `scripts/e2e-db.sh` drops and recreates it, runs every migration and adds the
  test owner. It refuses any database whose name does not end in `_e2e`, so it can never wipe the dev
  or production database.
- **Its own test server:** `scripts/verify.sh` starts `next dev` on port 3100 with the test database,
  its own auth URL and its own build folder (`NEXT_DIST_DIR=.next-e2e`, so it runs beside a normal
  `pnpm dev`), warms the main pages, runs Playwright against it, and stops it.
- **Without `.env.e2e`** (or with `E2E_BASE_URL` set) verify works as before, against an app you run.
- Playwright runs one test at a time (ADR 0009 notes): the dev server compiles pages on first visit.

## Rejected
- **Deleting test rows after each test.** Bills are never deleted by design and bill numbers are
  gapless; a throw-away database is simpler and safer.
- **Running e2e on the production build (`pnpm preview`).** Closer to production but a slow build on
  every run; `pnpm preview` stays the check before each deploy.

## Consequences
- Each verify run starts from an empty shop (5 seed categories, one owner). Tests create what they need.
- The dev database is no longer filled by tests. Old test data already in it can be removed by
  recreating the dev database (ask first: it deletes everything in it).
