#!/usr/bin/env bash
# Render the 8s "everything here is fake" hero cut and mux its score.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
cd "$here"

if [[ ! -f public/score-film.wav ]]; then
  python3 scripts/generate_score_film.py
fi

npx remotion render src/index.ts KyroxFake out/kyrox-fake-silent.mp4 \
  --codec h264 --crf 17 --concurrency=4 \
  --browser-executable="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

ffmpeg -y -hide_banner -loglevel error \
  -i out/kyrox-fake-silent.mp4 \
  -i public/score-film.wav \
  -filter_complex "[1:a]loudnorm=I=-16:TP=-1.5:LRA=11[a]" \
  -map 0:v:0 -map "[a]" \
  -c:v copy -c:a aac -b:a 192k -movflags +faststart -shortest \
  out/kyrox-fake.mp4

echo "FINAL=$here/out/kyrox-fake.mp4"
