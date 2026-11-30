# 0002 · Neon HTTP driver; multi-step writes in SQL functions

**Status:** Accepted (2026-11-30)

## Context
Workers can't keep TCP connections across requests. Neon's HTTP driver is plain `fetch`, works in
Workers and needs no pool. It does not support interactive transactions (`db.transaction()`).
Billing must be atomic: invoice, items, stock and movements together or not at all.

## Decision
- `getDb()` uses `drizzle-orm/neon-http` for Neon URLs.
- Any write that touches more than one row/table is a plpgsql function in a custom Drizzle
  migration, called with one `select fn(...)`. Example: `create_invoice`, `cancel_invoice`.
- `getDb()` also accepts a `localhost` URL and then uses `pg`, for offline local development only.
  In the Workers runtime that pool is not reused across requests (it hung the 2nd request).

## Rejected
- Neon WebSocket Pool / Hyperdrive + `pg`: real transactions, but more moving parts and connection
  handling inside Workers. Revisit if SQL functions become hard to maintain.
- Doing several queries from TS without a transaction: a failure halfway leaves stock wrong.

## Consequences
- Business rules for saving live partly in SQL. Keep them small and covered by tests against a real DB.
- Totals are computed in TS (`src/lib/billing/calc.ts`); SQL only re-checks they add up.
