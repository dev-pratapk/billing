# VGR Boutique – Billing & Inventory Web App: Build Plan

Spec for building with coding assistant. Put this file in the repo root as `PLAN.md`, then build phase by phase.

**Architecture in one line:** one Next.js app (frontend and backend together) → Neon Postgres for data → Cloudflare Workers for hosting → Cloudflare R2 for files. There is no separate backend service.

---

## 1. Business context

- **Shop:** VGR Boutique, Service Road, Trichy–Chennai Rd, Veppur, Tamil Nadu 606304
- **Phones:** 9787698830, 7092510256
- **Sells:** Women's wear (sarees like Kanchi cotton, everyday outfits), hair scrunchies, custom gift hampers and bouquets
- **Scope now:** Counter billing only. Online orders are out of scope.
- **Users:** Owner plus maybe 1–2 staff. Not technical, so the UI must be simple and use big buttons.
- **Devices:** Must work on both a laptop/desktop with a USB/Bluetooth barcode scanner and an Android phone (camera scan). Build mobile-first and responsive.

## 2. Core features

1. **Billing (POS):** Scan or search items, edit qty/rate, item and bill discounts, payment mode, PDF bill
2. **Customers:** Phone-based lookup and auto-fill, purchase history, total spent
3. **Products & inventory:** Products with size/colour variants, a barcode per variant, stock in/out, low-stock alerts, label printing
4. **Dashboard:** Sales, bills, top products, low stock, top customers, payment split
5. **WhatsApp bill sending:** One-tap in Phase 1. Fully automatic through the WhatsApp Business API in Phase 2.

## 3. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 16 (App Router) + TypeScript**, `cacheComponents: false` | Frontend and backend in one app: pages, Server Actions and Route Handlers. No separate API server |
| UI | Tailwind CSS + shadcn/ui | Clean, mobile-friendly |
| Database | **Neon** (serverless Postgres) | Free tier, cloud data shared by phone and laptop, branching (`main` for live, `dev` for development) |
| DB driver / ORM | `@neondatabase/serverless` (HTTP) + **Drizzle ORM** + `drizzle-kit` | Works inside Cloudflare Workers, typed queries, SQL migrations |
| Auth | **Better Auth** (email + password, Drizzle adapter) | Runs inside the Next.js app, sessions stored in Neon |
| File storage | **Cloudflare R2** (bucket `vgr-files`) | Bill PDFs and logo. Free tier, no egress fees |
| Hosting | **Cloudflare Workers** via `@opennextjs/cloudflare` | HTTPS out of the box (camera needs HTTPS), custom domain optional |
| Secrets | `wrangler secret put` (prod), `.dev.vars` / `.env.local` (local) | Keys never reach the browser |
| Barcode generate | `jsbarcode` (CODE128) | Works with any scanner |
| Barcode scan (camera) | `@zxing/browser` or `html5-qrcode` | Phone camera fallback |
| Barcode scan (hardware) | Keyboard-wedge input listener | USB/Bluetooth scanners type the code and press Enter |
| PDF | `@react-pdf/renderer` (generated in the browser) | Bill PDF. Generating on the client keeps Worker CPU low |
| Charts | `recharts` | Dashboard |
| Validation | `zod` | Validate every Server Action / Route Handler input |
| PWA | `app/manifest.ts` + a small hand-written `public/sw.js` | "Install" on the phone home screen. Pages and data always come from the network (billing needs live data); only build assets are cached, plus an `/offline` notice |

### Architecture rules

- **All database access happens on the server only** (Server Components, Server Actions, Route Handlers). `DATABASE_URL` is never exposed to the client and never prefixed with `NEXT_PUBLIC_`.
- **Every Server Action and Route Handler checks the session first** (a shared `requireUser()` helper). This replaces Supabase RLS: the browser never talks to the database directly.
- Use the default Node.js runtime with `nodejs_compat`. **Do not** add `export const runtime = 'edge'` anywhere (OpenNext on Cloudflare does not support it).
- R2 is accessed through the Worker binding (`getCloudflareContext().env.FILES`), not S3 keys.
- Neon branches: `main` = production data, `dev` = local development. Never point local dev at `main`.
- Cache Components is turned off: every screen is per-user, live data, so plain dynamic rendering is simpler.
- `getDb()` uses Neon's HTTP driver for Neon URLs and `pg` only for a `localhost` URL (offline local development).

