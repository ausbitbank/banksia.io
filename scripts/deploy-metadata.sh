#!/usr/bin/env bash
#
# Build and deploy the origin metadata sidecar.
#
# The service is a small Node process behind nginx. It replaces the Cloudflare
# metadata Worker for chain-aware HTML, RSS, sitemap and CSP reports.
#
#   ./scripts/deploy-metadata.sh
#   REMOTE=myhost ./scripts/deploy-metadata.sh
#
# The remote host needs Docker and an existing /var/www/banksia.io build. No
# sudo is required: the container binds 127.0.0.1:8790 and is restarted by
# Docker after a reboot.

set -euo pipefail

cd "$(dirname "$0")/.."

REMOTE="${REMOTE:-hurgenburgen}"
REMOTE_DIR="${REMOTE_DIR:-banksia-metadata}"
PORT="${METADATA_PORT:-8790}"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

echo "==> Bundling metadata server"
bun build deploy/origin/metadata-server.mjs \
  --target=node \
  --format=esm \
  --outfile="$STAGE/metadata-server.mjs"
cp deploy/origin/Dockerfile "$STAGE/Dockerfile"

echo "==> Uploading to $REMOTE:~/$REMOTE_DIR"
ssh "$REMOTE" "mkdir -p ~/'$REMOTE_DIR'"
rsync -az --delete "$STAGE/" "$REMOTE:~/$REMOTE_DIR/"

echo "==> Building and restarting container"
ssh "$REMOTE" "set -e
  docker build -q -t banksia-metadata:local ~/'$REMOTE_DIR' >/dev/null
  docker rm -f banksia-metadata >/dev/null 2>&1 || true
  docker run -d \
    --name banksia-metadata \
    --restart unless-stopped \
    --read-only \
    --tmpfs /tmp:size=16m \
    --security-opt no-new-privileges \
    --memory 512m \
    --cpus 2 \
    --log-opt max-size=10m \
    --log-opt max-file=3 \
    -p 127.0.0.1:$PORT:8790 \
    -v /var/www/banksia.io:/var/www/banksia.io:ro \
    banksia-metadata:local >/dev/null
"

echo "==> Waiting for health"
for _ in $(seq 1 30); do
  if ssh "$REMOTE" "curl -fsS --max-time 3 http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    echo "metadata service is healthy on $REMOTE:127.0.0.1:$PORT"
    exit 0
  fi
  sleep 1
done

echo "error: metadata service did not become healthy" >&2
ssh "$REMOTE" "docker logs --tail 40 banksia-metadata" >&2 || true
exit 1
