# 0019 · Print in the browser; WhatsApp sends the link only

**Status:** Accepted (2026-12-01). Changes part of ADR 0018.

## Context
ADR 0018 used two agents: a WhatsApp sender on a VPS (sending the bill PDF as a document) and a
printer agent on the Windows laptop. The owner asked to keep it simpler: "just send the link, no PDF;
the customer opens it and downloads the bill" and "why an agent to print the bill?".

## Decision
- **Printing happens in the browser** on the device that saved the bill, right after Save, in the
  background while the next bill is made (`after-save.tsx`). The print window is skipped when
  Chrome is started with `--kiosk-printing` (steps in Settings). Bills made on a phone are not
  printed at the counter; the bill page has Print A4 / Print 80 mm.
- The same background step stores the A4 PDF in R2, so the **bill link works at once**.
- **WhatsApp sends text only**: the Settings message with `{bill_link}` (the link is added at the end
  if the message lacks it). No document is attached. The sender stores the PDF itself only when the
  laptop could not (e.g. closed right after Save).
- Removed: the printer agent (`printer.ts`, `pdf-to-printer`, the Windows install script), print jobs
  from Save, the Counter printer card and buttons. The database keeps the `print` kind so old rows
  stay valid; nothing new is queued with it.

## Rejected
- **Keep the printer agent:** prints bills made on phones too, but it is one more program on the
  laptop to install and keep running, for a case the shop rarely needs.

## Consequences
- One program to run (the WhatsApp sender on the VPS).
- Silent printing depends on how Chrome is opened on the counter laptop.
- If the browser tab is closed within a second or two of Save, the print may not happen; the strip
  shows "could not print" only while the page is open. The bill page can print it any time.
