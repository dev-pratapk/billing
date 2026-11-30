---
name: deploy
description: Deploy the app to Cloudflare Workers with checks first. Only when the user asks to deploy.
disable-model-invocation: true
---
# Deploy to Cloudflare

1. `git status` must be clean and the branch pushed. If not, stop and tell the user.
2. `scripts/verify.sh` must pass.
3. Pending migrations: compare `drizzle/` with the latest progress entries. If production needs a
   migration, tell the user and wait for them to run it (or explicitly ask you to)
   before deploying code that depends on it.
4. Build and size check:
   `pnpm exec opennextjs-cloudflare build && pnpm exec wrangler deploy --dry-run --outdir /tmp/cf`
   Report the gzip size. Above ~2.8 MB, warn about the 3 MB free-plan limit.
5. `pnpm preview` and run `E2E_BASE_URL=http://localhost:8787 pnpm test:e2e`.
6. `pnpm exec opennextjs-cloudflare deploy` (the user approves this command).
7. Smoke-check the live URL: /login loads, login works (ask the user for the password or to try it).
8. Add a progress entry: deployed commit, bundle size, anything pending.
