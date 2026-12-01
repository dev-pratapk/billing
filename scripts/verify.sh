#!/usr/bin/env bash
# Full check before marking a feature as passing or committing.
#   scripts/verify.sh          typecheck + lint + unit tests + e2e
#   scripts/verify.sh --fast   skip e2e
#
# e2e (ADR 0014):
# - With .env.e2e (or E2E_DATABASE_URL): makes a fresh test database, starts its own test server on
#   port 3100 against it, runs the tests, stops the server. Your `pnpm dev` and dev data are untouched.
# - Without it (or with E2E_BASE_URL set): runs against an app you started yourself (`pnpm dev`),
#   which writes test data into your dev database.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== typecheck";  pnpm -s typecheck
echo "== lint";       pnpm -s lint
if [ -d agent/node_modules ]; then
  echo "== agent typecheck"; (cd agent && npx tsc -p tsconfig.json --noEmit)
else
  echo "== agent typecheck skipped (run 'npm install' in agent/ to include it)"
fi
echo "== unit tests"; pnpm -s test

if [[ "${1:-}" == "--fast" ]]; then
  echo "All checks passed (e2e skipped)."
  exit 0
fi

# Use a pre-installed Chromium if there is one (cloud sessions); otherwise Playwright's own.
if [[ -z "${PW_CHROMIUM_PATH:-}" ]]; then
  PW_CHROMIUM_PATH="$(ls -d /opt/pw-browsers/chromium-*/chrome-linux*/chrome 2>/dev/null | head -1 || true)"
  export PW_CHROMIUM_PATH
fi
export NO_PROXY="${NO_PROXY:-localhost,127.0.0.1}"

if [[ -z "${E2E_DATABASE_URL:-}" && -f .env.e2e ]]; then
  E2E_DATABASE_URL="$(grep -E '^E2E_DATABASE_URL=' .env.e2e | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"
fi

if [[ -z "${E2E_BASE_URL:-}" && -n "${E2E_DATABASE_URL:-}" ]]; then
  port="${E2E_PORT:-3100}"
  base="http://localhost:$port"
  log="${TMPDIR:-/tmp}/vgr-e2e-server.log"
  E2E_DATABASE_URL="$E2E_DATABASE_URL" scripts/e2e-db.sh

  pkill -f "next dev -p $port" 2>/dev/null || true
  echo "== test server on $base (log: $log)"
  DATABASE_URL="$E2E_DATABASE_URL" BETTER_AUTH_URL="$base" NEXT_DIST_DIR=.next-e2e E2E_RELAXED_RATE_LIMIT=1 \
    nohup pnpm exec next dev -p "$port" >"$log" 2>&1 &
  trap 'pkill -f "next dev -p '"$port"'" 2>/dev/null || true' EXIT

  for _ in $(seq 1 90); do
    curl -s -o /dev/null "$base/login" && break
    sleep 2
  done
  if ! curl -s -o /dev/null "$base/login"; then
    echo "The test server did not start. See $log" >&2
    exit 1
  fi
  # First visits compile pages; do it now so tests don't time out on a cold page.
  for path in / /login /products /products/new /products/stock /products/labels /bills /bills/returns \
              /customers /dashboard /settings /settings/staff /account /owner-only; do
    curl -s -o /dev/null -m 180 "$base$path" || true
  done

  echo "== e2e (fresh test database)"
  DATABASE_URL="$E2E_DATABASE_URL" E2E_BASE_URL="$base" pnpm -s test:e2e
else
  base="${E2E_BASE_URL:-http://localhost:3000}"
  if ! curl -s -o /dev/null "$base/login"; then
    echo "App is not running at $base. Start it with 'pnpm dev', or add .env.e2e (see .env.e2e.example)." >&2
    exit 1
  fi
  echo "== e2e against $base"
  pnpm -s test:e2e
fi
echo "All checks passed."
