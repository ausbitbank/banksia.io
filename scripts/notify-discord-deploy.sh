#!/usr/bin/env bash
#
# Notify the Banksia Discord bot that the main app was deployed.
#
# The bot runs on the production host. This script builds a deploy payload from
# the local git history and pipes it to the bot's notify-deploy.sh over SSH.
# It never prints a token or the production host name.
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
DISCORD_DEPLOY_DIR="${DISCORD_DEPLOY_DIR:-/home/ausbitbank/banksia-discord}"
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
if ! ssh "$DISCORD_DEPLOY_HOST" "test -f '$DISCORD_DEPLOY_DIR/scripts/notify-deploy.sh'" >/dev/null 2>&1; then
  echo "warning: bot deploy notifier not found on $DISCORD_DEPLOY_HOST; skipping" >&2
  exit 0
fi

COMMIT="$(git rev-parse HEAD)"
PREVIOUS="$(ssh "$DISCORD_DEPLOY_HOST" "cat ~/.banksia.io.deploy-last-commit 2>/dev/null || true")"

PAYLOAD="$(python3 - "$COMMIT" "$PREVIOUS" "$DISCORD_DEPLOY_REPO" <<'PY'
import json
import subprocess
import sys

commit, previous, repo = sys.argv[1], sys.argv[2], sys.argv[3]
commits = []
summary = ""
if previous and previous != commit:
    try:
        summary = subprocess.check_output(["git", "diff", "--shortstat", previous, commit], text=True).strip()
        out = subprocess.check_output(
            ["git", "log", "--format=%H%x09%s%x09%an", f"{previous}..{commit}"],
            text=True,
        )
        for line in out.splitlines()[:20]:
            parts = line.split("\t", 2)
            if len(parts) == 3:
                commits.append({"sha": parts[0], "message": parts[1], "author": parts[2]})
    except Exception:
        pass
print(json.dumps({
    "status": "success",
    "repo": repo,
    "commit": commit,
    "previous": previous,
    "message": f"Deployed banksia.io {commit[:10]}",
    "changes": {"commits": commits, "summary": summary},
}))
PY
)"

if [[ "$DRY_RUN" == "1" ]]; then
  printf '%s\n' "$PAYLOAD"
  exit 0
fi

if printf '%s' "$PAYLOAD" | ssh "$DISCORD_DEPLOY_HOST" "cd '$DISCORD_DEPLOY_DIR' && bash scripts/notify-deploy.sh --stdin"; then
  ssh "$DISCORD_DEPLOY_HOST" "printf '%s\n' '$COMMIT' > ~/.banksia.io.deploy-last-commit"
  echo "Discord deploy notification posted"
else
  echo "warning: Discord deploy notification failed; deploy itself succeeded" >&2
fi
