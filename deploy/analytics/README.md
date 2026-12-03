# Banksia analytics service

Status: **prototype / first release.** The collector, aggregate store, entitlement
gate and HTTP API are implemented and covered by unit tests. It is not deployed
and nginx is not yet reloaded on the host.

## What it does

Tails the existing nginx JSON access logs and turns page loads into a small,
bounded daily aggregate per Hive account: views, a daily unique-reader estimate,
top posts and referrers. No cookie, no client beacon, no raw IP in the store.

```text
nginx hive_analytics JSON log
        │
        ▼
  parse + attribute ──► daily aggregates (HLL uniques)
        │                         │
        │                         ▼
        └── cursor per file   GET /api/analytics/summary?account=alice
                                  ▲
                                  │ gated by the `analytics` entitlement
                              SPA /analytics
```

## Why logs, not a beacon

The vhost already logs one JSON line per request with `ts`, `ip`, `class`
(bot/browser), `host`, `method`, `uri`, `status`, `ref` and `ua`. Reading that
stream means:

- no extra request from the reader's browser;
- no client-side script, ad-blocker loss or CORS surface;
- bots are already classified by nginx;
- the source of truth is the same edge that serves the page.

The trade-off is that only full page loads are counted. Client-side SPA
navigation without a reload does not appear in the access log. The page says so
instead of overstating the number.

## Attribution

| Host | Rule |
| --- | --- |
| `banksia.io`, `www.banksia.io`, `hive.ausbit.dev` | `/@author/permlink` → author + post; `/@author` and account sub-routes → author |
| `<account>.banksia.io` | label decoded to the account; `/`, `/p/:permlink`, `/:permlink`, `/@:author/:permlink` |
| Custom blog domain | host mapped through the custom-domain store (`dnsOk`, not released) |

Ignored before aggregation: non-GET requests, non-200/304 responses, the `bot*`
and `none` client classes, assets, `/api/`, `/assets/`, `/statics/`, feeds,
sitemaps, manifests, service workers and files with an asset extension.

## Privacy

- The visitor hash is `sha256(secret | UTC day | IP | UA | host)` truncated to
  12 bytes. The secret is generated once and stored in the 0600 analytics file.
- Raw IPs and user agents are not copied into the store.
- The hash rotates every UTC day, so there is no cross-day identity.
- Unique readers use a 1024-register HyperLogLog per account per day. The
  dashboard labels the result “daily unique readers”, not a cross-day audience.
- No cookies, localStorage or client identifiers are involved.

The nginx logs still contain raw IPs at the OS level. Their retention and access
are a separate host policy.

## Entitlement gate

Reads require an active `analytics` entitlement for the account:

```js
resolver.allow('analytics', account)
```

The service reads the entitlement store directly (`ANALYTICS_ENTITLEMENTS_FILE`)
and fails closed when it is missing or unreadable. `ANALYTICS_ALLOW_ACCOUNTS` is a
development bypass; leave it empty in production.

The plan is enabled in `src/config/entitlementPlans.js`. Publish its product
before selling it:

```bash
bun scripts/publish-entitlement-product.mjs \
  --kind analytics --permlink banksia-pro \
  --price 5.000 --recurrence 730 --one-time --status 2
```

Then broadcast with `HIVE_POSTING_WIF` and `--broadcast`, and edit the same
permlink to `--status 1` after the live smoke.

## HTTP API

Loopback listener: `127.0.0.1:8787`, proxied at `/api/analytics`.

On `hurgenburgen` the host publishes the container's `8787` as
`127.0.0.1:8791` because `8787` is already used by `pc-web`; the nginx snippet
proxies to `8791`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | none | Liveness |
| `GET` | `/api/analytics/config` | none | Plan, product, range and retention |
| `GET` | `/api/analytics/status?account=` | none | Whether the account is entitled |
| `GET` | `/api/analytics/summary?account=&days=` | entitlement | Aggregated dashboard data |
| `POST` | `/api/analytics/tick` | bearer admin | Tail the logs now |

A non-entitled account gets `402 plan_required` from `summary`. `status` always
answers so the UI can show the upgrade card.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `ANALYTICS_DATA` | `/data/analytics.json` | Atomic JSON store |
| `ANALYTICS_HOST` | `127.0.0.1` | |
| `ANALYTICS_PORT` | `8787` | |
| `ANALYTICS_ADMIN_TOKEN` | empty | Empty disables `tick` |
| `ANALYTICS_LOG_FILES` | two nginx logs | Comma-separated |
| `ANALYTICS_DOMAINS_FILE` | `…/domains.json` | Custom-host attribution |
| `ANALYTICS_ENTITLEMENTS_FILE` | `…/entitlements.json` | Read-only gate |
| `ANALYTICS_ALLOW_ACCOUNTS` | empty | Dev bypass |
| `ANALYTICS_PLAN` | `analytics` | Entitlement kind |
| `ANALYTICS_RETENTION_DAYS` | `90` | Days pruned on each write |
| `ANALYTICS_MAX_DAYS` | `90` | Largest dashboard range |
| `ANALYTICS_TICK_INTERVAL_MS` | `60000` | |
| `ANALYTICS_ENABLE_POLLER` | `true` | |
| `ANALYTICS_BACKFILL` | `false` | First run starts at EOF |
| `ANALYTICS_MAX_BYTES_PER_TICK` | `2097152` | Bounded read per file |
| `ANALYTICS_LOG_LEVEL` | `info` | |

See [`analytics.env.example`](analytics.env.example).

## Build and run

```bash
bun build deploy/analytics/server.mjs --target=node --outfile=server.bundle.mjs
node server.bundle.mjs
```

The process needs read access to the nginx access logs (for example, membership
of the `adm` group) and write access to `ANALYTICS_DATA` only.

For a systemd host, copy the bundle to `/opt/banksia/analytics/server.mjs`, the
env file to `/etc/banksia/analytics.env`, install
[`systemd/banksia-analytics.service`](systemd/banksia-analytics.service), then
`systemctl enable --now banksia-analytics`. The unit already adds
`SupplementaryGroups=adm` and a read-only `/var/log/nginx` mount.

## Verification

```bash
bunx vitest run tests/unit/analytics-parse.spec.js \
  tests/unit/analytics-aggregate.spec.js \
  tests/unit/analytics-service.spec.js
```

18 tests cover bot/asset/status filtering, apex and blog attribution, custom
domains, referrer labelling, daily hash rotation, HLL accuracy, retention, range
summaries, the entitlement gate, allowlists, cursors and missing log files.

## Not included

- No client beacon, campaign parameters, country breakdown or real-time view.
- No cross-day unique audience; the daily HLL is summed and labelled honestly.
- No public API key or per-account token; an entitled account's aggregate is
  readable by anyone who knows the account name. A signed reader token is the
  next auth step if private stats are required.
- No log shipping; the service must run on the same host as nginx.
- No historical import unless `ANALYTICS_BACKFILL=1` is set deliberately.
