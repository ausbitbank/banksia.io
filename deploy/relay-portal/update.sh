#!/usr/bin/env bash
# Pull the newest tagged relay release and restart the relay.
#
# Runs from a checkout laid out as:
#   ~/relay/relay   git clone of banksia-vault-relay
#   ~/relay/portal  this directory
#   ~/relay/docker-compose.yml
#
# Usage:
#   portal/update.sh            # apply the newest release (no-op when current)
#   portal/update.sh --check    # report only
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="$ROOT/relay"
ADMIN_PORT="${RELAY_ADMIN_PORT:-8789}"
MODE="${1:-apply}"

cd "$REPO"

latest="$(git ls-remote --tags --refs origin 'v*' 2>/dev/null |
  sed 's#.*refs/tags/##' | sort -V | tail -1)"
if [[ -z "$latest" ]]; then
  echo 'No relay release tags found.' >&2
  exit 1
fi

current="$(cat "$ROOT/relay.version" 2>/dev/null || true)"
if [[ -z "$current" ]]; then
  current="$(git describe --tags --exact-match 2>/dev/null || git rev-parse --short HEAD)"
fi

if [[ "$latest" == "$current" ]]; then
  echo "Relay $current is current."
  exit 0
fi

if [[ "$MODE" == "--check" ]]; then
  echo "Update available: $current -> $latest"
  exit 0
fi

echo "Updating relay $current -> $latest"
previous="$(git rev-parse HEAD)"
git fetch --tags --quiet origin
git checkout -q --force "$latest"

restart () {
  cd "$ROOT"
  docker compose build relay
  docker compose up -d relay
}

wait_healthy () {
  for _ in $(seq 1 90); do
    if curl -fsS "http://127.0.0.1:${ADMIN_PORT}/health" >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  return 1
}

if ! restart || ! wait_healthy; then
  echo "Relay $latest did not become healthy; rolling back to $previous" >&2
  git -C "$REPO" checkout -q --force "$previous"
  restart || true
  wait_healthy || true
  exit 1
fi

printf '%s\n' "$latest" > "$ROOT/relay.version"
echo "Relay updated to $latest."
