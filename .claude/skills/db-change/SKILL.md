---
name: db-change
description: Procedure for changing the database schema or SQL functions safely (Drizzle migrations, custom SQL, testing against a real Postgres). Use whenever src/db/schema.ts or drizzle/ needs to change.
---
# Database change

1. Read `.claude/rules/database.md` and ADR 0002.
2. Tables/columns/indexes: edit `src/db/schema.ts`, then `pnpm db:generate --name <short_name>`.
   Read the generated SQL. If it drops or renames a column with data, stop and ask the user.
3. Functions, triggers, seed rows: `pnpm drizzle-kit generate --custom --name <short_name>` and
   write the SQL there (statements separated by `--> statement-breakpoint`).
4. Apply to the local/dev database: `pnpm db:migrate`.
5. Test against that database with psql or a test script, including failure paths
   (bad input raises, nothing is half-written).
6. `pnpm typecheck` (Drizzle types change with the schema).
7. Production (Neon `main`) is migrated only by the user or when they ask:
   `DATABASE_URL='<main url>' pnpm db:migrate`. Mention it in the progress entry as a pending step.
