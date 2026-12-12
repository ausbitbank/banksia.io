#!/usr/bin/env bash
#
# Announce a deploy in Discord through a channel webhook.
#
# The webhook URL is a secret: anyone holding it can post to the channel. It is
# read from DISCORD_DEPLOY_WEBHOOK in the gitignored .env (or BANKSIA_ENV_FILE)
# and never printed, committed or passed to a log.
#
# Usage:
#   ./scripts/notify-discord-deploy.sh
#   ./scripts/notify-discord-deploy.sh --dry-run   # print the payload, post nothing
#
# Disable:
#   DISCORD_DEPLOY_NOTIFY=0 ./scripts/deploy.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# shellcheck source=lib/deploy-env.sh
. "$ROOT/scripts/lib/deploy-env.sh"

DISCORD_DEPLOY_WEBHOOK="${DISCORD_DEPLOY_WEBHOOK:-}"
DISCORD_DEPLOY_REPO="${DISCORD_DEPLOY_REPO:-ausbitbank/banksia.io}"
DRY_RUN=0
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=1
fi

if [[ "${DISCORD_DEPLOY_NOTIFY:-1}" == "0" ]]; then
  echo "Discord deploy notification disabled"
  exit 0
fi

if [[ -z "$DISCORD_DEPLOY_WEBHOOK" ]]; then
  echo "warning: DISCORD_DEPLOY_WEBHOOK is not set; skipping Discord deploy notification" >&2
  exit 0
fi

case "$DISCORD_DEPLOY_WEBHOOK" in
  https://discord.com/api/webhooks/*|https://discordapp.com/api/webhooks/*) ;;
  *)
    echo "warning: DISCORD_DEPLOY_WEBHOOK is not a Discord webhook URL; skipping Discord deploy notification" >&2
    exit 0
    ;;
esac

COMMIT="$(git rev-parse HEAD)"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
SUBJECT="$(git log -1 --pretty=%s)"
DEPLOYED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

# allowed_mentions keeps a commit subject containing @everyone/@here from
# pinging the channel.
PAYLOAD="$(python3 - "$COMMIT" "$BRANCH" "$SUBJECT" "$DEPLOYED_AT" "$DISCORD_DEPLOY_REPO" <<'PY'
import json
import sys

commit, branch, subject, deployed_at, repo = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5]
short = commit[:10]
url = f"https://github.com/{repo}/commit/{commit}"
print(json.dumps({
    "username": "Banksia deploy",
    "content": f"Deployed **banksia.io** — [`{short}`]({url}) on `{branch}`",
    "embeds": [{
        "description": subject,
        "color": 0x2ECC71,
        "timestamp": deployed_at,
    }],
    "allowed_mentions": {"parse": []},
}))
PY
)"

if [[ "$DRY_RUN" == "1" ]]; then
  printf '%s\n' "$PAYLOAD"
  exit 0
fi

# Capture the response and drop curl's stderr so neither can echo the webhook
# URL into the deploy log.
RESPONSE="$(printf '%s' "$PAYLOAD" |
  curl -sS --max-time 15 -X POST "$DISCORD_DEPLOY_WEBHOOK?wait=true" \
    -H 'Content-Type: application/json' \
    --data-binary @- \
    -w '\n%{http_code}' 2>/dev/null)" || {
  echo "warning: Discord deploy notification failed (request error); deploy itself succeeded" >&2
  exit 0
}
HTTP_CODE="${RESPONSE##*$'\n'}"

case "$HTTP_CODE" in
  2[0-9][0-9])
    echo "Discord deploy notification sent"
    ;;
  *)
    echo "warning: Discord deploy notification failed (HTTP $HTTP_CODE); deploy itself succeeded" >&2
    ;;
esac
