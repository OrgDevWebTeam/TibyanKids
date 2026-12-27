#!/usr/bin/env bash
# All the API's checks: the tests, the inventory and the answers of every route
cd "$(dirname "$0")/../.."
out=$(mktemp -d)
node tools/refactor/check-exports.mjs | tee "$out/exports"
[ -s "$out/exports" ] && exit 1
(cd apps/api && timeout 240 node --test --test-concurrency=12 > "$out/tests" 2>&1) &
node tools/refactor/inventory.mjs check > "$out/inventory" 2>&1 &
node tools/refactor/access.mjs check > "$out/access" 2>&1 &
npx eslint apps/api --quiet > "$out/lint" 2>&1 &
wait
grep -E "^ℹ (tests|pass|fail) " "$out/tests" | tr '\n' ' '
grep -E "✖" "$out/tests" | sort -u | head -15
grep -vE "Warning|trace-warnings|^same" "$out/inventory" | head -20
grep -vE "Warning|trace-warnings" "$out/access" | head -20
head -20 "$out/lint"
