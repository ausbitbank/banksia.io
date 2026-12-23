# Banksia Home — self-hosted origin bundle

Banksia Home is a zero-dependency Node ESM CLI that generates and operates a
single-host, Docker Compose deployment of the Banksia origin: the static SPA,
the origin metadata service, and optionally the consent-gated analytics collector
and entitlement control plane. It never signs, queues or broadcasts Hive
operations and it does not custody any Hive or Vault keys.

The CLI is [`banksia-home.mjs`](banksia-home.mjs). It is flags-driven and never
prompts, so it is safe to run from automation.

## Prerequisites

- Node.js 20 or newer (the CLI uses only Node built-ins).
- Docker Engine with the Compose v2 plugin (`docker compose`).
- `tar` on the host for backup/restore archives.
- `bun` (the repository's package manager) to build the SPA with
  `bun install && bun run build`; the static nginx container binds
  `dist/spa` from this repository read-only.
- A TLS-terminating reverse proxy in front of the loopback listener (Caddy,
  nginx, HAProxy, Cloudflare Tunnel, etc.) and DNS records for the configured
  domain. The bundle itself does not obtain or renew certificates.

The generated Dockerfiles build the metadata, analytics and entitlement bundles
from this repository context with `oven/bun:1`, then run them on
`node:24-bookworm-slim`. They copy the repository-root `jsconfig.json` so
`bun build` resolves `src/...` path aliases. This mirrors the existing
`deploy/*/Dockerfile` images, which expect pre-built bundles when built
directly.

## Quick start

From the repository root:

```bash
bun install
bun run build

node deploy/home/banksia-home.mjs init \
  --dir ~/banksia-home \
  --domain banksia.example \
  --with-analytics \
  --with-entitlements \
  --seller your-seller \
  --no-interactive

node deploy/home/banksia-home.mjs doctor --dir ~/banksia-home
node deploy/home/banksia-home.mjs up --dir ~/banksia-home
```

`init` writes:

| Path | Purpose |
| --- | --- |
| `.banksia-home.json` | Versioned config: domain, blog domain, origin URL, enabled components, loopback ports, backup directory, repo path, timestamp. |
| `.env` | Generated admin tokens and service settings, mode `0600`. Secret values are never printed by the CLI. |
| `docker-compose.yml` | Compose stack with absolute paths to this repository and the home directory. |
| `build/*.Dockerfile` | Multi-stage builders for metadata, and analytics/entitlements when enabled. |
| `nginx/conf.d/*.conf`, `nginx/snippets/*.conf` | Container-adapted copies of `deploy/nginx/banksia.io.conf` and its snippets (port 8080, docroot `/usr/share/nginx/html`, compose service upstreams). |
| `data/*` | Writable state: nginx cache/logs, custom-domain store, analytics SQLite, entitlements JSON. |
| `notes/relay-portal.txt` | Operator note written when `--with-relay-portal` is selected. |

`init` refuses to overwrite an existing `.banksia-home.json` unless `--force` is
passed. `--force` re-renders generated files while preserving existing secrets
and operator settings from `.env`.

### `init` flags

- `--dir <path>` — home directory to create/update (default: current directory).
- `--domain <host>` — apex hostname (default `banksia.io`).
- `--blog-domain <host>` — blog host base domain (default: same as `--domain`).
- `--origin <url>` — public origin URL (default `https://<domain>`); must be
  `http://` or `https://` with no path, query, fragment or credentials.
- `--with-analytics` — add the analytics collector (port 8787 inside compose,
  published loopback).
- `--with-entitlements` — add the entitlement control plane (port 8786 inside
  compose, published loopback). Requires `--seller <hive-account>` or an existing
  `ENTITLEMENTS_SELLER` in `.env`; there is no default seller.
- `--seller <hive-account>` — Hive account whose public history the entitlement
  control plane follows. Required when entitlements are enabled; normalized to
  lowercase.
- `--with-relay-portal` — record intent for the managed relay portal. The relay
  and portal are a separate repository, so no relay service is added to the
  compose file; see below.
- `--no-interactive` — accepted for deterministic runs; the CLI never prompts
  even without this flag.
- `--force` — overwrite an existing config/generated bundle.

Validation rejects malformed hostnames, origin URLs with paths or credentials,
port conflicts, overlapping backup/data paths, and missing or invalid seller
accounts before writing anything. Missing `ENTITLEMENTS_SELLER` fails `init`
and `render` with a clear error instead of falling back to an upstream account.

## What is included, and what is not

Included by default:

- **Static origin** (`origin`): `nginx:1.27-alpine` serving `dist/spa` at
  `/usr/share/nginx/html`, adapted from `deploy/nginx/banksia.io.conf` with the
  apex and wildcard blog vhosts, security headers, feed/metadata proxies and
  CSP report endpoint. It listens on container port 8080, published only on
  `127.0.0.1:8080`.
- **Origin metadata** (`metadata`): the Node service from `deploy/origin/`
  behind nginx at `/health`, providing chain-aware link previews, blog
  HTML/RSS/sitemap/robots, custom-domain HTML and CSP reports. Port 8790,
  published loopback. It reads `HIVE_RPC_URLS` from `.env` (comma-separated
  HTTP(S) endpoints), falling back to the built-in public RPC list when unset
  or invalid.
- **Generated admin tokens** for enabled services in `.env`.

Optional:

- **Analytics** (`--with-analytics`): `deploy/analytics/` collector and SQLite
  store, consent-gated in the SPA. It tails the nginx logs written to
  `data/nginx-logs` and reads the entitlement store if present. Port 8787.
- **Entitlements** (`--with-entitlements`): `deploy/entitlements/` control plane
  polling the configured seller account's public history. Port 8786. Requires
  an operator-provided `--seller` / `ENTITLEMENTS_SELLER`.

When analytics or entitlements are disabled, their generated nginx API snippets
return an explicit `404` instead of proxying to an absent service. The
custom-domain control plane is not bundled, so its snippet always returns `404`.

Not included:

- **Blog host DNS/certificates**: configure `*.<blog-domain>` DNS and a wildcard
  certificate at your TLS proxy. The existing SPA build's blog constants default
  to `banksia.io`; review the build if you change `--blog-domain`.
- **TLS termination**: the bundle binds only loopback ports; put a reverse proxy
  in front and forward `https://<domain>` (and blog hosts) to
  `http://127.0.0.1:<http-port>`.
- **Hive/Vault keys**: no posting/active keys, relay posting WIF or Vault
  content keys are requested, stored or used. Nothing is signed automatically.
- **Relay portal** (`--with-relay-portal`): the managed relay and upload portal
  live in the separate `banksia-vault-relay` repository. Follow
  `deploy/relay-portal/README.md` and `deploy/relay-portal/docker-compose.example.yml`
  there. Selecting the flag records the component, writes
  `notes/relay-portal.txt`, and makes `doctor` warn; it does not emit a broken
  relay service in this compose file.

## TLS and reverse proxy

Publish only the loopback ports; keep everything else on the host loopback.

| Service | Compose port | Host binding |
| --- | --- | --- |
| origin (nginx) | 8080 | `127.0.0.1:8080` |
| metadata | 8790 | `127.0.0.1:8790` |
| analytics (optional) | 8787 | `127.0.0.1:8787` |
| entitlements (optional) | 8786 | `127.0.0.1:8786` |

Example Caddy site (adjust paths/domain and keep the wildcard blocks you need):

```caddyfile
banksia.example {
    reverse_proxy 127.0.0.1:8080
}
```

For a production domain with account blogs, obtain a certificate covering both
the apex and `*.<blog-domain>`, and configure the reverse proxy to forward the
original `Host` header. Cloudflare users should only trust `CF-Connecting-IP`
from Cloudflare edge ranges; the generated nginx client-IP map does this and
otherwise uses the direct peer address.

## Secrets and custody

- `.env` is written atomically with mode `0600`. `init`, `render`, `doctor`, and
  `status` never print secret values.
- `ANALYTICS_ADMIN_TOKEN` and `ENTITLEMENTS_ADMIN_TOKEN` are generated with
  `crypto.randomBytes(32)`. Rotate them by removing the line from `.env` and
  running `render` (or edit the value yourself), then restart the affected
  service.
- Operator inputs such as `ENTITLEMENTS_SELLER` (required when entitlements are
  enabled), `HIVE_RPC_URLS` (passed to the metadata and optional services),
  `ANALYTICS_OPERATOR_ACCOUNTS`, and the optional `CLOUDFLARE_API_TOKEN` are
  preserved across `render`. Placeholders such as empty values for required
  tokens are reported by `doctor` without printing values.
- Backups contain `.env` (and therefore admin tokens and any operator settings
  you added). Backup archives are mode `0600`, temporary archive files are
  created with mode `0600`, and the backup directory is mode `0700`. Stale temp
  files from dead backup processes are cleaned up. Store copies encrypted and
  restrict access. Do not commit a home directory or backup archive to git.
- The CLI has no server-side signing path and never accepts or stores a Hive
  posting key, active key, relay WIF or Vault keyring.

## Commands

### `doctor`

```bash
node deploy/home/banksia-home.mjs doctor --dir ~/banksia-home
node deploy/home/banksia-home.mjs doctor --dir ~/banksia-home --check-running
```

Checks config parsing, required generated files and built `dist/spa`, required
env keys and placeholders, `.env` permissions, Docker/Compose availability,
loopback port availability, backup directory writability, TLS/domain warnings,
and (with `--check-running`) service `/health` or `/healthz` endpoints. It prints
`PASS`/`WARN`/`FAIL` rows, never prints secrets, and exits 1 if any row fails.

### `render`

```bash
node deploy/home/banksia-home.mjs render --dir ~/banksia-home
```

Re-renders `.env`, `docker-compose.yml`, nginx configs, generated Dockerfiles
and relay notes from `.banksia-home.json`. All outputs are validated and
rendered in memory before any file is written, then each file is replaced
atomically; a render failure leaves existing outputs untouched. Existing
secrets and operator settings are preserved; missing secrets are generated.
Use this after editing component flags, ports, domain, or the config file
manually.

### `up`

```bash
node deploy/home/banksia-home.mjs up --dir ~/banksia-home --dry-run
node deploy/home/banksia-home.mjs up --dir ~/banksia-home
```

`up` requires an existing config/compose file (it never auto-initialises) and
runs `docker compose up -d` in the home directory. `--dry-run` only prints the
command. Build the image with `docker compose build` (or `up --build`) after
pulling source changes.

### `status`

```bash
node deploy/home/banksia-home.mjs status --dir ~/banksia-home
```

Prints the domain, origin, enabled components, configured ports, generated file
presence, and backup count/latest name. No secret values are read into output.

### `backup`, `restore`, `rollback`

```bash
node deploy/home/banksia-home.mjs backup --dir ~/banksia-home
node deploy/home/banksia-home.mjs backup --dir ~/banksia-home --out /secure/banksia-home.tar.gz
node deploy/home/banksia-home.mjs restore --dir ~/banksia-home --file /secure/banksia-home.tar.gz --force
node deploy/home/banksia-home.mjs rollback --dir ~/banksia-home
node deploy/home/banksia-home.mjs rollback --dir ~/banksia-home --to banksia-home-20261222T120000Z.tar.gz
```

- `backup` archives the config, `.env`, generated compose/nginx/build files,
  notes, and declared `data/` volumes into a timestamped gzip tar in
  `backups/` (or `--out`). It writes a `manifest.json` with `createdAt`, config
  SHA-256 hash and the file list — no secret values. Default backups rotate,
  keeping the newest 10 (`backupKeep` in config). `backupDir` must not equal or
  overlap the backed-up paths (for example `data/` or its subdirectories).
- `restore` validates member paths (rejects absolute paths, `..` traversal,
  links and special files), verifies the manifest's config hash and validates
  the extracted config before installing anything. It refuses to overwrite
  existing files without `--force` and swaps entries into place from a sibling
  staging directory. If installing fails and rollback also fails, the original
  directory is preserved and its path is included in the error instead of being
  deleted.
- `rollback` restores the newest backup (or `--to <file|name>`) with `--force`
  semantics. It leaves unrelated files such as the `backups/` directory intact.

### `help` / `version`

```bash
node deploy/home/banksia-home.mjs help
node deploy/home/banksia-home.mjs version
```

## Upgrade flow

1. Pull the repository changes and install/build the SPA:
   ```bash
   git pull --ff-only
   bun install
   bun run build
   ```
2. Re-render the home bundle to pick up config or template changes (secrets
   are preserved):
   ```bash
   node deploy/home/banksia-home.mjs render --dir ~/banksia-home
   ```
3. Rebuild and restart the stack:
   ```bash
   cd ~/banksia-home
   docker compose build
   docker compose up -d
   ```
4. Run `doctor --check-running` and confirm the services are healthy.

The generated Dockerfiles build the metadata/analytics/entitlements bundles from
the current repository checkout; `origin` serves the freshly built `dist/spa`.

## Doctor troubleshooting

- **`env keys: missing or placeholder ...`** — inspect `.env` and set the named
  key (or rerun `render` after removing the placeholder value so a fresh token is
  generated). `doctor` never echoes values.
- **`files: missing: .../dist/spa/index.html`** — run `bun run build` in the
  repository root; the static container binds `dist/spa`.
- **`env permissions: ... mode 644`** — run `chmod 600 ~/banksia-home/.env`.
- **`port ... is already in use`** — stop the conflicting process or change the
  port in `.banksia-home.json` and run `render`; `--check-running` skips the
  port-free check and probes health endpoints instead.
- **`docker` / `docker compose` fail** — install Docker and the Compose v2
  plugin; `up` requires both.
- **`health ... unreachable` under `--check-running`** — check
  `docker compose ps` and `docker compose logs` in the home directory. The
  generated stack publishes only loopback ports; probe it locally.
- **TLS/domain warnings** — expected until a reverse proxy terminates TLS and
  forwards the domain; verify DNS and certificate coverage for the apex and
  wildcard blog domain.
- **Relay portal warning** — the relay/portal stack lives in the separate
  `banksia-vault-relay` repository. Follow `deploy/relay-portal/README.md`; do
  not add relay secrets to this home's `.env`.
