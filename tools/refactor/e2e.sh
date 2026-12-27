#!/usr/bin/env bash
# Every browser test on a build: e2e.sh <name of the pictures> [folder of the build]
cd "$(dirname "$0")/../../apps/web"
S="C:/Users/Innovation Hub/AppData/Local/Temp/claude/s/999805502042/scratchpad/base"
rm -rf "$S/served"/* && cp -r "$S/${2:-newbuild}/." "$S/served/"
curl -s -o /dev/null -w "site %{http_code}\n" http://localhost:3100/ ; curl -s -o /dev/null -w "api %{http_code}\n" http://localhost:5000/api/health
SHOTS_URL=http://localhost:3100 SHOTS_NAME="$1" npx playwright test -c playwright.screenshots.config.ts --workers=12 --reporter=line > "$S/e2e-$1.txt" 2>&1
code=$?
tr '\r' '\n' < "$S/e2e-$1.txt" | grep -aE "^ +[0-9]+ (passed|failed|flaky|skipped|did not run)|^ +\[[a-z]+\] ›" | sort -u | tail -40
echo "exit code $code"
exit $code
