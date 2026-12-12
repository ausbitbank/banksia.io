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
  Nginx --> Domains["Custom domains<br/>127.0.0.1 loopback"]
  Domains --> Edge["HAProxy SNI + Caddy<br/>on-demand TLS"]
```

The production site is served by nginx from `/var/www/banksia.io` on a single
origin host, with history-mode fallback to `index.html`. Cloudflare sits in
front. The canonical virtual-host file is
[`deploy/nginx/banksia.io.conf`](../deploy/nginx/banksia.io.conf); it owns the
security headers, the no-trailing-slash redirect, real 404 statuses, the
manifest content type and the SSI metadata shell for dynamic routes.

The same vhost also lists `www.banksia.io` and the legacy `hive.ausbit.dev`.
Both are compatibility names: `www` 301s to the apex, and the legacy host's
non-`@` paths also 301 while its literal `@` paths stay behind Cloudflare's
managed challenge. Canonical, Open Graph, sitemap and robots URLs always point
at `banksia.io`.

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
`/analytics`, `/api/domains`, `/api/entitlements` or `/api/analytics` locations
are missing, if a second enabled vhost claims either host, or if a docroot
directory named like a route (for example `join/`) would redirect `/join` to
`/join/` and back.

SPA deploys never write nginx config, so sync the vhost whenever a prerendered
route or proxy location is added. The same script installs the vhost, the
metadata/custom-domain `conf.d` files and every API snippet, including the
entitlement and analytics proxies:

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
commit to the Guildmoot fleet's sources control API on the bot host — server
`banksia` under `/home/ausbitbank/guildmoot-fleet`, port from `fleet.json`. The
sources service keeps the per-repo baseline and queues the announcement in
`#dev-chat`. The admin token is read from `servers/banksia/sources.env` on that
host and never leaves it.

```bash
./scripts/notify-discord-deploy.sh --dry-run   # payload only
DISCORD_DEPLOY_NOTIFY=0 ./scripts/deploy.sh    # skip this deploy
```

Override `DISCORD_DEPLOY_HOST`, `DISCORD_DEPLOY_FLEET`, `DISCORD_DEPLOY_SERVER`
or `DISCORD_DEPLOY_CHANNEL` when the fleet or channel moves. A notification
failure prints a warning and never fails the deploy.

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
([`scripts/stamp-build.mjs`](../scripts/stamp-build.mjs)), which is what makes
the existing "new version" notice fire for normal deploys rather than only when
`sw.js` is edited. The notice is non-modal, appears once per waiting worker, and
applies the update automatically when the tab is backgrounded. It is suppressed
when the page already loaded the deployed build (the waiting worker only
refreshes the offline cache), and account blogs (`*.banksia.io`) never show it:
each subdomain has its own origin and worker, so a waiting worker activates when
the reader closes or leaves the tab instead of interrupting a blog visit.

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

## Entitlements, analytics and custom domains

Three more loopback services share the origin host:

- the entitlement control plane ([`deploy/entitlements/`](../deploy/entitlements/))
  polls `@banksia-io` history and keeps one entitlement row per paid subject;
- the consent-gated analytics collector ([`deploy/analytics/`](../deploy/analytics/))
  stores first-party events in SQLite and serves creator/operator summaries;
- the custom-domain control plane ([`deploy/custom-domains/`](../deploy/custom-domains/))
  verifies DNS, writes `domains.json` and hands certificates to Caddy.

nginx exposes them only through the `/api/entitlements`, `/api/analytics` and
`/api/domains` locations. Follow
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
`~/.config/banksia/certbot.env`, then `~/.config/banksia/cloudflare.ini`).

For the apex and compatibility names, install the vhost and run this once on the
host so the certificate covers all three names:

```bash
certbot --nginx -d banksia.io -d www.banksia.io -d hive.ausbit.dev
```

## Host provisioning

The cutover is complete; these steps are only needed when rebuilding a host from
scratch.

1. Point `banksia.io` and `www.banksia.io` at Cloudflare and add the zone.
2. Install the vhost, enable it and disable any old symlink so only one server
   block owns the names:

   ```bash
   scp deploy/nginx/banksia.io.conf "$REMOTE:/tmp/"
   ssh "$REMOTE" 'sudo install -m 644 /tmp/banksia.io.conf /etc/nginx/sites-available/banksia.io'
   ssh "$REMOTE" 'sudo ln -sf /etc/nginx/sites-available/banksia.io /etc/nginx/sites-enabled/banksia.io'
   ssh "$REMOTE" 'sudo rm -f /etc/nginx/sites-enabled/hive.ausbit.dev'
   ssh "$REMOTE" 'sudo nginx -t && sudo systemctl reload nginx'
   ```

3. Issue or expand the certificate so the same vhost covers all three names:

   ```bash
   ssh "$REMOTE" 'sudo certbot --nginx -d banksia.io -d www.banksia.io -d hive.ausbit.dev'
   ```

   Keep the certbot-managed `ssl_certificate` lines it writes.

4. Deploy the SPA with `./scripts/deploy.sh`.
5. Deploy the origin metadata service with `bun run metadata:deploy`, install the
   `deploy/nginx/` conf.d and snippet files, issue the `*.banksia.io` wildcard
   certificate, and remove any legacy Worker routes. The origin vhost now
   handles account/post metadata, blog hosts, RSS, sitemap, robots and CSP.
6. Confirm `https://banksia.io` returns the app. `https://www.banksia.io` must
   301 to the apex, and `https://hive.ausbit.dev/` must either 301 or keep its
   existing edge challenge; it is never advertised or canonical. Canonical,
   Open Graph and JSON-LD URLs must always be `banksia.io`.

## Real visitor IPs and logs

The origin trusts Cloudflare's `CF-Connecting-IP` header so access logs record
real visitor IPs instead of edge IPs. The trusted ranges live in
[`deploy/nginx/cloudflare-realip.conf`](../deploy/nginx/cloudflare-realip.conf)
and are refreshed from Cloudflare with `bun run nginx:ips`; the real-IP include
and JSON access log ship in `banksia.io.conf`. See
[`docs/analytics-review.md`](analytics-review.md) for the traffic analysis that
prompted it.

## Related docs

- [`docs/SECURITY.md`](SECURITY.md) — headers, CSP and the key model
- [`deploy/origin/README.md`](../deploy/origin/README.md) — metadata service
- [`deploy/entitlements/README.md`](../deploy/entitlements/README.md) — entitlement plane
- [`deploy/analytics/README.md`](../deploy/analytics/README.md) — analytics collector
- [`deploy/custom-domains/README.md`](../deploy/custom-domains/README.md) — custom-domain edge
- [`deploy/relay-portal/README.md`](../deploy/relay-portal/README.md) — managed Vault relay portal
- [`docs/integrations/entitlements-cutover-runbook.md`](integrations/entitlements-cutover-runbook.md) — money/consent cutover
