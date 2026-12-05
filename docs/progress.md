# Progress log

Newest entry first. One entry per working session. Keep each entry short:
what changed, how it was verified, what's next, anything the next session must know.

---

## 2026-12-05 · Pipeline: checks, web deploy, desktop auto-update (ADR 0025)

- `.github/workflows/pipeline.yml`: verify.sh on a Postgres service + desktop tests on every push/PR; on
  main, deploy the web app (stops if production is missing database changes; `pnpm db:pending`, read
  only) and publish the desktop installer to a public releases repo. `db-migrate.yml`: apply production
  database changes, by hand only (type APPLY). Old hand-started `desktop.yml` removed.
- Desktop: fixed the self-updater (named ESM import of electron-updater was undefined, so updates never
  ran); installs a downloaded update after 3 minutes in the tray, or "Restart to update now"; checks hourly.
- Verified: desktop tests 13 pass (incl. updater loads inside Electron, install rule); `db:pending` on an
  up-to-date and an empty database; workflow YAML parses; change detection on sample file lists. The
  workflows themselves run on GitHub for the first time after the owner's setup (docs/deploy.md).
- Next: owner setup in docs/deploy.md; first desktop release; production migrations 0013–0022.

## 2026-12-04 · Desktop app D4: tray, daily backup file, update script (ADR 0024)

- Closing the window keeps the app in the tray (WhatsApp keeps sending); tray menu with status, Back up
  now, backups folder, Quit.
- Daily full backup zip in `Documents\VGR Boutique backups` with the owner's login (newest 30 kept);
  Settings → Export & backup shows "Backup on this laptop" in the desktop app.
- `desktop/update-desktop.cmd` (pull, build, silent install). Desktop app version 0.2.0.
- Verified: desktop tests 11 pass (backup with no login / staff / owner, keeps 30, made by itself after
  start; tray hides and shows the window). Real app in the desktop window: Back up now → 618 KB zip saved,
  card shows the time. `update-desktop.cmd` not run here (Windows only).
- Next: owner installs on the counter laptop and tries the ATPOS print, the WhatsApp QR and the tray.

## 2026-12-04 · Desktop app D3: WhatsApp sender inside the app (ADR 0024)

- Sender loop moved to `agent/src/sender.ts` (`startSender`), shared by the server program and the desktop
  app. 401 from the app now ends the loop with a clear reason (`ApiError`).
- Desktop: Settings → Print & WhatsApp → "Set up on this laptop" hands the key straight to the app (kept
  encrypted with `safeStorage`), starts again by itself after a restart, Turn off stops it and forgets the
  key and WhatsApp link. Main process is ESM now. sharp left out of the installer.
- Verified: desktop tests 8 pass (sender against a stand-in agent API: refused key forgotten, bill sent,
  restarts by itself, stops); real Baileys inside Electron reached WhatsApp and put the QR on the heartbeat;
  real app in the desktop window: Set up on this laptop → connected (test mode) → saved a bill with a phone
  → message with the bill link sent → Turn off stopped the laptop sender.
- Owner advice given: keep the ATPOS HL-300 for 80 mm, TVS BS-L100 Plus (or Zebra DS2208) scanner, A4
  sticker sheets now and a TSC TE244 label printer later.
- Next: D4 backup file and `update-desktop.cmd`; keep the app running in the tray when the window is closed.

## 2026-12-04 · Desktop app D2: print with no print window (ADR 0024)

- Desktop app: choose the 80 mm and A4 printer once (kept on the laptop), Test print, silent print through
  SumatraPDF (`pdf-to-printer`). Print calls only from the shop address.
- Web app: `printBlob(blob, size)` uses the desktop app when a printer is chosen for that size, else the
  print window as before (after Save, bill page, offline bills). Settings → Print & WhatsApp shows
  "This laptop's printers" inside the desktop app, the Chrome `--kiosk-printing` help in a browser.
- Verified: desktop tests 7 pass (printing into `VGR_PRINT_FAKE_DIR`, choice kept after restart); real app
  in the desktop window: chose printers, Test print, saved a bill with Print bill ticked → 80 mm PDF
  printed, no print window. Real printers not tried here (none in the container).
