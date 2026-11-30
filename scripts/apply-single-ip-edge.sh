#!/usr/bin/env bash
#
# Stage or apply the single-public-IP edge:
#
#   HAProxy public-IP:443
#     known SNI / no SNI -> nginx 127.0.0.1:443 (existing certs/vhosts)
#     other SNI          -> Caddy 127.0.0.1:8444 (customer certificates)
#
# Existing nginx hosts are preserved byte-for-byte; the only nginx change is
# binding every 443 server block to loopback. A default port-80 server redirects
# unknown hosts to HTTPS.
#
# Dry run (default), from the checkout:
#   bash scripts/apply-single-ip-edge-remote.sh
#
# Apply (maintenance window):
#   bash scripts/apply-single-ip-edge-remote.sh --apply
#
# The remote wrapper uploads this script and its config set, then invokes it
# with sudo. Running this file directly requires root and the repo files on the
# host.
#
# Rollback uses the generated backup directory:
#   sudo bash /var/backups/banksia-single-ip-<stamp>/rollback.sh
#
# The script stops nginx briefly. It validates HAProxy/Caddy config first and
# restores nginx automatically if the public health check fails.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE="dry-run"
[ "${1:-}" = "--apply" ] && MODE="apply"

PUBLIC_IP="${PUBLIC_IP:-185.130.44.77}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="/var/backups/banksia-single-ip-$STAMP"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

