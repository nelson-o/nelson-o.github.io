#!/bin/sh
set -eu
cd "$(dirname "$0")"
root=$(mktemp -d)
echo "Local reports and traces in $root" >&2
for pair in 1:on-first-retry 1:retain-on-failure 2:retain-on-failure 2:on-first-retry
do
  export GUIDE_TRACE=${pair#*:} GUIDE_OUT=$root/$pair
  node ../../../node_modules/playwright/cli.js test -c playwright.config.mjs > "$root/$pair.json"
  python3 extract.py "$root/$pair.json" "${pair%:*}" "$GUIDE_TRACE"
done
