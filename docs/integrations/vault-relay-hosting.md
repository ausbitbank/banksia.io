# Banksia Vault relay hosting

Status: **design and operator automation notes.** The self-hosted relay exists at
<https://github.com/ausbitbank/banksia-vault-relay>. This document is the path
from that open-source service to a tight, paid, managed relay offering.

**Base protocol:** [`vault-protocol.md`](vault-protocol.md)
**App-side companion:** [`vault-relay.md`](vault-relay.md)
**Relay protocol:** <https://github.com/ausbitbank/banksia-vault-relay/blob/main/docs/PROTOCOL-RELAY.md>

## What already exists

The open-source relay is not a prototype. It already provides:

- A dedicated Hive relay account and posting key.
- Certificate verification, revocation and rotation.
- HBD payment verification from the creator's product post.
- Delegated bulletin issuance (v1 parts and v2 shards).
- Reader-device key wrapping.
- SQLite state, idempotent grants, outbox crash recovery.
- Multi-blog suites (`init` / `add` / `list`) with per-relay secrets.
- `doctor`, `run --dry-run`, `status`, `backup`.
- Docker image, non-root/read-only container, healthcheck.
- `GET /health`, authenticated `GET /status` and Prometheus `/metrics`.

The main app already has the companion side:

- Creator certificate creation/re-issue/revoke in the Vault dashboard.
- Encrypted relay-bundle export.
- Relay-aware reader verification and delegated-bulletin fallback.
- A copyable operator handoff for `init` / `doctor` / `run`.

## What is missing for a paid service

| Gap | Why it matters | Current state |
| --- | --- | --- |
| Tenant onboarding API | Every new blog needs a CLI command and manual file copy. | CLI only |
| Bundle upload | Creator must send a file and passphrase out of band. | Managed portal upload shipped; self-host still manual |
| Monthly bundle rotation | A fresh bundle is required each period; forgetting it pauses the relay. | Automatic: lazy rotation + upload in the app |
| Tenant status for the creator | The creator cannot see relay health from Banksia. | On/Fix status and paid-through shipped; control-plane detail remains |
| Billing and suspension | No paid plan, invoice, grace period or automatic suspension. | None |
| Isolation and fair use | One SQLite file/process for all tenants; a noisy blog can affect others. | Shared suite |
| Alerting and on-call | A stale bundle, low RC or invalid certificate can silently stop grants. | Metrics exist; no alert routing |
| Support surface | No tenant-facing runbook or support handoff. | Operator docs only |

The biggest automation win is not the relay loop. It is **onboarding, bundle
rotation and health visibility**.

## Recommended product shape

Start with a deliberately simple managed relay:

- **Plan:** one flat monthly price per blog, paid in HBD, with a small free trial
  or first-month discount.
- **Included:** one relay account, one blog/product, delegated grants, device
  keys, fast payment polling (5-second relay default), standard support, daily
  backup.
- **Limits:** one blog per tenant, text-only Vault, no custom relay domain, no
  SLA beyond a best-effort launch tier.
- **Upsell later:** higher poll frequency, dedicated relay account/container,
  priority support, longer retention, analytics.

Avoid a revenue-share model at launch: it requires trustworthy payment
accounting and creates disputes. A flat HBD subscription is easy to understand
and matches the existing Hive payment rail.

Suggested launch pricing (validate before publishing):

| Plan | Price | Notes |
| --- | --- | --- |
| Trial | 0 HBD for 14 days | One blog, manual approval |
| Relay | 2–5 HBD/month per blog | Direct HBD recurrent transfer |
| Relay+ | 10–15 HBD/month | Dedicated relay account, priority support |

## Target architecture

```text
Creator browser (Banksia)
  │  certificate (posting key) + encrypted bundle
  ▼
Hosted control plane  ──►  tenant registry / billing / audit
  │  validated onboarding request
  ▼
Relay data plane (existing open-source relay)
  │  one suite or one container per tenant
  ▼
Hive chain  ◄──  delegated bulletins, payment history, reader devices
```

### Control plane

A small authenticated HTTP service, separate from the relay's GET-only admin
surface. It owns:

- tenant records: blog, product, relay account, plan, status, timestamps;
- encrypted bundle storage and period;
- certificate snapshot/hash for audit;
- onboarding/suspension/rotation events;
- billing state and grace periods;
- health aggregation from each relay's `/status` and `/metrics`;
- audit log and operator actions.

### Data plane

Two viable shapes:

1. **One relay suite per host** using the existing v2 multi-relay config. Fastest
   to launch, lowest overhead, but a shared process/SQLite file.
2. **One container per tenant** with a per-tenant SQLite volume. Cleaner
   isolation and billing boundaries, more operational overhead.

Start with the shared suite for the first cohort; move a tenant to its own
container when it needs isolation or a dedicated relay account.

