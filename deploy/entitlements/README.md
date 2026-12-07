# Banksia entitlements control plane

Status: **deployed in shadow mode.** The control plane is live behind
`/api/entitlements`, the custom-domain plane runs with
`CUSTOM_DOMAIN_ENTITLEMENTS_MODE=shadow`, and the first new plan (`analytics`)
has a deployed collector, API and SPA page. The analytics product itself is not
published on chain, and the domain plane has not been moved to authoritative
mode.

## What it does

One process polls one seller account's public Hive history, verifies Hive Open
Market payments, and keeps one **entitlement** row per paid subject. Surfaces
read the JSON store; they never talk to Hive, hold a key or apply a price.

```text
buyer ──HBD transfer/recurrent fill──► seller (@banksia-io)
                                            │
                                  public account history
                                            ▼
                              entitlement control plane
                              ├─ verifies product + memo + amount
                              ├─ applies periods and lifecycle
                              └─ writes entitlements.json
                                            │
                         ┌──────────────────┴──────────────────┐
                         ▼                                     ▼
              origin metadata service                  SPA / feature gates
              (blog, custom domains)                   (Vault, Pro, alerts)
```

The same loop already backs custom domains and the managed relay. The point of
this service is that adding the next product should be a plan entry and a
product post, not a third control plane.

## Concepts

| Term | Meaning |
| --- | --- |
| **Plan** | A paid capability: `custom_domain`, `vault_relay`, `analytics`, `alerts`. Defined in `src/config/entitlementPlans.js`. |
| **Product** | The on-chain HOM post. It is the only source of truth for price and recurrence. |
| **Subject** | What the entitlement is attached to: a hostname or a Hive account. |
| **Gate** | A non-payment prerequisite (`open`, `pending`, `blocked`). DNS and the on-chain blog declaration are gates, not payments. |
| **Payment** | A `transfer` or `fill_recurrent_transfer` to the seller whose HOM memo names the product, kind, subject and paying account. |
| **Store** | One atomically written JSON file. Consumers read it through an mtime cache. |

## Payment memo

```json
{
  "product": "banksia-io/banksia-pro",
  "quantity": 1,
  "banksia": {
    "v": 1,
    "kind": "analytics",
    "subject": "alice",
    "account": "alice"
  }
}
```

`custom_domain` also emits the legacy `host` and `blog` fields, so the deployed
custom-domain control plane keeps understanding new payments during a
migration. The parser accepts either shape.

## HTTP API

Default listener: `127.0.0.1:8786`, intended to be proxied at
`/api/entitlements` like the custom-domain plane is proxied at `/api/domains`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | none | Liveness and seller |
| `GET` | `/api/entitlements/plans` | none | Enabled plans and product refs |
| `GET` | `/api/entitlements/status?kind=&subject=` | none | One entitlement view |
| `GET` | `/api/entitlements/list?account=` | none | Entitlements for one account |
| `POST` | `/api/entitlements/claim` | none (rate limited) | Create a pending entitlement |
| `POST` | `/api/entitlements/grant` | bearer admin | Comp, trial or manual extension |
| `POST` | `/api/entitlements/activate` | bearer admin | Open a pending gate |
| `POST` | `/api/entitlements/block` | bearer admin | Block a gate |
| `POST` | `/api/entitlements/revoke` | bearer admin | Terminal revocation |
| `POST` | `/api/entitlements/tick` | bearer admin | Force one poll/refresh |

`claim` body: `{ "kind": "vault_relay", "subject": "alice", "account": "alice", "product": "banksia-io/relay-service" }`.
`product` is optional and defaults to the plan's default product.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `ENTITLEMENTS_SELLER` | `banksia-io` | Payee and product author |
| `ENTITLEMENTS_DATA` | `/data/entitlements.json` | One JSON file |
| `ENTITLEMENTS_PORT` | `8786` | Loopback by default |
| `ENTITLEMENTS_HOST` | `127.0.0.1` | |
| `ENTITLEMENTS_ADMIN_TOKEN` | empty | Empty disables admin routes |
| `ENTITLEMENTS_ENABLE_POLLER` | `true` | |
| `ENTITLEMENTS_TICK_INTERVAL_MS` | `300000` | |
| `ENTITLEMENTS_HISTORY_PAGES` | `3` | Max pages per active scan |
| `ENTITLEMENTS_HISTORY_LIMIT` | `1000` | Full page size |
| `ENTITLEMENTS_HISTORY_ACTIVE_LIMIT` | `100` | First page when not bootstrapping |
| `ENTITLEMENTS_CONFIRMATIONS` | `1` | Blocks before applying a payment |
| `ENTITLEMENTS_MIN_PRICE` | `0.001` | Below this is rejected |
| `ENTITLEMENTS_PRODUCT_TTL_MS` | `300000` | On-chain product cache |
| `ENTITLEMENTS_GRACE_HOURS` | `24` | Fallback when a plan omits it |
| `ENTITLEMENTS_CUTOFF_DAYS` | `7` | |
| `ENTITLEMENTS_RETAIN_DAYS` | `30` | |
| `ENTITLEMENTS_ENABLED_PLANS` | empty | Explicit allow-list of kinds |
| `ENTITLEMENTS_DISABLED_PLANS` | empty | Explicit deny-list |
| `HIVE_RPC_URLS` | public defaults | Shared with the other planes |
| `HIVE_RPC_TIMEOUT_MS` | `3000` | |