### Cost note

- Neon free tier and R2 free tier are enough for one shop.
- Cloudflare Workers **free** plan has a 3 MB compressed script limit and a low CPU limit per request.
  Phase 0 result: **1.88 MB gzip**, so the free plan fits for now. Re-check the size after each phase
  (`pnpm exec wrangler deploy --dry-run`). If it passes ~2.8 MB, or requests start failing with CPU-limit
  errors, move to **Workers Paid ($5/month)**.

## 4. Database schema (Neon / Postgres, managed with Drizzle)

Better Auth creates its own tables (`user`, `session`, `account`, `verification`). App tables below reference `user.id` (text).

```sql
-- Shop settings (single row)
settings (
  id int primary key default 1,
  shop_name text, address text, phone1 text, phone2 text,
  logo_key text,                -- R2 object key
  bill_prefix text default 'VGR',
  last_invoice_seq int default 0, -- gapless bill counter, incremented inside create_invoice
  bill_footer text,             -- e.g. "Thank you! Visit again"
  whatsapp_template text,       -- see section 8
  low_stock_default int default 3,
  gst_enabled boolean default false, gstin text   -- future use
)

categories ( id uuid pk default gen_random_uuid(), name text unique )   -- Saree, Kurti, Scrunchie, Hamper...

products (
  id uuid pk, name text not null, category_id uuid fk,
  description text, is_active boolean default true, created_at timestamptz default now()
)

product_variants (
  id uuid pk, product_id uuid fk,
  size text, color text,                 -- nullable (e.g. scrunchie has no size)
  sku text unique,                       -- e.g. VGR000123
  barcode text unique,                   -- same as sku by default (CODE128)
  mrp numeric(10,2), selling_price numeric(10,2), cost_price numeric(10,2),
  stock_qty int default 0,
  low_stock_threshold int,               -- null → use settings default
  is_active boolean default true
)

customers (
  id uuid pk, name text, phone text unique not null,   -- store as 10 digits
  address text, notes text, created_at timestamptz default now()
)

invoices (
  id uuid pk, invoice_no text unique,     -- VGR-0001
  invoice_date timestamptz default now(),
  customer_id uuid fk null,               -- walk-in allowed
  subtotal numeric(10,2),                 -- sum of line totals after item discounts
  bill_discount_type text check (in 'amount','percent'), bill_discount_value numeric(10,2),
  bill_discount_amount numeric(10,2),
  round_off numeric(10,2), grand_total numeric(10,2),
  payment_mode text check (in 'cash','upi','card','mixed'),
  status text default 'paid' check (in 'paid','cancelled'),
  pdf_key text,                           -- R2 object key, e.g. bills/2026/VGR-0001.pdf
  share_token text unique,                -- random, unguessable; public link = /b/{share_token}
  whatsapp_sent_at timestamptz,
  created_by text fk → user.id
)

invoice_items (
  id uuid pk, invoice_id uuid fk, variant_id uuid fk null,  -- null = custom/manual item
  item_name text,                          -- snapshot name (with size/colour)
  mrp numeric(10,2),                       -- snapshot MRP, for "You saved ₹X"
  qty int, rate numeric(10,2),
  discount_type text, discount_value numeric(10,2), discount_amount numeric(10,2),
  line_total numeric(10,2)
)

stock_movements (
  id uuid pk, variant_id uuid fk,
  type text check (in 'stock_in','sale','sale_cancel','return','damage','adjustment'),
  qty_change int,                          -- +ve in, -ve out
  ref_invoice_id uuid null, note text,
  created_at timestamptz default now(), created_by text fk → user.id
)
```

