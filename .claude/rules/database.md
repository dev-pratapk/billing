---
paths:
  - "src/db/**"
  - "drizzle/**"
  - "scripts/**"
---
# Database rules

- Never edit a migration that has been applied anywhere (it's in git = assume applied). Add a new one.
- Generate table changes with `pnpm db:generate --name <what>`; write functions/triggers/seed data in
  `pnpm drizzle-kit generate --custom --name <what>` files, separating statements with
  `--> statement-breakpoint`.
- Multi-row or multi-table writes go in a plpgsql function (see ADR 0002). Use `CREATE OR REPLACE`,
  raise errors with `ERRCODE = '22023'` and a message staff can understand.
- Money columns `numeric(10,2)`; quantities `int`; timestamps `timestamptz`.
- Phone stored as exactly 10 digits (check constraint exists on customers).
- Test SQL functions against a real Postgres, including the failure paths.
- Never run `pnpm db:migrate` against the Neon `main` branch without the user asking.
