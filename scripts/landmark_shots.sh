#!/bin/sh
# The landmark pictures in one go: the local server on PORT (default 9462), scripts/landmark_shots.mjs against it in
# the sandboxed browser, and the server stopped again whatever happens.
#   PW=<playwright-core dir> sh scripts/landmark_shots.sh <out dir> <views.json> [ids]   (LOOKS, SUN, SIZE as there)
set -u
cd "$(dirname "$0")/.."
PORT="${PORT:-9462}"
: "${PW:?PW=<playwright-core dir>}"
PORT="$PORT" AIR=off RAIL=off nice -n 15 "${DENO:-deno}" run -A local/serve.mjs >"${TMPDIR:-/tmp}/landmark-serve.log" 2>&1 &
SRV=$!
trap 'kill "$SRV" 2>/dev/null; wait "$SRV" 2>/dev/null' EXIT INT TERM
# (the server takes PORT and the one above it; where either is taken it stops, and another program's server must
# not be photographed in its place)
for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
  kill -0 "$SRV" 2>/dev/null || { echo "port $PORT or the one above is taken: PORT=<another>" >&2; exit 3; }
  curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break
  sleep 0.5
done
sleep 0.5
kill -0 "$SRV" 2>/dev/null || { echo "port $PORT or the one above is taken: PORT=<another>" >&2; exit 3; }
CHROMIUM="${CHROMIUM:-$HOME/.local/bin/secure-chromium}" CHROMIUM_ARGS="${CHROMIUM_ARGS:---secure-local-port={port}}" \
  timeout -k 5 "${LIMIT:-100}" nice -n 15 ionice -c 3 node scripts/landmark_shots.mjs "$PW" "http://127.0.0.1:$PORT" "$@"
