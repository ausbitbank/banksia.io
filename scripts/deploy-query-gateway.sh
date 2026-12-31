#!/usr/bin/env bash
#
# Build and deploy the read-only Hive Query Gateway sidecar.
#
# The service is a small Node process behind nginx. It exposes the allowlisted
# query layer under /api/v1 for non-browser clients and shared caching.
#
#   ./scripts/deploy-query-gateway.sh
#   REMOTE=myhost ./scripts/deploy-query-gateway.sh
#
# The remote host needs Docker and the /api/v1 locations from
# deploy/nginx/banksia.io.conf installed (scripts/apply-nginx-vhost-remote.sh).
# No sudo is required: the container is published on 127.0.0.1:8806 and is
# restarted by Docker after a reboot.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# shellcheck source=lib/deploy-env.sh
. "$ROOT/scripts/lib/deploy-env.sh"
require_remote >/dev/null

# Use a dedicated override: the shared `.env` REMOTE_DIR is the SPA docroot and
# must not be reused as the query gateway service's home directory.
REMOTE_DIR="${QUERY_GATEWAY_REMOTE_DIR:-banksia-query-gateway}"
PORT="${QUERY_GATEWAY_PORT:-8806}"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

echo "==> Bundling query gateway server"
bun build deploy/query-gateway/server.mjs \
  --target=node \
  --format=esm \
  --outfile="$STAGE/server.mjs"
cp deploy/query-gateway/Dockerfile "$STAGE/Dockerfile"

echo "==> Uploading to $REMOTE:~/$REMOTE_DIR"
ssh "$REMOTE" "mkdir -p ~/'$REMOTE_DIR'"
rsync -az --delete "$STAGE/" "$REMOTE:~/$REMOTE_DIR/"

echo "==> Building and restarting container"
ssh "$REMOTE" "set -e
  docker build -q -t banksia-query-gateway:local ~/'$REMOTE_DIR' >/dev/null
  docker rm -f banksia-query-gateway >/dev/null 2>&1 || true
  docker run -d \
    --name banksia-query-gateway \
    --restart unless-stopped \
    --read-only \
    --tmpfs /tmp:size=16m \
    --security-opt no-new-privileges \
    --user \"\$(id -u):\$(id -g)\" \
    --memory 256m \
    --cpus 1 \
    --log-opt max-size=10m \
    --log-opt max-file=3 \
    -p 127.0.0.1:$PORT:8788 \
    -e QUERY_GATEWAY_PORT=8788 \
    -e QUERY_GATEWAY_TRUST_PROXY=${QUERY_GATEWAY_TRUST_PROXY:-127.0.0.1} \
    banksia-query-gateway:local >/dev/null
"

echo "==> Waiting for health"
healthy=0
for _ in $(seq 1 30); do
  if ssh "$REMOTE" "curl -fsS --max-time 3 http://127.0.0.1:$PORT/api/v1/health" >/dev/null 2>&1; then
    echo "query gateway is healthy on $REMOTE:127.0.0.1:$PORT"
    healthy=1
    break
  fi
  sleep 1
done

if [ "$healthy" -ne 1 ]; then
  echo "error: query gateway did not become healthy" >&2
  ssh "$REMOTE" "docker logs --tail 40 banksia-query-gateway" >&2 || true
  exit 1
fi

# A healthy container is not a working deploy: the request also has to survive
# the public vhost and return the gateway health payload. Probe through nginx
# with the production Host header and fail on the response instead of trusting
# curl -f.
echo "==> Verifying the nginx query gateway proxy"
if ! ssh "$REMOTE" '
  set -u
  body=/tmp/banksia-query-health.$$
  trap "rm -f $body" EXIT

  status=$(curl -ksS --haproxy-protocol --max-time 15 --noproxy "*" \
    -o "$body" -w "%{http_code}" \
    "https://127.0.0.1/api/v1/health" \
    -H "Host: banksia.io" \
    -H "accept: application/json") || status=000

  fail=0
  [ "$status" = "200" ] || fail=1
  grep -q "\"service\":\"banksia-query-gateway\"" "$body" || fail=1
  grep -q "\"readOnly\":true" "$body" || fail=1

  if [ "$fail" -ne 0 ]; then
    echo "error: the nginx query gateway proxy is not serving correctly" >&2
    exit 1
  fi
'; then
  echo "hint: install the query gateway locations with scripts/apply-nginx-vhost-remote.sh apply" >&2
  exit 1
fi

echo "query gateway deploy verified on $REMOTE"
