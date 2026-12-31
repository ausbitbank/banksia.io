# Banksia analytics service

Status: **v2 deployed.** The consent-gated client events, SQLite store, creator
summary and operator summary are live. `/analytics` is direct-address only until
the product is published; the account-menu and command-palette entries were
removed. The product itself is not published on chain yet.

## What it does

Two inputs share one SQLite event table:

```text
Consented browser events
  route views + content/product attribution
        │ POST /api/analytics/collect (first-party, no-store)
        ▼
   SQLite events ──► creator summary (owner = account)
        ▲
        │          └─► operator summary (admin token)
nginx JSON access logs
  server/bot/edge baseline (server_request rows)
```

The nginx tail is an operator-side baseline only. It never inflates a creator's
numbers: creator queries always filter `source = 'client'` and `owner = account`.

## Consent model

Analytics is **off until the visitor chooses “Allow analytics”** in the
first-party banner. The copy is explicit; there is no pre-ticked consent and no
tracking before a choice.

- The choice is stored in `localStorage` as `banksia.analyticsConsent.v1`.
- “Essential only” disables collection and clears the in-memory queue.
- The choice can be changed later in `/settings` and is described in `/privacy`.
- No analytics cookie, no third-party tracker, no account name in an event.
- A random per-tab session id lives in `sessionStorage`; the server groups
  repeat views with a daily-rotating hash of IP + UA + host + salt.

## Attribution

The router sets the content owner explicitly, rather than guessing from logs:

| Route | Owner | Content |
| --- | --- | --- |
| `/@author/permlink` | post author | `author/permlink` post |
| `/@author` and account sub-routes | account | profile |
| `/pay?product=author/permlink` | product author | product |
| `*.banksia.io` blog home/about/portfolio | blog account | blog |
| blog post `/p/:permlink` or `/@author/:permlink` | blog account | `author/permlink` post |
| blog shop product | blog account | product |
| home, browse, wallet, search, settings | none | operator-only route view |

Generic app usage is still recorded for the operator, but it never appears in a
creator's dashboard.

## Event model

Phase 1 sends `route_view` with:

```text
route, path, owner, post, product, content_type, ref, signed_in
```

The collector also accepts named events for the next phases: `content_view`,
`product_view`, `read`, `share`, `action`, `search`, `web_vitals`, `js_error`.
The server adds `ts`, `day`, `source`, `visitor`, `country`, `device` and
`browser`, and validates every field.

SQLite schema:

```sql
events(id, ts, day, type, source, owner, post, product, content_type,
       path, route, ref, country, device, browser, session, visitor,
       signed_in, duration_ms, scroll_pct, meta)
cursors(file, inode, offset, checked_at)
settings(key, value)          -- daily visitor-hash salt
```

Indexes cover `(owner, day, type)`, `(day, type)`, `post`, `product` and
`visitor`. Raw events are pruned after `ANALYTICS_RETENTION_DAYS` (90 by
default); the schema is ready for daily rollups when the volume needs them.

## Creator summary

`GET /api/analytics/summary?account=alice&days=30`, gated by the `analytics`
entitlement:

- page views, unique readers, sessions
- top posts and products
- profile/blog/shop pages
- referrer hosts
- countries and devices
- a zero-filled daily series

The dashboard at `/analytics` renders these for the signed-in account. It is
currently **direct-address only**: the account-menu and command-palette entries
were removed until the product is published and the data has time to collect.

## Operator summary

Two authorisation paths share the same query:

- **Browser posting-key challenge.** `GET /api/analytics/operator/challenge?account=…`
  issues a five-minute text challenge, but only for accounts in
  `ANALYTICS_OPERATOR_ACCOUNTS` (default `ausbitbank,banksia-io`). The client
  signs it with the account's normal posting-key signer (Keychain, SmartLock or
  HiveAuth) and posts `{ account, challenge, signature, days }` to
  `POST /api/analytics/operator`. The server verifies the recovered key against
  the on-chain posting authority and returns a 30-minute in-memory session
  token. `/analytics` shows the operator panel only for allowlisted accounts and
  uses the session for range changes.
