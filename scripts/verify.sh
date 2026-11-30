#!/usr/bin/env bash
# Full check before marking a feature as passing or committing.
#   scripts/verify.sh          typecheck + lint + unit tests + e2e (needs `pnpm dev` running)
#   scripts/verify.sh --fast   skip e2e
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== typecheck";  pnpm -s typecheck
echo "== lint";       pnpm -s lint
echo "== unit tests"; pnpm -s test

if [[ "${1:-}" != "--fast" ]]; then
  base="${E2E_BASE_URL:-http://localhost:3000}"
  if ! curl -s -o /dev/null "$base/login"; then
    echo "App is not running at $base. Start it with 'pnpm dev' (or set E2E_BASE_URL)." >&2
    exit 1
  fi
  # Use a pre-installed Chromium if there is one (cloud sessions); otherwise Playwright's own.
  if [[ -z "${PW_CHROMIUM_PATH:-}" ]]; then
    PW_CHROMIUM_PATH="$(ls -d /opt/pw-browsers/chromium-*/chrome-linux*/chrome 2>/dev/null | head -1 || true)"
    export PW_CHROMIUM_PATH
  fi
  echo "== e2e";      pnpm -s test:e2e
fi
echo "All checks passed."
