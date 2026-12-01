# Phase 2 plan · Billing (counter sale)

Goal (PLAN.md section 9): scan 3 items, apply discounts, save. Stock goes down and the totals match
section 5 exactly.

Confirmed rules (owner, 2026-12-01):
- Grand total rounds to the nearest rupee, half up (₹10.50 → ₹11, ₹10.49 → ₹10).
- A % discount is worked out per line and rounded to the nearest paisa, half up, before adding up.
- Discounts can't be more than the amount they apply to (capped, not refused).
- Negative input is refused, not clamped.

## Order

| # | Feature | Pieces |
|---|---|---|
| P2-01 | Calculation module | `src/lib/billing/money.ts` (rupee ↔ paise), `calc.ts` (section 5). Unit tests written first |
| P2-02 | Scan and search into the cart | Scan box; exact SKU + Enter adds; same item again = qty+1; unknown code → "Add product?"; search by name/SKU/size/colour |
| P2-03 | Cart editing, manual items | qty +/−, rate, item discount ₹/%, remove; manual item (no stock) |
| P2-04 | Customer on the bill | Phone lookup (normalised), auto-fill name, last visit, total spent; walk-in |
| P2-05 | Bill discount, payment, Save | `saveBill` recalculates with calc.ts and refuses when the client's totals differ; `create_invoice`; warning on negative stock; success screen (PDF / WhatsApp / Print shown as "Phase 3") |
| P2-06 | Keyboard shortcuts | F2 scan, F4 customer, F8 save, Esc clear (confirms if cart not empty) |
| P2-07 | Acceptance | e2e: 3 items + discounts + save → stock down, totals exact. DB test of create_invoice and cancel_invoice on a real database |

## Decisions
- Money is integer paise in TypeScript. Database columns stay `numeric(10,2)`; values are sent as
  strings with 2 decimals.
- The server never trusts client totals: it recalculates, and only then calls `create_invoice`.
  `create_invoice` checks the sums again as a second line of defence.
- Bill number comes only from `create_invoice` (ADR 0004). A bill save is not retried automatically,
  so a double-click is blocked on the button, and a failed save leaves the cart as it was.
- Cancelling bills is Phase 4 UI; the database function is tested here (P2-07).
