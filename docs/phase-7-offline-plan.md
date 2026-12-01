# Phase 7 plan: offline billing on the counter laptop

Design: ADR 0007 (owner approved: laptop only, at most one day offline, sync as soon as online,
no missed bills, block-reserved bill numbers). This file is the build plan.

## How it works for staff
1. Once, the owner opens **Settings → Offline billing** on the counter laptop and taps
   **Use this laptop for offline billing**. The laptop gets a name ("Counter laptop"), a set of
   reserved bill numbers and a copy of products, prices, stock and customers.
2. While online, nothing changes: New Bill saves to the server as today. The laptop's copy refreshes
   every few minutes and after every bill.
3. If the internet drops, a red bar says **Offline**. Saving a bill on New Bill stores it on the
   laptop with the next reserved number, prints / downloads the PDF from the laptop, and the bar says
   **Offline · 3 bills waiting**. If the page is reloaded with no internet, the laptop opens the
   offline bill screen (same screen, works without the server).
4. When the internet is back, the bar says **Syncing**, then **Online**. Every waiting bill is saved
   on the server with the same number. WhatsApp works once a bill is synced.
5. **Day end** (on Bills) shows today's money. It refuses to show final numbers while this laptop
   still has bills waiting.

## Bill numbers
- The laptop keeps at least 50 reserved numbers ready (`reserve_bill_numbers`). Reserving moves the
  shop counter forward, so phones and online bills never reuse them.
- Online bills on the laptop use the normal counter (numbers stay close to time order). Only offline
  bills use reserved numbers, so they last long and few are ever wasted.
- If the laptop runs out offline: "No offline bill numbers left. Connect to the internet." (needs
  more than ~50 offline bills before reconnecting; a day at this shop is fewer).
- When the owner turns offline billing off for a laptop (or replaces it), its unused reserved numbers
  are written to `void_bill_numbers`. Bills → Void numbers lists them, so every number is accounted for.

## Server pieces
- Tables: `offline_devices`, `bill_number_blocks` (device, from, to), `void_bill_numbers`.
- `invoices`: `client_id` (unique, from the laptop), `needs_review`, `review_note`, `offline_device_id`.
  Offline bills keep the time they were made as `invoice_date`.
- SQL: `reserve_bill_numbers(device, count)`, `sync_offline_invoice(payload, user)` (idempotent by
  `client_id`; the number must be in this device's blocks and unused; stock movement as a sale),
  `retire_offline_device(device)` (voids unused numbers).
- Routes (login required): `POST/DELETE /api/offline/device` (owner), `GET /api/offline/snapshot`,
  `POST /api/offline/numbers` (top up), `POST /api/offline/sync`.
- Sync checks totals with calc.ts. A bill is **never refused for price**: if the totals don't add up
  or a price differs from today's price, it is saved with `needs_review` and a note. Bills show a
  CHECK badge; the owner taps **Mark checked**.

## Browser pieces
- IndexedDB (`vgr-offline`): device, snapshot, reserved numbers, outbox. Survives a crash or reload.
- Sync engine: oldest first, one at a time, removes a bill only after the server confirms;
  retries with backoff (5 s → 5 min); runs on load, on `online`, every minute, and after each save.
- Status bar on every page of a set-up laptop.
- New Bill gets a data source: server (default) or laptop (offline). Scan, search, customer lookup and
  save read the laptop copy when offline.
- `/offline-bill`: a page that needs no server; the service worker keeps it and its files, and opens
  it for any page that fails to load with no internet.
- Snapshot older than 24 hours: offline billing stops with "The laptop copy is more than a day old.
  Connect to the internet." (the one-day limit).

## Tests
Unit: number allocation, outbox order, review check. Postgres: reserve, sync (duplicate, wrong
number, used number, other device's number, price change), retire (voids). e2e with
`context.setOffline`: offline save → bar shows waiting → reconnect → synced with the same number;
duplicate sync; new customer offline; stock negative after sync; numbers running out; day end blocked.
