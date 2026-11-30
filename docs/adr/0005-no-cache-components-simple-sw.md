# 0005 · Cache Components off; small hand-written service worker

**Status:** Accepted (2026-11-30)

## Context
Next.js 16 scaffolds with `cacheComponents: true`. Every screen here is per-user live data
(stock, bills), so caching adds Suspense/`use cache` rules without benefit.
The plan named Serwist for the PWA; its Next integration targets webpack and we build with Turbopack.

## Decision
- `cacheComponents: false`: plain dynamic rendering.
- `app/manifest.ts` + `public/sw.js` (~50 lines): caches only `/_next/static/*` and an `/offline`
  page. Pages and data always come from the network.

## Rejected
- Offline billing (queue bills offline, sync later): conflicts with gapless numbers and live stock.
  Possible future ADR if the shop's internet is unreliable.

## Consequences
- No offline billing. The app says clearly when there is no connection.
- Bump `VERSION` in `public/sw.js` when its caching logic changes.
