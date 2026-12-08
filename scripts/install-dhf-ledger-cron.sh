#!/usr/bin/env bash
#
# Install the daily DHF ledger refresh on the production host.
#
# The production host has Docker but no Node, Bun or psql. This builds a small
# `banksia-dhf-ledger` image (Node + PostgreSQL client), runs it once to verify
# the HafSQL path, and installs a 01:15 daily cron. The generator reads the
# previous snapshot from the live docroot, merges only payouts after its
# watermark, validates totals, and atomically replaces the JSON. No SPA deploy
# is needed for a ledger refresh.
#
# Usage:
#   ./scripts/install-dhf-ledger-cron.sh
#
# Requires REMOTE (and optionally REMOTE_DIR) in .env, or an explicit
# BANKSIA_ENV_FILE. The cron runs as the SSH user and writes the docroot data
# directory; that user must own the docroot.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# shellcheck source=lib/deploy-env.sh
. "$ROOT/scripts/lib/deploy-env.sh"
REMOTE="$(require_remote)"
REMOTE_DIR="${REMOTE_DIR:-/var/www/banksia.io}"

REMOTE_HOME="$(ssh "$REMOTE" 'printf %s "$HOME"')"
REMOTE_USER="$(ssh "$REMOTE" 'id -un')"
JOB_DIR="$REMOTE_HOME/banksia-ledger"
LOG="$REMOTE_HOME/logs/dhf-ledger.log"

if [ -z "$REMOTE_HOME" ] || [ -z "$REMOTE_USER" ]; then
  echo "error: could not resolve the remote home or user" >&2
  exit 1
fi

STAGE="$(mktemp -d)"
cleanup () { rm -rf "$STAGE"; }
trap cleanup EXIT

mkdir -p "$STAGE/scripts/lib"
cp "$ROOT/scripts/generate-dhf-ledger.mjs" "$STAGE/scripts/"
cp "$ROOT/scripts/lib/dhf-ledger-merge.mjs" "$STAGE/scripts/lib/"
cp "$ROOT/scripts/lib/dhf-categories.mjs" "$STAGE/scripts/lib/"

cat > "$STAGE/Dockerfile" <<'EOF'
FROM node:24-alpine
RUN apk add --no-cache postgresql-client
WORKDIR /app
COPY scripts/generate-dhf-ledger.mjs scripts/
COPY scripts/lib scripts/lib
ENTRYPOINT ["node", "scripts/generate-dhf-ledger.mjs"]
EOF

cat > "$STAGE/run-dhf-ledger.sh" <<EOF
#!/bin/sh
set -eu
# Incremental DHF ledger refresh. Writes atomically into the live docroot.
exec /usr/bin/docker run --rm --user "\$(id -u):\$(id -g)" \\
  -e DHF_LEDGER_OUT=/out/dhf-ledger.json \\
  -v ${REMOTE_DIR}/data:/out \\
  banksia-dhf-ledger:latest
EOF

cat > "$STAGE/README.md" <<EOF
# Banksia DHF ledger refresh

Daily incremental refresh for ${REMOTE_DIR}/data/dhf-ledger.json.

- Source: HafSQL by @mahdiyari (proposal_pay virtual operations).
- Image: banksia-dhf-ledger:latest (node:24-alpine + PostgreSQL client).
- Schedule: 01:15 daily (cron, ${REMOTE_USER}).
- Log: ${LOG}.
- The generator reads the previous snapshot from the live docroot, queries only
  payouts after its watermark, validates totals, and atomically renames the new
  file. A no-change run leaves the snapshot untouched.
- Rebuild after a script change:
  docker build -t banksia-dhf-ledger:latest ${JOB_DIR}
- Manual run:
  ${JOB_DIR}/run-dhf-ledger.sh
EOF

chmod +x "$STAGE/run-dhf-ledger.sh"

echo "==> Installing job in $REMOTE:$JOB_DIR"
ssh "$REMOTE" "mkdir -p '$JOB_DIR' '$REMOTE_HOME/logs'"
rsync -az --delete "$STAGE/" "$REMOTE:$JOB_DIR/"

echo "==> Building banksia-dhf-ledger:latest"
ssh "$REMOTE" "chmod +x '$JOB_DIR/run-dhf-ledger.sh' && cd '$JOB_DIR' && /usr/bin/docker build -t banksia-dhf-ledger:latest ."

echo "==> Running one incremental refresh"
ssh "$REMOTE" "'$JOB_DIR/run-dhf-ledger.sh'"

CRON_LINE="15 1 * * * PATH=/usr/local/bin:/usr/bin:/bin /usr/bin/flock -n /tmp/banksia-dhf-ledger.lock $JOB_DIR/run-dhf-ledger.sh >> $LOG 2>&1"

echo "==> Installing daily cron"
ssh "$REMOTE" "
  set -e
  tmp=\"\$(mktemp)\"
  crontab -l 2>/dev/null | grep -v 'banksia-dhf-ledger' > \"\$tmp\" || true
  printf '%s\n' '$CRON_LINE' >> \"\$tmp\"
  crontab \"\$tmp\"
  rm -f \"\$tmp\"
  crontab -l | grep 'banksia-dhf-ledger'
"

echo
echo "Installed $JOB_DIR"
echo "Cron: 01:15 daily"
echo "Log:  $REMOTE:$LOG"
