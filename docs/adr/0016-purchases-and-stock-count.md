# 0016 · Purchase entry, stock count and stock value

**Status:** Accepted (2026-12-01). Phase 8 (docs/phase-8-plan.md).

## Context
Stock came in one item at a time on the Stock screen with a free-text note, so a supplier bill of
40 lines meant 40 saves and cost prices were never kept up to date. There was no way to count the
shelf and fix many items at once, and the owner could not see what the stock is worth.

## Decision
- **Purchase entry** (owner only, it shows costs): supplier, supplier bill no., bill date (not in
  the future), note, and lines (scan or find; scanning an item again adds 1; cost pre-filled from the
  item's last cost). Saved in **one call**, `create_purchase`:
  - `purchases` + `purchase_items` rows (never deleted; `restrict` on foreign keys);
  - each line adds stock with a `stock_in` movement linked by `stock_movements.ref_purchase_id`,
    noted "Purchase: <supplier>, bill <no>", so stock history shows where pieces came from;
  - each item's **cost price becomes the cost on this bill** (latest cost, not an average: simple
    to explain and what the owner checks against the next bill);
  - the same item twice on one bill is refused (add the quantities together).
  After saving, the purchase page offers "Print N labels" (`/products/labels?purchase=<id>`, one
  label per piece bought).
- **Stock count** (owner only): scan each piece (each scan +1) or type the number; the screen shows
  system vs counted and the difference. The count is kept in this device's `localStorage` until
  applied, so a reload or a dropped connection loses nothing; system numbers are refreshed when a
  saved count is reopened. **Apply** calls `apply_stock_count` once: only counted items are touched,
  each set to the counted number with an `adjustment` movement noted "Stock count" (items that
  match get no movement). The difference is worked out **in the database at apply time** (row lock),
  so a sale made during the count is not lost or counted twice.
- **Stock value** on the Stock screen (owner only): pieces in stock, value at selling price, value
  at cost, and how many in-stock items have no cost price (left out of the cost value and named so
  the owner knows the number is low). Items below zero are not counted as stock.

## Rejected
- **Weighted average cost.** More accurate for profit, but needs history the shop doesn't have and
  is hard to explain; latest cost is enough for "what is my stock worth".
- **Editing or deleting a purchase.** Stock already moved and may have sold. A mistake is fixed with
  a stock correction, like any other count difference.
- **Stock count kept on the server as a draft.** One counter at a time is the real use; the device
  is enough and needs no new tables. Counting the same items on two phones is not supported.
- **Count by "found more / found fewer"** (the old single-item correction) for many items: it asks
  the owner to do the subtraction. The count screen asks only what is on the shelf.

## Consequences
- New tables `purchases`, `purchase_items`; new column `stock_movements.ref_purchase_id`
  (migrations 0015, 0016). Production needs `pnpm db:migrate` (pending, the user runs it).
- Staff still use the simple Stock in form; purchases and counts are owner screens.
- Profit by cost (bills × cost price) can come later from the cost prices purchases now keep.
