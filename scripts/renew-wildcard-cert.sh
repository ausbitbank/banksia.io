#!/usr/bin/env bash
#
# Renew the *.banksia.io origin certificate with certbot's DNS-01 plugin.
#
# The host certbot has no dns-cloudflare plugin, so renewal runs in the
# certbot/dns-cloudflare container. Install this script at ~/bin and run it from
# the user crontab; it reloads nginx only when the certificate actually renews.
#
# The Cloudflare credentials file must stay mode 600. Set
# CLOUDFLARE_CREDENTIALS to its path, or use the default
# ~/.config/banksia/cloudflare.ini.
#
# Optional host-local settings can live in a 600 env file so the path is not
# baked into the repository or the crontab:
#   ~/.config/banksia/certbot.env  ->  CLOUDFLARE_CREDENTIALS=/path/to/cloudflare.ini

set -euo pipefail

ENV_FILE="${BANKSIA_ENV_FILE:-$HOME/.config/banksia/certbot.env}"
if [ -f "$ENV_FILE" ]; then
  # shellcheck disable=SC1091
  . "$ENV_FILE"
fi

CREDENTIALS="${CLOUDFLARE_CREDENTIALS:-$HOME/.config/banksia/cloudflare.ini}"
[ -f "$CREDENTIALS" ] || {
  echo "error: Cloudflare credentials not found: $CREDENTIALS" >&2
  echo "       set CLOUDFLARE_CREDENTIALS (shell or $ENV_FILE) or create the file with mode 600." >&2
  exit 1
}
CERT_NAME="${CERT_NAME:-banksia-wildcard}"

certbot_args=(
  renew
  --cert-name "$CERT_NAME"
  --dns-cloudflare
  --dns-cloudflare-credentials /cloudflare.ini
  --dns-cloudflare-propagation-seconds 45
  --non-interactive
)

before="$(readlink -f "/etc/letsencrypt/live/$CERT_NAME/fullchain.pem")"
output="$(docker run --rm \
  -v /etc/letsencrypt:/etc/letsencrypt \
  -v /var/lib/letsencrypt:/var/lib/letsencrypt \
  -v "$CREDENTIALS:/cloudflare.ini:ro" \
  certbot/dns-cloudflare:latest "${certbot_args[@]}" 2>&1)"
printf '%s\n' "$output"
after="$(readlink -f "/etc/letsencrypt/live/$CERT_NAME/fullchain.pem")"

if [ "$before" = "$after" ] && ! printf '%s' "$output" | grep -q 'Successfully received certificate'; then
  echo "certificate unchanged; nginx reload skipped"
  exit 0
fi

sudo -n /usr/sbin/nginx -t
sudo -n /usr/bin/systemctl reload nginx
echo "certificate renewed and nginx reloaded"
