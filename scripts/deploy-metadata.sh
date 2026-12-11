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

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# shellcheck source=lib/deploy-env.sh
. "$ROOT/scripts/lib/deploy-env.sh"
require_remote >/dev/null

# Use a dedicated override: the shared `.env` REMOTE_DIR is the SPA docroot and
# must not be reused as the metadata service's home directory.
REMOTE_DIR="${METADATA_REMOTE_DIR:-banksia-metadata}"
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
  mkdir -p ~/banksia-custom-domains/data
  chmod 700 ~/banksia-custom-domains ~/banksia-custom-domains/data
  docker build -q -t banksia-metadata:local ~/'$REMOTE_DIR' >/dev/null
  docker rm -f banksia-metadata >/dev/null 2>&1 || true
  docker run -d \
    --name banksia-metadata \
    --restart unless-stopped \
    --read-only \
    --tmpfs /tmp:size=16m \
    --security-opt no-new-privileges \
    --user \"\$(id -u):\$(id -g)\" \
    --memory 512m \
    --cpus 2 \
    --log-opt max-size=10m \
    --log-opt max-file=3 \
    -p 127.0.0.1:$PORT:8790 \
    -e CUSTOM_DOMAIN_GRACE_HOURS=${CUSTOM_DOMAIN_GRACE_HOURS:-24} \
    -e CUSTOM_DOMAIN_CUTOFF_DAYS=${CUSTOM_DOMAIN_CUTOFF_DAYS:-7} \
    -e CUSTOM_DOMAIN_RETAIN_DAYS=${CUSTOM_DOMAIN_RETAIN_DAYS:-30} \
    -e CACHE_MAX_BYTES=${CACHE_MAX_BYTES:-33554432} \
    -v /var/www/banksia.io:/var/www/banksia.io:ro \
    -v ~/banksia-custom-domains/data:/var/lib/banksia-custom-domains:ro \
    banksia-metadata:local >/dev/null
"

echo "==> Waiting for health"
healthy=0
for _ in $(seq 1 30); do
  if ssh "$REMOTE" "curl -fsS --max-time 3 http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    echo "metadata service is healthy on $REMOTE:127.0.0.1:$PORT"
    healthy=1
    break
  fi
  sleep 1
done

if [ "$healthy" -ne 1 ]; then
  echo "error: metadata service did not become healthy" >&2
  ssh "$REMOTE" "docker logs --tail 40 banksia-metadata" >&2 || true
  exit 1
fi

# A healthy container is not a working deploy: the request also has to survive
# the public vhost and a real chain-backed lookup. Probe through nginx with the
# production Host header and fail on the response instead of trusting curl -f.
echo "==> Verifying the nginx metadata proxy"
if ! ssh "$REMOTE" '
  set -u
  base=https://127.0.0.1
  meta_headers=/tmp/banksia-meta-headers.$$
  trap "rm -f $meta_headers" EXIT

  csp_out=$(curl -ksS --haproxy-protocol --max-time 10 --noproxy "*" \
    -D - -o /dev/null -w "\nHTTP_CODE:%{http_code}" \
    -X POST "$base/csp-report" \
    -H "Host: banksia.io" \
    -H "content-type: application/csp-report" \
    --data "{}") || csp_out=""
  csp_status=$(printf "%s\n" "$csp_out" | grep -o "HTTP_CODE:[0-9]*" | tail -n 1 | cut -d: -f2)

  curl -ksS --haproxy-protocol --max-time 10 --noproxy "*" -D - -o /dev/null \
    "$base/@hive.blog" \
    -H "Host: banksia.io" \
    -H "accept: text/html" >"$meta_headers" 2>&1 || true

  fail=0
  [ "$csp_status" = "204" ] || fail=1
  grep -qi "^x-hive-meta:" "$meta_headers" || fail=1

  if [ "$fail" -ne 0 ]; then
    echo "error: the nginx metadata proxy is not serving correctly" >&2
    echo "--- POST /csp-report (want 204, got ${csp_status:-none}) ---" >&2
    printf "%s\n" "$csp_out" >&2
    echo "--- GET /@hive.blog (want an x-hive-meta header) ---" >&2
    cat "$meta_headers" >&2 || true
    echo "--- docker logs banksia-metadata ---" >&2
    docker logs --tail 40 banksia-metadata >&2 || true
    exit 1
  fi
  echo "nginx proxy check: /csp-report 204, /@hive.blog carries x-hive-meta"
'; then
  echo "error: metadata proxy verification failed on $REMOTE" >&2
  exit 1
fi

echo "metadata deploy verified on $REMOTE"
