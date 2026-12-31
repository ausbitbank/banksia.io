# Deployment

The `banksia.io` cutover is complete. This page is the operator reference for the
current origin host and for rebuilding one from scratch.

## Shape

```mermaid
flowchart LR
  Visitor["Visitor"] --> CF["Cloudflare"]
  CF --> Nginx["nginx :443<br/>banksia.io + *.banksia.io"]
  Nginx --> SPA["SPA docroot<br/>/var/www/banksia.io"]
  Nginx --> Meta["Metadata + CSP<br/>127.0.0.1:8790"]
  Nginx --> Ent["Entitlements<br/>127.0.0.1 loopback"]
  Nginx --> Analytics["Analytics<br/>127.0.0.1 loopback"]
  Nginx --> Embeds["Embeds<br/>127.0.0.1:8793"]
  Nginx --> Query["Query gateway (optional)<br/>127.0.0.1:8788"]
  Nginx --> Domains["Custom domains<br/>127.0.0.1 loopback"]
  Domains --> Edge["HAProxy SNI + Caddy<br/>on-demand TLS"]
```

The production site is served by nginx from `/var/www/banksia.io` on a single
origin host, with history-mode fallback to `index.html`. Cloudflare sits in
front. Five loopback services share the origin host: the metadata/CSP service
(`127.0.0.1:8790`), entitlements, analytics, embeds (`127.0.0.1:8793`) and the
custom-domain control plane. An optional sixth sidecar, the query gateway
(`127.0.0.1:8788`), serves `/api/v1` when deployed. The canonical virtual-host
file is
[`deploy/nginx/banksia.io.conf`](../deploy/nginx/banksia.io.conf); it owns the
security headers, the no-trailing-slash redirect, real 404 statuses, the
manifest content type and the SSI metadata shell for dynamic routes.

The same vhost also lists `www.banksia.io` and the legacy `hive.ausbit.dev`.
Both are compatibility names and both permanently 301 to the apex, preserving
the request URI. Canonical, Open Graph, sitemap and robots URLs always point at
`banksia.io`.

## Configuration

Copy [`.env.example`](../.env.example) to `.env` and fill in the operator values.
`REMOTE` is the SSH host or alias that runs the production stack; the scripts
load the rest from the same file. Secrets (Cloudflare API token, custom-domain
admin token, optional posting WIF) belong in `.env` and never in the repository.
`.env` is gitignored, and `.env.example` documents every key.

If the checkout is on a shared or permission-stripping mount, keep secrets in a
600-mode file elsewhere and point `BANKSIA_ENV_FILE` at it; the repo `.env` still
supplies the non-secret settings. An explicit environment variable wins over
both files, so one-off overrides still work:

```bash
REMOTE=staging ./scripts/deploy.sh
```

## Deploy the SPA

```bash
./scripts/deploy.sh
```

The deploy script lints, builds, prerenders metadata-only crawler snapshots,
creates a timestamped tarball backup, uploads the build to a staging directory
and activates it with rsync. Before activation it runs
[`scripts/check-nginx-host.sh`](../scripts/check-nginx-host.sh), which aborts if
the one shared vhost stops serving `banksia.io` or stops accepting the legacy
`hive.ausbit.dev` name, if the docroot moves, if the `/about`, `/domains`,
`/analytics`, `/share`, `/api/domains`, `/api/entitlements`, `/api/analytics`,
`/api/v1` or revision-shell locations are missing, if the shared Cloudflare
real-IP includes are missing, if a second enabled vhost claims either host, or
if a docroot directory named like a route (for example `join/`) would redirect
`/join` to `/join/` and back.

SPA deploys never write nginx config, so sync the vhost whenever a prerendered
route or proxy location is added. The same script installs the vhost, the
metadata/custom-domain `conf.d` files, the shared Cloudflare real-IP includes,
every API snippet (entitlement, analytics, embeds and query gateway) and
`files.banksia.io.conf` when its certificate exists:

```bash
bash scripts/apply-nginx-vhost-remote.sh --apply
```

The post-deploy gate ([`scripts/verify-deploy.mjs`](../scripts/verify-deploy.mjs))
also requests every prerendered route and fails on a redirect loop or a 404. The
deploy script prints the backup path and matching rollback command:

