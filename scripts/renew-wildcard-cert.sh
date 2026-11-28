#!/usr/bin/env bash
#
# Renew the *.banksia.io origin certificate with certbot's DNS-01 plugin.
#
# The host certbot has no dns-cloudflare plugin, so renewal runs in the
# certbot/dns-cloudflare container. Install this script at ~/bin and run it from
# the user crontab; it reloads nginx only when the certificate actually renews.
#
# The Cloudflare credentials file is the same one used by pc.ausbit.dev. It must
# stay mode 600 and is mounted read-only into the container.

set -euo pipefail

CREDENTIALS="${CLOUDFLARE_CREDENTIALS:-/home/ausbitbank/pc.ausbit.dev/secrets/cloudflare.ini}"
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