See [`entitlements.env.example`](entitlements.env.example).

## First consumers

- **Custom domains** keep DNS, TLS and the on-chain declaration. Set
  `CUSTOM_DOMAIN_ENTITLEMENTS_MODE=shadow` to compare money state, then
  `authoritative` to overlay paid-through and price and to sync the gate with
  `activate` / `block` (set `CUSTOM_DOMAIN_ENTITLEMENTS_TOKEN`). Run
  `node scripts/compare-entitlements.mjs` against copies first. The full
  sequence is in
  [`docs/integrations/entitlements-cutover-runbook.md`](../../docs/integrations/entitlements-cutover-runbook.md).
- **Analytics** is enabled in the plan catalogue. The collector reads the
  `analytics` entitlement directly and serves `/analytics`. Publish the product
  before selling it:

  ```bash
  bun scripts/publish-entitlement-product.mjs \
    --kind analytics --permlink banksia-pro \
    --price 1.000 --recurrence 730 --one-time --status 2
  ```

## Add a plan

1. Add an entry to `src/config/entitlementPlans.js` with `kind`, `subjectType`,
   product refs and lifecycle windows. Leave `enabled: false` until the product
   is published.
2. Publish the HOM product from the seller with a `banksia_entitlement`
   extension. `buildEntitlementProductOperation()` in the shared module builds
   the `comment` op and metadata; a small operator script can sign it. The raw
   metadata shape is:

   ```json
   {
     "content_type": "product",
     "currency": "HIVE:HBD",
     "price": 5,
     "subscription": 1,
     "subscription_recurrence": 730,
     "status": 1,
     "banksia_entitlement": { "v": 1, "kind": "analytics" }
   }
   ```

3. Flip the plan to `enabled`, or list its kind in
   `ENTITLEMENTS_ENABLED_PLANS`, and restart. No service code changes.

## Migrating custom domains

`readStore` accepts a copy of an existing `domains.json`. Claims become
`custom_domain` entitlements with the DNS gate preserved:

```bash
cp /var/lib/banksia/domains.json /var/lib/banksia/entitlements.json
```

The migration sets `source: "migration"` and keeps payment history. It is a
read-time adapter, not a write-back; the domain control plane remains the
authority until it is deliberately retired.

## Extension hooks

A plan owner can pass two optional hooks to `createEntitlementService`:

- `validateClaim({ plan, subject, account })` — throw to reject a claim.
- `beforeApplyPayment({ plan, product, payment, entitlement })` — return
  `{ defer: true }` to retry the payment on the next tick, `{ ok: false, reason }`
  to reject it, or `{ ok: true }` to apply it.

Hooks run inside the tick's write lock. Keep them fast and cached. A slow
prerequisite such as DNS or an on-chain declaration belongs to the owning
control plane, which should record it through `activate` / `block` instead.

## Security model

- Public reads only. The service never signs, holds a key or moves funds.
- The seller's history is filtered to `transfer` and `fill_recurrent_transfer`.
- A payment counts only when product, kind, subject and memo account all match,
  the payer is the memo account, and the amount covers the product price.
- For account-scoped plans, the subject must be the paying account unless a plan
  explicitly enables gifting.
- Payments are idempotent by transaction id, or by history index for virtual
  recurrent fills (whose `trx_id` is all zeros).
- A payment that cannot be applied yet stays below the cursor and is retried;
  it is not lost and it is not silently accepted.
- Consumers fail closed when the store is missing or unreadable.
- The store is written temp + fsync + rename and is `0600`.

## Build and run

```bash
bun build deploy/entitlements/server.mjs --target=node --outfile=server.bundle.mjs
node server.bundle.mjs
```

The bundle includes the shared `src/services/entitlements.js` module, so the
runtime image needs only Node.

For a systemd host, copy the bundle to `/opt/banksia/entitlements/server.mjs`,
the env file to `/etc/banksia/entitlements.env`, install
[`systemd/banksia-entitlements.service`](systemd/banksia-entitlements.service),
then `systemctl enable --now banksia-entitlements`.

## Verification

```bash
bunx vitest run tests/unit/entitlements-contract.spec.js \
  tests/unit/entitlements-lib.spec.js \
  tests/unit/entitlements-service.spec.js \
  tests/unit/entitlements-store.spec.js
```

46 tests cover memo compatibility, product building and parsing, lifecycle
windows, gate semantics, price grandfathering, one-time plans, renewals,
rejection reasons, cursor behaviour, grants, hooks, revocation and the
custom-domain migration.

## Not included

- No UI. The SPA still reads the existing domain API and relay listings.
- No nginx location, systemd unit or Dockerfile.
- No multi-seller process. Run one instance per seller store.
- No subscription-cancellation reconciliation beyond what the chain reports as
  fills.
- No automatic DNS or on-chain declaration checks; those stay in the
  custom-domain plane and set the gate through `activate` / `block`.
