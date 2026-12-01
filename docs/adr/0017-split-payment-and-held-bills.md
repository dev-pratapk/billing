# 0017 · Split payment, held bills, adding a customer directly

**Status:** Accepted (2026-12-01). Phase 8 (docs/phase-8-plan.md).

## Context
A customer often pays part cash and part UPI. A bill held only one payment mode, so the shop
picked one and the day-end cash count never matched. At a busy counter a customer also steps away
("one more saree") and the next customer waits, because the screen holds one bill. Customers could
only be created by billing them.

## Decision
- **Every bill keeps its money per mode** in `invoice_payments` (mode cash/UPI/card, amount > 0,
  each mode once per bill). A single-mode bill has one row; a split bill (`payment_mode = 'mixed'`)
  has two or three. Existing bills were back-filled with one row each (migration 0018); ₹0 bills
  have no rows.
- Rows are written **inside** `create_invoice` and `sync_offline_invoice` by one helper,
  `save_invoice_payments`, so a bill and its payments are saved together.
  - Online bills: the split must add up to the grand total, two or more modes. The server checks
    it again with the recalculated total (`src/lib/billing/payments.ts`, unit tested), and the SQL
    checks it a third time.
  - Offline bills: never refused for money (ADR 0007). A split that doesn't add up is saved as typed
    and the bill is marked "Check" with the reason.
- **Reports read `invoice_payments`:** payment split on the Dashboard and Day end (a split bill
  counts as a bill in each of its modes), the bill page, bill PDF ("Cash Rs.500 + UPI Rs.700"),
  sales CSV, and the backup (`bill_payments.csv`). The bills filter "UPI" also finds splits that
  include UPI; "Split" finds split bills only.
- **Screen:** a fourth button, Split, shows Cash/UPI/Card amounts, what is left to collect, and
  "Rest in UPI/Card" to fill the remainder. **Exchanges stay single-mode** (the money that changes
  hands is a difference; refunds of an exchange are taken off that one mode).
- **Hold bill:** "Hold" keeps the bill (items, customer, bill discount) in this browser's
  `localStorage` for 2 days and clears the screen; "Held (n)" lists them to Resume or Delete.
  Resuming while another bill is on screen holds that one first. A held bill is not a sale: no
  number, no stock change, nothing on the server; it gets a fresh bill id when resumed.
- **Add customer** from Customers (phone, name, address, notes). The phone is normalised like at
  billing; a number already saved shows "already saved as …" with a link to that customer.

## Rejected
- **Split amounts as columns on `invoices`** (cash_amount, upi_amount, card_amount): simpler for one
  query, but every report would need three sums and a new mode would need a migration.
- **Held bills on the server:** visible on every device, but they are not sales and would need
  their own cleanup; one counter laptop is the real use.
- **Split on exchanges:** rare, and the refund/difference maths would need per-mode credits.

## Consequences
- Migrations 0017 (table) and 0018 (helper, back-fill, updated `create_invoice` and
  `sync_offline_invoice`). Production needs `pnpm db:migrate` (pending, the user runs it).
- A held bill on one laptop is not visible on a phone. The Held list says "on this device".
- A ₹0 bill no longer counts as a bill in the payment split (it moved no money).
