# Architecture decisions

Short records of decisions that are not obvious from the code: what we chose, what we rejected and why.
Read the relevant ADR before changing the area it covers. To reverse a decision, add a new ADR that
supersedes the old one; don't edit history.

| # | Decision | Status |
|---|---|---|
| [0001](0001-single-nextjs-app-on-cloudflare.md) | One Next.js app on Cloudflare Workers, no separate backend | Accepted |
| [0002](0002-neon-http-and-sql-functions.md) | Neon HTTP driver; multi-step writes in SQL functions | Accepted |
| [0003](0003-auth-better-auth-no-signup.md) | Better Auth, email/password, no public sign-up | Accepted |
| [0004](0004-gapless-bill-numbers.md) | Gapless bill numbers from a counter row | Accepted |
| [0005](0005-no-cache-components-simple-sw.md) | Cache Components off; small hand-written service worker | Accepted |
| [0006](0006-bill-share-link.md) | Bill links via /b/{token}, not R2 presigned URLs | Accepted |
| [0007](0007-offline-billing.md) | Offline billing on the laptop: block-reserved numbers, idempotent sync | Accepted (Phase 7) |
| [0008](0008-returns-accounting.md) | Returns: paid-share refunds, no cancel after a return, refunds count on their own day | Accepted |
| [0009](0009-lists-paging-and-app-states.md) | Paged lists, newest-first products, loading / error / not-found pages | Accepted |
| [0010](0010-customer-and-bill-screens.md) | Customer edit (not phone), WhatsApp per bill, returned badges, Returns page, cancel dialog | Accepted |
| [0011](0011-shop-logo.md) | Shop logo in R2, PNG/JPEG checked by bytes, drawn on the bill PDF | Accepted |
| [0012](0012-exchange.md) | Exchange = a return (credit) and a new bill in one transaction; only the difference moves | Accepted |
| [0013](0013-staff-roles.md) | Owner and staff logins: owner-only pages and actions, turned-off logins can't sign in | Accepted |
| [0014](0014-separate-test-database.md) | e2e tests use a fresh `_e2e` database and their own test server | Accepted |
| [0015](0015-product-setup.md) | Product import (Excel/CSV), maker's barcodes, sizes × colours, copy, photo | Accepted |
| [0016](0016-purchases-and-stock-count.md) | Purchase entry in one call (stock in + latest cost), stock count kept on the device until applied, stock value | Accepted |
| [0017](0017-split-payment-and-held-bills.md) | Split payment stored per mode (`invoice_payments`) and used by every report; held bills on the device; add customer directly | Accepted |
| [0018](0018-automatic-print-and-whatsapp.md) | No success page; Print/WhatsApp ticks queue jobs; agents (Baileys on a VPS, silent print on the Windows laptop) do them | Partly changed by 0019 |
| [0019](0019-print-in-browser-whatsapp-link-only.md) | Print in the browser right after Save (Chrome kiosk printing); WhatsApp sends the bill link only; printer agent removed | Accepted |
| [0020](0020-receipt-design-12a.md) | 80 mm receipt design 12A: logo in greys, embedded fonts with ₹, QR to the bill link, big logos shrunk on upload | Accepted |
| [0021](0021-ux-polish.md) | Dashboard (profit, vs before, cash, dead stock, backup reminder), product filters and list, bill chips and totals, customers not seen, quick tiles and scan sound | Accepted |
| [0022](0022-a4-bill-p1.md) | A4 bill design P1 "Rose Royale": pink and gold, tagline, amount in words, QR to the bill link | Accepted |
| [0023](0023-app-structure.md) | App structure: grouped navigation, phone More sheet, section tabs, in-app confirm boxes, filters in a sheet, dd MMM yyyy date picker | Accepted |
| [0024](0024-desktop-app.md) | Windows desktop app: Electron window on the live app, keeps login, starts with Windows, auto-update, silent print to a printer per size, WhatsApp sender inside the app, tray, daily backup file | Accepted |
| [0025](0025-pipeline.md) | Pipeline: checks on every push; on main, web deploy (stops if production database changes are missing) and desktop releases to a public repo with self-update in the tray | Accepted |

Template for a new one: copy any file, keep the headings: Context, Decision, Rejected, Consequences.
