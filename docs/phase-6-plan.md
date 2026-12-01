# Phase 6 plan

Decided so far (2026-12-01):
- Returns and exchange: money refund and stock return.
- SMS: skipped.
- Automatic WhatsApp: not built. One-tap send stays the way bills go to customers.

## Returns and exchange
Model (plan, not yet built):
- `returns` table: id, invoice_id, created_at, refund_amount, refund_mode (cash / upi / card), note,
  created_by. Never deleted.
- `return_items` table: return_id, invoice_item_id, qty. A bill item can be returned only up to the
  quantity still held on the bill (total qty minus already returned).
- Stock: each returned item is written as a `return` stock movement and added back to stock (the
  `return` type already exists in the stock movements enum).
- Refund amount is calculated from the bill's own line totals and discounts, not from today's price.
- Exchange: a return plus a new bill in one screen. The difference is charged or refunded. Both bills are kept.
- The bill itself keeps status `paid`. Returns are shown on the bill detail page with the remaining quantity.

Open decisions (owner):
1. Return window: how many days after the bill? (no limit / 7 / 15 / 30)
2. Who may refund: owner only, or staff as well? (needs staff roles, which is also Phase 6)
3. Refund in which modes: cash and UPI back, or cash only?
4. Are partly-used or damaged items refunded at full price, or not at all?

Staff roles (owner / staff) come with the returns approval rule, so they are built first in Phase 6.