```bash
./scripts/rollback.sh ~/banksia-backups/banksia.io-<timestamp>.tar.gz
```

Rollback first snapshots the current deployment, so a rollback is reversible.
Override `REMOTE` and `REMOTE_DIR` for another host.

### Deploy notifications

The last step calls `scripts/notify-discord-deploy.sh`, which posts the deployed
commit (short SHA with a GitHub link, subject, branch and UTC timestamp) to a
Discord channel webhook. The webhook URL is a secret and is never committed: it
lives in `DISCORD_DEPLOY_WEBHOOK` in `.env` or `BANKSIA_ENV_FILE`. Nothing else
is contacted — no fleet, no bot host and no control API — and the URL is never
printed or logged.

```bash
./scripts/notify-discord-deploy.sh --dry-run   # payload only
DISCORD_DEPLOY_NOTIFY=0 ./scripts/deploy.sh    # skip this deploy
```

Override `DISCORD_DEPLOY_WEBHOOK` or `DISCORD_DEPLOY_REPO` (for the commit
link) per run. An unset webhook or a failed post prints a warning and never
fails the deploy.

### DHF ledger refresh

The proposals page reads a committed payout ledger from
`/var/www/banksia.io/data/dhf-ledger.json`. The production host has Docker but
no Node, Bun or `psql`, so a small Docker image owns the daily incremental
refresh:

```bash
./scripts/install-dhf-ledger-cron.sh
```

The script installs `~/banksia-ledger` on `$REMOTE`, builds
`banksia-dhf-ledger:latest`, runs one refresh, and installs a 01:15 daily cron
with a `flock` guard. It reads the previous snapshot from the live docroot,
queries only payouts after its watermark, validates the totals and atomically
replaces the JSON. A no-change run leaves the file untouched. No SPA redeploy is
needed for a ledger refresh.

Regular SPA deploys never run the HafSQL generator and never overwrite an
existing live ledger. The built snapshot only seeds a fresh host; activation
excludes `/data/dhf-ledger.json`, and the cron owns subsequent updates.

- Log: `~/logs/dhf-ledger.log`
- Manual run: `~/banksia-ledger/run-dhf-ledger.sh`
- Source and attribution: HafSQL by **@mahdiyari**; the page links the HafSQL
  docs and the DHF proposal search at `/proposals?search=mahdiyari`.

## Caching, versions and rollback safety

Activation deliberately keeps the previous builds' content-hashed `/assets/`
files for `KEEP_DAYS` days (default 45) and prunes only older files. A tab that
was opened before a deploy can therefore still load the lazy chunks its old
bundle asks for. In front of that, the vhost serves HTML shells `no-cache` and
`/assets/` as `immutable`, and [`src/boot/chunkRecovery.js`](../src/boot/chunkRecovery.js)
turns any remaining chunk-load failure into one automatic reload instead of a
dead navigation. If Cloudflare is caching HTML (a Cache Everything rule or a
fixed Browser Cache TTL), set it back to "Respect Existing Headers": a pinned
shell defeats all of the above.

The build stamps a unique id into `sw.js` and `version.json`
([`scripts/stamp-build.mjs`](../scripts/stamp-build.mjs)), so the worker's cache
name changes on every deploy. Banksia deliberately shows no update prompt or
banner: a waiting worker activates naturally when the reader closes or leaves
the tab, ordinary navigation serves the new shell, and a tab that outlives a
deploy and hits a missing lazy chunk reloads once via
[`src/boot/chunkRecovery.js`](../src/boot/chunkRecovery.js) (with a one-minute
cooldown to avoid reload loops). The About build panel and footer build stamp
still compare `/version.json` with the running commit for manual inspection.
Account blogs (`*.banksia.io`) use the same silent worker behavior; custom
domains never install a worker.

[`scripts/changelog.mjs`](../scripts/changelog.mjs) writes `/changelog.json` with
the newest `feat`, `fix` and `perf` commits (docs, tests, chores, refactors and
infrastructure-only areas are filtered out). `/about#build` renders those
entries as a condensed recent changelog, with links to the commit and the full
GitHub history.

The running commit is baked into the bundle at build time, and `/about#build`
plus the footer build stamp compare it with `/version.json` to show whether the
tab is current, when it loaded, and when the origin last deployed. The footer
stamp links straight to that panel.

## Origin metadata service

