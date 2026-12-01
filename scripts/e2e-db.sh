#!/usr/bin/env bash
# Makes a fresh test database for the end-to-end tests (ADR 0014):
# drops and recreates the database in E2E_DATABASE_URL, runs every migration, adds the test owner.
#   scripts/e2e-db.sh
# E2E_DATABASE_URL comes from the environment or from .env.e2e (git-ignored, see .env.e2e.example).
# Safety: the database name must end in "_e2e", so this can never wipe the dev or production database.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -z "${E2E_DATABASE_URL:-}" && -f .env.e2e ]]; then
  E2E_DATABASE_URL="$(grep -E '^E2E_DATABASE_URL=' .env.e2e | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"
fi
url="${E2E_DATABASE_URL:-}"
if [[ -z "$url" ]]; then
  echo "E2E_DATABASE_URL is not set (put it in .env.e2e; see .env.e2e.example)." >&2
  exit 1
fi

name="${url##*/}"; name="${name%%\?*}"
if [[ ! "$name" =~ ^[a-z0-9_]+_e2e$ ]]; then
  echo "Refusing: the test database name must end in _e2e (got '$name')." >&2
  exit 1
fi
query=""; [[ "$url" == *\?* ]] && query="?${url#*\?}"
admin="${url%/*}/postgres${query}"

echo "== fresh test database: $name"
psql "$admin" -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS \"$name\" WITH (FORCE)" -c "CREATE DATABASE \"$name\""
DATABASE_URL="$url" pnpm -s db:migrate >/dev/null
DATABASE_URL="$url" pnpm -s seed:owner owner@vgr.test "VGR Owner" 'test-pass-123'
