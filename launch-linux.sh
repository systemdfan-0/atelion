#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

PORT="${ATELION_PORT:-4173}"
URL="http://localhost:${PORT}"

if [ ! -d "dist" ]; then
  echo "Сборка Ателион · Atelion..."
  npm run build
fi

npx vite preview --host --port "$PORT" >/tmp/atelion.log 2>&1 &
SERVER_PID=$!

cleanup() {
  if kill -0 "$SERVER_PID" >/dev/null 2>&1; then
    kill "$SERVER_PID" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

for _ in $(seq 1 30); do
  if curl -s "$URL" >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done

if command -v chromium >/dev/null 2>&1; then
  chromium --app="$URL" --new-window --class="Atelion"
elif command -v google-chrome-stable >/dev/null 2>&1; then
  google-chrome-stable --app="$URL" --new-window --class="Atelion"
elif command -v brave >/dev/null 2>&1; then
  brave --app="$URL" --new-window
elif command -v firefox >/dev/null 2>&1; then
  firefox --new-window "$URL"
else
  xdg-open "$URL"
fi
