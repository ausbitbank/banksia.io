# W177 — Entitlement shadow read and the analytics plan

Date: 2026-12-03
Status: **v2 deployed.** The entitlement plane, analytics container and SPA
route are live. v2 adds explicit consent, client route events, a SQLite event
store and creator/operator summaries at 1 HBD per 30 days. The `/analytics`
page is direct-address only until the product is published; the account-menu and
command-palette entries were removed. The domain plane is in `shadow` mode. The
analytics product is not published on chain.

## Scope

Move the shared billing loop from a prototype to a usable foundation for current
and future products, then ship the first new product on it.

- **Shadow read.** The custom-domain control plane can compare its money state
  with the entitlement service in `shadow` mode, or overlay paid-through and
  price in `authoritative` mode. Authoritative mode also syncs the entitlement
  gate (`activate` / `block`) from DNS, the on-chain declaration and the release
  state. DNS, TLS, the release action and the `/api/domains` contract are
  unchanged.
- **Offline comparison.** A CLI compares copies of `domains.json` and
  `entitlements.json` before any service talks to another.
- **Analytics plan.** The `analytics` entitlement is enabled at 1 HBD per 30
  days. v2 adds explicit first-party consent, router-level content/product
  attribution, consented client events, a SQLite event store, a creator summary
  scoped to the account's content and an admin-token operator summary. The
  nginx log tail is kept as an operator-side server baseline, not a creator
  pageview source. The browser operator panel is shown only to `ausbitbank` and
  `banksia-io` and unlocks with a one-time posting-key challenge.
- **Deploy wiring.** nginx snippets and vhost locations for `/api/entitlements`
  and `/api/analytics`; a deploy guard that fails when the locations are missing;
  a generic product publisher for new entitlement plans.

Not in this workstream: deploying the two services, reloading nginx, publishing
the analytics product, or a live payment smoke.

## Components

| Area | Files |
| --- | --- |
| Entitlement contract | `src/services/entitlements.js`, `src/services/hiveAmounts.js`, `src/config/entitlementPlans.js` |
| Entitlement control plane | `deploy/entitlements/` (`lib`, `store`, `plans`, `config`, `service`, `server`, README, env example) |
| Domain shadow read | `deploy/custom-domains/entitlements.mjs`, `shadow.mjs`, `service.mjs`, `store.mjs`, `config.mjs`, `server.mjs` |
| Domain comparison CLI | `scripts/compare-entitlements.mjs`, `compare:entitlements` package script |
| Product publisher | `scripts/publish-entitlement-product.mjs`, `publish:entitlement` package script |
| Analytics collector | `deploy/analytics/` (`db`, `collect`, `parse`, `logs`, `config`, `service`, `server`, `operatorAuth`, Dockerfile, README, env example) |
| Analytics SPA | `src/pages/analytics.vue`, `src/services/analytics.js`, `src/config/analytics.js`; direct-address route only (no account-menu or command-palette entry until launch) |
| Consent and client events | `src/services/usageAnalytics.js`, `src/components/AnalyticsConsent.vue`, `src/App.vue`, `src/router/index.js`, `src/pages/settingsIndex.vue`, `src/pages/privacy.vue` |
| Edge | `deploy/nginx/snippets/banksia-entitlements-api.conf`, `banksia-analytics-api.conf`, `deploy/nginx/banksia.io.conf`, `scripts/check-nginx-host.sh` |
| Tests | `tests/unit/entitlements-*.spec.js`, `custom-domain-shadow.spec.js`, extended `custom-domain-service.spec.js`, `analytics-*.spec.js`, `e2e/analytics.spec.js` |

## Model

- An **entitlement** is one paid or granted capability for one `kind:subject`.
- The on-chain HOM product is the only source of truth for price and recurrence.
- A payment applies only when product, kind, subject, memo account and payer
  agree, the amount covers the price, and the transaction is confirmed.
- A **gate** is a non-payment prerequisite (`open`, `pending`, `blocked`).
  Custom domains use it for DNS and the on-chain declaration.
- `paidThrough` drives `active → grace → degraded → suspended → expired`.
  `revoked` is terminal.
- Payments are idempotent by tx id, or by history index for virtual recurrent
  fills. A payment waiting on a product or hook stays below the cursor.

### Domain shadow read

`CUSTOM_DOMAIN_ENTITLEMENTS_MODE`:

| Mode | Behaviour |
| --- | --- |
| `off` | Unchanged; the domain store is the only money source. |
| `shadow` | Compare `custom_domain:<host>` paid-through and lifecycle after each tick; persist the report in `domains.json.shadow`; expose it at admin `GET /api/domains/shadow`. No writes. |
| `authoritative` | Overlay paid-through and price as a monotonic maximum (a lagging entitlement cannot shorten a paid period) and sync the gate: `activate` when DNS and the declaration verify, `block` when DNS lapses or the claim is released. DNS, TLS and the release action stay with the domain plane. |

