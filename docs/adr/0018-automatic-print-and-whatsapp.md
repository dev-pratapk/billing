# 0018 · Automatic print and WhatsApp after Save (agents)

**Status:** Accepted (2026-12-01). Printing and the WhatsApp PDF changed by ADR 0019 (print in the browser, WhatsApp sends the link only). Asked by the owner: "after a bill, the next bill at once; print and
WhatsApp happen by themselves; no page, no second tap; an unofficial WhatsApp library is fine."

## Context
After Save the counter showed a success page (Download PDF, Print, Send on WhatsApp, New Bill).
Every bill needed 2–3 extra taps, WhatsApp opened wa.me or the share sheet and still needed a tap
in WhatsApp, and printing showed the browser's print window. A browser cannot send WhatsApp
messages or print silently on its own, and the app runs on Cloudflare Workers, which cannot hold a
WhatsApp Web connection.

## Decision
- **No success page.** Save clears the screen for the next bill and focuses the scanner. The bill
  just saved shows in a one-line strip (number, total, "printing · WhatsApp on the way", any stock
  below zero, Open bill). The bill page keeps Download PDF, manual print and manual WhatsApp.
- **"After saving" ticks on the bill screen:** Print bill (80 mm / A4) and Send bill on WhatsApp,
  remembered per device. WhatsApp is queued only when the bill has a valid mobile number.
- **Jobs:** Save (and exchange) adds rows to `bill_jobs` (kind print/whatsapp, pending → working →
  done/failed, up to 5 attempts, "not on WhatsApp" is final). A retried save (same client id) does
  not queue twice. Queueing never fails the sale.
- **Agents** do the work, one Node program (`agent/`) with two roles chosen by its login key:
  - **WhatsApp sender on a server (VPS)** using **Baileys** (unofficial, linked as a WhatsApp Web
    device). The QR is shown in Settings for the shop phone to scan; the link is kept on the server.
    It renders the A4 PDF itself, stores it for the bill link, and sends it as a document with the
    Settings message as the caption, a few seconds apart.
  - **Counter printer on the Windows laptop**, printing with `pdf-to-printer` (no print window), so
    bills made on a phone also print at the counter. Started at Windows login by a scheduled task.
  - Both render the PDF with the app's own code (`src/lib/bill-pdf/render.ts`), so it matches.
- **Agent API** (`/api/agent/*`): heartbeat (state, QR), claim jobs (`FOR UPDATE SKIP LOCKED`; a
  job stuck in "working" for 5 minutes is given out again), report done/failed, store the PDF.
  Agents log in with a random key `vgra_…` (only its SHA-256 is stored), made and turned off by the
  owner in Settings. These routes are the one exception to "every route handler needs a user
  session" (like `/b/[token]`).
- **Settings → Automatic print & WhatsApp** (owner): set up each agent (key shown once), its
  status (online, linked/QR, printer found), bills waiting, and failed jobs with Try again. Each bill
  page shows its print/WhatsApp history with Print again / WhatsApp again.
- **Offline bills:** printed on the laptop at once from the cached offline code (the agent can't get
  them while the internet is down), and queued for WhatsApp when they sync.

## Rejected
- **WhatsApp Business Cloud API (official):** needs Meta business verification, approved templates
  and per-message cost; the owner chose the unofficial route.
- **Sender on the counter laptop:** no server cost, but WhatsApp would stop whenever the laptop is off.
- **Chrome kiosk printing (`--kiosk-printing`):** only for bills made on that laptop, and depends on
  how Chrome is started.
- **Keeping the success page with auto actions:** still a screen to dismiss before the next bill.

## Consequences
- **Risk the owner accepted:** WhatsApp may block a number used by an unofficial client. Mitigation:
  only bills to customers who gave their number, messages spaced 4–9 s, use a dedicated number.
- Two more things to run: the VPS (always on) and the laptop agent. Settings shows when either is off;
  jobs wait and go out when it is back.
- New tables `agents`, `bill_jobs` (migration 0019). Production needs `pnpm db:migrate`.
- Real WhatsApp and real printers are not tested automatically; the e2e test runs the real agent in
  test mode (PDFs written to a folder).
