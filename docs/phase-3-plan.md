# Phase 3 plan · Bill PDF, bill link, WhatsApp, print

Goal (PLAN.md section 9): the bill reaches a test WhatsApp number from both Android and laptop.

| # | Feature | Pieces |
|---|---|---|
| P3-01 | Bill PDF | A4 and 80 mm layouts (PLAN section 7). Built in the browser with jspdf + autotable (keeps Worker CPU low). Uploaded through `POST /api/bills/[id]/pdf` to R2 at `bills/{yyyy}/{invoice_no}.pdf`; `pdf_key` saved. File name `VGR-0001_CustomerName.pdf` |
| P3-02 | Public bill link | `GET /b/[token]` streams the PDF from R2 with no login. Unknown or empty token → 404. Only this route is public (ADR 0006) |
| P3-03 | Send on WhatsApp | Android: Web Share API with the PDF file. Otherwise `wa.me/91XXXXXXXXXX?text=…` with the Settings template filled in. Records `whatsapp_sent_at` |
| P3-04 | Print | A4 and 80 mm from the success screen and from bill history (history comes in Phase 4; success-screen print now) |
| P3-05 | Acceptance | Needs the user's phone and a test WhatsApp number. Stays `passes: false` until confirmed |

## Decisions
- PDF is generated in the browser, not on the Worker (CPU limits on the free plan).
- The PDF is uploaded once per bill. Re-download uses the stored key; nothing is regenerated for the same bill.
- Public bill link: `/b/{share_token}` (64 hex chars, random, from create_invoice). Clearing `share_token` revokes it.
- Layout is one module (`src/lib/bill-pdf/`) with two templates, so the PDF and the print view never drift.
- WhatsApp number: 10 digits from the customer, prefixed 91. Invalid or missing customer → no WhatsApp button, only share/download.
- Message template: `settings.whatsapp_template` with {name}, {invoice_no}, {grand_total}, {bill_link}.
