#!/usr/bin/env bash
#
# Run the single-IP edge cutover on the remote host.
#
# The cutover script needs root and a live nginx/certbot/HAProxy/Caddy host;
# this wrapper stages the small config set, then invokes it with sudo.
#
#   bash scripts/apply-single-ip-edge-remote.sh            # dry run
#   bash scripts/apply-single-ip-edge-remote.sh --apply    # maintenance window
#
# Prerequisites on the remote host: haproxy, caddy, nginx.
# The apply flow stops nginx briefly and generates a rollback script.

set -euo pipefail

cd "$(dirname "$0")/.."

REMOTE="${REMOTE:-hurgenburgen}"
REMOTE_DIR="${REMOTE_DIR:-banksia-single-ip-stage}"
MODE="${1:-dry-run}"
case "$MODE" in
  dry-run|--apply) ;;
  *) echo "usage: $0 [dry-run|--apply]" >&2; exit 2 ;;
esac

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/scripts" "$STAGE/deploy/custom-domains" "$STAGE/deploy/nginx"

cp scripts/apply-single-ip-edge.sh "$STAGE/scripts/"
cp deploy/custom-domains/Caddyfile "$STAGE/deploy/custom-domains/"
cp deploy/custom-domains/Caddyfile.direct "$STAGE/deploy/custom-domains/"
cp deploy/custom-domains/haproxy.cfg "$STAGE/deploy/custom-domains/"
cp deploy/custom-domains/known-hosts.txt "$STAGE/deploy/custom-domains/"
cp deploy/nginx/default-custom-domain-80.conf "$STAGE/deploy/nginx/"
chmod +x "$STAGE/scripts/apply-single-ip-edge.sh"

echo "==> uploading cutover files to $REMOTE:~/$REMOTE_DIR"
ssh "$REMOTE" "mkdir -p ~/'$REMOTE_DIR'"
rsync -az --delete "$STAGE/" "$REMOTE:~/$REMOTE_DIR/"

echo "==> running on $REMOTE (sudo may prompt)"
if [ "$MODE" = "--apply" ]; then
  ssh -t "$REMOTE" "sudo env CONFIRM_SINGLE_IP=YES bash ~/'$REMOTE_DIR'/scripts/apply-single-ip-edge.sh --apply"
else
  ssh -t "$REMOTE" "sudo bash ~/'$REMOTE_DIR'/scripts/apply-single-ip-edge.sh"
fi

echo "==> done; staged files remain at $REMOTE:~/$REMOTE_DIR"