- **Admin token.** `GET /api/analytics/operator?days=30` with
  `Authorization: Bearer $ANALYTICS_ADMIN_TOKEN` remains available for CLI and
  local reports.

The summary contains:

- client views, visitors, sessions and signed-in views
- server/edge request baseline
- top routes, event types and content owners
- countries, devices and a combined daily series

It is aggregate app usage only; no account identity or event-level visitor data
is exposed.

## HTTP API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/analytics/collect` | consent (client) | Accept a batched event payload |
| `GET` | `/api/analytics/config` | none | Plan, price, consent mode, batch limits |
| `GET` | `/api/analytics/status?account=` | none | Whether the account is entitled |
| `GET` | `/api/analytics/summary?account=&days=` | entitlement | Creator dashboard |
| `GET` | `/api/analytics/operator/challenge?account=` | operator allowlist | Issue a signed operator challenge |
| `POST` | `/api/analytics/operator` | posting-key signature | Verify, create a session, return the summary |
| `GET` | `/api/analytics/operator?days=` | admin token or operator session | Whole-app summary |
| `POST` | `/api/analytics/tick` | bearer admin | Tail the nginx logs now |

`collect` accepts at most 50 events per batch and 32 KB by default. Invalid
events are dropped individually.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `ANALYTICS_DATA` | `/data/analytics.sqlite` | SQLite event store |
| `ANALYTICS_HOST` | `127.0.0.1` | |
| `ANALYTICS_PORT` | `8787` | 8791 on the production host |
| `ANALYTICS_ADMIN_TOKEN` | empty | Operator/tick routes |
| `ANALYTICS_LOG_FILES` | two nginx logs | Server baseline |
| `ANALYTICS_DOMAINS_FILE` | `…/domains.json` | Custom-host attribution |
| `ANALYTICS_ENTITLEMENTS_FILE` | `…/entitlements.json` | Creator gate |
| `ANALYTICS_ALLOW_ACCOUNTS` | empty | Development bypass |
| `ANALYTICS_PLAN` | `analytics` | Entitlement kind |
| `ANALYTICS_RETENTION_DAYS` | `90` | Raw event retention |
| `ANALYTICS_MAX_DAYS` | `90` | Largest summary range |
| `ANALYTICS_OPERATOR_ACCOUNTS` | `ausbitbank,banksia-io` | Browser operator allowlist |
| `ANALYTICS_OPERATOR_CHALLENGE_TTL_MS` | `300000` | Signed challenge lifetime |
| `ANALYTICS_OPERATOR_SESSION_TTL_MS` | `1800000` | In-memory operator session |
| `HIVE_RPC_URLS` | public defaults | Posting-authority lookup |
| `HIVE_RPC_TIMEOUT_MS` | `3000` | |
| `ANALYTICS_TICK_INTERVAL_MS` | `60000` | Log tail interval |
| `ANALYTICS_ENABLE_POLLER` | `true` | |
| `ANALYTICS_BACKFILL` | `false` | First log run starts at EOF |
| `ANALYTICS_COLLECT_BODY_LIMIT` | `32768` | Max batch body |
| `ANALYTICS_COLLECT_RATE_LIMIT` | `240` | Events per IP per minute |

## Build and run

```bash
bun build deploy/analytics/server.mjs --target=node --outfile=server.bundle.mjs
node server.bundle.mjs
```

The image is `node:24-bookworm-slim`; `node:sqlite` is built in, so there is no
native dependency. On `hurgenburgen` the container listens on `8787` internally
and is published on `127.0.0.1:8791`; the nginx snippet proxies to `8791`.

## Verification

```bash
bunx vitest run tests/unit/analytics-*.spec.js
```

Covers log parsing, collection validation, SQLite summaries, creator scoping,
the entitlement gate, the HTTP routes, consent storage, route attribution and
the batching/flush path.

## Not included yet

- Product/cart/checkout/Vault funnel events (the event types and schema exist).
- A separate operator console; `/analytics` is the creator-facing SPA dashboard
  and the API is admin-token protected.
- Cloudflare Logpush; the client beacon is the source for SPA activity and the
  nginx tail is the server baseline.
- Cross-day unique audiences; uniques are distinct daily-hash visitors over the
  selected range.
