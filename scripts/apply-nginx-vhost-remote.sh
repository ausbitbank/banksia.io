#!/usr/bin/env bash
#
# Install deploy/nginx/banksia.io.conf on the production host.
#
# SPA deploys never touch nginx, so route additions stay invisible until this
# vhost is synced. A docroot directory named like a route (join/, create/, …)
# then loops /path -> /path/ -> /path in the browser. Use this script after
# changing route shells or the vhost itself.
#
# Single-public-IP edge: the repo banksia/files vhosts listen on loopback 443
# with `proxy_protocol`, because HAProxy sends PROXY v2 and owns the public
# socket. Installing them before HAProxy is running would take 443 down.
# Local loopback probes need `curl --haproxy-protocol`.
#
#   bash scripts/apply-nginx-vhost-remote.sh            # dry run for REMOTE
#   bash scripts/apply-nginx-vhost-remote.sh --apply    # apply to REMOTE
#   bash scripts/apply-nginx-vhost-remote.sh <host> apply
#
# The host defaults to REMOTE from .env (or the first argument).
#
# The script backs up the live file, installs the repo copy, runs `nginx -t`,
# reloads, and restores the backup automatically if the test fails.

set -euo pipefail

HOST=""
MODE="dry-run"
for arg in "$@"; do
  case "$arg" in
    apply|dry-run) MODE="$arg" ;;
    --apply) MODE="apply" ;;
    --dry-run) MODE="dry-run" ;;
    -*) echo "usage: $0 [host] [apply|dry-run]" >&2; exit 2 ;;
    *) HOST="$arg" ;;
  esac
done

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# shellcheck source=lib/deploy-env.sh
. scripts/lib/deploy-env.sh
HOST="${HOST:-${REMOTE:-}}"
[ -n "$HOST" ] || { echo "error: pass a host or set REMOTE in .env" >&2; exit 1; }

SRC_CONF=deploy/nginx/banksia.io.conf
SRC_META=deploy/nginx/banksia-metadata.conf
SRC_CUSTOM=deploy/nginx/custom-domains.conf
[ -f "$SRC_CONF" ] || { echo "error: missing $SRC_CONF (run from the repo)" >&2; exit 1; }
[ -f "$SRC_META" ] || { echo "error: missing $SRC_META (run from the repo)" >&2; exit 1; }
[ -f "$SRC_CUSTOM" ] || { echo "error: missing $SRC_CUSTOM (run from the repo)" >&2; exit 1; }
[ -d deploy/nginx/snippets ] || { echo "error: missing deploy/nginx/snippets (run from the repo)" >&2; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/staged/conf.d" "$TMP/staged/snippets"
cp "$SRC_CONF" "$TMP/staged/banksia.io.conf"
cp "$SRC_META" "$TMP/staged/conf.d/banksia-metadata.conf"
cp "$SRC_CUSTOM" "$TMP/staged/conf.d/banksia-custom-domains.conf"
cp deploy/nginx/snippets/*.conf "$TMP/staged/snippets/"

cat > "$TMP/banksia-vhost-apply.sh" <<'REMOTE'
set -euo pipefail
MODE="${1:-dry-run}"
STAGE_DIR="${2:?staged config directory missing}"
STAGED="$STAGE_DIR/banksia.io.conf"

LIVE=/etc/nginx/sites-enabled/banksia.io
if [ ! -e "$LIVE" ]; then
  LIVE=/etc/nginx/sites-available/banksia.io
fi
[ -e "$LIVE" ] || { echo "error: no banksia.io vhost found" >&2; exit 1; }
# Write through the symlink target so sites-enabled keeps pointing at the
# canonical file. Back up outside sites-enabled: the include is
# `sites-enabled/*`, so a .bak file there would be loaded as a second vhost.
TARGET="$(readlink -f "$LIVE")"
echo "site config: $LIVE -> $TARGET"

echo "--- proposed diff ---"
diff -u "$TARGET" "$STAGED" || true
echo "--- custom-domain diff ---"
STAGED_CUSTOM="$STAGE_DIR/conf.d/banksia-custom-domains.conf"
LIVE_CUSTOM=/etc/nginx/conf.d/banksia-custom-domains.conf
if [ -f "$LIVE_CUSTOM" ]; then
  diff -u "$LIVE_CUSTOM" "$STAGED_CUSTOM" || true
else
  echo "new file: $LIVE_CUSTOM"
fi
echo "---------------------"

if [ "$MODE" != "apply" ]; then
  echo "dry run: nothing was installed"
  exit 0
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
BAK="/etc/nginx/$(basename "$TARGET").bak-$STAMP"
cp -a "$TARGET" "$BAK"

install -d /etc/nginx/conf.d /etc/nginx/snippets /var/cache/nginx/banksia-meta
install -m 644 "$STAGE_DIR/conf.d/banksia-metadata.conf" /etc/nginx/conf.d/banksia-metadata.conf
install -m 644 "$STAGE_DIR/conf.d/banksia-custom-domains.conf" /etc/nginx/conf.d/banksia-custom-domains.conf
install -m 644 "$STAGE_DIR"/snippets/*.conf /etc/nginx/snippets/
chown -R www-data:www-data /var/cache/nginx/banksia-meta
install -m 644 "$STAGED" "$TARGET"

NGINX_BIN="$(command -v nginx || echo /usr/sbin/nginx)"
if ! "$NGINX_BIN" -t; then
  echo "error: nginx -t failed, restoring $BAK" >&2
  install -m 644 "$BAK" "$TARGET"
  exit 1
fi

systemctl reload nginx
echo "reloaded nginx"
echo "backup: $BAK"
REMOTE

echo "==> $HOST ($MODE)"
scp -q -r "$TMP/staged" "$HOST:/tmp/banksia-nginx-stage"
scp -q "$TMP/banksia-vhost-apply.sh" "$HOST:/tmp/banksia-vhost-apply.sh"
ssh -t "$HOST" "sudo bash /tmp/banksia-vhost-apply.sh $MODE /tmp/banksia-nginx-stage; rc=\$?; rm -rf /tmp/banksia-vhost-apply.sh /tmp/banksia-nginx-stage; exit \$rc"
