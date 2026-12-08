#!/usr/bin/env bash
#
# Build and deploy the Banksia custom-domain control plane.
#
# Keep the token and ingress address in the gitignored .env (see .env.example),
# or pass them for a single run:
#
#   CUSTOM_DOMAIN_ADMIN_TOKEN=... \
#   CUSTOM_DOMAIN_INGRESS_IPV4=203.0.113.10 \
#   ./scripts/deploy-custom-domains.sh
#
# The service binds only to 127.0.0.1 on the remote host. nginx exposes the
# public API at /api/domains; Caddy calls the separate ask listener directly.
#
# The Caddy edge and nginx vhost are installed separately; see
# deploy/custom-domains/README.md.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# shellcheck source=lib/deploy-env.sh
. "$ROOT/scripts/lib/deploy-env.sh"
require_remote >/dev/null

# Use a dedicated override: the shared `.env` REMOTE_DIR is the SPA docroot and
# must not be reused as this service's home directory.
REMOTE_DIR="${CUSTOM_DOMAIN_REMOTE_DIR:-banksia-custom-domains}"
NETWORK="${CUSTOM_DOMAIN_DOCKER_NETWORK:-banksia-services}"
PORT="${CUSTOM_DOMAIN_PORT:-8784}"
ASK_PORT="${CUSTOM_DOMAIN_ASK_PORT:-8785}"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

if [ -z "${CUSTOM_DOMAIN_ADMIN_TOKEN:-}" ]; then
  echo "warning: CUSTOM_DOMAIN_ADMIN_TOKEN is empty; admin endpoints will be disabled" >&2
fi
if [ -z "${CUSTOM_DOMAIN_INGRESS_IPV4:-}" ] && [ -z "${CUSTOM_DOMAIN_INGRESS_IPV6:-}" ]; then
  echo "warning: no CUSTOM_DOMAIN_INGRESS_IPV4/IPV6 set; apex verification will rely on CNAME only" >&2
fi

# The entitlement shadow/authoritative settings may be maintained directly on
# the host instead of the local deploy shell. Seed any unset values from the
# live env before this run replaces it, so a redeploy cannot silently drop back
# to entitlementsMode=off or lose the admin token.
while IFS= read -r line; do
  [ -n "$line" ] || continue
  key="${line%%=*}"
  value="${line#*=}"
  case "$key" in
    CUSTOM_DOMAIN_ENTITLEMENTS_MODE|\
    CUSTOM_DOMAIN_ENTITLEMENTS_URL|\
    CUSTOM_DOMAIN_ENTITLEMENTS_TOKEN|\
    CUSTOM_DOMAIN_ENTITLEMENTS_TIMEOUT_MS|\
    CUSTOM_DOMAIN_ENTITLEMENTS_SHADOW_GRACE_MS)
      [ -n "${!key+x}" ] || printf -v "$key" '%s' "$value"
      ;;
  esac
done < <(ssh "$REMOTE" "grep -E '^CUSTOM_DOMAIN_ENTITLEMENTS_[A-Z_]+=' ~/'$REMOTE_DIR'/custom-domains.env 2>/dev/null || true")

echo "==> Bundling custom-domain control plane"
bun build deploy/custom-domains/server.mjs \
  --target=node \
  --format=esm \
  --outfile="$STAGE/server.bundle.mjs"
cp deploy/custom-domains/Dockerfile "$STAGE/Dockerfile"
cp deploy/custom-domains/Caddyfile "$STAGE/Caddyfile"

