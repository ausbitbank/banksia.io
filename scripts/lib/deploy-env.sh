#!/usr/bin/env bash
# Load operator settings and secrets from the repo-local .env.
#
# The .env file is gitignored; .env.example documents every key. Variables
# already set in the environment win over the file, so one-off overrides such
# as REMOTE=staging ./scripts/deploy.sh keep working.
#
# Callers must set ROOT to the repository root before sourcing this file:
#   ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
#   . "$ROOT/scripts/lib/deploy-env.sh"

# Read KEY=VALUE lines without exporting them: a build or ssh child must not
# inherit secrets such as HIVE_POSTING_WIF. Node scripts load .env themselves.
load_env_file () {
  local file="$1" line key value
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in
      ''|'#'*) continue ;;
    esac
    line="${line#export }"
    key="${line%%=*}"
    [ "$key" = "$line" ] && continue
    key="$(printf '%s' "$key" | tr -d '[:space:]')"
    case "$key" in
      ''|[0-9]*|*[!A-Za-z0-9_]*) continue ;;
    esac
    # An explicit environment variable wins over the files.
    [ -n "${!key+x}" ] && continue
    value="${line#*=}"
    case "$value" in
      \"*\") value="${value#\"}"; value="${value%\"}" ;;
      \'*\') value="${value#\'}"; value="${value%\'}" ;;
      *) value="${value%%#*}" ;;
    esac
    value="${value#"${value%%[![:space:]]*}"}"
    value="${value%"${value##*[![:space:]]}"}"
    printf -v "$key" '%s' "$value"
  done < "$file"
}

# Host-local secrets first, then the repo defaults for any unset key.
if [ -n "${BANKSIA_ENV_FILE:-}" ] && [ -f "$BANKSIA_ENV_FILE" ]; then
  load_env_file "$BANKSIA_ENV_FILE"
fi
if [ -f "$ROOT/.env" ]; then
  load_env_file "$ROOT/.env"
fi

# Fail with an actionable message instead of an empty ssh target.
require_remote () {
  if [ -z "${REMOTE:-}" ]; then
    echo "error: REMOTE is not set. Copy .env.example to .env and set REMOTE," >&2
    echo "       or pass the host as the first argument." >&2
    exit 1
  fi
  printf '%s' "$REMOTE"
}
