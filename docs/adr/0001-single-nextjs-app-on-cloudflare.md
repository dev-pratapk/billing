# 0001 · One Next.js app on Cloudflare Workers

**Status:** Accepted (2026-11-30)

## Context
One shop, 1–3 users, laptop + Android phones. Original plan was React/Vite + Supabase + Vercel.
The owner wants one codebase, Neon for the database and Cloudflare for hosting.

## Decision
A single Next.js (App Router) app holds UI and server logic (Server Components, Server Actions,
Route Handlers). Deployed to Cloudflare Workers with `@opennextjs/cloudflare`. Files in R2.

## Rejected
- Separate API server: two deploys and an API contract to maintain for a one-shop app.
- Supabase: client-side DB access with RLS; we prefer all DB access on the server.
- Vercel: fine technically, but the owner chose Cloudflare (free tier, R2 next to the app).

## Consequences
- Node.js runtime with `nodejs_compat` only; never the edge runtime.
- Worker bundle size matters (free plan 3 MB gzip). 1.88 MB at Phase 0. Check after big dependencies.
- Heavy work (PDF generation) runs in the browser to stay under Worker CPU limits.