cat > "$STAGE/custom-domains.env" <<EOF
NODE_ENV=production
HOST=0.0.0.0
CUSTOM_DOMAIN_HOST=0.0.0.0
CUSTOM_DOMAIN_PORT=$PORT
CUSTOM_DOMAIN_ASK_PORT=$ASK_PORT
CUSTOM_DOMAIN_DATA=/data/domains.json
CUSTOM_DOMAIN_STORE=/data/domains.json
CUSTOM_DOMAIN_SELLER=${CUSTOM_DOMAIN_SELLER:-banksia-io}
CUSTOM_DOMAIN_PRODUCT=${CUSTOM_DOMAIN_PRODUCT:-banksia-io/custom-domain}
CUSTOM_DOMAIN_ANNUAL_PRODUCT=${CUSTOM_DOMAIN_ANNUAL_PRODUCT:-banksia-io/custom-domain-annual}
CUSTOM_DOMAIN_CNAME_TARGET=${CUSTOM_DOMAIN_CNAME_TARGET:-domains.banksia.io}
CUSTOM_DOMAIN_INGRESS_IPV4=${CUSTOM_DOMAIN_INGRESS_IPV4:-}
CUSTOM_DOMAIN_INGRESS_IPV6=${CUSTOM_DOMAIN_INGRESS_IPV6:-}
CUSTOM_DOMAIN_RECURRENCE_HOURS=${CUSTOM_DOMAIN_RECURRENCE_HOURS:-730}
CUSTOM_DOMAIN_EXECUTIONS=${CUSTOM_DOMAIN_EXECUTIONS:-24}
CUSTOM_DOMAIN_GRACE_HOURS=${CUSTOM_DOMAIN_GRACE_HOURS:-24}
CUSTOM_DOMAIN_CUTOFF_DAYS=${CUSTOM_DOMAIN_CUTOFF_DAYS:-7}
CUSTOM_DOMAIN_RETAIN_DAYS=${CUSTOM_DOMAIN_RETAIN_DAYS:-30}
CUSTOM_DOMAIN_MAX_HOSTS_PER_ACCOUNT=${CUSTOM_DOMAIN_MAX_HOSTS_PER_ACCOUNT:-10}
CUSTOM_DOMAIN_HISTORY_PAGES=${CUSTOM_DOMAIN_HISTORY_PAGES:-3}
CUSTOM_DOMAIN_DNS_INTERVAL_MS=${CUSTOM_DOMAIN_DNS_INTERVAL_MS:-1800000}
CUSTOM_DOMAIN_ONCHAIN_INTERVAL_MS=${CUSTOM_DOMAIN_ONCHAIN_INTERVAL_MS:-21600000}
CUSTOM_DOMAIN_TICK_INTERVAL_MS=${CUSTOM_DOMAIN_TICK_INTERVAL_MS:-60000}
CUSTOM_DOMAIN_POLLER=${CUSTOM_DOMAIN_POLLER:-1}
CUSTOM_DOMAIN_ADMIN_TOKEN=${CUSTOM_DOMAIN_ADMIN_TOKEN:-}
CUSTOM_DOMAIN_ENTITLEMENTS_MODE=${CUSTOM_DOMAIN_ENTITLEMENTS_MODE:-off}
CUSTOM_DOMAIN_ENTITLEMENTS_URL=${CUSTOM_DOMAIN_ENTITLEMENTS_URL:-http://banksia-entitlements:8786}
CUSTOM_DOMAIN_ENTITLEMENTS_TOKEN=${CUSTOM_DOMAIN_ENTITLEMENTS_TOKEN:-}
CUSTOM_DOMAIN_ENTITLEMENTS_TIMEOUT_MS=${CUSTOM_DOMAIN_ENTITLEMENTS_TIMEOUT_MS:-3000}
CUSTOM_DOMAIN_ENTITLEMENTS_SHADOW_GRACE_MS=${CUSTOM_DOMAIN_ENTITLEMENTS_SHADOW_GRACE_MS:-600000}
HIVE_RPC_URLS=${HIVE_RPC_URLS:-}
EOF
chmod 600 "$STAGE/custom-domains.env"

echo "==> Uploading to $REMOTE:~/$REMOTE_DIR"
ssh "$REMOTE" "mkdir -p ~/'$REMOTE_DIR'/data && chmod 700 ~/'$REMOTE_DIR' ~/'$REMOTE_DIR'/data"
rsync -az --delete --exclude 'data/' "$STAGE/" "$REMOTE:~/$REMOTE_DIR/"
ssh "$REMOTE" "chmod 600 ~/'$REMOTE_DIR'/custom-domains.env"

echo "==> Building and restarting container"
ssh "$REMOTE" "set -e
  docker network inspect '$NETWORK' >/dev/null 2>&1 || docker network create '$NETWORK' >/dev/null
  docker build -q -t banksia-custom-domains:local ~/'$REMOTE_DIR' >/dev/null
  docker rm -f banksia-custom-domains >/dev/null 2>&1 || true
  docker run -d \
    --name banksia-custom-domains \
    --network '$NETWORK' \
    --restart unless-stopped \
    --read-only \
    --tmpfs /tmp:size=16m \
    --security-opt no-new-privileges \
    --memory 256m \
    --cpus 1 \
    --log-opt max-size=10m \
    --log-opt max-file=3 \
    --user \"\$(id -u):\$(id -g)\" \
    -p 127.0.0.1:$PORT:8784 \
    -p 127.0.0.1:$ASK_PORT:8785 \
    -v ~/'$REMOTE_DIR'/data:/data \
    --env-file ~/'$REMOTE_DIR'/custom-domains.env \
    banksia-custom-domains:local >/dev/null
"

echo "==> Waiting for health"
healthy=0
for _ in $(seq 1 30); do
  if ssh "$REMOTE" "curl -fsS --max-time 3 http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    echo "custom-domain control plane is healthy on $REMOTE:127.0.0.1:$PORT"
    healthy=1
    break
  fi
  sleep 1
done

if [ "$healthy" -ne 1 ]; then
  echo "error: custom-domain control plane did not become healthy" >&2
  ssh "$REMOTE" "docker logs --tail 60 banksia-custom-domains" >&2 || true
  exit 1
fi

echo "==> Checking container network"
if ! ssh "$REMOTE" "docker inspect -f '{{range \$k, \$v := .NetworkSettings.Networks}}{{\$k}} {{end}}' banksia-custom-domains" | tr ' ' '\n' | grep -qx "$NETWORK"; then
  echo "error: banksia-custom-domains is not attached to the $NETWORK network" >&2
  exit 1
fi

echo "==> Checking the public API through nginx"
if ! ssh "$REMOTE" '
  set -u
  out=$(curl -ksS --haproxy-protocol --max-time 10 --noproxy "*" \
    -D - -o /dev/null -w "\nHTTP_CODE:%{http_code}" \
    "https://127.0.0.1/api/domains/config" \
    -H "Host: banksia.io" -H "accept: application/json") || out=""
  code=$(printf "%s\n" "$out" | grep -o "HTTP_CODE:[0-9]*" | tail -n 1 | cut -d: -f2)
  [ "$code" = "200" ] || {
    printf "%s\n" "$out" >&2
    exit 1
  }
  echo "public API check: /api/domains/config 200"
'; then
  if [ "${CUSTOM_DOMAIN_REQUIRE_PUBLIC:-0}" = "1" ]; then
    echo "error: /api/domains is not public yet; install the nginx custom-domain API snippet" >&2
    exit 1
  fi
  echo "warning: /api/domains is not public yet; run scripts/apply-nginx-vhost-remote.sh, then re-check with CUSTOM_DOMAIN_REQUIRE_PUBLIC=1" >&2
fi

echo "custom-domain control plane deployed on $REMOTE"
echo "next: install deploy/nginx/custom-domains.conf and the Caddyfile; see deploy/custom-domains/README.md"
