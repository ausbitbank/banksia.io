#!/usr/bin/env bash
#
# Build and deploy the Banksia Embeds sidecar.
#
# The service is a small Node process behind nginx. It serves the read-only
# /embed/v1/... cards and the /oembed endpoint used by the /developers/embed
# builder and third-party sites.
#
#   ./scripts/deploy-embeds.sh
#   REMOTE=myhost ./scripts/deploy-embeds.sh
#
# The remote host needs Docker and the embed locations from
# deploy/nginx/banksia.io.conf installed (scripts/apply-nginx-vhost-remote.sh).
# No sudo is required: the container binds 127.0.0.1:8793 and is restarted by
# Docker after a reboot.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# shellcheck source=lib/deploy-env.sh
. "$ROOT/scripts/lib/deploy-env.sh"
require_remote >/dev/null

# Use a dedicated override: the shared `.env` REMOTE_DIR is the SPA docroot and
# must not be reused as the embed service's home directory.
REMOTE_DIR="${EMBEDS_REMOTE_DIR:-banksia-embeds}"
PORT="${EMBEDS_PORT:-8793}"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

echo "==> Bundling embed server"
bun build deploy/embeds/server.mjs \
  --target=node \
  --format=esm \
  --outfile="$STAGE/server.mjs"
cp deploy/embeds/Dockerfile "$STAGE/Dockerfile"

echo "==> Uploading to $REMOTE:~/$REMOTE_DIR"
ssh "$REMOTE" "mkdir -p ~/'$REMOTE_DIR'"
rsync -az --delete "$STAGE/" "$REMOTE:~/$REMOTE_DIR/"

echo "==> Building and restarting container"
ssh "$REMOTE" "set -e
  docker build -q -t banksia-embeds:local ~/'$REMOTE_DIR' >/dev/null
  docker rm -f banksia-embeds >/dev/null 2>&1 || true
  docker run -d \
    --name banksia-embeds \
    --restart unless-stopped \
    --read-only \
    --tmpfs /tmp:size=16m \
    --security-opt no-new-privileges \
    --user \"\$(id -u):\$(id -g)\" \
    --memory 256m \
    --cpus 1 \
    --log-opt max-size=10m \
    --log-opt max-file=3 \
    -p 127.0.0.1:$PORT:8793 \
    -e ORIGIN=${EMBEDS_ORIGIN:-https://api.hive.blog} \
    -e PUBLIC_ORIGIN=${EMBEDS_PUBLIC_ORIGIN:-https://banksia.io} \
    -e EMBED_TIMEOUT_MS=${EMBED_TIMEOUT_MS:-8000} \
    banksia-embeds:local >/dev/null
"

echo "==> Waiting for health"
healthy=0
for _ in $(seq 1 30); do
  if ssh "$REMOTE" "curl -fsS --max-time 3 http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    echo "embed service is healthy on $REMOTE:127.0.0.1:$PORT"
    healthy=1
    break
  fi
  sleep 1
done

if [ "$healthy" -ne 1 ]; then
  echo "error: embed service did not become healthy" >&2
  ssh "$REMOTE" "docker logs --tail 40 banksia-embeds" >&2 || true
  exit 1
fi

# A healthy container is not a working deploy: the request also has to survive
# the public vhost and return a framable card plus oEmbed JSON. Probe through
# nginx with the production Host header and fail on the response instead of
# trusting curl -f.
echo "==> Verifying the nginx embed proxy"
if ! ssh "$REMOTE" '
  set -u
  base=https://127.0.0.1
  embed_headers=/tmp/banksia-embed-headers.$$
  embed_body=/tmp/banksia-embed-body.$$
  oembed_body=/tmp/banksia-oembed-body.$$
  trap "rm -f $embed_headers $embed_body $oembed_body" EXIT

  embed_status=$(curl -ksS --haproxy-protocol --max-time 15 --noproxy "*" \
    -D "$embed_headers" -o "$embed_body" -w "%{http_code}" \
    "$base/embed/v1/account/ausbitbank?theme=light&compact=1" \
    -H "Host: banksia.io" \
    -H "accept: text/html") || embed_status=000

  oembed_status=$(curl -ksS --haproxy-protocol --max-time 15 --noproxy "*" \
    -o "$oembed_body" -w "%{http_code}" \
    "$base/oembed?url=https%3A%2F%2Fbanksia.io%2Fembed%2Fv1%2Faccount%2Fausbitbank" \
    -H "Host: banksia.io" \
    -H "accept: application/json") || oembed_status=000

  fail=0
  [ "$embed_status" = "200" ] || fail=1
  [ "$oembed_status" = "200" ] || fail=1
  grep -qi "^content-security-policy:.*frame-ancestors \*" "$embed_headers" || fail=1
  grep -qi "^x-frame-options:" "$embed_headers" && fail=1
  grep -qi "^content-type: text/html" "$embed_headers" || fail=1
  grep -q "data-embed-type=\"account\"" "$embed_body" || fail=1
  grep -q "\"type\":\"rich\"" "$oembed_body" || fail=1

  if [ "$fail" -ne 0 ]; then
    echo "error: the nginx embed proxy is not serving correctly" >&2
    echo "--- GET /embed/v1/account/ausbitbank?theme=light&compact=1 (want 200 + frame-ancestors * + no X-Frame-Options, got ${embed_status:-none}) ---" >&2
    cat "$embed_headers" >&2 || true
    head -c 400 "$embed_body" >&2 || true
    echo >&2
    echo "--- GET /oembed?url=... (want 200 rich JSON, got ${oembed_status:-none}) ---" >&2
    head -c 400 "$oembed_body" >&2 || true
    echo >&2
    echo "--- docker logs banksia-embeds ---" >&2
    docker logs --tail 40 banksia-embeds >&2 || true
    echo "hint: install the embed locations with scripts/apply-nginx-vhost-remote.sh apply" >&2
    exit 1
  fi
  echo "nginx proxy check: /embed 200 framable, /oembed 200 rich JSON"
'; then
  echo "error: embed proxy verification failed on $REMOTE" >&2
  exit 1
fi

echo "embed deploy verified on $REMOTE"