log () { printf '==> %s\n' "$*"; }
fail () { printf 'error: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || fail "run this with sudo/root"
command -v nginx >/dev/null || fail "nginx is not installed"
[ -d /etc/nginx/sites-enabled ] || fail "/etc/nginx/sites-enabled is missing"

if [ "$MODE" = "apply" ] && [ "${CONFIRM_SINGLE_IP:-}" != "YES" ]; then
  fail "set CONFIRM_SINGLE_IP=YES to apply; a public 443 cutover is disruptive"
fi

if ! ip -o -4 addr show | grep -qE "[[:space:]]$PUBLIC_IP/"; then
  fail "PUBLIC_IP=$PUBLIC_IP is not configured on this host"
fi
if ! command -v haproxy >/dev/null; then
  fail "haproxy is missing; install it first (apt-get install haproxy)"
fi
if ! command -v caddy >/dev/null; then
  fail "caddy is missing; install Caddy from the official package first"
fi

mkdir -p "$STAGE"
sed "s/__PUBLIC_IP__/$PUBLIC_IP/g" "$ROOT/deploy/custom-domains/haproxy.cfg" > "$STAGE/haproxy.cfg"
cp "$ROOT/deploy/custom-domains/known-hosts.txt" "$STAGE/known-hosts.txt"
cp "$ROOT/deploy/nginx/default-custom-domain-80.conf" "$STAGE/default-80.conf"
cp "$ROOT/deploy/custom-domains/Caddyfile" "$STAGE/Caddyfile"

# Validate the staged HAProxy config against the staged known-host file.
sed "s#/etc/haproxy/known-hosts.txt#$STAGE/known-hosts.txt#" "$STAGE/haproxy.cfg" > "$STAGE/haproxy-check.cfg"
haproxy -c -f "$STAGE/haproxy-check.cfg" >/dev/null
log "HAProxy config is valid"

if command -v caddy >/dev/null; then
  caddy validate --config "$STAGE/Caddyfile" --adapter caddyfile >/dev/null
  log "Caddy config is valid"
fi

# Collect enabled nginx files that still bind wildcard 443.
mapfile -t NGINX_FILES < <(
  for link in /etc/nginx/sites-enabled/*; do
    [ -e "$link" ] || continue
    target="$(readlink -f "$link")"
    [ -f "$target" ] || continue
    if grep -qE '^[[:space:]]*listen[[:space:]]+443([[:space:]]|;)' "$target"; then
      printf '%s\n' "$target"
    fi
  done | sort -u
)

if [ "${#NGINX_FILES[@]}" -eq 0 ]; then
  log "no wildcard 443 listeners found; nginx may already be migrated"
else
  log "443 listeners to move to loopback:"
  printf '    %s\n' "${NGINX_FILES[@]}"
fi

for target in "${NGINX_FILES[@]}"; do
  sed -E 's/^([[:space:]]*)listen[[:space:]]+443([[:space:]]+ssl)/\1listen 127.0.0.1:443\2/' "$target" \
    | diff -u "$target" - || true
done

if [ "$MODE" = "dry-run" ]; then
  log "dry run: no live file was changed"
  exit 0
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
: > "$BACKUP_DIR/nginx-restore.list"

backup_file () {
  local file="$1"
  local name
  name="$(printf '%s' "$file" | sed 's#^/##; s#/#__#g')"
  cp -a "$file" "$BACKUP_DIR/$name"
  printf '%s|%s\n' "$file" "$BACKUP_DIR/$name" >> "$BACKUP_DIR/nginx-restore.list"
}

restore_nginx () {
  log "restoring nginx configuration"
  systemctl stop haproxy >/dev/null 2>&1 || true
  while IFS='|' read -r target backup; do
    [ -n "$target" ] || continue
    cp -a "$backup" "$target"
  done < "$BACKUP_DIR/nginx-restore.list"
  cp -a "$BACKUP_DIR/default-80" /etc/nginx/sites-available/default 2>/dev/null || true
  systemctl restart nginx >/dev/null 2>&1 || true
}

cp -a /etc/nginx/sites-available/default "$BACKUP_DIR/default-80"
cp -a /etc/haproxy/haproxy.cfg "$BACKUP_DIR/haproxy.cfg" 2>/dev/null || true
cp -a /etc/haproxy/known-hosts.txt "$BACKUP_DIR/known-hosts.txt" 2>/dev/null || true
cp -a /etc/caddy/Caddyfile "$BACKUP_DIR/Caddyfile" 2>/dev/null || true

for target in "${NGINX_FILES[@]}"; do
  backup_file "$target"
  sed -i -E 's/^([[:space:]]*)listen[[:space:]]+443([[:space:]]+ssl)/\1listen 127.0.0.1:443\2/' "$target"
done

for link in /etc/nginx/sites-enabled/*; do
  [ -e "$link" ] || continue
  target="$(readlink -f "$link")"
  [ -f "$target" ] || continue
  if grep -qE '^[[:space:]]*listen[[:space:]]+443([[:space:]]|;)' "$target"; then
    restore_nginx
    fail "wildcard 443 listener remains in $target; rolled back"
  fi
done

install -m 644 "$STAGE/default-80.conf" /etc/nginx/sites-available/default
install -d /etc/haproxy
install -m 644 "$STAGE/haproxy.cfg" /etc/haproxy/haproxy.cfg
install -m 644 "$STAGE/known-hosts.txt" /etc/haproxy/known-hosts.txt
install -d /etc/caddy
install -m 644 "$STAGE/Caddyfile" /etc/caddy/Caddyfile

cat > "$BACKUP_DIR/rollback.sh" <<ROLLBACK
#!/usr/bin/env bash
set -euo pipefail
systemctl stop haproxy || true
while IFS='|' read -r target backup; do
  [ -n "\$target" ] || continue
  cp -a "\$backup" "\$target"
done < "$BACKUP_DIR/nginx-restore.list"
cp -a "$BACKUP_DIR/default-80" /etc/nginx/sites-available/default
[ -f "$BACKUP_DIR/haproxy.cfg" ] && cp -a "$BACKUP_DIR/haproxy.cfg" /etc/haproxy/haproxy.cfg || true
[ -f "$BACKUP_DIR/known-hosts.txt" ] && cp -a "$BACKUP_DIR/known-hosts.txt" /etc/haproxy/known-hosts.txt || true
[ -f "$BACKUP_DIR/Caddyfile" ] && cp -a "$BACKUP_DIR/Caddyfile" /etc/caddy/Caddyfile || true
systemctl start nginx
systemctl reload caddy || true
echo "rolled back nginx/HAProxy/Caddy; backup: $BACKUP_DIR"
ROLLBACK
chmod 700 "$BACKUP_DIR/rollback.sh"

# Final validation before touching live listeners.
if ! nginx -t; then
  restore_nginx
  fail "nginx -t failed; rolled back"
fi
if ! haproxy -c -f /etc/haproxy/haproxy.cfg >/dev/null; then
  restore_nginx
  fail "HAProxy config validation failed; rolled back"
fi
if ! caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null; then
  restore_nginx
  fail "Caddy config validation failed; rolled back"
fi

log "stopping nginx, starting Caddy and HAProxy, then starting nginx"
systemctl stop nginx
systemctl enable caddy >/dev/null 2>&1 || true
if ! systemctl restart caddy; then
  restore_nginx
  fail "Caddy failed to start; rolled back"
fi
systemctl enable haproxy >/dev/null 2>&1 || true
if ! systemctl restart haproxy; then
  restore_nginx
  fail "HAProxy failed to start; rolled back"
fi
if ! systemctl start nginx; then
  restore_nginx
  fail "nginx failed to start; rolled back"
fi

health_code () {
  local host="$1"
  curl -k -sS -o /dev/null -w '%{http_code}' --max-time 8 \
    --resolve "$host:443:$PUBLIC_IP" "https://$host/" 2>/dev/null || true
}

CODE_BANKSIA="$(health_code banksia.io)"
CODE_API="$(health_code api.ausbit.dev)"
log "public health: banksia.io=$CODE_BANKSIA api.ausbit.dev=$CODE_API"

case "$CODE_BANKSIA" in
  2*|3*) ;;
  *)
    restore_nginx
    fail "banksia.io health check failed through HAProxy; rolled back"
    ;;
esac

if [ "$CODE_API" = "000" ] || [ -z "$CODE_API" ]; then
  restore_nginx
  fail "api.ausbit.dev did not reach nginx through HAProxy; rolled back"
fi

if [ "${RUN_CERTBOT_DRY_RUN:-0}" = "1" ]; then
  log "running certbot renew --dry-run"
  certbot renew --dry-run || log "warning: certbot dry-run failed; inspect before leaving this state"
fi

log "single-IP edge is live"
log "backup and rollback: $BACKUP_DIR/rollback.sh"
log "Caddy listens on 127.0.0.1:8444; nginx on 127.0.0.1:443; HAProxy on $PUBLIC_IP:443"
