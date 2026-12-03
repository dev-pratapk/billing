# 0021 · UX polish from the owner-view review

**Status:** Accepted (2026-12-03). After a review of the screens on desktop and phone. Tamil UI, GST,
credit and blouse / advance bookings were left out on the owner's word.

## Decision
- **Dashboard** (owner): one set of key numbers instead of the same count three times: sales with
  "▲ n% vs yesterday / last week / last month" (rupees when the old number is tiny), bills and
  average, **profit** (sold lines minus the item's cost price; says how much of sales has a cost
  price), **cash today** with UPI and card. "Below zero" is a short notice (the list folds away)
  with **Set all to 0** (a stock count adjustment) and Count stock. New list: **not sold in 30
  days** with the money tied up. **Backup reminder** when no backup was downloaded for 7 days
  (`settings.last_backup_at`, set by the backup download).
- **Products:** actions on their own row, the search box full width; filter chips All / Low stock /
  Out of stock; Cards / List view (list: 50 rows a page, one line per product).
- **Bills:** quick date chips (Today, Yesterday, This week, This month), a total of the paid bills
  in the filter (all pages), "Void numbers" renamed "Missing numbers".
- **Customers:** "Not seen in 30/60/90 days" with a WhatsApp hello per customer (opens WhatsApp
  with a short message; nothing is sent automatically).
- **New Bill:** an empty bill shows the 12 items sold most in the last 30 days as one-tap tiles
  (the newest items while the shop is new; online only); a scan sound (high beep added, low double
  beep not found; button to turn it off); Log out asks first.

## Rejected
- Weekly summary on WhatsApp (needs a scheduler and the sender running).
- PIN / auto-logout (needs a design for who unlocks and how staff share a laptop).
- Edit this bill (cancel and copy): returns and exchanges already cover most mistakes; a copy
  button can come later.

## Consequences
- Migration 0021 (`settings.last_backup_at`). Production needs `pnpm db:migrate`.
- Profit is only as good as the cost prices: the dashboard says how many sales it covers.
