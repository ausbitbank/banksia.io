#!/usr/bin/env bash
# Install and start the daily relay update timer for the current user.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"

mkdir -p "$UNIT_DIR"
install -m 644 "$ROOT/portal/systemd/banksia-relay-update.service" "$UNIT_DIR/"
install -m 644 "$ROOT/portal/systemd/banksia-relay-update.timer" "$UNIT_DIR/"
systemctl --user daemon-reload
systemctl --user enable --now banksia-relay-update.timer

echo "Installed banksia-relay-update.timer."
systemctl --user list-timers banksia-relay-update.timer --no-pager
