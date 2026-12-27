#!/usr/bin/env bash
# The website's checks: format, types, lint, unit tests, inventory and a development build for the browser tests
cd "$(dirname "$0")/../.."
S="C:/Users/Innovation Hub/AppData/Local/Temp/claude/s/999805502042/scratchpad/base"
out=$(mktemp -d)
npx prettier --write --log-level warn apps/web > "$out/format" 2>&1
(cd apps/web && npx tsc --noEmit -p . > "$out/types" 2>&1) &
npx eslint apps/web --quiet > "$out/lint" 2>&1 &
(cd apps/web && npx vitest run > "$out/tests" 2>&1) &
node tools/refactor/inventory.mjs check > "$out/inventory" 2>&1 &
(cd apps/web && NODE_ENV=development npx vite build --outDir "$S/newbuild" --emptyOutDir > "$out/build" 2>&1 || echo BUILD FAILED >> "$out/build") &
wait
head -c 1500 "$out/format"
grep error "$out/types" | head -25 | cut -c1-220
grep -vE "jsx-ast|^$" "$out/lint" | head -40 | cut -c1-220
grep -E "^ +(Test Files|Tests) |FAIL" "$out/tests" | cut -c1-200 | head -20
grep -vE "arning|ithub|^same|^$" "$out/inventory" | head -20 | cut -c1-300
grep -A6 "BUILD FAILED\|rror during" "$out/build" | cut -c1-300 | head -12
echo done
