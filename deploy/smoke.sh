#!/usr/bin/env bash
set -euo pipefail

artifact=$1
[[ "$SMOKE_URL" == https://* ]]
SMOKE_URL=${SMOKE_URL%/}
export SMOKE_URL

actual=$(curl --fail --silent --show-error --retry 10 --retry-connrefused \
  "$SMOKE_URL/release.json" | jq -er .artifact)
[[ "$actual" == "$artifact" ]]

cd smoke
npx --no-install playwright test tests/smoke.spec.ts --reporter=line
