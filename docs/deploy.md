# Deploy and updates (ADR 0025)

After this one-time setup, every push to `main` checks the code, puts the web app live and publishes a
new desktop app version; the counter laptop updates itself. Database changes are the only thing that
waits for you (see the end).

## 1. Desktop app updates (public releases repository)

1. On GitHub, make a new **public** repository, for example `vgr-desktop-releases`. Tick "Add a README"
   (it must not be empty). Only installers go there, never code.
2. Make a token for it: GitHub → Settings → Developer settings → Fine-grained tokens → Generate.
   Repository access: only `vgr-desktop-releases`. Permissions: **Contents: Read and write**. Expiry: 1 year
   (put a reminder to renew it).
3. In this repository (`billing`): Settings → Secrets and variables → Actions:
   - Secret `DESKTOP_RELEASES_TOKEN` = that token
   - Variable `DESKTOP_RELEASES_REPO` = `dev-pratapk/vgr-desktop-releases`
   - Variable `APP_URL` = the shop's address, e.g. `https://billing.vgrboutique.in` (built into the installer)
4. Actions → Pipeline → Run workflow → tick "Publish a desktop app version" → Run.
5. Download the `.exe` from the releases repository's Releases page and install it on the counter laptop
   once. From then on it updates itself.

## 2. Web app on Cloudflare

1. Cloudflare dashboard → R2 → create bucket `vgr-files`.
2. Cloudflare → My Profile → API Tokens → Create token → template "Edit Cloudflare Workers", add
   R2 Edit. Copy the token and your Account ID (Workers & Pages overview, right side).
3. In this repository, add:
   - Secret `CLOUDFLARE_API_TOKEN`, secret `CLOUDFLARE_ACCOUNT_ID`
   - Secret `PROD_DATABASE_URL` = the Neon **main** branch connection string (the pipeline only reads it
     to check for missing database changes)
   - Variable `DEPLOY_WEB` = `true`
4. The Worker's own secrets, once, from a computer with the code (`pnpm install` first):
   ```sh
   pnpm exec wrangler secret put DATABASE_URL          # Neon main branch
   pnpm exec wrangler secret put BETTER_AUTH_SECRET    # openssl rand -base64 32
   ```
5. Push to `main` (or re-run the Pipeline). The "Deploy web app" job shows the address when it is live.

## 3. When a change needs the database (migrations)

The deploy stops with "The production database is missing the changes…" and lists them. Then:

1. Take a backup (Settings → Export & backup → Full backup, or the desktop app's daily file).
2. Actions → **Apply database changes** → Run workflow → type `APPLY`.
3. Actions → the stopped Pipeline run → Re-run failed jobs.

Right now production needs changes 0013–0022 (see `pnpm db:pending`).
