@AGENTS.md

# VGR Boutique billing app

Counter billing + inventory for one small boutique. Users are non-technical shop staff on a laptop
with a barcode scanner and on Android phones. Spec: @PLAN.md. Decisions and their reasons: `docs/adr/`.

## How to work in this repo

1. Start of a session: read `docs/progress.md` (latest entry first) and `git log --oneline -15`.
2. Pick the first feature in `docs/features.json` with `"passes": false` whose phase is the current
   phase. Work on **one feature at a time**. The `/next-feature` skill walks through this.
3. Plan before code for anything touching the schema, billing maths or more than ~3 files.
4. Done = its `steps` in features.json are demonstrably true AND `scripts/verify.sh` passes.
   Then set `"passes": true`, add a progress entry, commit.
5. In `docs/features.json` only change `passes` and `notes`. Never delete or reword a feature or its
   steps; if one looks wrong, say so to the user.
6. Don't start the next phase until the user says so.

## Commands

- Install: `pnpm install` (after every pull / branch switch)
- Dev server: `pnpm dev` → http://localhost:3000
- Workers runtime locally: `pnpm preview` → http://localhost:8787 (run before every deploy)
- Typecheck: `pnpm typecheck` · Lint: `pnpm lint` · Unit tests: `pnpm test`
- One unit test file: `pnpm vitest run src/lib/billing/calc.test.ts`
- E2E (app must be running): `pnpm test:e2e` · one file: `pnpm test:e2e e2e/smoke.spec.ts`
- Everything: `scripts/verify.sh` (`--fast` skips e2e). With `.env.e2e` it uses a fresh `_e2e` test
  database and its own server on :3100 (ADR 0014); tests must create the data they need.
- Schema change: edit `src/db/schema.ts` → `pnpm db:generate --name <what>` → `pnpm db:migrate`
  (procedure: `/db-change` skill)
- Owner login for local/e2e: `pnpm seed:owner owner@vgr.test "VGR Owner" 'test-pass-123'`

## Conventions

- Next.js 16 App Router, `cacheComponents: false`. Read `node_modules/next/dist/docs/` before using an
  API you are not sure about; this version differs from older training data.
- UI: shadcn/ui on **Base UI** (style `base-nova`), not Radix. Polymorphism is the `render` prop, not
  `asChild`. Add components with `pnpm dlx shadcn@latest add <name>`.
- Big touch targets: interactive controls at least `h-12` on forms staff use at the counter.
- Mobile-first. Every screen must work at 360px wide with no horizontal scroll.
- Server code: Server Components for reads, Server Actions for writes, Route Handlers only for files
  (PDF upload/download, CSV export) and the public bill link.
- Validate every Server Action / Route Handler input with `zod`.
- Money: integer paise in all calculations (`src/lib/billing/`), `numeric(10,2)` in the database,
  format with `Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" })`.
- Phone numbers: store 10 digits. Normalise input (strip `+91`, spaces, leading `0`) in one helper.
- Dates: business day is `Asia/Kolkata`.
- User-facing text in simple English; staff may not be fluent, avoid jargon.

## Gotchas

- `getDb()` uses Neon's **HTTP** driver: no `db.transaction()`. Any multi-step write goes in a SQL
  function in a custom migration (see `create_invoice` in `drizzle/0001_functions.sql`).
- Never `export const runtime = "edge"`. OpenNext on Cloudflare needs the Node.js runtime.
- R2 is reached through the binding: `getCloudflareContext().env.FILES`, not S3 keys.
- Bill numbers come only from `create_invoice` (gapless counter). Never generate them in TS.
- Stock may go negative by design. Never block a sale for stock.
- Bills are never deleted; cancel via `cancel_invoice`. A bill with returns can't be cancelled (ADR 0008).
- Owner-only work checks the role on the server: `requireOwner()` / `requireOwnerOrThrow()` (ADR 0013).
- `.env.local` and `.dev.vars` hold secrets: don't read or print them. Use `.env.example`.
- Local DB here may be plain Postgres on localhost (`pg` driver path in `getDb()`); production is Neon.
- Worker bundle: 1.88 MB gzip at Phase 0, 2.51 MB at Phase 7, 2.69 MB (2,752 KiB) with the agents (free-plan
  limit 3 MB). Every route handler carries its own copy of Drizzle + the schema (~250 KB raw): group
  new endpoints under one catch-all route (like `/api/agent/[...path]`) instead of adding route files. Browser-only
  libraries (jspdf, recharts) must load through `next/dynamic` with `ssr: false` and a literal
  `import()`, or they land in the Worker. Check with
  `pnpm exec opennextjs-cloudflare build && pnpm exec wrangler deploy --dry-run --outdir /tmp/cf`
  when adding big dependencies, and note the size in the progress entry.
