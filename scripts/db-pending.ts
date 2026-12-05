/**
 * Lists database changes (drizzle/ migrations) that the database in DATABASE_URL does not have yet.
 * Read only: it never changes the database. Used by the deploy pipeline (ADR 0025) so new code never
 * goes live on an old database.
 *   DATABASE_URL=... pnpm db:pending        exit 0 = up to date, 3 = changes waiting, 1 = error
 * Same rule as drizzle's migrator: a migration is applied when its time ("when" in the journal) is not
 * newer than the last row of drizzle.__drizzle_migrations.
 */
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import { Pool } from "pg";

config({ path: ".env.local", quiet: true });

type Journal = { entries: { idx: number; when: number; tag: string }[] };

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as Journal;
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const table = await pool.query(`select to_regclass('drizzle.__drizzle_migrations') as t`);
    let last = 0;
    if (table.rows[0]?.t) {
      const r = await pool.query(`select max(created_at)::bigint as last from drizzle.__drizzle_migrations`);
      last = Number(r.rows[0]?.last ?? 0);
    }
    const pending = journal.entries.filter((e) => e.when > last);
    if (pending.length === 0) {
      console.log(`Database is up to date (${journal.entries.length} changes).`);
      return 0;
    }
    console.log(`${pending.length} database change(s) not applied yet:`);
    for (const e of pending) console.log(`  ${e.tag}`);
    return 3;
  } finally {
    await pool.end();
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