- Next: D3 WhatsApp sender inside the desktop app; D4 backup file and `update-desktop.cmd`.

## 2026-12-03 · Desktop app D1: Windows shell (ADR 0024)

- New `desktop/` package (Electron 38, own lock file): window on the live app, one copy, login kept,
  setup page for the shop address, outside links open in the browser, no-connection page that retries,
  starts with Windows, auto-update via `VGR_UPDATE_URL`. Hand-started workflow `.github/workflows/desktop.yml`
  builds the NSIS installer on Windows (NSIS needs Wine on Linux; the zip build works here).
- Verified: `desktop` typecheck; `xvfb-run -a npm test` (5 pass: real Electron against a local server);
  logged in to the real app inside the window, closed, reopened: still logged in on New Bill.
- Next: D2 silent print (printer per size), D3 WhatsApp sender inside the app, D4 backup file.

## 2026-12-03 · App structure clean-up (ADR 0023)

- Reviewed every screen on desktop and phone. Grouped sidebar with account menu; phone bottom bar with
  a More sheet; Stock is now a main place. Section tabs for Bills, Stock and Settings (Settings split
  into tabs). In-app confirm boxes replace browser confirms. Date picker shows "03 Dec 2026".
  Filters move to a bottom sheet on phones. Bill screen actions regrouped, bill link is Copy / Open.
- New shadcn parts: sheet, dropdown-menu, alert-dialog, tabs, popover, calendar, avatar, native-select
  (adds react-day-picker and date-fns, browser only).
- Fixed: New Bill scrolled sideways on phones (grid column without min-w-0).

## 2026-12-03 · A4 bill design P1 "Rose Royale" (ADR 0022)

- Owner confirmed P1. A4 bill (print, download, WhatsApp link PDF) rewritten in `src/lib/bill-pdf/render.ts`:
  pink header with colour logo, gold shop name, tagline, cards, item table, amount in words, grand-total box,
  script "Thank you", QR to the bill link, terms, signature. Long bills continue on more pages.
- New setting "Line under the shop name" (migration 0022, applied to local dev only; Neon production still needs 0013-0022).
- Tests: A4 unit tests, words tests, bill-share e2e now checks the PDF title.

## 2026-12-03 · UX polish from the owner-view review (ADR 0021)

- Looked at the screens on desktop and phone and fixed what got in the way. Owner said no to Tamil UI,
  GST, credit and blouse / advance bookings, so those stay out.
- Dashboard: sales vs yesterday/last week, profit (with how much of sales has a cost price), cash today,
  a short "below zero" notice with Set all to 0, not sold in 30 days, backup reminder (migration 0021).
- Products: full-width search, Low / Out of stock chips, Cards / List view. Bills: date chips, total of
  the filter, "Missing numbers". Customers: not seen in 30/60/90 days with a WhatsApp hello.
- New Bill: one-tap tiles of recently sold items, scan sound (with a button to mute), Log out asks first.
- Tests: e2e/ux-polish.spec.ts (10); smoke test accepts the Log out question.
- Pending for production: `pnpm db:migrate` (0013–0021).

## 2026-12-03 · 80 mm receipt design 12A (ADR 0020)

- Showed 12 bill mock-ups (A4, A5, 80 mm) with the owner's real logo; owner picked 12A for the counter.
- Receipt rebuilt: logo in greys for the thermal printer, embedded Manrope/Cinzel/Great Vibes (₹ sign),
  item table with variant and struck MRP, black TOTAL bar, payment, "You saved", QR to the bill link,
  staff first name. Same receipt from New Bill (after Save), the bill page and offline.
