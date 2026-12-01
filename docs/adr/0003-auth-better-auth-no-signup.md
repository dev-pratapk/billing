# 0003 · Better Auth, email/password, no public sign-up

**Status:** Accepted (2026-11-30)

## Context
Owner plus maybe 1–2 staff. Nobody else should ever get an account. Supabase Auth is gone with Supabase.

## Decision
Better Auth with the Drizzle adapter, sessions in Postgres, 30-day sessions so the counter stays
logged in. `disableSignUp: true`. Accounts are created with `pnpm seed:owner` (also resets passwords).
Every page calls `requireUser()`; every Server Action / Route Handler calls `requireUserOrThrow()`.

## Rejected
- Auth.js: more setup for credentials login.
- Clerk / hosted auth: external dependency and cost for 3 users.
- Rolling our own sessions: avoidable security risk.

## Consequences
- Staff accounts and roles (Phase 6) need a small admin screen or an extended seed script.
- Since there is no RLS, a missing `requireUser*()` call is a data leak. Code review checks for it.

## Update (2026-12-01): sign-in rate limit

Better Auth's default sign-in limit is 3 attempts per 10 seconds per IP, and we keep it in production.
Local end-to-end runs log in many times a minute, so `.dev.vars` may set `E2E_RELAXED_RATE_LIMIT=1`,
which raises the `/sign-in/email` limit (see `src/lib/auth.ts`). Production never sets it. Limit state
lives in each Worker instance's memory, so it is a guard against guessing, not a hard guarantee.