Chain-aware link-preview metadata, blog-host HTML/RSS/sitemap/robots, custom
domain shells and CSP reports are served by a small origin service
([`deploy/origin/`](../deploy/origin/)), proxied by nginx on `127.0.0.1:8790`
and cached for five minutes. It replaces the former Cloudflare Worker, so there
is no separate edge script to deploy or monitor.

```bash
bun run metadata:deploy
# or
./scripts/deploy-metadata.sh
```

The SPA deploy script does not touch it. Edge traffic-rule plans and the traffic
analysis behind them live in [`deploy/cloudflare/RULES.md`](../deploy/cloudflare/RULES.md)
and [`docs/analytics-review.md`](analytics-review.md).

## Entitlements, analytics, embeds, query gateway and custom domains

Four more loopback services share the origin host:

- the entitlement control plane ([`deploy/entitlements/`](../deploy/entitlements/))
  polls `@banksia-io` history and keeps one entitlement row per paid subject;
- the consent-gated analytics collector ([`deploy/analytics/`](../deploy/analytics/))
  stores first-party events in SQLite and serves creator/operator summaries;
- the embed renderer ([`deploy/embeds/`](../deploy/embeds/)) serves public embed
  cards and oEmbed on `127.0.0.1:8793`;
- the custom-domain control plane ([`deploy/custom-domains/`](../deploy/custom-domains/))
  verifies DNS, writes `domains.json` and hands certificates to Caddy.

nginx exposes them only through the `/api/entitlements`, `/api/analytics`,
`/embed/`, `/oembed` and `/api/domains` locations. Deploy the embed sidecar with
`bun run embeds:deploy`.

The optional Hive Query Gateway
([`deploy/query-gateway/`](../deploy/query-gateway/)) is a read-only sidecar on
`127.0.0.1:8788`; the origin vhost proxies `/api/v1` to it through
[`deploy/nginx/snippets/banksia-query-gateway-api.conf`](../deploy/nginx/snippets/banksia-query-gateway-api.conf).
Deploy it with `bun run query-gateway:deploy` when its API is enabled; the SPA
does not require it. Follow
[`docs/integrations/entitlements-service.md`](integrations/entitlements-service.md)
and the [cutover runbook](integrations/entitlements-cutover-runbook.md) before
changing the money or consent model.

The custom-domain edge uses HAProxy for the SNI split and Caddy for on-demand
TLS. Its install order, environment and certificate flow are in
[`deploy/custom-domains/README.md`](../deploy/custom-domains/README.md).

In the single-public-IP profile, HAProxy sends PROXY protocol v2 to **both**
backends. The repo `banksia.io` and `files.banksia.io` vhosts therefore listen
with `listen 127.0.0.1:443 ssl proxy_protocol;`; removing `proxy_protocol`
leaves nginx seeing `127.0.0.1` for every visitor, which breaks the Cloudflare
real-IP restore, the per-IP rate limiters and the analytics visitor hash. A
direct loopback probe must send the header: `curl --haproxy-protocol`. Any other
443 vhost on the same host must use the same loopback + `proxy_protocol` listen
options.

## Certificates

The `*.banksia.io` origin certificate is a Let's Encrypt DNS-01 wildcard renewed
by `~/bin/renew-wildcard-cert.sh`, installed from
[`scripts/renew-wildcard-cert.sh`](../scripts/renew-wildcard-cert.sh). It reads
the Cloudflare credentials from `CLOUDFLARE_CREDENTIALS` (or from
`~/.config/banksia/certbot.env`, then `~/.config/banksia/cloudflare.ini`). On a
fresh host, issue it once with certbot's DNS-01 Cloudflare authenticator under
`--cert-name banksia-wildcard`; the renewal script only renews an existing
certificate.

For the apex and compatibility names, issue the certificate once with certbot's
webroot authenticator so it covers all three names:

```bash
sudo certbot certonly --webroot -w /var/www/banksia.io \
  -d banksia.io -d www.banksia.io -d hive.ausbit.dev --cert-name banksia.io
```

`certbot --nginx` is not used: the repository owns the vhost, and certbot only
issues and renews the certificate. The existing `ssl_certificate` lines already
point at `/etc/letsencrypt/live/banksia.io/`. The webroot server must answer
`/.well-known/acme-challenge/` on port 80 first; on a fresh host, run a temporary
HTTP-only server (or use `--standalone` with nginx stopped) until issuance
succeeds.