**Rules**
- **Atomic billing:** Create one Postgres function `create_invoice(payload jsonb, user_id text)` (plpgsql, added as a custom Drizzle migration) that, in a single transaction, does all of this:
  - generates the next invoice number
  - upserts the customer by phone
  - inserts the invoice and its items
  - decrements `stock_qty`
  - writes `stock_movements`

  The `saveBill` Server Action validates the payload with zod, checks the session, then runs `select create_invoice($1, $2)`. Keeping the logic in one SQL function means it stays atomic even over Neon's HTTP driver (which has no interactive transactions).
- **Cancelling a bill:** same pattern, a `cancel_invoice(invoice_id, user_id)` function sets the status to `cancelled`, restores stock, and logs `sale_cancel`. Never hard-delete bills.
- **Stock can go negative** with a warning (don't block the sale at the counter). Show it on the dashboard as "fix stock".
- **Invoice number:** gapless counter `settings.last_invoice_seq`, incremented inside `create_invoice` and formatted `{prefix}-{0001}`. A failed save rolls the counter back, so bill numbers never skip (a Postgres sequence would leave gaps). SKUs use a sequence (`next_sku()`), gaps there don't matter.
- **Access control:** No public signup. The owner account is created by a seed script (`pnpm seed:owner`). Every server entry point calls `requireUser()`. The only unauthenticated route is the bill share link `/b/[token]`.

## 5. Calculation logic (must be exact)

```
For each item:
  gross            = qty × rate
  item_discount    = (type=percent) ? gross × value/100 : value   (cap at gross)
  line_total       = gross − item_discount

subtotal           = Σ line_total
bill_discount      = (type=percent) ? subtotal × value/100 : value (cap at subtotal)
after_discount     = subtotal − bill_discount
grand_total        = round(after_discount)           -- nearest rupee
round_off          = grand_total − after_discount
```
- All money uses 2-decimal math. Avoid float bugs by working in paise integers internally.
- Put this in one shared module (`lib/billing/calc.ts`) used by both the New Bill screen and the `saveBill` Server Action. The server recalculates and rejects the bill if the totals differ from what the client sent.
- The bill shows: MRP (if > rate), qty, rate, item discount, line total, subtotal, bill discount, round off, **Grand Total**, and "You saved ₹X" (total of MRP difference plus all discounts).

## 6. Screens

### 6.1 Login
- Better Auth email/password. One owner account; staff accounts later.

### 6.2 New Bill (home screen, most important)
- **Scan box** always focused. A hardware scanner types the barcode and presses Enter, which adds the item. Scanning the same item again does qty +1.
- **Camera scan** button opens the camera scanner (for phones).
- **Search** by product name, SKU, size or colour.
- **Manual item** button for custom hampers and bouquets: free-text name, rate, qty, no stock tracking.
- **Cart table:** item, qty (+/−), rate (editable), item discount (₹/% toggle), line total, remove.
- **Customer section:** Type the phone number. If the customer exists, auto-fill the name and show "Last visit / total spent". If new, enter the name. "Walk-in" skip option.
- **Bill discount:** ₹/% toggle.
- **Payment mode** buttons: Cash / UPI / Card.
- **Totals panel:** sticky at the bottom on mobile, right side on desktop.
- **Save Bill** opens a success screen with the buttons:
  - **Send on WhatsApp**
  - **Download PDF**
  - **Print** (A4 / 80mm thermal)
  - **New Bill**
- Keyboard shortcuts (desktop): `F2` focus scan, `F4` customer, `F8` save, `Esc` clear.
- The cart lives in client state (a client component); only search, customer lookup and save go to the server.

### 6.3 Products & Stock
- Product list with search and category filter. Shows total stock across variants.
- **Add/Edit product:** name, category, description. Add variants (size, colour, MRP, selling price, cost price, opening stock, low-stock threshold). SKU and barcode are auto-generated.
- **Stock In:** pick or scan a variant, enter the qty and a note (supplier / bill no.). Logs a `stock_in` movement.
- **Adjust stock:** damage / return / correction, reason required.
- **Stock history** per variant (from `stock_movements`).
- **Print labels:** select variants and the number of copies, then print.
  - Each label has: shop name, product name, size/colour, price, barcode.
  - Templates: A4 65-up sticker sheet (38.1×21.2 mm) and 50×25 mm thermal label. Use CSS `@page` sizes.

### 6.4 Customers
- List with search by name or phone.
- Customer page: details, total spent, number of bills, last visit, bill list. WhatsApp button for each bill.

### 6.5 Bills (history)
- Filters by date range, customer, payment mode, status.
- Open a bill, then re-download the PDF, resend on WhatsApp, reprint, or cancel (with confirmation).

### 6.6 Dashboard
- **Cards:**
  - Today's sales
  - Today's bills
  - This month's sales
  - Average bill value
- **Charts:**
  - Sales over the last 30 days (line)
  - Payment mode split (Cash/UPI/Card)
  - Sales by category
- **Lists:**
  - Top 10 products (qty and ₹) for the selected period
  - Low-stock items (stock ≤ threshold)
  - Negative-stock items
  - Top customers
- Date range filter: Today / This week / This month / Custom.
- All dashboard numbers come from SQL aggregates in Server Components (no client-side summing of all bills). Use `Asia/Kolkata` for "today" / "this month".
- **Export CSV:** bills, items sold, stock list (Route Handlers that stream CSV).

### 6.7 Settings
- Shop details, logo upload (to R2), bill prefix, bill footer, WhatsApp message template, default low-stock threshold, categories manager.
- **Backup:** "Export all data" (JSON/CSV zip). Neon also keeps restore history, but this export is the owner's own copy.

## 7. Bill PDF format
- Header: logo, **VGR Boutique**, address, both phone numbers
- Bill no., date and time, customer name and phone
- Items table → totals block (as in section 5) → "You saved ₹X"
- Payment mode, footer message, "Thank you! Visit again"
- Two layouts: **A4** and **80 mm thermal**
- File name: `VGR-0001_CustomerName.pdf`

## 8. WhatsApp bill sending

### Phase 1: One-tap (free, build first)
1. After saving, generate the PDF in the browser and upload it through a Route Handler (`POST /api/bills/[id]/pdf`) that writes it to R2 under `bills/{yyyy}/{invoice_no}.pdf` and stores `pdf_key`.
2. The public bill link is `https://<app>/b/{share_token}`. That Route Handler looks up the token and streams the PDF from R2. The link never expires and can be revoked by clearing the token (R2 presigned URLs max out at 7 days, so don't use them for customer links).
3. "Send on WhatsApp" behaves differently by device:
   - **Android/mobile:** Use the Web Share API (`navigator.share({ files: [pdfFile] })`) so the user picks WhatsApp and the PDF goes as an attachment.
   - **Desktop / fallback:** Open `https://wa.me/91XXXXXXXXXX?text=...`. The message has the bill summary and the bill link, and the chat opens directly to the customer's number.
4. Message template (editable in Settings):
   ```
   Hi {name}, thank you for shopping at VGR Boutique!
   Bill No: {invoice_no} | Amount: ₹{grand_total}
   View your bill: {bill_link}
   ```
5. Record `whatsapp_sent_at`.

### Phase 2: Fully automatic (WhatsApp Business Cloud API, paid)
- **Prerequisites (owner's side):**
  - Meta Business account and verification
  - A dedicated phone number (it can't also be used in the normal WhatsApp app)
  - An approved **utility** message template with a document header
- A server-only function `sendWhatsAppBill(invoiceId)` (called from the `saveBill` Server Action, or a Route Handler for resend) that builds the bill link and calls the WhatsApp Cloud API `messages` endpoint with the template and the document.
- Settings toggle: "Auto-send bill on WhatsApp after save". On failure, fall back to the Phase 1 button.
- Meta charges per message. Check current pricing on Meta's site before enabling.
- Keep the API token only as a Cloudflare secret (`wrangler secret put WHATSAPP_TOKEN`), never in client code.

## 9. Build phases (give these to coding assistant one at a time)

**Phase 0: Setup** ✅ done (see README.md for running it)
- Next.js + TS + Tailwind + shadcn, OpenNext Cloudflare adapter + `wrangler.jsonc` (R2 binding `FILES`), Neon project with `main` and `dev` branches, Drizzle config + full schema migration from section 4 (including `create_invoice` and `cancel_invoice`), Better Auth with owner seed script, `requireUser()` helper, layout with sidebar (desktop) / bottom nav (mobile), PWA.
- First deploy to Cloudflare and note the bundle size.
- ✅ Done when: login works on the deployed `*.workers.dev` URL and the app installs on a phone.

**Phase 1: Products & inventory**
- Categories, products and variants CRUD (Server Actions), auto SKU/barcode, Stock In, adjustments, stock history, label printing.
- ✅ Done when: you can add a saree with 3 colours, print its labels, and the stock shows correctly.

**Phase 2: Billing**
- New Bill screen, hardware and camera scan, manual items, discounts, customer lookup, `saveBill` Server Action → `create_invoice`, stock deduction.
- ✅ Done when: scanning 3 items + applying discounts + saving decreases the stock and the totals match section 5 exactly.

**Phase 3: PDF + WhatsApp (one-tap)**
- PDF (A4 + 80mm), upload to R2, `/b/[token]` share link, share/wa.me flow, print.
- ✅ Done when: the bill reaches a test WhatsApp number from both Android and laptop.

**Phase 4: Customers + Bills history**
- Customer list and profile, bills list with filters, cancel bill (restores stock), reprint/resend.

**Phase 5: Dashboard + export**
- Cards, charts, lists, date filters, CSV export, full backup.

**Phase 6 (later): Automatic WhatsApp via API**, staff roles, GST invoices, returns/exchange, SMS.

## 10. Testing checklist
- Calculations: unit tests (Vitest) for section 5, including % and ₹ discounts, caps, and round-off.
- Server rejects a bill whose totals were tampered with on the client.
- Every Server Action / Route Handler except `/b/[token]` returns 401 without a session.
- Scanning: a hardware scanner adds the item without clicking. The same item scanned twice gives qty 2. An unknown barcode shows an "Add product?" prompt.
- Stock: a sale reduces it, a cancel restores it, and a low-stock alert appears at the threshold.
- Two devices open at once show the same data after a refresh.
- The PDF looks right on a phone and prints correctly on A4 and 80mm.
- WhatsApp opens the correct customer number (handle the +91, spaces, and leading 0 in input).
- Run `opennextjs-cloudflare preview` locally before each deploy to catch Workers-only errors.

## 11. First prompt to give coding assistant

```
Read PLAN.md fully. We are building the VGR Boutique billing & inventory web app
as ONE Next.js app (no separate backend), with Neon Postgres and Cloudflare Workers.
Start with Phase 0 only:
- Next.js (App Router) + TypeScript + Tailwind + shadcn/ui
- @opennextjs/cloudflare + wrangler.jsonc with an R2 binding named FILES
- Neon via @neondatabase/serverless + Drizzle ORM; drizzle-kit migrations for the
  full schema in section 4, plus a custom SQL migration for create_invoice and
  cancel_invoice
- Better Auth (email/password, Drizzle adapter, no public signup) + a seed script
  for the owner account + a requireUser() helper
- Responsive layout (sidebar on desktop, bottom nav on mobile) with empty pages for
  New Bill, Products, Customers, Bills, Dashboard, Settings
- PWA (app/manifest.ts + Serwist)
Do not use the edge runtime anywhere. Keep all DB access server-side.
Stop after Phase 0 and tell me how to run it locally, what to set up in Neon and
Cloudflare (branches, R2 bucket, secrets), and how to deploy.
```