The comparison skips claims updated inside
`CUSTOM_DOMAIN_ENTITLEMENTS_SHADOW_GRACE_MS` (10 minutes by default) so a payment
one poller applied first is not reported before the other catches up.

### Analytics

The collector tails the existing `hive_analytics` nginx JSON log. It attributes
apex posts, account pages, `*.banksia.io` blog hosts and custom domains, ignores
bots/assets/API/errors. v2 adds consented client `route_view` events with
explicit owner/post/product attribution, stored in SQLite. The creator summary
filters `source = 'client' AND owner = account`; the nginx tail is an
operator-only baseline. Read access requires the `analytics` entitlement. No
cookie, raw IP, account name or cross-day identifier is stored.

The consent banner is explicit and blocks collection until “Allow analytics”.
The `/analytics` page shows an upgrade card for a non-entitled account and the
dashboard for an entitled one. The API returns `402 plan_required` when the plan
is missing.

## Verification

Local, 2026-12-03:

- `bun run lint` — clean (ESLint, theme tokens, ARIA labels).
- New unit coverage:
  - 46 entitlement contract/lib/service/store tests.
  - 10 shadow/client tests plus 6 domain-service shadow/authoritative tests
    and 6 gate-sync tests.
  - 36 analytics parse/collect/db/service/http/telemetry/operator-auth tests.
  - 4 entitlement HTTP-route tests and 2 analytics HTTP-route tests.
  - Shop entitlement-memo coverage in `hive-market` and `shop-cart`.
- `bun run test:fast` — **3,217 passed, 49 skipped** (3,266 total).
- `bun run build` — succeeded; analytics route is lazy.
- `bun run test:e2e -- e2e/analytics.spec.js e2e/consent.spec.js e2e/domains.spec.js`
  — analytics and consent checks pass, including axe; the custom-domain check
  passes separately.
- The domain, entitlement and analytics servers bundle for Node with
  `bun build ... --target=node`; the HTTP tests start the real entitlement and
  analytics servers on ephemeral ports and drive them through the domain client.
- The offline comparison CLI exits 0 for a matching pair and 1 with a
  `paidThrough` row for a deliberate mismatch.
- A local HTTP smoke exercised `/health`, `/plans`, `/claim` and admin `/grant`
  on the entitlement plane. The analytics plane is covered by the service tests
  and the E2E mock; a live log-tail smoke remains.

Not run: deployment, nginx reload, a live HBD payment, a live log tail on the
host, or a production `domains.json` shadow comparison.

## Deploy sequence (next)

The full operator sequence, including install, rollback and troubleshooting, is
[`docs/integrations/entitlements-cutover-runbook.md`](../integrations/entitlements-cutover-runbook.md).

1. Back up `domains.json`; copy it and a fresh `entitlements.json` to a scratch
   directory.
2. Run `node scripts/compare-entitlements.mjs` against the copies. Fix any
   unexplained mismatch before enabling shadow.
3. Install and start the entitlement plane; point it at the same seller.
4. Set `CUSTOM_DOMAIN_ENTITLEMENTS_MODE=shadow`; watch
   `GET /api/domains/shadow` for a renewal cycle.
5. Set `CUSTOM_DOMAIN_ENTITLEMENTS_TOKEN` and switch to `authoritative` when
   the report is clean. The next tick overlays money and syncs the gate; watch
   `gateSyncError` on the claims and the `gateOpened` / `gateBlocked` /
   `gateErrors` counters in the tick log. Keep the domain plane's
   DNS/TLS/declaration path unchanged.
6. Publish `banksia-io/banksia-pro` with
   `bun scripts/publish-entitlement-product.mjs --kind analytics --permlink banksia-pro --price 1.000 --recurrence 730 --one-time --status 2`,
   then broadcast and edit to `--status 1`.
7. Start the analytics plane, reload nginx with the new snippets, and run
   `GET /api/analytics/status?account=…` plus a real log-tail smoke.
8. Run `bun run verify:deploy` and an axe pass on `/analytics` at 390 and 1440.

## Notes

- The domain plane trusts the entitlement's paid-through only as a monotonic
  maximum. Release remains an explicit operator action; the next authoritative
  tick closes the entitlement gate. A failed gate write is recorded on the claim
  and retried without stopping the tick.
- The analytics API is public for an entitled account. The page requires a
  matching signed-in account, but the API itself has no server-side session.
  A signed read token is the next auth step if private stats are required.
- Counts are page loads, not SPA navigations. The page states this instead of
  inflating the number.
- `shopOrders.js` now imports `./blogHost.js` with its extension, so the domain
  store, comparison CLI and services load under plain Node as well as the Bun
  bundler.
