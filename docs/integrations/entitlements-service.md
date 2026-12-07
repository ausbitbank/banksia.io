# Entitlements service

Status: **deployed in shadow mode.** The entitlement control plane and the
consent-gated analytics pipeline are live; the domain plane runs with
`CUSTOM_DOMAIN_ENTITLEMENTS_MODE=shadow` and a clean report. The `/analytics`
page is direct-address only until launch. The analytics product has not been
published on chain.

## Why this exists

Banksia now has two paid products, and more are planned. Each one needs the same
billing loop:

1. publish an HOM product with a price and recurrence;
2. watch the seller account for `transfer` and `fill_recurrent_transfer`;
3. verify the memo, payer, product and amount;
4. apply paid periods;
5. expose a lifecycle (`active`, `grace`, `degraded`, `suspended`, `expired`);
6. fail closed when the store or chain is unavailable.

The custom-domain control plane already implements that loop. A second paid
product should not copy it. This service extracts the loop once so a new product
is a **plan entry plus a product post**, not another poller, store and HTTP
surface.

The important separation: **an entitlement is permission, not the feature.** The
feature keeps its own state — DNS records, a relay tenant, an analytics
configuration, an alert rule — and asks the entitlement resolver whether the
account or subject may use it. Neither side needs the other's database.

```mermaid
flowchart LR
  Buyer["Buyer account"] -->|"HBD transfer / recurrent fill"| Seller["@banksia-io"]
  Seller -->|"public history"| Plane["Entitlement control plane"]
  Plane -->|"verify + apply"| Store[("entitlements.json")]
  Store -->|"mtime cache"| Metadata["Origin metadata service"]
  Store -->|"mtime cache"| SPA["SPA feature gates"]
  Store -->|"mtime cache"| Relay["Relay / tenant control plane"]
```

## Model

| Concept | Responsibility |
| --- | --- |
| **Plan** | `kind`, subject type, product refs, lifecycle windows, per-account limit. Static catalogue in `src/config/entitlementPlans.js`. |
| **Product** | On-chain HOM post. The only source of truth for price and recurrence. |
| **Entitlement** | One row per `kind:subject`: account, product, price, paid-through, gate, source, audit fields. |
| **Payment** | One verified chain transfer or recurrent fill, stored idempotently. |
| **Gate** | A non-payment prerequisite: `open`, `pending`, `blocked`. DNS and on-chain declarations use this. |
| **View** | Live lifecycle plus an `access` projection: `enabled`, `full`, `limited`, `banner`, `retained`. |

Subject types:

| `subjectType` | Example | Used by |
| --- | --- | --- |
| `host` | `blog.alice.example` | Custom domains |
| `account` | `alice` | Relay, analytics, alerts, tax reports |
| `slug` (default) | `alice/pro` or a feature key | Future bundles |

## Reuse for the current products

**Custom domains** keep their existing control plane for DNS, the on-chain
declaration and TLS. They can use the entitlement store as the money layer:

- the domain plane verifies DNS and `blog.customDomain`;
- it calls `activate` once those pass;
- the entitlement service records payments and lifecycle;
- the metadata service asks the resolver instead of re-reading `domains.json`.

`readStore` already accepts a copy of the existing `domains.json`, so migration
is a file copy rather than a replay. During the transition, `custom_domain`
memos carry both the new `subject`/`account` fields and the legacy `host`/`blog`
fields, so both planes understand new payments.

**Managed relay** is the first new plan that needs no extra gate: a payment to
the relay product opens the entitlement automatically. The relay portal keeps
its tenant bundle, certificate and billing audit; it only asks the resolver
whether the blog is still paid.

## Reuse for planned products

| Plan | Subject | Gate | Notes |
| --- | --- | --- | --- |
| `analytics` | account | none | **Enabled at 1 HBD/30 days.** Consent-gated first-party events, SQLite store, creator/operator summaries and `/analytics` page; publish the `banksia-io/banksia-pro` product to sell it. |
| `alerts` | account | none | Example plan; delivery channels live in the feature. |
| `tax_report` | account | none | One-time product with `period_hours`; access can be a report-generation token. |
| `spotlight` / sponsor | slug | none | A time-boxed entitlement is naturally `paidThrough`-shaped. |
| `escrow` | trade id | pending | The chain holds funds; the agent gate opens on a signed escrow release. |

The sponsor/leaderboard ideas fit the same model without a fee: a payment buys a
time-boxed placement entitlement, and the surface reads `access.enabled` plus
`paidThrough`. No new billing code.

## Billing invariants

1. **On-chain product is authoritative.** The registry supplies defaults and
   product refs; price and recurrence come from the product post.
2. **Idempotent money.** A payment id is the transaction id, or the history
   index for a virtual recurrent fill (whose `trx_id` is all zeros).
3. **Grandfathered price.** A renewal accepts the lower of the stored price and
   the current product price. A price rise does not strand subscribers; an
   underpayment is still rejected.
4. **Never lose a payment.** A payment whose product is not readable yet, or
   whose gate is not ready, stays below the history cursor and is retried.
