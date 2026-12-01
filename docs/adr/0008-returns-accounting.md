# 0008 · How returns count in money, stock and reports

**Status:** Accepted (2026-12-01).

## Context
Phase 6 added returns: staff return some items from a paid bill, the stock goes back and the
customer gets a refund (P6-01). A review of the app after that change found three problems:

1. `cancel_invoice` put back the full sold quantity even when part of the bill had already been
   returned. Stock went up twice for the returned items, and the money was in effect refunded twice.
2. Dashboard, customer "total spent" and exports only looked at bills, so refunds never reduced sales.
3. The backup zip did not include the `returns` and `return_items` tables, so a restore would lose them.

## Decision
- **Refund amount:** each returned item refunds its paid share of the bill (line total × returned
  qty ÷ sold qty × grand total ÷ subtotal, half up to the paisa). It is worked out on the server
  (`src/lib/returns/calc.ts`) and checked again in `create_return`. Staff never type a refund amount.
- **No cancel after a return:** `cancel_invoice` refuses a bill that has any return (migration 0006).
  The bill page hides the cancel button and says why. To undo the rest, record a return for the
  remaining items.
- **Refunds count on the day they are given**, not on the bill date. A ₹1,000 bill on Monday with a
  ₹400 refund on Wednesday shows +₹1,000 on Monday and −₹400 on Wednesday. This matches the cash
  in the drawer each day.
- **Net sales everywhere money is summed:** dashboard sales cards, the 30-day line, payment split
  (refunds come off the refund mode), sales by category and top products (refunded items come off
  that item), top customers and customer "total spent". Bill counts still count bills.
  The sales cards say how much was refunded.
- **Average bill** stays sales ÷ bills before refunds, because it describes the bills made.
- **Exports:** new Returns CSV (one row per returned item, by return date). The backup zip
  includes `returns.csv` and `return_items.csv`.
- **Return window and refund permission** are owner settings (P6-02). The window is checked in the
  Server Action and again in `create_return`. "Owner only" is enforced once staff roles exist (P6-04).

## Rejected
- **Cancel puts back only the items not yet returned.** Possible, but the money side gets confusing
  (part refunded, the rest "cancelled"). One clear rule is easier for staff: returns, or cancel, not both.
- **Refunds on the bill's date.** Would change numbers for days already closed and would not match
  the cash counted that day.
- **Staff type the refund amount.** Easy to get wrong or abuse; the paid share is exact and checkable.

## Consequences
- A bill with returns stays "paid" forever; its net value is grand total minus its refunds.
- A refund given later never changes the numbers of the bill's own day; it shows on its own day.
- Exchange (P6-03) will be built as a return plus a new bill, so these rules apply to it unchanged.
