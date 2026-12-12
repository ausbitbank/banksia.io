#!/usr/bin/env bash
#
# Notify the Banksia Discord bot that the main app was deployed.
#
# The bot runs as `servers/banksia` in the Guildmoot fleet on the production
# host. This script builds a deploy payload from the local git history and posts
# it to the fleet's sources control API over SSH, which queues the announcement
# in #dev-chat. It never prints a token or the production host name.
#
# Usage:
#   ./scripts/notify-discord-deploy.sh
#   ./scripts/notify-discord-deploy.sh --dry-run
#
# Disable:
#   DISCORD_DEPLOY_NOTIFY=0 ./scripts/deploy.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# shellcheck source=lib/deploy-env.sh
. "$ROOT/scripts/lib/deploy-env.sh"

DISCORD_DEPLOY_HOST="${DISCORD_DEPLOY_HOST:-${REMOTE:-}}"
DISCORD_DEPLOY_FLEET="${DISCORD_DEPLOY_FLEET:-/home/ausbitbank/guildmoot-fleet}"
DISCORD_DEPLOY_SERVER="${DISCORD_DEPLOY_SERVER:-banksia}"
DISCORD_DEPLOY_CHANNEL="${DISCORD_DEPLOY_CHANNEL:-dev-chat}"
DISCORD_DEPLOY_REPO="${DISCORD_DEPLOY_REPO:-ausbitbank/banksia.io}"
DRY_RUN=0
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=1
fi

if [[ "${DISCORD_DEPLOY_NOTIFY:-1}" == "0" ]]; then
  echo "Discord deploy notification disabled"
  exit 0
fi
if [[ -z "$DISCORD_DEPLOY_HOST" ]]; then
  echo "warning: REMOTE is not set; skipping Discord deploy notification" >&2
  exit 0
fi

# The fleet keeps every host port in fleet.json; the sources service (not the
# bot) owns the control endpoints.
FLEET_JSON="$(ssh "$DISCORD_DEPLOY_HOST" "cat '$DISCORD_DEPLOY_FLEET/fleet.json'" 2>/dev/null)" || {
  echo "warning: Guildmoot fleet not found on $DISCORD_DEPLOY_HOST; skipping Discord deploy notification" >&2
  exit 0
}
SOURCES_PORT="$(printf '%s' "$FLEET_JSON" | python3 -c '
import json, sys
servers = json.load(sys.stdin).get("servers", {})
entry = servers.get(sys.argv[1]) or {}
print(entry.get("sourcesPort") or "")
' "$DISCORD_DEPLOY_SERVER")"
if [[ -z "$SOURCES_PORT" ]]; then
  echo "warning: fleet server '$DISCORD_DEPLOY_SERVER' has no sourcesPort; skipping Discord deploy notification" >&2
  exit 0
fi

COMMIT="$(git rev-parse HEAD)"

# The sources service records its own per-repo baseline, so the payload only
# carries this deploy.
PAYLOAD="$(python3 - "$COMMIT" "$DISCORD_DEPLOY_REPO" "$DISCORD_DEPLOY_CHANNEL" <<'PY'
import json
import sys

commit, repo, channel = sys.argv[1], sys.argv[2], sys.argv[3]
print(json.dumps({
    "status": "success",
    "repo": repo,
    "commit": commit,
    "message": f"Deployed banksia.io {commit[:10]}",
    "channelKey": channel,
}))
PY
)"

if [[ "$DRY_RUN" == "1" ]]; then
  printf '%s\n' "$PAYLOAD"
  exit 0
fi

PAYLOAD_B64="$(printf '%s' "$PAYLOAD" | base64 | tr -d '\n')"

# The admin token stays on the bot host: read it from the server's sources.env
# there and pipe the payload straight into the control endpoint.
if ssh "$DISCORD_DEPLOY_HOST" \
  "PAYLOAD_B64='$PAYLOAD_B64' FLEET='$DISCORD_DEPLOY_FLEET' SERVER='$DISCORD_DEPLOY_SERVER' PORT='$SOURCES_PORT' bash -s" <<'SH'
set -euo pipefail
ENV_FILE="$FLEET/servers/$SERVER/sources.env"
test -f "$ENV_FILE" || { echo "missing $ENV_FILE" >&2; exit 1; }
token="$(sed -n 's/^ADMIN_TOKEN=//p' "$ENV_FILE" | head -n1)"
token="${token%\"}"; token="${token#\"}"
[[ -n "$token" ]] || { echo "missing ADMIN_TOKEN in $ENV_FILE" >&2; exit 1; }
printf '%s' "$PAYLOAD_B64" | base64 -d |
  curl -fsS -X POST "http://127.0.0.1:$PORT/deploy" \
    -H "Authorization: Bearer $token" \
    -H 'Content-Type: application/json' \
    --data-binary @-
SH
then
  echo "Discord deploy notification queued"
else
  echo "warning: Discord deploy notification failed; deploy itself succeeded" >&2
fi
