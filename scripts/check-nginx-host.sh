#!/usr/bin/env bash
# Verify the live nginx host before an SPA deploy.
#
# The production app is served by one shared vhost that owns both
# banksia.io/www.banksia.io and the legacy hive.ausbit.dev. Deploys are SPA-only
# and must never install or overwrite the nginx config, so this check fails
# before activation if the hostnames, docroot or shared-vhost invariant drift.
#
# Usage: bash scripts/check-nginx-host.sh [host]

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=lib/deploy-env.sh
. "$ROOT/scripts/lib/deploy-env.sh"

HOST="${1:-${REMOTE:-}}"
[ -n "$HOST" ] || { echo "error: pass a host or set REMOTE in .env" >&2; exit 1; }

ssh "$HOST" bash -s <<'REMOTE'
set -euo pipefail
# Shared real-IP includes are installed alongside the vhost and are required by
# both the apex and files servers. A rebuilt host that skips them fails nginx -t
# before this check can even run, so assert their presence directly.
for cf in /etc/nginx/cloudflare-realip.conf /etc/nginx/cloudflare-client-ip.conf; do
  [ -f "$cf" ] || {
    echo "error: $cf is missing; sync it with scripts/apply-nginx-vhost-remote.sh" >&2
    exit 1
  }
done
CONF=/etc/nginx/sites-enabled/banksia.io
[ -f "$CONF" ] || { echo "error: $CONF is missing" >&2; exit 1; }
grep -Eq 'server_name[^;]*[[:space:]]banksia\.io([[:space:]]|;)' "$CONF" || {
  echo "error: $CONF must serve banksia.io" >&2
  exit 1
}
grep -Eq 'server_name[^;]*[[:space:]]hive\.ausbit\.dev([[:space:]]|;)' "$CONF" || {
  echo "error: $CONF must serve the legacy hive.ausbit.dev" >&2
  exit 1
}
grep -q 'root /var/www/banksia.io;' "$CONF" || {
  echo "error: $CONF root is not /var/www/banksia.io" >&2
  exit 1
}
grep -q 'location = /about' "$CONF" || {
  echo "error: $CONF is missing the /about location" >&2
  exit 1
}
grep -Fq 'location ^~ /articles/' "$CONF" || {
  echo "error: $CONF is missing the /articles/ prefix location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -q 'location = /domains' "$CONF" || {
  echo "error: $CONF is missing the /domains location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -q 'location = /analytics' "$CONF" || {
  echo "error: $CONF is missing the /analytics location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -q 'location = /api/domains' "$CONF" || {
  echo "error: $CONF is missing the /api/domains location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -q 'location = /api/entitlements' "$CONF" || {
  echo "error: $CONF is missing the /api/entitlements location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -q 'location = /api/analytics' "$CONF" || {
  echo "error: $CONF is missing the /api/analytics location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -Fq 'location ^~ /embed/ {' "$CONF" || {
  echo "error: $CONF is missing the /embed/ location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -Fq 'location = /oembed {' "$CONF" || {
  echo "error: $CONF is missing the /oembed location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -Fq 'include snippets/banksia-embeds-proxy.conf;' "$CONF" || {
  echo "error: $CONF is missing the embed proxy include; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
EMBEDS_SNIPPET=/etc/nginx/snippets/banksia-embeds-proxy.conf
[ -f "$EMBEDS_SNIPPET" ] || {
  echo "error: $EMBEDS_SNIPPET is missing; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -q 'proxy_pass http://127.0.0.1:8793;' "$EMBEDS_SNIPPET" || {
  echo "error: $EMBEDS_SNIPPET does not proxy to the embed sidecar on 127.0.0.1:8793" >&2
  exit 1
}
grep -Fq 'location = /api/v1 {' "$CONF" || {
  echo "error: $CONF is missing the query gateway listener; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -Fq 'location ^~ /api/v1/ {' "$CONF" || {
  echo "error: $CONF is missing the /api/v1/ prefix proxy; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -Fq 'include snippets/banksia-query-gateway-api.conf;' "$CONF" || {
  echo "error: $CONF is missing the query gateway proxy include; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
QUERY_GATEWAY_SNIPPET=/etc/nginx/snippets/banksia-query-gateway-api.conf
[ -f "$QUERY_GATEWAY_SNIPPET" ] || {
  echo "error: $QUERY_GATEWAY_SNIPPET is missing; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -q 'proxy_pass http://127.0.0.1:8806;' "$QUERY_GATEWAY_SNIPPET" || {
  echo "error: $QUERY_GATEWAY_SNIPPET does not proxy to the query gateway on 127.0.0.1:8806" >&2
  exit 1
}

# The metadata migration moved the theme shells and the chain-aware HTML into
# nginx. A stale vhost keeps serving 404s while the sidecar looks healthy, so
# fail the deploy when any of these markers disappeared. /domains and
# /api/domains are included here because SPA deploys never install nginx: a
# missing location turns a route that the build does ship into a post-deploy
# 404 (and hides the custom-domain control plane).
grep -q 'include snippets/banksia-metadata-proxy.conf;' "$CONF" || {
  echo "error: $CONF is missing the metadata proxy include" >&2
  exit 1
}
grep -Eq 'location = /settings/blog[[:space:]]*\{' "$CONF" || {
  echo "error: $CONF is missing the /settings/blog alias" >&2
  exit 1
}
grep -Fq 'location ^~ /customise/ {' "$CONF" || {
  echo "error: $CONF is missing the /customise/ location" >&2
  exit 1
}
grep -Fq 'location = /saved {' "$CONF" || {
  echo "error: $CONF is missing the /saved location" >&2
  exit 1
}
grep -Eq 'location = /recovery[[:space:]]*\{' "$CONF" || {
  echo "error: $CONF is missing the /recovery location" >&2
  exit 1
}
grep -Eq 'location \^~ /recovery/[[:space:]]*\{' "$CONF" || {
  echo "error: $CONF is missing the /recovery/ prefix location" >&2
  exit 1
}
grep -Eq 'location = /settings/recovery[[:space:]]*\{' "$CONF" || {
  echo "error: $CONF is missing the /settings/recovery alias" >&2
  exit 1
}
grep -Fq 'location = /wrapped' "$CONF" || {
  echo "error: $CONF is missing the /wrapped location" >&2
  exit 1
}
grep -Fq 'location = /relays/operator' "$CONF" || {
  echo "error: $CONF is missing the /relays/operator location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
# W224–W229 client-only surfaces. An SPA deploy never edits nginx, and the apex
# catch-all returns a real 404, so a stale vhost makes every new route fail
# even though the built chunks are present.
for marker in \
  'location = /guard {' \
  'location = /security/approvals {' \
  'location = /devices {' \
  'location = /kit {' \
  'location = /drafts/rooms {' \
  'location = /studio/media {' \
  'location = /portfolio/ledger {' \
  'location = /treasury {' \
  'location = /payout-studio {' \
  'location = /wire {' \
  'location = /recipes {' \
  'location = /actions/review {' \
  'location = /developers/actions {' \
  'location = /developers/embed {' \
  'location = /developers/query {' \
  'location = /margin-notes {' \
  'location = /nfts {' \
  'location ~ "^/nfts/(?<creator>[a-z0-9.-]+)/(?<symbol>[A-Za-z0-9._-]+)$" {' \
  'location ~ "^/@(?<acct>[a-z0-9.-]+)/nfts$" {'; do
  grep -Fq "$marker" "$CONF" || {
    echo "error: $CONF is missing $marker; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
    exit 1
  }
done
grep -Fq 'location ~ "^/@(?<acct>[a-z0-9.-]+)/(?<page>wallet|lightning|pos|communities|tip|till)$"' "$CONF" || {
  echo "error: $CONF is missing the /@account/till location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -Fq 'location ~ "^/@(?<acct>[a-z0-9.-]+)/(?<permlink>[a-z0-9][a-z0-9._-]*)/notes$"' "$CONF" || {
  echo "error: $CONF is missing the /@author/:permlink/notes location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -Fq 'location = /share {' "$CONF" || {
  echo "error: $CONF is missing the /share location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -Fq 'location ~ "^/@(?<acct>[a-z0-9.-]+)/(?<permlink>[a-z0-9][a-z0-9._-]*)/revisions$"' "$CONF" || {
  echo "error: $CONF is missing the /@author/:permlink/revisions location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -Fq 'location ~ "^/@(?<acct>[a-z0-9.-]+)/(?<permlink>[a-z0-9][a-z0-9._-]*)/v/(?<version>[0-9]+)$"' "$CONF" || {
  echo "error: $CONF is missing the /@author/:permlink/v/:version location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -Fq 'location ~ "^/witness/(?<witness>[a-z0-9.-]+)$"' "$CONF" || {
  echo "error: $CONF is missing the public witness profile location; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -Fq 'location ~ "^/@(?<acct>[a-z0-9.-]+)/wrapped/(?<year>[0-9]{4})$"' "$CONF" || {
  echo "error: $CONF is missing the /@account/wrapped/year location" >&2
  exit 1
}
grep -Fq 'location ~ "^/@(?<acct>[a-z0-9.-]+)/vibe$"' "$CONF" || {
  echo "error: $CONF is missing the /@account/vibe location" >&2
  exit 1
}
grep -Fq 'if ($uri ~ "^(.+?)/+$")' "$CONF" || {
  echo "error: vhost is missing the normalized \$uri trailing-slash rule" >&2
  exit 1
}
grep -Eq 'server_name[[:space:]]+\*\.banksia\.io;' "$CONF" || {
  echo "error: $CONF is missing the *.banksia.io blog server block" >&2
  exit 1
}

META_CONF=/etc/nginx/conf.d/banksia-metadata.conf
[ -f "$META_CONF" ] || { echo "error: $META_CONF is missing" >&2; exit 1; }
grep -Eq 'zone=banksia_meta_rl2(:|[[:space:]]|$)' "$META_CONF" || {
  echo "error: $META_CONF is missing the banksia_meta_rl2 limit" >&2
  exit 1
}
META_SNIPPET=/etc/nginx/snippets/banksia-metadata-proxy.conf
[ -f "$META_SNIPPET" ] || { echo "error: $META_SNIPPET is missing" >&2; exit 1; }
grep -Eq 'limit_req zone=banksia_meta_rl2([[:space:];]|$)' "$META_SNIPPET" || {
  echo "error: $META_SNIPPET is missing the banksia_meta_rl2 limit_req" >&2
  exit 1
}
CUSTOM_API_SNIPPET=/etc/nginx/snippets/banksia-custom-domains-api.conf
[ -f "$CUSTOM_API_SNIPPET" ] || {
  echo "error: $CUSTOM_API_SNIPPET is missing; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
for f in /etc/nginx/sites-enabled/*; do
  [ -e "$f" ] || continue
  [ "$f" = "$CONF" ] && continue
  if grep -Eq 'server_name[^;]*[[:space:]](banksia\.io|hive\.ausbit\.dev)([[:space:]]|;)' "$f"; then
    echo "error: another enabled vhost configures banksia.io or hive.ausbit.dev: $f" >&2
    exit 1
  fi
done

DOCROOT=/var/www/banksia.io
[ -d "$DOCROOT" ] || { echo "error: docroot $DOCROOT is missing" >&2; exit 1; }

# Hive-Engine symbols are uppercase (LEO, SWAP.HIVE). A lowercase-only route
# regex makes every token link a real 404 even though the SPA route exists.
grep -Fq 'location ~ "^/token/(?<token>[A-Za-z0-9._-]+)$"' "$CONF" || {
  echo "error: $CONF is missing the uppercase-aware /token/ route; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}
grep -Fq 'location ~ "^/@(?<acct>[a-z0-9.-]+)/wallet/(?<token>[A-Za-z0-9._-]+)$"' "$CONF" || {
  echo "error: $CONF is missing the uppercase-aware wallet token route; sync the vhost with scripts/apply-nginx-vhost-remote.sh" >&2
  exit 1
}

# A directory in the docroot named like a route (/join/, /create/, /shorts/)
# makes nginx answer /join with 301 /join/, while the vhost's no-trailing-slash
# rule answers /join/ with 301 /join: the browser reports "page isn't
# redirecting properly". Probe the origin locally and fail before a deploy when
# a directory shadows its route. The edge route check in verify-deploy.mjs
# covers directories that only appear in the new build.
for dir in "$DOCROOT"/*/; do
  [ -d "$dir" ] || continue
  name="$(basename "$dir")"
  case "$name" in assets|statics) continue ;; esac
  headers="$(curl -ksS --haproxy-protocol -m 10 --noproxy '*' -D - -o /dev/null --resolve "banksia.io:443:127.0.0.1" \
    "https://banksia.io/$name" 2>/dev/null || true)"
  status="$(printf '%s\n' "$headers" | awk '/^HTTP\//{ s=$2 } END { print s }')"
  # No local answer (nginx not reachable from this shell): the post-deploy edge
  # route check still covers it.
  [ -n "$status" ] || continue
  if { [ "$status" = 301 ] || [ "$status" = 308 ]; } && \
     printf '%s\n' "$headers" | grep -qiE "^location:[[:space:]]*https?://[^/]+/$name/[?[:space:]]*$"; then
    echo "error: docroot directory /$name shadows its route: /$name redirects to /$name/ and back (redirect loop); add an explicit location for /$name to $CONF" >&2
    exit 1
  fi
done

echo "nginx host config: shared banksia.io + hive.ausbit.dev vhost OK"
REMOTE