## Tenant lifecycle

1. Creator opens Vault → Relay → **Managed relay**.
2. Creator chooses a plan; Banksia creates/queues the HBD subscription.
3. Control plane assigns a relay account and returns its posting public key.
4. Creator signs a certificate naming that relay account/key (existing flow).
5. Creator exports the period bundle. The app encrypts it locally and uploads it
   to the control plane over TLS with a short-lived tenant token.
6. Control plane validates the certificate on-chain, imports the bundle into
   the relay, runs the equivalent of `doctor`, and starts the tenant.
7. Creator sees **Relay active**, certificate expiry and bundle period in the
   dashboard.
8. Each period, the creator exports a fresh bundle; the dashboard offers
   **Send to managed relay**. The control plane swaps it atomically.
9. On missed payment, grace period → suspend new grants (existing readers keep
   access until grant expiry) → resume on payment.
10. Revoke in the dashboard stops delegated bulletins immediately; the control
    plane deletes the tenant bundle.

## Proposed control-plane API

All routes require TLS and a tenant/operator bearer token. No creator private
key or relay posting WIF ever reaches the browser.

```http
POST /v1/tenants
Authorization: Bearer <operator-or-tenant-token>
{
  "blog": "alice",
  "product": "alice/membership",
  "relay_account": "banksia-relay-07",
  "certificate": { ...signed blog.vault.relay... },
  "bundle": { ...banksia.vault.relay@1 envelope... },
  "bundle_passphrase": "..."
}
→ 201 { "tenant_id": "...", "status": "validating" }

PUT /v1/tenants/{tenant}/bundle
{ "bundle": { ... }, "bundle_passphrase": "..." }
→ 202 { "status": "validating" }

GET /v1/tenants/{tenant}
→ { status, certificate, period, pending_grants, last_bulletin, warnings }

POST /v1/tenants/{tenant}/suspend
POST /v1/tenants/{tenant}/resume
DELETE /v1/tenants/{tenant}
```

The first version can accept the bundle passphrase over TLS, import it, and
re-encrypt at rest with the control plane's key. A later version should remove
the shared passphrase entirely by encrypting the bundle to the relay's published
public key. The control plane validates the same plaintext as the relay,
including the optional `tierKeys` map, and must not accept a product tier the
bundle cannot serve.

## Automation phases

### Phase 0 — manual hosted onboarding (now)

- Operator runs `relay init`/`add` from the CLI.
- Creator downloads the bundle and sends it + passphrase over a secure channel.
- Operator runs `doctor`, `run`, monitors `/health`.
- Add explicit repo/ops links everywhere (this change).
- Dashboard shows copyable `init` commands and the operations guide.

### Phase 1 — upload portal

- Reference implementation lives in
  [`deploy/relay-portal/`](../../deploy/relay-portal/): a tokenised upload page,
  a worker that writes tenant bundle/secret/config files, and a systemd reload
  trigger.
- Tokens are one-time and issued by the operator after verifying the relay
  payment. The portal never sees the relay posting WIF; the worker does.
- Operator approves new tenants; no app change yet.
- Daily backups, alerting for stale bundle/cert/RC.

### Phase 2 — Banksia dashboard integration (shipped)

- Relay card gains **Managed relay** with an upload URL prefilled from the
  provider listing.
- The dashboard claims an upload token from the provider itself
  (`POST /api/claim`), encrypts the bundle to the relay's published P-256
  `bundle_key` in the browser and posts it to `/api/upload` without a
  passphrase. Relays that have not published a key still fall back to the v1
  passphrase envelope. The creator never downloads a file or waits for an
  operator.
- Certificate lifetime defaults to 365 days; a managed relay can keep a creator
  -approved bundle across period boundaries with `bulletin.allowStaleBundle`,
  so routine rotation does not pause grants.
- Automatic bundle refresh is shipped: period pre-issuance, a period rotation,
  the dashboard's unlock catch-up, or a pending upload re-claims a portal token
  and uploads the new bundle without a separate author action. Pre-issued
  periods in `periodRings` let the relay roll into the next month without an
  export or upload.
- Remaining: dashboard status from the control plane (tenant state, pending
  grants, last bulletin) beyond the local On/Fix view and paid-through date.
- Billing via a HBD recurrent transfer to the relay operator, or Stripe if the
  operator prefers fiat.

### Phase 2.5 — self-reporting and billing (shipped)

- The relay publishes uptime, version, tenant count and derived capacity into
  its own `posting_json_metadata` (`banksia.io.vault_relay`). The directory and
  provider page read that account field from chain; they do not call provider
  URLs. The portal keeps `GET /api/status` for operators.
- Capacity is derived from the relay account's `max_rc`, so stake and
  delegations raise it automatically; claims stop when the derived capacity is
  full.
