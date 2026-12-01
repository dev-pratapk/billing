# 0010 · Customer and bill screens: edit, WhatsApp per bill, returns view, cancel dialog

**Status:** Accepted (2026-12-01).

## Context
The review after Phase 6 found gaps in the everyday screens: customers could not be edited, the
customer page had no WhatsApp button per bill (PLAN 6.4, open item P4-01), returned bills looked
the same as untouched ones, there was no place to see all refunds, and cancel used the browser's
plain `confirm()` box.

## Decision
- **Customer edit:** name, address and notes can be changed from the customer page.
  **The phone number cannot**: it is how billing finds the customer, and bills keep pointing at
  the same customer row.
- **WhatsApp per bill on the customer page:** each paid bill has a WhatsApp button. Sending is one
  shared helper (`src/lib/bill-pdf/send-whatsapp.ts`) used by the bill page too: make the PDF, store
  it if needed, share sheet on phones, wa.me on laptops, record the send. The PDF library loads only
  when the button is pressed.
- **Returned bills are marked:** a RETURNED badge on the bill page and in bill lists. Lists show the
  net amount (bill minus refunds) with "of ₹<bill total>" under it. The bill page adds
  "Refunded" and "Net paid" lines.
- **Returns page** at `/bills/returns` (link on Bills): every return, newest first, with date
  filters, the total refunded and paging.
- **Cancel asks inside the app** with a dialog ("Keep the bill" / "Yes, cancel bill") that says
  what will happen. Big buttons, works the same on phones.

## Rejected
- **Editing the phone number.** Would need merging when the new number already belongs to another
  customer; not worth it for a small shop. A wrong number is fixed by billing under the right one.
- **A separate Returns item in the main nav.** The phone bottom bar has five slots already; returns
  are a bills topic, so the link lives on Bills.

## Consequences
- P4-01 is complete as written in PLAN 6.4.
- Any future "send bill" button should call `sendBillOnWhatsApp`, not copy its steps.
