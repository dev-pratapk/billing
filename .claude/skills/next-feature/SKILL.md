---
name: next-feature
description: Pick the next unfinished feature from docs/features.json and build it end to end (plan, implement, verify, log, commit). Use when the user says "next feature", "continue", or names a feature id like P1-02.
argument-hint: "[feature id, optional]"
---
# Build the next feature

Current state:
- Recent commits: !`git log --oneline -8`
- Uncommitted changes: !`git status --short | head -20`
- Latest progress entry: !`awk '/^## /{n++} n==1' docs/progress.md | head -20`

## Steps

1. **Choose.** If `$ARGUMENTS` names a feature id, use it. Otherwise take the first feature in
   `docs/features.json` with `"passes": false` and `phase` == `current_phase`. If the current phase
   is finished, stop and ask the user whether to start the next phase.
   If there are uncommitted changes you didn't make this session, stop and ask.
2. **Understand.** Read the feature's steps, the matching part of PLAN.md, and any ADR it touches.
   Look at how similar code is already written before adding new patterns.
3. **Plan.** Write a short plan in the chat: files to add/change, schema changes, tests. If it
   changes the schema, billing maths, or more than ~5 files, wait for the user's OK.
4. **Test first where it's logic.** Unit tests for pure functions; SQL functions tested against a
   real DB; one e2e test per feature in `e2e/` that walks the feature's steps like a user.
5. **Implement** in small steps. Schema changes follow the `/db-change` skill.
6. **Verify.** Start `pnpm dev` if it isn't running, then run `scripts/verify.sh`. Take a phone-size
   (Pixel 7) and a desktop screenshot of the new screen and look at them. Fix and repeat until green.
   Steps that need real hardware (scanner, printer, WhatsApp on a phone): ask the user to confirm,
   and leave `passes` false until they do.
7. **Record.**
   - `docs/features.json`: set `"passes": true` (and `notes` if useful). Change nothing else.
   - `docs/progress.md`: new entry at the top: what changed, how verified (commands + result), next.
   - If you made a decision someone would later question, add an ADR in `docs/adr/`.
   - If you hit a gotcha that would bite the next session, add one line to CLAUDE.md.
8. **Commit** with a message `<feature id>: <description>`. Don't push unless the user asked.
9. Report to the user in a few lines: what works now, how it was checked, what needs their device.
