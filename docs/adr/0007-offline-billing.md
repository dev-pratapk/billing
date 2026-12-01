# 0007 · Offline billing on the counter laptop

**Status:** Accepted (2026-12-01). Built in Phase 7 (docs/phase-7-offline-plan.md); build details below.

## Context
The shop loses internet sometimes. Owner decided: laptop only, at most one day offline, and every
offline bill must reach the server as soon as the connection returns. No bill may be lost.

## Decision
- **Device:** counter laptop only. Phones stay online-only.
- **Local store:** IndexedDB holds a snapshot of products, variants, prices, stock and customers,
  plus an outbox of unsynced bills. The snapshot refreshes whenever the app is online.
- **Bill numbers (block reserve):** while online, the server reserves a block of numbers for the
  laptop (for example 50). Offline bills use the next free number from the block. When a block is
  nearly used up and the laptop is online, a new block is reserved. Numbers in a block that are never
  used are recorded as `void` on the server, never silently skipped. The bill register shows them.
- **Idempotent sync:** every offline bill carries a client UUID. The server stores bills by that UUID,
  so retries after a dropped connection never create duplicates.
- **Sync rules:** the outbox syncs in order as soon as the server answers. Failures retry with backoff.
  A bill stays in the outbox until the server confirms it.
- **Totals on sync:** the customer already paid, so the server saves the bill even if the snapshot
  prices differ. The server records the price actually charged and sets `needs_review = true` when
  the recalculated totals differ. This replaces the "refuse changed totals" rule for synced offline bills only.
- **Stock on sync:** the offline sale is applied to stock as a movement. Stock may go negative, as today.
- **Customers offline:** new customers are created locally and merged by phone number on sync.
- **PDF and WhatsApp:** the PDF is drawn locally. It is uploaded when the bill syncs. One-tap WhatsApp
  needs the upload, so it waits for sync.

## Safety for the "no missed bills" requirement
- A status bar shows `Online`, `Offline (N bills waiting)`, or `Syncing`.
- The laptop refuses to close the day (end-of-day report) while the outbox is not empty.
- Outbox survives a browser or laptop crash (IndexedDB). A bill is only "done" when the server confirms it.
- Test cases: offline save, reconnect sync, duplicate retry, crash during sync, price change, new
  customer offline, stock going negative on sync, block reserve running out offline.

## Rejected
- Provisional numbers (renumber on sync): the printed bill number would change, so the customer's copy
  would not match the register.
- Phones offline: two devices selling offline would fight over stock and numbers. Not worth the risk.
- Two-day offline window: owner chose one day.

## Consequences
- The bill-number rule in ADR 0004 is kept: numbers still come from the server, reserved in blocks.
- Unused block numbers appear as `void` in reports. The owner must understand this.
- Largest change in the project so far. Build as its own phase after Phase 6 returns, or before if the owner prefers.

## Build details (Phase 7)
- **Who turns it on:** the owner, in Settings → Offline billing, on the laptop itself. Phones are
  never set up, so they stay online-only.
- **Reserved numbers are used only offline.** Online bills on the laptop still use the normal counter,
  so numbers stay close to time order and reserved numbers last. The laptop keeps at least 50 ready;
  blocks are not voided at day end. Unused numbers are voided only when offline billing is turned off
  for that laptop (`void_bill_numbers`, listed under Bills → Void numbers).
- **PDF upload is lazy:** a synced bill's PDF is stored the first time it is sent on WhatsApp or opened
  for sending (the existing send helper uploads when needed), not during sync.
- **Day end** is a page under Bills: today's money by payment mode. It refuses final numbers while
  this laptop has bills waiting.
- **One-day limit:** offline billing stops if the laptop's copy is more than 24 hours old.
- **needs_review** also covers a line whose price differs from the price at sync time, with a note.
- **Route handlers, not Server Actions, for offline:** `/api/offline/{device,numbers,snapshot,sync}`.
  Server Action ids change with every deploy; a laptop holding an older cached page must still be able
  to sync. Plain JSON with timeouts also suits the outbox.
- **Every bill has a client id, online too.** `saveBill` sends it and `create_invoice` returns the saved
  bill for a repeat id (migration 0012), so "Save" after a lost answer, online or later from the
  outbox, never makes a second bill.
- **When the laptop decides it is offline:** the browser says offline, or a server call fails. A failed
  online save does not silently switch: it says "Tap Save again to keep this bill on the laptop".
- **"Ready" means ready:** the status bar says "offline billing ready" only after the offline screens'
  code is loaded in the tab (one shared lazy import, `src/lib/offline/screens.ts`), so it works if the
  internet drops next. If that code still can't load, a plain "Bill saved on this laptop" screen shows.
- **Stock shown offline** is the copy's stock minus what waiting offline bills sold.
- **Reload with no internet** needs the production service worker, so the e2e suite (dev server) can't
  cover it. Checked on the Workers preview build (2026-12-01): worker active, /offline-bill kept within a
  second, reloading /bills with no internet opened the offline bill screen, a bill saved (VGR-1696) and
  synced on reconnect. Repeat this check before a deploy that touches offline code.
- **Worker size:** PDF code (jspdf) and charts (recharts) load in the browser only (`ssr: false`
  wrappers), which brought the Worker from 3.07 MB to 2.51 MB gzip (free plan limit 3 MB).

