#!/usr/bin/env bash
# Render the 8s quote-card cut and mux its generated score.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
cd "$here"

if [[ ! -f public/score-receipt.wav ]]; then
  python3 scripts/generate_score_receipt.py
fi

npx remotion render src/index.ts KyroxReceipt out/kyrox-receipt-silent.mp4 \
  --codec h264 --crf 17 --concurrency=4 \
  --browser-executable="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

ffmpeg -y -hide_banner -loglevel error \
  -i out/kyrox-receipt-silent.mp4 \
  -i public/score-receipt.wav \
  -filter_complex "[1:a]loudnorm=I=-16:TP=-1.5:LRA=11[a]" \
  -map 0:v:0 -map "[a]" \
  -c:v copy -c:a aac -b:a 192k -movflags +faststart -shortest \
  out/kyrox-receipt.mp4

echo "FINAL=$here/out/kyrox-receipt.mp4"
