import "server-only";
import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { SQL } from "drizzle-orm";
import * as schema from "./schema";

export type Db = ReturnType<typeof drizzleNeon<typeof schema>>;

let cached: { url: string; db: Db } | undefined;

// In the Workers runtime a TCP connection belongs to the request that opened it, so a pool
// must not be reused across requests. (Neon's HTTP driver is plain fetch and is safe to reuse.)
const isWorkersRuntime =
  typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";

function isLocalPostgres(url: string) {
  const host = new URL(url).hostname;
  return host === "localhost" || host === "127.0.0.1";
}

/**
 * Server-only database handle.
 * - Neon URL (production and the Neon `dev` branch): stateless HTTP driver, works in Cloudflare Workers.
 * - localhost URL (offline local development only): node-postgres pool.
 * Neither driver is used for interactive transactions: multi-step writes live in SQL functions
 * (create_invoice, cancel_invoice) so they stay atomic over HTTP.
 */
export function getDb(): Db {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (cached?.url === url) return cached.db;

  // Local test only: a shim that speaks Neon's HTTP protocol (scripts/neon-http-shim.mjs), so the
  // Workers preview runs the same driver as production. Never set in production.
  const shim = process.env.NEON_HTTP_ENDPOINT;
  if (shim) {
    neonConfig.fetchEndpoint = shim;
    const db = drizzleNeon(neon(url), { schema });
    cached = { url, db };
    return db;
  }

  if (isLocalPostgres(url)) {
    const db = drizzlePg(new Pool({ connectionString: url, max: 5 }), {
      schema,
    }) as unknown as Db;
    if (!isWorkersRuntime) cached = { url, db };
    return db;
  }

  const db = drizzleNeon(neon(url), { schema });
  cached = { url, db };
  return db;
}

export { schema };

/**
 * Runs a query that returns rows (e.g. `select create_product(...) as result`) and gives back
 * plain rows, whichever driver is in use (neon-http returns an array, node-postgres an object).
 */
export async function callSql<T>(query: SQL): Promise<T[]> {
  const res = (await getDb().execute(query)) as unknown;
  return (Array.isArray(res) ? res : (res as { rows: unknown[] }).rows) as T[];
}

/**
 * Turns a database error into a message fit to show staff.
 * SQL functions raise plain-English messages with SQLSTATE 22023 (invalid parameter); those are shown.
 * Anything else is logged and replaced with a generic message.
 */
export function dbErrorMessage(err: unknown): string {
  let e: unknown = err;
  while ((e as { cause?: unknown })?.cause) e = (e as { cause: unknown }).cause;
  const { code, message } = (e ?? {}) as { code?: string; message?: string };
  if (code === "22023" && message) return message.replace(/\s*CONTEXT:[\s\S]*$/, "").trim();
  if (code === "23505") return "That name is already in use.";
  console.error(err);
  return "Something went wrong. Please try again.";
}
