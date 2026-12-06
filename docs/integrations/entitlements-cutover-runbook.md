# Entitlement cutover and analytics launch runbook

This is the operator sequence for moving the custom-domain billing ledger onto
the entitlement service and launching the analytics plan. It assumes the
services are built from this repository and run under systemd on the same host
as nginx.

Nothing here is automatic. Run the steps in order and stop at the first
unexplained mismatch.

## Preconditions

- A host backup of `/var/lib/banksia-custom-domains/domains.json`.
- A service user (`banksia`) with write access to `/var/lib/banksia` and read
  access to the nginx access logs (the analytics unit adds `adm`).
- The `banksia-io` posting key available for the one-time product publish.
- The nginx vhost from this repository (it now contains `/api/entitlements` and
  `/api/analytics`).

## 0. Build and install

```bash
bun build deploy/entitlements/server.mjs --target=node --outfile=/tmp/entitlements-server.mjs
bun build deploy/analytics/server.mjs --target=node --outfile=/tmp/analytics-server.mjs

sudo install -d -o banksia -g banksia /opt/banksia/entitlements /opt/banksia/analytics
sudo install -d -o banksia -g banksia -m 0750 /var/lib/banksia /etc/banksia
sudo install -m 0644 /tmp/entitlements-server.mjs /opt/banksia/entitlements/server.mjs
sudo install -m 0644 /tmp/analytics-server.mjs /opt/banksia/analytics/server.mjs
sudo install -m 0644 deploy/entitlements/systemd/banksia-entitlements.service /etc/systemd/system/
sudo install -m 0644 deploy/analytics/systemd/banksia-analytics.service /etc/systemd/system/
```

Create `/etc/banksia/entitlements.env` and `/etc/banksia/analytics.env` from
the checked-in examples. Set strong values for:

```bash
ENTITLEMENTS_ADMIN_TOKEN=...
ANALYTICS_ADMIN_TOKEN=...
```

Keep both services on loopback. nginx is the only public path.

## 1. Offline comparison

Copy both stores and compare them before any live wiring:

```bash
sudo cp /var/lib/banksia-custom-domains/domains.json /tmp/domains.json
sudo cp /var/lib/banksia/entitlements.json /tmp/entitlements.json
node scripts/compare-entitlements.mjs \
  --domains /tmp/domains.json \
  --entitlements /tmp/entitlements.json \
  --grace-ms 3600000
```

Exit 0 means every paid claim agrees. Exit 1 prints the subject, reason and the
expected/actual paid-through and status. Investigate `missing` (the entitlement
poller has not seen the payment) and `paidThrough` (the pollers disagree) before
continuing.

## 2. Start the entitlement plane

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now banksia-entitlements
curl -fsS http://127.0.0.1:8786/health
curl -fsS http://127.0.0.1:8786/api/entitlements/plans
```

On hosts that run the entitlement service as a Docker container (the current
production layout), start that container on the `banksia-services` network
instead of enabling the systemd unit. The domain plane reaches it by the
network DNS name `http://banksia-entitlements:8786`.

The plans list must contain `custom_domain`, `vault_relay` and `analytics`.
Trigger one tick and confirm the seller cursor moves:

```bash
curl -fsS -X POST http://127.0.0.1:8786/api/entitlements/tick \
  -H "Authorization: Bearer $ENTITLEMENTS_ADMIN_TOKEN"
```

Re-run the offline comparison. The entitlement store should now match the domain
store for paid claims.

## 3. Shadow mode

Set these in the custom-domain service environment and restart it:

```bash
CUSTOM_DOMAIN_ENTITLEMENTS_MODE=shadow
# Both containers share banksia-services; a bare-metal/systemd install uses
# http://127.0.0.1:8786 instead.
CUSTOM_DOMAIN_ENTITLEMENTS_URL=http://banksia-entitlements:8786
CUSTOM_DOMAIN_ENTITLEMENTS_TIMEOUT_MS=3000
CUSTOM_DOMAIN_ENTITLEMENTS_SHADOW_GRACE_MS=600000
```

`scripts/deploy-custom-domains.sh` attaches the container to
`CUSTOM_DOMAIN_DOCKER_NETWORK` (default `banksia-services`), preserves these
entitlement values from the host env when they are not set in the deploy shell,
and fails if the network attachment is missing.

After one domain tick:

```bash
curl -fsS -H "Authorization: Bearer $CUSTOM_DOMAIN_ADMIN_TOKEN" \
  http://127.0.0.1:8784/api/domains/shadow
```

Expected: `checked > 0`, `mismatched: 0`, `missing: 0`. A payment that one
poller applied first is skipped inside the grace window rather than reported.
Leave shadow on for at least one renewal cycle before moving on.