- Settings → Logo shrinks big files in the browser (owner's logo is 1.5 MB; limit is 500 KB).
- Fixed: Settings → Save shop details failed when the WhatsApp message was the standard one (empty in
  the database after migration 0020). The form now shows the standard message and saves it as empty.
- Checked in the real app: uploaded the owner's logo, printed VGR-4625 at 80 mm from the bill page.
- Pending: A4 / WhatsApp-link design (owner to choose), real print on the ATPOS HL-300.

## 2026-12-03 · Real WhatsApp test, nicer message

- Linked the shop's WhatsApp to the sender with an 8-letter code (WA_PAIR_PHONE); WhatsApp refused
  the code while the device was named "VGR Billing", so the sender now shows as "Chrome (Windows)".
  Test bills reached the customer. P8-16 passes.
- Message: new placeholders {shop}, {date}, {items}, {saved}; a line whose placeholder is empty is
  left out. New standard message with WhatsApp bold and emojis; Settings shows all placeholders and
  "Use the standard message". Migration 0020 moves shops still on the first message to the new one.
- Sender log no longer shows the Signal library's "Bad MAC / Failed to decrypt" noise.
- The bill link only opens where the app is reachable: in this test it was localhost. Opening a
  public tunnel from the cloud session was refused by the session's safety rules.
- Pending for production: `pnpm db:migrate` (0013–0020), deploy.

## 2026-12-01 · Print in the browser, WhatsApp link only (ADR 0019)

- Owner: "just send the link, no PDF" and "why an agent to print?". Printer agent removed.
- After Save, the laptop prints the bill itself in the background (print window skipped with Chrome
  `--kiosk-printing`, steps in Settings) and stores the A4 PDF so the link works at once.
- WhatsApp sender sends text only: the Settings message with the bill link (added if missing).
- Removed: printer.ts, pdf-to-printer, install-windows.ps1, Counter printer card and buttons, print
  jobs from Save. DB keeps the "print" kind for old rows.
- Tests: e2e/auto-send.spec.ts now checks one print on the laptop, the message with the link, the
  link opening the bill, not-on-WhatsApp, turning the sender off.

## 2026-12-01 · Automatic print and WhatsApp, no success page (ADR 0018)

- Owner asked: next bill straight after Save; print and WhatsApp by themselves, no page, no second tap;
  unofficial WhatsApp library is fine. WhatsApp sender on a VPS, printer agent on the Windows laptop.
- Bill screen: success page removed; a "Last bill" strip (number, total, printing / WhatsApp, stock
  below zero, Open bill). "After saving" ticks: Print bill (80 mm / A4) and Send bill on WhatsApp,
  remembered per device. Exchanges go back to a new bill. Offline: prints on the laptop at once
  (through the cached offline code, once per bill), WhatsApp queued at sync.
- DB (migration 0019): agents (key hash, state, QR), bill_jobs (queue, 5 attempts, final errors).
- API: one catch-all route /api/agent/[...path] (heartbeat, jobs/claim, jobs/<id>, jobs/<id>/pdf)
  with agent keys. Settings → Automatic print & WhatsApp (set up, key once, status, QR, failed jobs,
  Try again). Bill page: history + Counter printer 80 mm / A4 + WhatsApp again.
- agent/: Node program (Baileys 6.7.24 for WhatsApp, pdf-to-printer on Windows, same PDF code as the
  app), test mode, Windows auto-start script, systemd unit, README.
- 80 mm receipt now prints "Paid by" (it never showed the payment mode).
- Worker: four agent routes added ~290 KiB (each route handler repeats Drizzle + schema); merged into
  one route: 2,752 KiB gzip (limit 3 MB). Rule added to CLAUDE.md.
- Tests: agent runner unit tests; e2e/auto-send.spec.ts runs the real agent in test mode (print +
  WhatsApp files, bill link works, not-on-WhatsApp listed, turn off); older specs moved from the
  success page to the strip / bill page; offline test counts exactly one print.
- **Not tested here:** real WhatsApp (needs the shop phone to scan the QR) and a real printer.
  **Pending:** production `pnpm db:migrate` (0013–0019); set up the VPS and the laptop (agent/README.md).

## 2026-12-01 · Phase 8: shop setup, stock and counter extras (docs/phase-8-plan.md, ADRs 0015–0017)

Built every gap from docs/product-review.md except GST (#13) and credit/pay-later (#12), which the
owner asked to leave for now.
- Products (ADR 0015): import from Excel/CSV with a preview and plain reasons per row; sizes × colours
  in one go; maker's barcode per size/colour (billing and stock scan it); copy product; product photo.
- Labels: one table of sizes (A4 65/40/24, thermal rolls 50×25, 38×25, 2-across 38×25), remembered per
  device; Download PDF (jspdf in the browser); after stock in, "Print N labels".
- Stock (ADR 0016): purchase entry from a supplier bill in one call (stock in + latest cost price), list
  and detail, labels for the whole purchase; stock count kept on the device until applied, corrects only
  counted items; stock value cards for the owner.
- Counter (ADR 0017): split payment stored per mode in invoice_payments (back-filled), used by dashboard,
  day end, bill page, PDF, CSV and backup, works offline (mismatch → CHECK); hold bill on the device for
  2 days; add customer from Customers.
- DB: migrations 0013–0018. **Pending for production:** the owner runs `pnpm db:migrate` on Neon main.
- Tests: unit import, labels templates, split payment; e2e products-setup, labels-more, stock-tools,
  billing-extras; offline spec now syncs a split bill.
- verify.sh green on a fresh database (103 unit, 131 e2e). Worker 2,558 KiB gzip (limit 3 MB); the
  import reader, label PDF and stock-count screen load in the browser only.

## 2026-12-01 · Product review: a new owner's first session (docs/product-review.md)

- Walked an empty shop as a new owner on desktop and phone and fixed what got in the way: getting-started
  card, cash received → change, Stock screen lists, product card Labels/Edit, phone filters for Products
  and Bills, label MRP and centred code, pop-ups hidden in print, Settings jump links, two-column
  dashboard cards on phones, sticky bar borders, singular/plural words, forgot-password hint.
- Gaps that need the owner's decision are listed in docs/product-review.md (import, size × colour
  grid, maker barcodes, label PDF, purchase entry, stock count, split payment, credit, GST, hold bill).
- Tests: e2e/ui-helpers.spec.ts; updated selectors in edit-and-stock, phase5, paging tests.
  verify.sh green on a fresh database (89 unit, 116 e2e).

## 2026-12-01 · Offline billing on the counter laptop (Phase 7, ADR 0007)

- DB (migrations 0010–0012): offline_devices, bill_number_blocks, void_bill_numbers; invoices.client_id,
  offline_device_id, needs_review, review_note. SQL reserve_bill_numbers, sync_offline_invoice
  (idempotent, never refuses for money), retire_offline_device (voids unused numbers); create_invoice
  accepts client_id.
- API: /api/offline/device (owner on/off), /numbers, /snapshot, /sync.
- Browser: IndexedDB store (number + bill saved together), sync engine (oldest first, backoff, removes
  only after the server confirms), status bar, laptop data source for New Bill, offline success screen
  with local PDF, /offline-bill page, service worker keeps /offline-bill and opens it with no internet.
- Settings → Offline billing; Bills: CHECK badge + filter + Mark checked, Day end (owner, refuses while
  bills wait), Void numbers.
- Tests: unit (numbers, review); Postgres (reserve, sync, duplicate, wrong/used/other-device number,
  retire, late sync of a voided number); e2e/offline.spec.ts (offline bills, PDF, sync with same numbers,
  price change → CHECK, stock negative, duplicate retry, day end blocked, offline page, numbers run out,
  day-old copy, turn off → void numbers).
- Production check on the Workers preview: reload with no internet opens /offline-bill, bill saves, syncs.
- Worker size: was 3.07 MB gzip (over budget, jspdf and recharts in server code). Bill actions, the
  customer WhatsApp button, the offline success screen and dashboard charts now load browser-only:
  2.51 MB gzip.

## 2026-12-01 · Separate test database (ADR 0014)

- scripts/e2e-db.sh recreates the `_e2e` test database (refuses other names), migrates, seeds the owner.
- scripts/verify.sh: with .env.e2e it runs e2e on a fresh test database and its own server on :3100
  (NEXT_DIST_DIR=.next-e2e, BETTER_AUTH_URL for that port), then stops it. Dev data is untouched.
- Docs: README "Tests", CLAUDE.md commands and gotchas.

## 2026-12-01 · Staff logins and roles (P6-04, ADR 0013)

- user.role (owner/staff) and user.active (migration 0009; existing logins became owners).
- Settings → Staff logins: add staff, set a new password, turn a login off/on (sessions end at once).
  Turned-off logins are refused at sign-in. My account: change your own password.
- Owner only: Settings and its actions, Dashboard, exports/backup, logo changes, cancelling bills.
  Refunds and exchanges follow the Returns setting. Nav hides owner pages for staff; the server checks.
- seed:owner always sets owner + active.
- Tests: unit roles.test.ts; e2e/staff.spec.ts (add, limits, refund setting, own password, reset,
  turn off/on, no self turn-off).

## 2026-12-01 · Exchange (P6-03, ADR 0012)

- /bills/<id>/exchange: the New Bill screen in exchange mode. Pick items coming back (credit = paid
  share), scan new items, see "Customer pays" / "Give back", save once.
- SQL: create_exchange runs create_return (refund_mode 'exchange') and create_invoice in one
  transaction and links them (returns.exchange_invoice_id). Migrations 0007, 0008.
- saveBill and recordReturn now share builders with saveExchange (src/lib/billing/build-invoice.ts,
  src/lib/returns/build.ts); behaviour unchanged (billing/returns e2e pass).
- Dashboard payment split takes exchange credit off the new bill's payment mode.
- Bill pages show the link both ways; Returns list says "exchange credit".
- Tests: create_exchange in Postgres (links, stock both ways, refused and rolled back on a bad new
  bill); e2e/exchange.spec.ts (pay difference, give back, nothing left).

## 2026-12-01 · Shop logo (ADR 0011)

- Settings → Logo: upload (PNG/JPEG up to 500 KB, checked by file bytes), preview, change, remove.
  Route /api/settings/logo (GET/POST/DELETE, login required), stored in R2 under logo/.
- Bill PDFs (A4 and 80 mm) draw the logo; prepareBill adds it from R2.
- Tests: unit (file type check; logo drawn on both sizes, broken logo skipped); e2e logo.spec.ts
  (upload, preview, PDF has the image, bad files refused, remove, login required, and the bill
  prefix applies to the next bill only).

## 2026-12-01 · Customer and bill screens (ADR 0010)

- Customer page: edit name, address, notes (phone fixed); WhatsApp button for each paid bill.
- Bills: RETURNED badge and net amount in lists; bill page shows Refunded and Net paid.
- New Returns page /bills/returns (date filter, total refunded, paged), linked from Bills.
- Cancel bill asks in an app dialog instead of the browser confirm box.
- WhatsApp sending is one shared helper for the bill page and the customer page.
- Tests: e2e in returns.spec.ts (badges, net, Returns page, customer edit, WhatsApp from the
  customer page) and history.spec.ts (cancel dialog, Keep the bill).

## 2026-12-01 · Paged lists and app states (ADR 0009)

- Products (24 a page, newest first or A–Z, live search), bills and customers (50 a page) and a
  customer's bills are paged with "Showing x–y of n" and Previous / Next. Filters stay in the URL.
  The 200-row limit on bills and customers is gone.
- Label picker searches on the server and keeps picks across searches. Product page has
  "Print labels" (one label per piece in stock) and "Stock in / adjust" links.
- "Stock" button renamed "Stock in / adjust". Mobile product search box is full height again.
- Bills filter: one "Search" box with a placeholder instead of a long wrapping label.
- New: loading placeholders, error page with Try again, friendly not-found pages, global error.
- Tests: paging unit tests; e2e for bills/customers/products paging, label picker, not-found.

## 2026-12-01 · Phase 6 review fixes: returns in money, stock and reports

- Bug: cancelling a bill after a return put the returned stock back twice. `cancel_invoice` now
  refuses bills with returns (migration 0006); the bill page hides Cancel and explains.
- Dashboard: sales cards, 30-day line, payment split, categories, top products and top customers
  are net of refunds, counted on the day the refund was given. Cards show "₹x refunded".
  Negative-stock alert shows 5 rows, the rest behind "Show all", plus a link to stock in / adjust.
- Customer list and profile "total spent" are net of refunds.
- Exports: Returns CSV (/api/export/returns, button on Settings). Backup zip adds returns.csv and
  return_items.csv.
- ADR 0008 records these rules.
- Verified: e2e/returns.spec.ts (refund, cancel refused, dashboard/customer/CSV/backup, window).

## 2026-12-01 · Phase 5: dashboard, exports, backup

- Dashboard /dashboard: cards (today's sales and bills, this month, average bill), 30-day sales line,
  payment split and category sales (bars with values and table views), top 10 products, top customers,
  low stock and negative stock. Range: today, this week, this month, custom Kolkata dates.
  Numbers are SQL aggregates on paid bills only (src/lib/dashboard/queries.ts).
- Exports (login required): /api/export/bills, /api/export/items (IST date range), /api/export/stock,
  /api/export/backup (zip, one CSV per table, README; no login secrets). Links on Settings.
- Charts: recharts, client-only. Palette checked with the dataviz validator: the light palette passes
  every hard gate and gives a contrast WARN, so every chart has value labels and a table view.
- Verified on the Workers preview: 63 unit (CSV escaping, Kolkata boundaries, day helpers), 81 e2e
  (desktop + Pixel 7) in a clean run.
- Fixed while testing: a billing keyboard test raced with the scan result (now waits for the item).
- Worker script size: check before the next deploy (recharts is client-only, not in the Worker).
- Next: P4-01 decision (WhatsApp button per bill on the customer page), then deployment steps
  with the user (Neon dev branch, Cloudflare account, phone checks).

## 2026-12-01 · Phase 4: customers and bill history

- docs/phase-4-plan.md. Customers: list with search (name, phone), profile with totals and bill list.
  Bills: list with filters (date range in Kolkata days, payment, status, name/phone/bill no.), bill
  detail with download, print A4 / 80 mm, resend on WhatsApp (stores the PDF first if needed), cancel.
- Cancel calls `cancel_invoice` (stock back, logged). Cancelled bills stay listed, marked CANCELLED.
- Shared browser helpers in src/lib/bill-pdf/client.ts (download, print, upload).
- Verified on the Workers preview: 59 unit (incl. Kolkata day boundaries), 71 e2e (desktop + Pixel 7),
  plus the date-filter and resend check added afterwards (desktop).
- features.json: P4-02 passing. P4-01 NOT passing: the profile list has no WhatsApp button per bill as
  the plan says. The owner should decide whether to add it.
- Next: Phase 5 (dashboard, CSV export, backup), after P4-01 is decided.

## 2026-12-01 · Phase 3: bill PDF, public link, WhatsApp, print

- docs/phase-3-plan.md. Bill PDF in the browser with jspdf: A4 and 80 mm (src/lib/bill-pdf/render.ts).
  "Rs." instead of ₹ (standard PDF fonts have no rupee sign). Indian digit grouping.
- Success screen (bill-done.tsx, loaded client-only): builds the A4 PDF, stores it through
  POST /api/bills/[id]/pdf (login required, checks it is a PDF, R2 key bills/{year}/{invoice}.pdf),
  then enables Send on WhatsApp, Download PDF, Print A4, Print 80 mm. Bill link shown.
- Public link GET /b/[token] (no login): streams the PDF from R2; unknown or bad token 404, cancelled 410.
- WhatsApp: Web Share with the PDF where available (phones), otherwise wa.me with the Settings template
  and the bill link; whatsapp_sent_at recorded.
- Verified on the Workers preview: 55 unit (incl. message template, file names, WhatsApp numbers,
  money grouping), 67 e2e (desktop + Pixel 7) including bill-share.spec.ts. Sample PDFs checked as PNG.
- Worker script 2.32 MB gzip (free plan limit 3 MB). jspdf kept out of the Worker by loading the
  success screen client-only (it was 2.6 MB before that).
- Known gaps: print dialog not automated; Android Web Share not tested; the success screen does not
  yet have a bill history (Phase 4).
- features.json: P3-01 and P3-02 passing. P3-03, P3-04, P3-05 wait for phone and printer checks.

## 2026-12-01 · Build and test (Workers runtime)

- Production build: `next build` passes; OpenNext Workers bundle 2.01 MB gzip (free plan limit 3 MB).
- Full check against the Workers preview (`E2E_BASE_URL=http://localhost:8787 scripts/verify.sh`):
  43 unit + 55 e2e pass, including the real-database billing test.
- Test infrastructure, all dev-only:
  - `scripts/neon-http-shim.mjs`: a local stand-in for Neon's HTTP SQL endpoint, so the Workers preview
    runs the same neon-http driver as production. Enabled only by `NEON_HTTP_ENDPOINT` in `.dev.vars`.
  - `E2E_RELAXED_RATE_LIMIT=1` in `.dev.vars` relaxes sign-in limiting for the test run (ADR 0003).
- Found while testing: the pg `Pool` path inside Workers hangs with concurrent requests. It is only a
  localhost fallback and is not used in production. Production uses Neon HTTP.
- Not yet tested: a real Neon database (needs a `dev` branch and the connection string from the user).

## 2026-12-01 · Phase 2: billing (autonomous)

- Rules confirmed by the owner: grand total rounds to the nearest rupee, half up; % discount per
  line rounded to the paisa, half up; discounts capped, negative input refused. See docs/phase-2-plan.md.
- Calculation: `src/lib/billing/money.ts` and `calc.ts` (integer paise, pure). `verify-totals.ts`
  checks the totals on screen against the server's own calculation before saving.
- Server: `saveBill` (app/(app)/_actions/billing.ts) recalculates, refuses changed totals, then calls
  `create_invoice`. Negative stock is returned as a warning, not an error. Phone is normalised.
- New Bill screen (`/`): scan box (exact code + Enter), search, camera button (zxing, loaded only when
  used), cart with qty, rate, item discount ₹/%, custom items, customer by phone with history,
  walk-in, bill discount, payment, live totals, Save. Phone: totals and Save in a bottom bar.
  Shortcuts F2, F4, F8, Esc. Success screen with PDF / WhatsApp / Print marked Phase 3.
- Verified: `scripts/verify.sh` passes: typecheck, lint, 43 unit, 55 e2e (desktop + Pixel 7),
  including a real-database test of create_invoice and cancel_invoice (e2e/db-billing.spec.ts).
- Worker bundle: 1.85 MB gzip (free plan limit 3 MB).
- features.json: P2-01, P2-03..P2-07 passing. P2-02 NOT passing until the camera is checked on
  an Android phone over HTTPS.
- Known limits: a double-click on Save is blocked by the button, not by the database (a bill save is
  not idempotent yet). Dev-only: first use of each server action compiles, which can slow the first
  customer lookup.
- Next: Phase 3 (PDF, bill link, WhatsApp, print) after the user confirms Phase 2 on a phone.

## 2026-12-01 · Phase 1 (part 3): stock history, labels, shop settings, acceptance

- Stock history on the edit page (`?history=<variant>`): every movement, newest first, Asia/Kolkata
  time, user, bill number, running balance. Shows a warning if the balance does not match stock_qty.
- Labels page /products/labels: pick items and copies; A4 65-up (38.1 × 21.2 mm) and 50 × 25 mm
  thermal. CODE128 barcode per label (jsbarcode). Print-only CSS, app chrome hidden when printing.
  Fixed on the way: app wrapper min-height and page header pushed sheets onto extra pages.
- Shop settings: name, address, phones (normalised to 10 digits in `src/lib/phone.ts`), bill prefix,
  footer, WhatsApp template (must keep {bill_link}), default low-stock alert. Products page reads the
  low-stock default from settings now.
- Verified: `scripts/verify.sh` passes: typecheck, lint, 18 unit (incl. phone), 38 e2e (desktop + Pixel 7).
  Label PDF: 65 labels = 1 page, 66 = 2 pages (asserted in e2e).
- features.json: P1-07 and P1-10 passing. P1-08 and P1-09 NOT passing yet:
  - P1-08 needs a real scanner read of a printed label and a thermal printer check.
  - P1-09 needs logo upload to R2 (check on deployed Worker) and the bill-prefix rule (Phase 2).
- Next: Phase 2 (billing) once the user confirms the open items and the round-off / discount rules.
  Phase 2 needs `calc.ts` tests first (PLAN.md section 5).

## 2026-12-01 · Phase 1 (part 2): edit product, stock in and adjustments

- Migration 0003_update_product.sql: `update_product`. Edits name, category, prices, size, colour,
  threshold, active flags. Never changes stock. New colour rows get a new SKU at stock 0. Rows
  are deactivated, never deleted (bills and history point at them).
- Edit page /products/[id] (same form as Add product, in edit mode). Products list links to it.
- Stock screen /products/stock: scan box (exact barcode + Enter picks the variant at once), or find by
  name/size/colour. Kinds: Stock in, Customer return, Damaged / lost, Count correction (add or
  remove). Sign comes from the kind, not from typing a minus. Calls `adjust_stock`.
- Verified: `scripts/verify.sh` passes: typecheck, lint, 8 unit, 28 e2e (desktop + Pixel 7).
  update_product tested with psql (rename, price, new variant, duplicate refused, foreign id refused).
- features.json: P1-04, P1-05, P1-06 marked passing. P1-05's hardware-scanner step is simulated
  with keyboard input; needs a real scanner check from the user.
- Still open: P1-07 stock history, P1-08 labels, P1-09 shop settings, P1-10 acceptance.
- Note: the list still hides inactive products and colours with no way to show them again. Add a
  "Show inactive" filter when needed.

## 2026-12-01 · Phase 1 (part 1): categories, add product, product list

- Plan: docs/phase-1-plan.md (order of P1-01..P1-10, decisions, open questions).
- Migration 0002_product_functions.sql: `create_product` (atomic product + variants + SKU +
  opening stock movement) and `adjust_stock` (one audited path for stock in / return / damage /
  adjustment; refuses negative stock and missing notes).
- Server actions: products/actions.ts (createProduct), settings/actions.ts (add / rename / delete
  category; delete refused while products use it).
- Screens: Products list with search (name, SKU, barcode, size, colour), category filter, stock
  totals and low-stock colouring; Add product form (variants added or removed live); Settings →
  Categories manager.
- Verified: `scripts/verify.sh` passes: typecheck, lint, 8 unit tests (product validation), 22 e2e
  (smoke 10 + categories 2 + products 4 + list 1, desktop + Pixel 7). SQL functions tested with psql
  including failure paths. 360px screenshots: no horizontal scroll.
- features.json: P1-01, P1-02, P1-03 marked passing.
- Not done yet (P1-04 … P1-10): edit product, stock in/adjust screens (functions exist), stock
  history, labels, shop settings, Phase 1 acceptance test.
- Note for next session: adjust_stock is in the database but has no UI yet. Low-stock default is
  hard-coded to 3 in products/page.tsx until P1-09 reads settings.

## 2026-11-30 · Docs and workflow setup (before Phase 1)

- Added CLAUDE.md, docs/features.json (feature list with pass/fail), this log, ADRs in docs/adr/,
  .claude/ settings, hooks, rules, skills (/next-feature, /db-change, /deploy) and the spec-reviewer agent.
- Added Playwright e2e smoke tests (e2e/smoke.spec.ts) and scripts/verify.sh.
- Verified: `scripts/verify.sh` passes (typecheck, lint, unit, 10 e2e tests on desktop + mobile).
- Next: P1-01 Categories manager. Waiting for the user's go-ahead for Phase 1.
- Not done yet: no GitHub remote (code only in the session container), no Neon project, no
  Cloudflare deploy. Local dev uses Postgres on localhost.

## 2026-11-30 · Phase 0

- Next.js 16 + Tailwind + shadcn (Base UI), Drizzle schema, create_invoice / cancel_invoice / next_sku
  SQL functions, Better Auth (sign-up disabled) + owner seed script, layout, PWA.
- Verified: next build, typecheck, lint; SQL functions tested with psql; login/nav tested with
  Playwright on `pnpm dev` and in the Workers runtime (`pnpm preview`).
- Worker bundle 1.88 MB gzip (free plan limit 3 MB).
- Fixed on the way: pg pool reused across Worker requests hung the 2nd request (local-Postgres path only);
  offline page moved from /offline.html to /offline (Cloudflare assets redirect .html).
