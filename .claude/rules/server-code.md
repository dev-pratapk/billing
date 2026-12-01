---
paths:
  - "src/app/**"
  - "src/lib/**"
---
# Server code rules

- Pages under `src/app/(app)/` are protected by the layout, but each Server Action and Route Handler
  must still start with `await requireUserOrThrow()` (from `@/lib/session`). No exceptions except
  `/b/[token]`, `/api/auth/*`, and `/api/agent/*`, which start with `agentFromRequest()` (agent keys, ADR 0018).
- Put `import "server-only"` in any module that imports `@/db` or reads secrets.
- Validate inputs with zod `safeParse`; return `{ ok: false, error: "<plain message>" }` to the UI
  instead of throwing for expected problems (validation, not found, already cancelled).
- After a write, `revalidatePath()` the pages that show that data.
- Never pass whole DB rows to Client Components if they contain cost price or other internal fields
  the screen doesn't need.
- Read `node_modules/next/dist/docs/01-app/02-guides/server-actions.md` before writing the first
  Server Action of a session if you haven't this session.
