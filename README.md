# VGR Boutique – Billing & Inventory

One Next.js app (frontend + backend) on Cloudflare Workers, with Neon Postgres and Cloudflare R2.
The full spec and build phases are in [PLAN.md](./PLAN.md).

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind + shadcn/ui · Drizzle ORM · Neon (HTTP driver) ·
Better Auth (email/password) · Cloudflare Workers via `@opennextjs/cloudflare` · R2 for files.

## Project layout

```
src/app/(app)/        logged-in pages: New Bill (/), products, customers, bills, dashboard, settings
src/app/login/        login page
src/app/offline/      shown by the service worker when there is no internet
src/app/api/auth/     Better Auth endpoints
src/db/schema.ts      all tables (Drizzle)
src/db/index.ts       getDb(): server-only database handle
src/lib/auth.ts       Better Auth config (sign-up disabled)
src/lib/session.ts    requireUser() / requireUserOrThrow(): call in every page, action and route
drizzle/              SQL migrations (0001_functions.sql = create_invoice, cancel_invoice, next_sku, seed rows)
scripts/seed-owner.ts creates the owner login or resets its password
public/sw.js          service worker (PWA)
wrangler.jsonc        Cloudflare Worker config (R2 binding FILES)
```

## One-time setup

### 1. Neon

1. Create a project at neon.tech (pick the region closest to Tamil Nadu that Neon offers, e.g. **AWS Asia Pacific (Singapore)**).
2. It comes with a `main` branch. That is **production**.
3. Create a branch called `dev` from `main`. That is for local development.
4. Copy both connection strings (Dashboard → Connect → pooled connection is not needed; the plain one is fine).

### 2. Local env

```bash
pnpm install
cp .env.example .env.local          # put the Neon *dev* branch URL in DATABASE_URL
openssl rand -base64 32             # paste as BETTER_AUTH_SECRET
cp .dev.vars.example .dev.vars      # same values, BETTER_AUTH_URL=http://localhost:8787
pnpm db:migrate                     # creates all tables + billing functions on the dev branch
pnpm seed:owner you@example.com "Owner Name" 'a-strong-password'
pnpm dev                            # http://localhost:3000
```

### 3. Cloudflare

```bash
pnpm wrangler login
pnpm wrangler r2 bucket create vgr-files
pnpm wrangler secret put DATABASE_URL         # Neon *main* branch URL
pnpm wrangler secret put BETTER_AUTH_SECRET   # a NEW random value, not the dev one
```

Then edit `BETTER_AUTH_URL` in `wrangler.jsonc` to your real URL
(`https://vgr-boutique.<your-subdomain>.workers.dev`, shown after the first deploy, or your custom domain).

### 4. Production database

Run the migrations and create the owner on the **main** branch once:

```bash
DATABASE_URL='<neon main url>' pnpm db:migrate
DATABASE_URL='<neon main url>' pnpm seed:owner owner@example.com "Owner Name" 'a-strong-password'
```

## Daily commands

| Command | What it does |
|---|---|
| `pnpm dev` | Local dev server (Node), http://localhost:3000 |
| `pnpm preview` | Build for Workers and run it locally in the real Workers runtime, http://localhost:8787 |
| `pnpm deploy` | Build and deploy to Cloudflare |
| `pnpm db:generate` | After changing `src/db/schema.ts`, create a new migration |
| `pnpm db:migrate` | Apply migrations to the database in `DATABASE_URL` |
| `pnpm db:studio` | Browse the database |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Checks |

Run `pnpm preview` before every deploy: some bugs only show up in the Workers runtime.

## Rules

- Database access only on the server. Never put `DATABASE_URL` in a `NEXT_PUBLIC_` variable.
- Every Server Action and Route Handler starts with `requireUserOrThrow()` (pages use `requireUser()`).
  Owner-only ones use `requireOwnerOrThrow()` / `requireOwner()` (ADR 0013: owner and staff logins).
  The only public route will be the bill share link `/b/[token]` (Phase 3).
- Never `export const runtime = "edge"`. OpenNext on Cloudflare needs the Node.js runtime.
- Multi-step writes go in SQL functions (like `create_invoice`), because Neon's HTTP driver has no
  interactive transactions.
- Point local development at the Neon `dev` branch, never `main`.

## Working without Neon (optional)

`getDb()` also accepts a local Postgres URL (`postgresql://user:pass@localhost:5432/db`) and then uses
the `pg` driver. Handy offline; Neon is what runs in production.

## Tests

- `scripts/verify.sh` runs typecheck, lint, unit tests and the end-to-end tests. `--fast` skips e2e.
- **End-to-end tests use their own database** (ADR 0014). Copy `.env.e2e.example` to `.env.e2e` and set
  `E2E_DATABASE_URL` to a database whose name ends in `_e2e` (local Postgres, or a Neon branch made only
  for tests). Each run recreates it, starts a test server on port 3100 and stops it afterwards, so your
  `pnpm dev` and dev data are not touched. `scripts/e2e-db.sh` does just the reset.
- Without `.env.e2e`, verify runs e2e against the app you started (`pnpm dev`), which adds test data to
  your dev database. Tests log in as `owner@vgr.test` / `test-pass-123` (override with `E2E_EMAIL`,
  `E2E_PASSWORD`); create it on the **dev** database only:
  `pnpm seed:owner owner@vgr.test "VGR Owner" 'test-pass-123'`.

## Building with Claude Code

| File | Purpose |
|---|---|
| `CLAUDE.md` | Loaded every session: workflow, commands, conventions, gotchas. Keep under 200 lines |
| `PLAN.md` | Product spec and phases (source of truth for *what* to build) |
| `docs/features.json` | Every feature with test steps and `passes: true/false`. Claude only flips `passes` |
| `docs/progress.md` | Session log, newest first. Read at the start of each session |
| `docs/adr/` | Why key decisions were made |
| `.claude/settings.json` | Permissions (secrets unreadable, deploy/migrate/push need approval) and hooks |
| `.claude/hooks/` | eslint on every edited file; TypeScript must pass before a turn ends |
| `.claude/rules/` | Rules that load only when Claude touches DB, server or billing code |
| `.claude/skills/` | `/next-feature`, `/db-change`, `/deploy` |
| `.claude/agents/spec-reviewer.md` | Read-only reviewer of changes against the spec |
| `scripts/verify.sh` | Typecheck + lint + unit + e2e. Green = done |

Typical session: start Claude in the repo → `/next-feature` → review its plan → let it build and
verify → ask the `spec-reviewer` agent for a review → it commits and logs progress → `/clear` before
the next feature. Personal notes go in `CLAUDE.local.md` (git-ignored).
