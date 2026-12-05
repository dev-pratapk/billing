# 0025 Pipeline: checks, web deploy and desktop auto-update

Status: Accepted

## Context
The owner wants a change to reach the shop by itself: push the code, and the web app and the counter
laptop's desktop app (ADR 0024) update without anyone copying files. Until now checks ran only on the
developer's machine (`scripts/verify.sh`), the web app was never deployed from a pipeline, and the desktop
app had a hand-started installer build. Its self-updater also never ran: `electron-updater` was imported
by name from ESM, which is `undefined` for that CommonJS package, and the error was swallowed.

## Decision
One workflow, `.github/workflows/pipeline.yml`:
- **Every push and pull request:** `scripts/verify.sh` on a fresh Postgres 16 service (typecheck, lint,
  agent typecheck, unit, all end-to-end tests on desktop and phone sizes) and the desktop app's own tests
  (real Electron under xvfb).
- **Push to `main`, only after those pass**, and only for the parts that changed (`changes` job):
  - **Web app** → Cloudflare Workers with `opennextjs-cloudflare deploy`, when the variable `DEPLOY_WEB`
    is `true`. Before deploying it reads the production database with `pnpm db:pending` (read only, exit
    3 = changes waiting). If changes are waiting it **stops**, so new code never runs on an old database.
    It also checks the 3 MB gzip Worker limit and that `/login` answers after the deploy.
  - **Desktop app** (`desktop/`, `agent/src/`, `src/lib/bill-pdf/`, `src/lib/billing/`) → Windows
    installer built on `windows-latest`, version `major.minor.<run number>`, published as a GitHub release
    in a **separate public repository** (`DESKTOP_RELEASES_REPO`). Installed apps check every hour,
    download in the background and install only after the window has been in the tray for 3 minutes
    (never during a bill), or at once from the tray's "Restart to update now". Login, printers, WhatsApp
    link and backups are kept.
- **Database changes on production are never applied by the pipeline.** A person runs the separate
  "Apply database changes" workflow (`db-migrate.yml`, start by hand, type `APPLY`), then re-runs the
  deploy. This keeps the rule that production migrations happen only when the owner asks.
- `pnpm db:pending` (scripts/db-pending.ts) uses drizzle's own rule: a migration is applied when its
  journal time is not newer than the last row of `drizzle.__drizzle_migrations`.

## Rejected
- **Applying production migrations automatically in the deploy:** fastest, but a wrong migration would
  hit the shop's live data with nobody looking; the owner's standing rule is to migrate production only
  on request.
- **Releases in the private code repository:** every laptop would need a GitHub token to download updates.
- **R2 / a folder on the app for updates:** possible later (`VGR_UPDATE_URL` still works), but needs the
  Cloudflare setup first, and a public GitHub repository costs nothing.
- **Installing the update on quit only:** the app lives in the tray and is rarely quit, so updates would
  wait for days.

## Consequences
- One-time setup by the owner (docs/deploy.md): public releases repository and a token for it,
  Cloudflare token and account id, production database URL, the app address, and the Worker's own secrets.
  Until then the deploy and release jobs are skipped, and the checks still run.
- The installer stays unsigned (owner's choice for now); auto-updates install silently, so SmartScreen
  only shows on the very first install.
- e2e runs twice per push (desktop and phone), about 10–12 minutes.
