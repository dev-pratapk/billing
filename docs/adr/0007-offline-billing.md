# 0007 · Offline billing on the counter laptop

**Status:** Accepted in principle (2026-12-01). Build not started.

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