5. **Fail closed.** A missing store, malformed document or unreadable account
   yields no access. Consumers never default to "allow".
6. **Same account by default.** For account-scoped plans, the memo subject must
   be the paying account unless a plan explicitly enables gifting.
7. **No custody.** The service reads public history and writes one JSON file. It
   cannot sign, move funds or recover a key.

## Lifecycle

```text
pending ──payment──► active ──paidThrough──► grace ──+graceHours──► degraded
                        ▲                                            │
                        └──────────── renewal ◄─────────────┐        │
                                                             │   +cutoffDays
                                                             │        ▼
                                                       expired ◄── suspended
                                                                  (+retainDays)
```

`revoked` is terminal and independent of the paid period. `gate` is orthogonal:
an active entitlement behind a pending gate is not usable.

Defaults are 24 hours of grace, 7 days to cutoff and 30 days of retention.
Plans override them; the relay uses 72 hours of grace and 7 days of retention.

## API and store

The HTTP surface is documented in
[`deploy/entitlements/README.md`](../../deploy/entitlements/README.md). The store
is one atomically written JSON document:

```text
{
  version: 1,
  entitlements: { "kind:subject": { ... } },
  payments: { "<txid-or-history-index>": { ... } },
  events: [ ... bounded audit log ... ],
  history: { account, cursor }
}
```

Consumers use `createEntitlementResolver()`:

```js
const resolver = createEntitlementResolver({ file: '/var/lib/banksia/entitlements.json' })
if (!(await resolver.allow('vault_relay', blog))) return deny()
```

## Shadow read and cutover

The custom-domain control plane now has `CUSTOM_DOMAIN_ENTITLEMENTS_MODE`:

| Mode | Behaviour |
| --- | --- |
| `off` | Unchanged. The domain plane is the only money store. |
| `shadow` | After each tick, fetch `custom_domain:<host>` from the entitlement service and compare paid-through and lifecycle. The report is stored in `domains.json.shadow` and exposed at admin `GET /api/domains/shadow`. No writes, no domain changes. |
| `authoritative` | Overlay paid-through and price as a monotonic maximum, so a lagging entitlement can never shorten a paid period. It also syncs the entitlement gate: `activate` when DNS and the on-chain declaration verify, `block` when DNS lapses or the claim is released. The admin token is required for these writes; a gate-sync failure is logged and retried, never fatal. DNS, TLS and the release action stay with the domain plane. |

Run the offline comparison against copies before enabling shadow:

```bash
node scripts/compare-entitlements.mjs \
  --domains /tmp/domains.json \
  --entitlements /tmp/entitlements.json
```

Exit 0 means every paid claim agrees; exit 1 prints the mismatched subjects with
the expected and actual paid-through/status. `--json` emits the full report.

Recommended sequence: offline copy comparison → `shadow` for a full renewal
cycle → `authoritative` money and gate sync. The shadow comparison skips claims
touched inside `CUSTOM_DOMAIN_ENTITLEMENTS_SHADOW_GRACE_MS` (10 minutes by
default) so a payment one poller applied first is not reported as a mismatch.
The step-by-step operator sequence, including rollback, is in
[`entitlements-cutover-runbook.md`](entitlements-cutover-runbook.md).

## Migration phases

1. **Prototype (done).** Shared contract, control plane, tests, migration reader,
   domain shadow client and analytics service. No production wiring.
2. **Shadow read.** Run the service beside the custom-domain plane against a
   copy of `domains.json`. Compare `status` and `paidThrough` for every claim.
3. **Money cutover.** Make the entitlement store the source of truth for
   payments; the domain plane keeps DNS/declaration and calls `activate`/`block`.
4. **Relay adoption.** Point the relay portal's payment audit at the resolver.
5. **New plans.** Enable `analytics`, `alerts` or a sponsor placement by adding
   a plan entry and product post.

## Verification

```bash
bunx vitest run tests/unit/entitlements-*.spec.js \
  tests/unit/custom-domain-shadow.spec.js \
  tests/unit/analytics-*.spec.js
bunx eslint src/services/entitlements.js src/services/hiveAmounts.js \
  src/config/entitlementPlans.js deploy/entitlements deploy/analytics \
  deploy/custom-domains
bun build deploy/entitlements/server.mjs --target=node --outfile=/tmp/server.bundle.mjs
bun build deploy/analytics/server.mjs --target=node --outfile=/tmp/analytics.bundle.mjs
```

The slice passes 46 entitlement, 10 shadow/client, 36 analytics (including
consent, telemetry and operator authentication), 6 domain gate-sync and 6
HTTP-route tests, lint, a production build and the analytics/consent/domain E2E
specs. The entitlement plane is deployed in shadow mode; a live payment smoke
for the analytics plan has not been run because its product is not published on
chain.

## Non-goals

- No key custody, escrow balance or platform wallet.
- No server-side feature logic; features keep their own state.
- No multi-seller process. One instance owns one seller store.
- No replacement for the domain plane's DNS, TLS or on-chain declaration checks.
- The domain UI is unchanged; the new UI in this slice is `/analytics`. The
  domain page keeps reading `/api/domains` until the shadow-read phase is signed
  off.
