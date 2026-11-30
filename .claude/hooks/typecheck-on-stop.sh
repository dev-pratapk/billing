#!/usr/bin/env bash
# Stop hook: don't let Claude finish a turn with TypeScript errors.
# Skips when nothing under src/, e2e/, scripts/ or config changed (docs-only turns stay fast).
set -uo pipefail
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
if git diff --quiet HEAD -- src e2e scripts '*.ts' 2>/dev/null \
   && [ -z "$(git ls-files --others --exclude-standard -- src e2e scripts '*.ts' 2>/dev/null)" ]; then
  exit 0
fi
if ! out=$(pnpm -s typecheck 2>&1); then
  echo "TypeScript errors (fix before finishing):" >&2
  echo "$out" | tail -40 >&2
  exit 2
fi
exit 0
