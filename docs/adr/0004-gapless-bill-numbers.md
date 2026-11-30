# 0004 · Gapless bill numbers from a counter row

**Status:** Accepted (2026-11-30), supersedes "Postgres sequence" in the first PLAN.md draft

## Context
The plan said "Postgres sequence". In testing, a failed save used up a number (VGR-0001 skipped,
next bill VGR-0002). Shop owners and accountants expect bill numbers without gaps.

## Decision
`settings.last_invoice_seq` is incremented inside `create_invoice` with
`UPDATE ... RETURNING`. A failed save rolls it back. The row lock serialises concurrent saves,
which is fine for one shop. SKUs still use a sequence (`next_sku()`); gaps there don't matter.

## Consequences
- Never create bill numbers outside `create_invoice`.
- Changing the bill prefix keeps the counter (VGR-0012 → NEW-0013). Resetting the counter is a
  deliberate owner action, not automatic.