- The worker audits provider payments every six hours, marks tenants overdue
  inside a grace window and suspends them after it. A later payment restores
  the tenant from the stored bundle without a new upload.
- A public portal URL is required in `relay.config.json`; `run` refuses without
  it and `doctor` fails the check.
- Tagged relay releases auto-update through `deploy/relay-portal/update.sh` and
  a daily user timer, with a rebuild + health check and rollback.
- Capacity estimates use live `rc_api.get_rc_stats` comment costs and the
  five-day RC regeneration window, so HP requirements track chain conditions.
- The app's read-only operator console (`/relays/operator`) joins the relay
  status (health, capacity, tenant blogs, certificates, bundle periods, queued
  grants) with matched provider HBD payments. It is a chain-data view, not a
  control plane: the portal and worker remain authoritative for grace,
  suspension and reinstatement.

### Phase 3 — multi-tenant operations

- Per-tenant containers or namespaces.
- Aggregate metrics, alert routing, status page.
- Plan changes, suspension, refunds, audit export.
- Optional dedicated relay account/custom relay domain.

## Security and trust

The existing trust boundary does not change: the relay holds content-key
custody, can leak the keyring it receives and can issue free grants, but cannot
post as the creator or move funds.

Hosted-service additions:

- Never accept a creator posting/active key; only the signed certificate.
- Treat the bundle as creator-level secret material; encrypt at rest, restrict
  access, delete after revocation. Prefer v2 public-key uploads so the portal
  never receives a bundle passphrase; keep `RELAY_BUNDLE_PRIVATE_KEY` in the
  relay worker secret file (`RELAY_SECRET_FILE`), rotate it with the relay's
  `bundle-key` command, and retain v1 passphrase support only for older
  relays/tenants.
- Per-tenant tokens, rate limits and audit logs on every write.
- Encrypt bundles with a control-plane key; never log passphrases, private
  bundle keys or plaintext keyrings.
- Back up tenant databases and test restores.
- Publish a clear incident policy: revoke, rotate relay key, rotate bundle,
  notify affected creators, preserve logs.
- Offer a self-hosted exit: the creator can export/revoke at any time.

## Billing and metering

Meter from the relay's existing status/metrics:

- active tenants and bundle periods;
- pending/queued/granted grants;
- bulletin comments and shards published;
- relay RC usage;
- health warnings and downtime.

Start with a flat per-blog HBD subscription; do not bill per grant until the
cost model is proven. Map payment state to tenant status:

```text
paid → active
grace (3–7 days) → active, warning
past grace → suspended (no new grants, bundle retained)
canceled → access ends at grant expiry, tenant archived
```

## Operator runbook (managed)

Daily:

- Check aggregate `/health` and tenant warnings.
- Confirm no stale bundle periods, invalid certificates, or low relay RC.
- Review pending grants and broadcast failures.
- Confirm backups ran.

Weekly:

- Review tenant churn, failed payments, support replies.
- Rotate/repair any certificate expiring within 14 days.
- Check disk/SQLite size and log retention.

Monthly:

- Self-hosted tenants only: remind creators to export the next period bundle.
  Managed creators rotate lazily when they publish and upload automatically.
- Rotate operator secrets and verify restore on a test tenant.
- Review pricing/usage and capacity.

Incident:

- Certificate/key leak → revoke certificate, rotate relay key, re-export bundle.
- Relay host compromise → revoke all tenants on the host, rotate keys, treat
  held keyrings as exposed, notify creators.
- Stale bundle → pause tenant, notify creator, accept the new bundle.
- RC exhaustion → fund relay account or reduce poll frequency.

## Risks

- **Content-key custody:** a hosted relay is a higher-trust product than the
  self-sovereign path. Say so plainly at signup.
- **Monthly bundle friction:** without Phase 2 automation, creators will forget.
- **Shared SQLite:** one bad tenant or disk issue can affect all tenants on the
  host; isolate high-value tenants early.
- **HBD price volatility:** a flat HBD price is simple but revenue varies;
  review monthly.
- **Support load:** payment/access issues are time-sensitive; publish response
  expectations.
- **Regulatory:** taking recurring payments for a service may have tax,
  consumer-protection or money-transmission implications depending on
  jurisdiction. Get local advice before charging.

## Non-goals for the first hosted release

- No creator active key, wallet custody, escrow or platform balance.
- No custom relay domain per tenant.
- No guaranteed SLA beyond best effort.
- No content hosting or media encryption; the relay issues grants only.
- No automatic resolution of a lost creator vault or lost reader key.

## Next steps

1. Ship Phase 0: repo links, dashboard handoff, operator docs.
2. Build a private control plane + upload portal for the first 5–10 tenants.
3. Add **Send to managed relay** and period reminders to the dashboard.
4. Decide pricing and payment rail (HBD recommended for launch).
5. Add alerting and a status page before taking paying tenants.
