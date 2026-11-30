import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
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

  if (isLocalPostgres(url)) {
    const db = drizzlePg(new Pool({ connectionString: url, max: isWorkersRuntime ? 1 : 5 }), {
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
