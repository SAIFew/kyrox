#!/usr/bin/env bash
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
out="$here/out/kyrox-mainnet-reads-live-1080x1350.png"

mkdir -p "$here/out"
cd "$root"

pnpm exec playwright screenshot \
  --browser chromium \
  --viewport-size "1080,1350" \
  --wait-for-timeout 500 \
  "file://$here/post.html" \
  "$out"

echo "wrote $out"
