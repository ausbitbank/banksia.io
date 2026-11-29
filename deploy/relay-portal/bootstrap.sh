#!/usr/bin/env bash
# One-shot managed-host bootstrap for an empty relay.
#
# Prompts for the relay posting WIF once, writes relay.config.json and
# data/secrets.env, fixes the container ownership and starts the stack.
#
# Run from anywhere; the script uses its parent directory as the deploy root:
#   deploy/relay-portal/bootstrap.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

RELAY_ACCOUNT="${RELAY_ACCOUNT:-ausbit-relay}"
IMAGE="${RELAY_IMAGE:-banksia-vault-relay:local}"
ADMIN_PORT="${RELAY_ADMIN_PORT:-8789}"

if [[ ! -s relay.config.json ]]; then
  read -rsp 'Relay posting WIF: ' RELAY_POSTING_WIF
  echo
  if [[ -z "${RELAY_POSTING_WIF}" ]]; then
    echo 'A relay posting WIF is required.' >&2
    exit 1
  fi
  export RELAY_POSTING_WIF

  docker run --rm --user 0 \
    -e RELAY_POSTING_WIF \
    -v "$ROOT:/app/t" \
    --entrypoint node \
    "$IMAGE" dist/cli.js bootstrap \
    --config /app/t/relay.config.json \
    --relay-account "$RELAY_ACCOUNT" \
    --admin-host 0.0.0.0 \
    --admin-port "$ADMIN_PORT"

  unset RELAY_POSTING_WIF
else
  echo "relay.config.json already exists; keeping it."
fi

# Files are written by the container's root; hand them to the relay UID.
docker run --rm --user 0 \
  -v "$ROOT:/app/t" \
  --entrypoint chown \
  "$IMAGE" -R 10001:10001 /app/t/data /app/t/relay.config.json

mkdir -p data/inbox data/inbox/failed data/status data/tokens data/claims
docker run --rm --user 0 \
  -v "$ROOT:/app/t" \
  --entrypoint chown \
  "$IMAGE" -R 10001:10001 /app/t/data

docker compose up -d
echo
echo 'Waiting for the relay and portal…'
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${ADMIN_PORT}/health" >/dev/null 2>&1; then
    curl -fsS "http://127.0.0.1:${ADMIN_PORT}/health"
    echo
    curl -fsS 'http://127.0.0.1:8792/api/health'
    echo
    exit 0
  fi
  sleep 1
done

echo 'The stack is running but the health check did not answer yet. Inspect:' >&2
echo '  docker compose logs relay worker portal' >&2
exit 1
