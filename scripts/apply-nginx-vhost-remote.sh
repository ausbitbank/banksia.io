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
# The script backs up every managed file, installs the repo copies, runs
# `nginx -t`, reloads, and restores the previous config if the test fails.
# cloudflare-realip.conf, cloudflare-client-ip.conf and files.banksia.io.conf
# are installed alongside the apex vhost; a host without the files certificate
# skips only that vhost so its apex nginx -t can still pass.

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
SRC_FILES=deploy/nginx/files.banksia.io.conf
SRC_REALIP=deploy/nginx/cloudflare-realip.conf
SRC_CLIENT_IP=deploy/nginx/cloudflare-client-ip.conf
[ -f "$SRC_CONF" ] || { echo "error: missing $SRC_CONF (run from the repo)" >&2; exit 1; }
[ -f "$SRC_META" ] || { echo "error: missing $SRC_META (run from the repo)" >&2; exit 1; }
[ -f "$SRC_CUSTOM" ] || { echo "error: missing $SRC_CUSTOM (run from the repo)" >&2; exit 1; }
[ -f "$SRC_FILES" ] || { echo "error: missing $SRC_FILES (run from the repo)" >&2; exit 1; }
[ -f "$SRC_REALIP" ] || { echo "error: missing $SRC_REALIP (run from the repo)" >&2; exit 1; }
[ -f "$SRC_CLIENT_IP" ] || { echo "error: missing $SRC_CLIENT_IP (run from the repo)" >&2; exit 1; }
[ -d deploy/nginx/snippets ] || { echo "error: missing deploy/nginx/snippets (run from the repo)" >&2; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/staged/conf.d" "$TMP/staged/snippets"
cp "$SRC_CONF" "$TMP/staged/banksia.io.conf"
cp "$SRC_META" "$TMP/staged/conf.d/banksia-metadata.conf"
cp "$SRC_CUSTOM" "$TMP/staged/conf.d/banksia-custom-domains.conf"
cp "$SRC_FILES" "$TMP/staged/files.banksia.io.conf"
cp "$SRC_REALIP" "$TMP/staged/cloudflare-realip.conf"
cp "$SRC_CLIENT_IP" "$TMP/staged/cloudflare-client-ip.conf"
cp deploy/nginx/snippets/*.conf "$TMP/staged/snippets/"

cat > "$TMP/banksia-vhost-apply.sh" <<'REMOTE'
set -euo pipefail
MODE="${1:-dry-run}"
STAGE_DIR="${2:?staged config directory missing}"
STAGED="$STAGE_DIR/banksia.io.conf"

APEX_CERT=/etc/letsencrypt/live/banksia.io/fullchain.pem
WILDCARD_CERT=/etc/letsencrypt/live/banksia-wildcard/fullchain.pem
FILES_CERT=/etc/letsencrypt/live/files.banksia.io/fullchain.pem

LIVE=/etc/nginx/sites-enabled/banksia.io
# On a fresh host there is no vhost yet; install the repo copy as
# sites-available/banksia.io and create the enabled symlink below. On an
# existing host, write through the symlink target so sites-enabled keeps
# pointing at the canonical file. Back up outside sites-enabled: the include is
# `sites-enabled/*`, so a .bak file there would be loaded as a second vhost.
if [ -e "$LIVE" ] || [ -L "$LIVE" ]; then
  TARGET="$(readlink -f "$LIVE")"
  LINK_CREATED=0
else
  TARGET=/etc/nginx/sites-available/banksia.io
  LINK_CREATED=1
fi
echo "site config: $LIVE -> $TARGET"

show_diff () {
  live="$1"
  staged="$2"
  label="$3"
  echo "--- $label diff ---"
  if [ -e "$live" ] || [ -L "$live" ]; then
    diff -u "$live" "$staged" || true
  else
    echo "new file: $live"
  fi
}

show_diff "$TARGET" "$STAGED" "banksia.io"
show_diff /etc/nginx/conf.d/banksia-metadata.conf "$STAGE_DIR/conf.d/banksia-metadata.conf" "banksia-metadata"
show_diff /etc/nginx/conf.d/banksia-custom-domains.conf "$STAGE_DIR/conf.d/banksia-custom-domains.conf" "custom-domain"
show_diff /etc/nginx/sites-available/files.banksia.io "$STAGE_DIR/files.banksia.io.conf" "files.banksia.io"
show_diff /etc/nginx/cloudflare-realip.conf "$STAGE_DIR/cloudflare-realip.conf" "cloudflare-realip"
show_diff /etc/nginx/cloudflare-client-ip.conf "$STAGE_DIR/cloudflare-client-ip.conf" "cloudflare-client-ip"
for file in "$STAGE_DIR"/snippets/*.conf; do
  name="$(basename "$file")"
  live="/etc/nginx/snippets/$name"
  if [ ! -e "$live" ]; then
    echo "--- new snippet: $name ---"
  elif ! cmp -s "$live" "$file"; then
    echo "--- snippet diff: $name ---"
    diff -u "$live" "$file" || true
  fi
done
echo "---------------------"

if [ "$MODE" != "apply" ]; then
  if [ ! -f "$APEX_CERT" ]; then
    echo "note: $APEX_CERT is missing; apply will stop until it is issued"
  fi
  if [ ! -f "$WILDCARD_CERT" ]; then
    echo "note: $WILDCARD_CERT is missing; apply will stop until it is issued"
  fi
  if [ ! -f "$FILES_CERT" ]; then
    echo "note: $FILES_CERT is missing; apply will skip files.banksia.io"
  fi
  echo "dry run: nothing was installed"
  exit 0
fi

for cert in "$APEX_CERT" "$WILDCARD_CERT"; do
  [ -f "$cert" ] || {
    echo "error: $cert is missing. Issue the required certificates first (see docs/DEPLOYMENT.md) so nginx -t can load the vhost." >&2
    exit 1
  }
done

INSTALL_FILES=0
if [ -f "$FILES_CERT" ]; then
  INSTALL_FILES=1
else
  echo "warning: $FILES_CERT is missing; skipping files.banksia.io vhost. Issue that certificate and re-run apply." >&2
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
BAK_DIR="/etc/nginx/banksia-backup-$STAMP"
install -d "$BAK_DIR"

backup_path () {
  live="$1"
  key="$2"
  if [ -e "$live" ] || [ -L "$live" ]; then
    install -d "$BAK_DIR/$(dirname "$key")"
    cp -a "$live" "$BAK_DIR/$key"
  fi
}

restore_path () {
  live="$1"
  saved="$2"
  rm -f "$live"
  if [ -e "$saved" ] || [ -L "$saved" ]; then
    install -d "$(dirname "$live")"
    cp -a "$saved" "$live"
  fi
}

backup_path "$TARGET" "site/banksia.io"
backup_path /etc/nginx/conf.d/banksia-metadata.conf "conf.d/banksia-metadata.conf"
backup_path /etc/nginx/conf.d/banksia-custom-domains.conf "conf.d/banksia-custom-domains.conf"
backup_path /etc/nginx/cloudflare-realip.conf "cloudflare-realip.conf"
backup_path /etc/nginx/cloudflare-client-ip.conf "cloudflare-client-ip.conf"
for file in "$STAGE_DIR"/snippets/*.conf; do
  name="$(basename "$file")"
  backup_path "/etc/nginx/snippets/$name" "snippets/$name"
done
if [ "$INSTALL_FILES" -eq 1 ]; then
  backup_path /etc/nginx/sites-available/files.banksia.io "sites-available/files.banksia.io"
  backup_path /etc/nginx/sites-enabled/files.banksia.io "sites-enabled/files.banksia.io"
fi

restore_all () {
  if [ "$LINK_CREATED" -eq 1 ]; then
    rm -f "$LIVE"
  fi
  restore_path "$TARGET" "$BAK_DIR/site/banksia.io"
  restore_path /etc/nginx/conf.d/banksia-metadata.conf "$BAK_DIR/conf.d/banksia-metadata.conf"
  restore_path /etc/nginx/conf.d/banksia-custom-domains.conf "$BAK_DIR/conf.d/banksia-custom-domains.conf"
  restore_path /etc/nginx/cloudflare-realip.conf "$BAK_DIR/cloudflare-realip.conf"
  restore_path /etc/nginx/cloudflare-client-ip.conf "$BAK_DIR/cloudflare-client-ip.conf"
  for file in "$STAGE_DIR"/snippets/*.conf; do
    name="$(basename "$file")"
    restore_path "/etc/nginx/snippets/$name" "$BAK_DIR/snippets/$name"
  done
  if [ "$INSTALL_FILES" -eq 1 ]; then
    restore_path /etc/nginx/sites-available/files.banksia.io "$BAK_DIR/sites-available/files.banksia.io"
    restore_path /etc/nginx/sites-enabled/files.banksia.io "$BAK_DIR/sites-enabled/files.banksia.io"
  fi
}

install -d /etc/nginx/conf.d /etc/nginx/snippets /etc/nginx/sites-available /etc/nginx/sites-enabled /var/cache/nginx/banksia-meta
install -m 644 "$STAGE_DIR/cloudflare-realip.conf" /etc/nginx/cloudflare-realip.conf
install -m 644 "$STAGE_DIR/cloudflare-client-ip.conf" /etc/nginx/cloudflare-client-ip.conf
install -m 644 "$STAGE_DIR/conf.d/banksia-metadata.conf" /etc/nginx/conf.d/banksia-metadata.conf
install -m 644 "$STAGE_DIR/conf.d/banksia-custom-domains.conf" /etc/nginx/conf.d/banksia-custom-domains.conf
install -m 644 "$STAGE_DIR"/snippets/*.conf /etc/nginx/snippets/
if [ "$INSTALL_FILES" -eq 1 ]; then
  install -m 644 "$STAGE_DIR/files.banksia.io.conf" /etc/nginx/sites-available/files.banksia.io
  ln -sfn /etc/nginx/sites-available/files.banksia.io /etc/nginx/sites-enabled/files.banksia.io
fi
chown -R www-data:www-data /var/cache/nginx/banksia-meta
install -m 644 "$STAGED" "$TARGET"
if [ "$LINK_CREATED" -eq 1 ]; then
  ln -sfn "$TARGET" "$LIVE"
fi

NGINX_BIN="$(command -v nginx || echo /usr/sbin/nginx)"
if ! "$NGINX_BIN" -t; then
  echo "error: nginx -t failed, restoring previous config from $BAK_DIR" >&2
  restore_all
  exit 1
fi

systemctl reload nginx
echo "reloaded nginx"
echo "backup: $BAK_DIR"
REMOTE

echo "==> $HOST ($MODE)"
scp -q -r "$TMP/staged" "$HOST:/tmp/banksia-nginx-stage"
scp -q "$TMP/banksia-vhost-apply.sh" "$HOST:/tmp/banksia-vhost-apply.sh"
ssh -t "$HOST" "sudo bash /tmp/banksia-vhost-apply.sh $MODE /tmp/banksia-nginx-stage; rc=\$?; rm -rf /tmp/banksia-vhost-apply.sh /tmp/banksia-nginx-stage; exit \$rc"
