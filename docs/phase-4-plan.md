# Phase 4 plan · Customers and bill history

| # | Feature | Pieces |
|---|---|---|
| P4-01 | Customers | `/customers`: search by name or phone, total spent, bill count, last visit. `/customers/[id]`: details, totals, bill list |
| P4-02 | Bills | `/bills`: filters (date range in Asia/Kolkata, payment mode, status, customer name/phone/bill no). `/bills/[id]`: items, totals; re-download PDF, print, resend on WhatsApp, cancel with confirmation |

## Decisions
- Day boundaries use Asia/Kolkata (+05:30) for filters and "today".
- Cancel calls `cancel_invoice` (restores stock, logs sale_cancel). Cancelled bills stay visible, marked CANCELLED, never deleted.
- Resend and reprint use the stored PDF when one exists (uploaded at save time); otherwise the PDF is built and stored first.
- Money totals on customer pages exclude cancelled bills.
- Lists are capped at 200 rows; pagination is a later addition if the shop needs it.