The files host uses the same webroot flow:

```bash
sudo certbot certonly --webroot -w /var/www/files.banksia.io \
  -d files.banksia.io --cert-name files.banksia.io
```

## Host provisioning

The cutover is complete; these steps are only needed when rebuilding a host from
scratch.

1. Point `banksia.io`, `www.banksia.io`, `files.banksia.io` and the account
   hosts at Cloudflare and add the zone.
2. Install nginx, certbot, Docker and rsync on the host, and create the docroots:

   ```bash
   ssh "$REMOTE" 'sudo install -d -m 755 /var/www/banksia.io /var/www/files.banksia.io'
   ```

3. Before the repo vhosts can pass `nginx -t`, their certificate files must
   exist under `/etc/letsencrypt/live/`. Serve the docroots over port 80 with a
   temporary HTTP-only server and issue the apex, `files.banksia.io` and
   `*.banksia.io` certificates as described in [Certificates](#certificates).
   The wildcard is issued once with the DNS-01 Cloudflare authenticator and
   then renewed by [`scripts/renew-wildcard-cert.sh`](../scripts/renew-wildcard-cert.sh).
4. Remove any old vhost symlink and apply the complete repository config:

   ```bash
   ssh "$REMOTE" 'sudo rm -f /etc/nginx/sites-enabled/hive.ausbit.dev'
   bash scripts/apply-nginx-vhost-remote.sh --apply
   ```

   On a fresh host the script installs the apex vhost, creates its enabled
   symlink, installs the `cloudflare-realip.conf` and `cloudflare-client-ip.conf`
   includes, the metadata/custom-domain `conf.d` files, all API snippets and,
   when its certificate exists, `files.banksia.io.conf`. It runs `nginx -t`,
   reloads nginx and rolls back every managed file if the test fails.
5. Deploy the SPA with `./scripts/deploy.sh` and the origin services with:

   ```bash
   bun run metadata:deploy
   bun run embeds:deploy
   bun run query-gateway:deploy   # optional /api/v1 gateway
   ```

   Remove any legacy Worker routes. The origin vhost handles account/post
   metadata, blog hosts, RSS, sitemap, robots and CSP.
6. Confirm `https://banksia.io` returns the app. `https://www.banksia.io` and
   `https://hive.ausbit.dev/` must both 301 to the apex; the legacy host is
   never advertised or canonical. Canonical, Open Graph and JSON-LD URLs must
   always be `banksia.io`.

## Real visitor IPs and logs

The origin trusts Cloudflare's `CF-Connecting-IP` header so access logs record
real visitor IPs instead of edge IPs. The trusted ranges live in
[`deploy/nginx/cloudflare-realip.conf`](../deploy/nginx/cloudflare-realip.conf)
and the client-IP recovery rules in
[`deploy/nginx/cloudflare-client-ip.conf`](../deploy/nginx/cloudflare-client-ip.conf);
both are refreshed from Cloudflare with `bun run nginx:ips` and installed by
`scripts/apply-nginx-vhost-remote.sh`. The real-IP includes and JSON access log
ship in `banksia.io.conf`. See
[`docs/analytics-review.md`](analytics-review.md) for the traffic analysis that
prompted it.

## Related docs

- [`docs/SECURITY.md`](SECURITY.md) — headers, CSP and the key model
- [`deploy/origin/README.md`](../deploy/origin/README.md) — metadata service
- [`deploy/entitlements/README.md`](../deploy/entitlements/README.md) — entitlement plane
- [`deploy/analytics/README.md`](../deploy/analytics/README.md) — analytics collector
- [`deploy/embeds/README.md`](../deploy/embeds/README.md) — embed sidecar on `127.0.0.1:8793`
- [`deploy/query-gateway/README.md`](../deploy/query-gateway/README.md) — optional Hive Query Gateway on `127.0.0.1:8788`
- [`deploy/custom-domains/README.md`](../deploy/custom-domains/README.md) — custom-domain edge
- [`deploy/relay-portal/README.md`](../deploy/relay-portal/README.md) — managed Vault relay portal
- [`docs/integrations/entitlements-cutover-runbook.md`](integrations/entitlements-cutover-runbook.md) — money/consent cutover
