#!/usr/bin/env bash
# PostToolUse (Edit|Write): eslint --fix the edited file; report remaining errors back to Claude.
# Reads the hook JSON on stdin. Exit 2 = show stderr to Claude (the edit already happened).
set -uo pipefail
file=$(node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).tool_input?.file_path??"")}catch{console.log("")}})')
case "$file" in
  *.ts|*.tsx|*.js|*.mjs) ;;
  *) exit 0 ;;
esac
case "$file" in
  */node_modules/*|*/.next/*|*/.open-next/*|*/public/sw.js) exit 0 ;;
esac
[ -f "$file" ] || exit 0
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
if ! out=$(pnpm -s exec eslint --fix --max-warnings=0 "$file" 2>&1); then
  echo "eslint found problems in $file:" >&2
  echo "$out" >&2
  exit 2
fi
exit 0