## 4. Authoritative mode and gate sync

Set the admin token so the domain plane can write the gate:

```bash
CUSTOM_DOMAIN_ENTITLEMENTS_MODE=authoritative
CUSTOM_DOMAIN_ENTITLEMENTS_TOKEN=$ENTITLEMENTS_ADMIN_TOKEN
```

Restart the domain service. On the next tick:

- money overlays are monotonic (a lagging entitlement cannot shorten a domain);
- DNS + declaration open the gate (`activate`);
- lapsed DNS or a released claim closes the gate (`block`);
- a failed write is stored as `gateSyncError` and retried, never fatal.

Watch the tick log for `gateOpened`, `gateBlocked` and `gateErrors`. A non-zero
`gateErrors` means the token, URL or entitlement service is wrong; hosting
continues, but other consumers will not see the updated gate.

## 5. Launch analytics

Publish the product in print mode first, then broadcast and flip it live:

```bash
bun scripts/publish-entitlement-product.mjs \
  --kind analytics --permlink banksia-pro \
  --price 1.000 --recurrence 730 --one-time --status 2

read -s HIVE_POSTING_WIF && export HIVE_POSTING_WIF
bun scripts/publish-entitlement-product.mjs \
  --kind analytics --permlink banksia-pro \
  --price 1.000 --recurrence 730 --one-time --status 2 --broadcast

# after the live smoke
bun scripts/publish-entitlement-product.mjs \
  --kind analytics --permlink banksia-pro \
  --price 1.000 --recurrence 730 --one-time --status 1 --broadcast
```

Start the collector, then install the nginx vhost and snippets:

```bash
sudo systemctl enable --now banksia-analytics
curl -fsS http://127.0.0.1:8787/health
bash scripts/apply-nginx-vhost-remote.sh <host> apply
```

On `hurgenburgen` the services run in Docker. The analytics container listens on
`8787` internally but is published on `127.0.0.1:8791` because `8787` is already
used by `pc-web`; the checked-in nginx snippet proxies to `8791`.

The SPA asks for explicit first-party consent. No event is recorded until
**Allow analytics**; **Essential only** disables collection. Creator summaries
are scoped to the account's content, and the operator summary is the
admin-token endpoint (`/api/analytics/operator`). The event store is
`/data/analytics.sqlite`.

Check the public path:

```bash
curl -fsS https://banksia.io/api/entitlements/plans
curl -fsS https://banksia.io/api/analytics/config
curl -fsS 'https://banksia.io/api/analytics/status?account=ausbitbank'
```

The analytics status is readable for any account; the summary is gated by the
`analytics` entitlement.

## 6. Verification

- Pay 1 HBD from a test account with the analytics product and memo. Confirm
  `GET /api/entitlements/status?kind=analytics&subject=<account>` becomes
  `active`, then `GET /api/analytics/summary?account=<account>&days=7` returns
  data.
- Confirm the nginx access log is being tailed: the analytics tick reports
  `applied > 0` for real traffic, and the store's `cursors` advance.
- Run `bun run verify:deploy`.
- Run axe on `/analytics` at 390 and 1440.
- Confirm a fresh `/analytics` visit shows the upgrade card for an unentitled
  account and the dashboard for an entitled one.

## Rollback

**Domain money/gate** — set `CUSTOM_DOMAIN_ENTITLEMENTS_MODE=off` and restart.
The domain store was never deleted and remains authoritative. If the
authoritative overlay changed `paidThrough`/`price`, restore the pre-cutover
`domains.json` backup.

**Analytics** — stop `banksia-analytics`. The page shows an error and the API
returns 502; the rest of the SPA is unaffected. Revert the nginx vhost to remove
`/api/analytics` if the service will be down for a while.

**Entitlements** — stop `banksia-entitlements` only after the domain plane is
back in `off` mode; otherwise gate writes fail (hosting continues, but the gate
stops updating).

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `missing` in the shadow report | Entitlement poller cursor, seller account, product ref and confirmations |
| `paidThrough` mismatch | Both histories for the same payment, product price and grandfathered price |
| `gateSyncError: token required` | `CUSTOM_DOMAIN_ENTITLEMENTS_TOKEN` and the entitlement admin token |
| `gateErrors > 0` | Entitlement service URL/health; the domain tick still succeeds |
| Analytics summary `402` | `/api/entitlements/status` for the account; plan gate and paid-through |
| Analytics views stay zero | `ANALYTICS_LOG_FILES`, `adm` group, log format, `ANALYTICS_BACKFILL`, cursor state |
| nginx 502 on the new APIs | Services not started, wrong loopback port, or snippet not installed |
