import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb, schema } from "@/db";

function createAuth() {
  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      // Neon's HTTP driver has no interactive transactions.
      transaction: false,
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    emailAndPassword: {
      enabled: true,
      // No public sign-up. The owner is created with `pnpm seed:owner`.
      disableSignUp: true,
      minPasswordLength: 8,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days: the shop counter should stay logged in
      updateAge: 60 * 60 * 24,
    },
    // Sign-in attempts are rate limited by Better Auth's defaults (3 per 10 s per IP; see
    // docs/adr/0003). Local end-to-end runs log in many times a minute, so .dev.vars can relax the
    // limit with E2E_RELAXED_RATE_LIMIT=1. Production never sets it.
    rateLimit:
      process.env.E2E_RELAXED_RATE_LIMIT === "1"
        ? { enabled: true, customRules: { "/sign-in/email": { window: 60, max: 1000 } } }
        : undefined,
    telemetry: { enabled: false },
    plugins: [nextCookies()],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;

/**
 * Lazily created so env vars are read at request time (Cloudflare Workers).
 * Rebuilt per call only when getDb() is not reusable across requests (local Postgres
 * inside the Workers preview); with Neon it is created once.
 */
export function getAuth() {
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "");
  const workers = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
  if (local && workers) return createAuth();
  instance ??= createAuth();
  return instance;
}
