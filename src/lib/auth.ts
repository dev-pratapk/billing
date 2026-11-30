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
