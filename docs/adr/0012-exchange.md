# 0012 · Exchange = a return and a new bill, saved together

**Status:** Accepted (2026-12-01).

## Context
Customers often swap an item for a different size, colour or product (P6-03). The shop needs one
quick step at the counter, correct stock both ways, and only the difference in money to change hands.
Returns (ADR 0008) and bills (ADR 0004 numbering) already exist and must stay consistent.

## Decision
- **One screen, two records.** `/bills/<id>/exchange` reuses the New Bill screen with an "exchange"
  mode: pick what comes back from the original bill, then scan or search the new items.
  Saving calls `create_exchange`, which runs `create_return` and `create_invoice` **in one
  transaction**: if the new bill fails, the return is not saved either.
- **Credit, not refund.** The return is recorded with `refund_mode = 'exchange'` and its
  `exchange_invoice_id` points at the new bill. Its amount is the paid share of the returned items,
  as for any return. The new bill is a normal bill with its own gapless number and full prices.
- **Only the difference moves.** The screen shows "Customer pays ₹x" or "Give back ₹x"; the payment
  mode buttons choose how that difference is paid or given back, and that mode is stored on the new
  bill. The dashboard's payment split takes the credit off the new bill's mode, so each mode shows
  the real money in the drawer.
- **Same customer.** The new bill is always for the original bill's customer (walk-in stays walk-in);
  the server sets it, the screen only shows it.
- **Same rules as returns:** return window, nothing returned twice, paid bills only, and a bill with
  an exchange cannot be cancelled (ADR 0008).
- **Both bills show the link:** the original says "Exchanged · credit used on VGR-x"; the new bill
  shows "Exchange credit from VGR-y" and "Customer paid" / "Given back".

## Rejected
- **Editing the original bill.** Bills are never changed after saving; numbers and PDFs already sent
  on WhatsApp must stay true.
- **One mixed bill with negative lines.** Breaks "line total ≥ 0", the PDF and every report.
- **A store-credit balance on the customer.** Not asked for; a credit that is used at once is simpler.

## Consequences
- Net sales for the day are correct automatically: +new bill, −credit (ADR 0008 rules).
- Returns lists show exchange credits with the mode "exchange credit".
