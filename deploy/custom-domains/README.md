# Custom-domain control plane (non-Cloudflare edge)

This directory is the paid custom-domain path for Banksia blogs. It uses
**Caddy on-demand TLS** for customer certificates, a tiny **HAProxy SNI
splitter** for a single public IP, and a loopback nginx vhost for the blog
surface. No Cloudflare for SaaS, no Workers and no per-hostname TLS fee.

## Shape

```text
customer DNS
  CNAME blog.example.com -> domains.banksia.io (DNS-only A $CUSTOM_DOMAIN_INGRESS_IPV4)
  or A/AAAA example.com  -> $CUSTOM_DOMAIN_INGRESS_IPV4
              │
              ▼
   HAProxy $CUSTOM_DOMAIN_INGRESS_IPV4:443 (TLS passthrough; reads SNI)
        ├── known host / *.banksia.io / no SNI ──► nginx 127.0.0.1:443
        │                                          (all existing certs/vhosts)
        └── any other SNI ───────────────────────► Caddy 127.0.0.1:8444
                                                     │ PROXY v2 + on-demand TLS, ask :8785
                                                     ▼
                                          nginx 127.0.0.1:8080
                                          (custom-domains.conf)
                                                     │ X-Banksia-Custom-Domain: 1
                                                     ▼
                                  origin metadata service :8790
                                      └── reads domains.json / Hive RPC

  control plane :8784 ── writes ── domains.json
        │                    ▲
        │                    └── reads seller history, verifies DNS
        └── /api/domains (nginx apex proxy)
```

nginx keeps terminating TLS for every existing host. Caddy only sees hostnames
that are not in `known-hosts.txt` and are not under `.banksia.io`.

**Listener placement.** HAProxy owns the public `$CUSTOM_DOMAIN_INGRESS_IPV4:443`. Every
existing nginx 443 server block moves to `127.0.0.1:443`; nginx keeps all
certificates and behavior. Caddy binds `127.0.0.1:8444`. Port 80 stays with
nginx; its default server redirects unknown hosts to HTTPS. hived/witness P2P
on `2001` is unaffected.

HAProxy sends **PROXY protocol v2** to both backends. The loopback nginx
listeners (`banksia.io`, `files.banksia.io`) use `listen ... ssl
proxy_protocol;` so `$remote_addr` and the Cloudflare real-IP restore still see
the original peer instead of `127.0.0.1`. Caddy's listener wrapper trusts only
`127.0.0.1/32`, consumes the header before TLS, and forwards the restored
address as `X-Real-IP`; the custom-domain nginx vhost keys its rate limit on
that value (with a loopback fallback), so one noisy customer cannot exhaust a
shared bucket for every hosted domain. `Caddyfile.direct` deliberately has no
proxy-protocol wrapper because in that profile Caddy owns the public socket
itself.

A direct `curl https://127.0.0.1` probe must now send the same header:
`curl --haproxy-protocol -k https://127.0.0.1/...`. The deploy and host-check
scripts already do this.

If you later get a dedicated public IP, use `Caddyfile.direct` instead and skip
the HAProxy splitter.

## Install order

1. Publish the product from `@banksia-io` **inactive** while the edge is tested:
   ```bash
   bun scripts/publish-custom-domain-product.mjs --status 2 --price 3.000
   ```
   Print-only by default. To sign and broadcast locally:
   ```bash
   read -s HIVE_POSTING_WIF && export HIVE_POSTING_WIF
   bun scripts/publish-custom-domain-product.mjs --broadcast --status 2 --price 3.000
   ```
   Re-run with `--status 1` only after a real domain passes the full test.
   Publish the annual product the same way with `--one-time`:
   ```bash
   bun scripts/publish-custom-domain-product.mjs --one-time --status 2
   ```
2. Install `haproxy` and Caddy on the host. Stop them before installing the
   configs so their package-default listeners cannot fight nginx:
   ```bash
   sudo systemctl stop haproxy caddy 2>/dev/null || true
   ```
3. Load the operator values from `.env` for the commands below:
   ```bash
   set -a; . ./.env; set +a
   ```
   Install the splitter. Copy `known-hosts.example.txt` to `known-hosts.txt`
   (gitignored) and replace the example hosts with the real inventory. Then:
   ```bash
   tmp="$(mktemp)"
   sed "s/__PUBLIC_IP__/$CUSTOM_DOMAIN_INGRESS_IPV4/g" deploy/custom-domains/haproxy.cfg > "$tmp"
   sudo install -m 644 "$tmp" /etc/haproxy/haproxy.cfg
   rm -f "$tmp"
   sudo install -m 644 deploy/custom-domains/known-hosts.txt /etc/haproxy/known-hosts.txt
   sudo install -m 644 deploy/custom-domains/Caddyfile /etc/caddy/Caddyfile
   sudo haproxy -c -f /etc/haproxy/haproxy.cfg
   sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
   ```
   Move every existing nginx `listen 443 ssl` to `listen 127.0.0.1:443 ssl
   proxy_protocol` so HAProxy owns the public port, then `sudo nginx -t && sudo
   systemctl reload nginx`. Start the edge last with `sudo systemctl enable --now
   caddy haproxy`.

   The HAProxy `send-proxy-v2` and nginx `proxy_protocol` settings are paired:
   apply both configs in the same maintenance window. Between the two reloads
   TLS connections fail (one side sends a PROXY header the other does not
   expect), so expect a short connection reset rather than a silent fallback.
4. Configure the ingress IPv4 address and deploy the control plane. Keep the
   values in `.env` (see `.env.example`) so later runs do not need them inline:
   ```bash
   CUSTOM_DOMAIN_ADMIN_TOKEN="$(openssl rand -hex 32)" \
   CUSTOM_DOMAIN_INGRESS_IPV4="$CUSTOM_DOMAIN_INGRESS_IPV4" \
   ./scripts/deploy-custom-domains.sh
   ```
5. Install the nginx vhosts **after** the cutover. The repo vhosts listen on
   loopback; installing them before HAProxy would take 443 down:
   ```bash
   bash scripts/apply-nginx-vhost-remote.sh --apply
   ```
6. Mount the store into the metadata container by re-running:
   ```bash
   ./scripts/deploy-metadata.sh
   ```
   It mounts `~/banksia-custom-domains/data` read-only at
   `/var/lib/banksia-custom-domains`.
7. Make `domains.banksia.io` a **DNS-only** `A` record to
   `$CUSTOM_DOMAIN_INGRESS_IPV4`. Do not leave it Cloudflare-proxied; customer
   CNAMEs resolve to this record and HAProxy must receive the TLS connection. An
   explicit DNS-only record overrides the proxied `*.banksia.io` wildcard.
8. Run `certbot renew --dry-run` after the switch.
9. Verify:
   ```bash
   curl -fsS http://127.0.0.1:8784/health
   curl -fsS http://127.0.0.1:8785/ask?domain=blog.example.com   # 403 until paid
   curl -fsS https://banksia.io/api/domains/config
   ```

Caddy uses `ops@banksia.io` for ACME and binds only `127.0.0.1:8444`. It uses
TLS-ALPN-01 through HAProxy, so no port-80 binding is needed. Firewall 8444 to
loopback/HAProxy; only HAProxy should be reachable on public 443.

**Known-host maintenance.** Copy `known-hosts.example.txt` to `known-hosts.txt`
(gitignored) and keep every existing hostname that should stay on nginx in it.
Add new internal/site hostnames there before pointing DNS at this machine. Never
add a customer domain. `*.banksia.io` is handled by the HAProxy suffix rule.

`Caddyfile` is the single-IP profile. `Caddyfile.direct` is the old dedicated-IP
profile. `haproxy.cfg` and the local `known-hosts.txt` are the splitter.

For local development run the source with Bun (it resolves the extensionless
`src/` imports):

```bash
CUSTOM_DOMAIN_POLLER=0 CUSTOM_DOMAIN_DATA=/tmp/domains.json \
  bun deploy/custom-domains/server.mjs
```

The production image uses the `bun build` bundle, so Node never sees a
source-relative import.

## Environment

| Variable | Default | Notes |
| --- | --- | --- |
| `CUSTOM_DOMAIN_SELLER` | `banksia-io` | The HOM seller/payment recipient. |
| `CUSTOM_DOMAIN_PRODUCT` | `banksia-io/custom-domain` | Monthly product ref read from chain. |
| `CUSTOM_DOMAIN_ANNUAL_PRODUCT` | `banksia-io/custom-domain-annual` | Annual one-time product ref. |
| `CUSTOM_DOMAIN_CNAME_TARGET` | `domains.banksia.io` | Subdomain target. |
| `CUSTOM_DOMAIN_INGRESS_IPV4` | empty | Comma-separated A-record targets. |
| `CUSTOM_DOMAIN_INGRESS_IPV6` | empty | Comma-separated AAAA-record targets. |
| `CUSTOM_DOMAIN_DATA` | `/data/domains.json` | Control-plane store. |
| `CUSTOM_DOMAIN_STORE` | `/data/domains.json` | Metadata reader path. |
| `CUSTOM_DOMAIN_PORT` | `8784` | Public API (loopback only). |
| `CUSTOM_DOMAIN_ASK_PORT` | `8785` | Caddy ask listener (loopback only). |
| `CUSTOM_DOMAIN_ADMIN_TOKEN` | empty | Enables release/tick admin routes. |
| `CUSTOM_DOMAIN_HISTORY_PAGES` | `3` | History pages per backfill/catch-up scan. |
| `CUSTOM_DOMAIN_HISTORY_LIMIT` | `1000` | Rows per page on the first (backfill) scan. |
| `CUSTOM_DOMAIN_HISTORY_ACTIVE_LIMIT` | `100` | Rows per page on later scans. |
| `CUSTOM_DOMAIN_CONFIRMATIONS` | `1` | Block depth required before a payment applies. |
| `CUSTOM_DOMAIN_TICK_INTERVAL_MS` | `60000` | Seller-history poll interval; a payment applies within one tick. |
| `CUSTOM_DOMAIN_DOCKER_NETWORK` | `banksia-services` | Docker network shared with the entitlement service (deploy script). |
| `CUSTOM_DOMAIN_GRACE_HOURS` | `24` | Normal service after the due time. |
| `CUSTOM_DOMAIN_CUTOFF_DAYS` | `7` | Suspended after this many days. |
| `CUSTOM_DOMAIN_RETAIN_DAYS` | `30` | Keep the suspended page/certificate alive. |
| `CUSTOM_DOMAIN_ENTITLEMENTS_MODE` | `off` | `off`, `shadow` or `authoritative`. |
| `CUSTOM_DOMAIN_ENTITLEMENTS_URL` | `http://127.0.0.1:8786` | Entitlement control plane. The deploy script defaults to `http://banksia-entitlements:8786` on the shared network. |
| `CUSTOM_DOMAIN_ENTITLEMENTS_TOKEN` | empty | Required for `authoritative` gate writes. |
| `CUSTOM_DOMAIN_ENTITLEMENTS_TIMEOUT_MS` | `3000` | Status read timeout. |
| `CUSTOM_DOMAIN_ENTITLEMENTS_SHADOW_GRACE_MS` | `600000` | Skip claims touched inside this window. |
| `HIVE_RPC_URLS` | built-in list | Comma-separated Hive RPC endpoints. |

The deploy script attaches the container to `CUSTOM_DOMAIN_DOCKER_NETWORK` and
fails if the attachment is missing. It also preserves
`CUSTOM_DOMAIN_ENTITLEMENTS_*` values already present in the host env when they
are not set in the deploy shell, so a redeploy cannot silently disable shadow
mode or drop the admin token.

If you override `CUSTOM_DOMAIN_GRACE_HOURS`, `CUSTOM_DOMAIN_CUTOFF_DAYS` or
`CUSTOM_DOMAIN_RETAIN_DAYS`, set the same values on the metadata container
(`scripts/deploy-metadata.sh` reads the same environment names). The edge and
the metadata service must agree on the lifecycle boundaries.

## What the customer does

- Subdomain: `CNAME host -> domains.banksia.io`.
- Apex: `A`/`AAAA host -> ingress addresses`. This is why the product supports
  apex without CNAME flattening.
- Proof of account ownership:
  `TXT _banksia.<host> "banksia-verify=<hive-account>"`.
- Both the routing record and the TXT proof are required. DNS cannot tell two
  Hive accounts apart, so the TXT record binds the hostname to the account and
  prevents one blog from squatting a domain another account owns.
- Records must be DNS-only while the certificate is issued. Another CDN in front
  of the record can block ACME validation.

## Lifecycle

```text
pending ── first payment ── active
                               │ due
                               ▼
                             grace (24h)
                               │
                               ▼
                             degraded (until day 7)
                               │
                               ▼
                             suspended (30-day retention)
                               │
                               ▼
                             released
```

- `active`, `grace`, `degraded`: the blog is served. `degraded` adds a banner
  and is still indexable.
- `suspended`: the domain serves a 402 page, not the blog. TLS is still allowed
  during the retention window so the page works.
- `released`: 410 page; Caddy is denied renewal.
- The owner clears the on-chain `customDomain` to release immediately. The
  control plane re-checks on-chain metadata every six hours, and `/verify`
  releases immediately after the ten-minute broadcast grace.

## Payment scanning

The poller reads only the seller's public history.

- An idle cycle asks for one matching row (limit 1). If its history index is at
  or below the stored cursor, the cycle stops without fetching a page.
- A cycle with activity asks the node to filter to `transfer` and
  `fill_recurrent_transfer`, then pages down to the cursor. The first scan after
  an upgrade or an empty store reads `CUSTOM_DOMAIN_HISTORY_LIMIT` rows per page
  so it backfills the configured window.
- The cursor only moves past rows that need no retry. A payment that arrives
  before DNS or the on-chain declaration is finalised stays below the cursor
  and is retried on the next tick instead of being lost.
- `fill_recurrent_transfer` is a virtual operation and Hive reports its `trx_id`
  as all zeros. The stable payment id is the account-history index
  (`history:<n>`), so every renewal is distinct. An open `recurrent_transfer` is
  a plan, not money.
- `CUSTOM_DOMAIN_CONFIRMATIONS` (default 1) checks the row block against the
  head block before applying. A head-read failure is logged and skipped rather
  than blocking every payment.

## Entitlement shadow read

The billing ledger can move to the shared entitlement service without changing
DNS, TLS or the `/api/domains` contract.

- `CUSTOM_DOMAIN_ENTITLEMENTS_MODE=off` — the current store is the only money
  source. This is the default and changes nothing.
- `shadow` — after each tick, fetch `custom_domain:<host>` from the entitlement
  service and compare paid-through and lifecycle. The report is stored in
  `domains.json.shadow` and returned by admin `GET /api/domains/shadow`. No
  writes and no domain changes.
- `authoritative` — overlay paid-through and price from the entitlement as a
  monotonic maximum. A lagging entitlement can never shorten a paid period. It
  also syncs the gate: `activate` when DNS and the on-chain declaration verify,
  `block` when DNS lapses or the claim is released. Set
  `CUSTOM_DOMAIN_ENTITLEMENTS_TOKEN` for these writes. A gate-sync failure is
  logged, stored on the claim as `gateSyncError` and retried on the next tick;
  it never stops the domain tick. DNS, TLS and the operator release stay here.

Before enabling shadow, compare copies offline:

```bash
node scripts/compare-entitlements.mjs \
  --domains /data/domains.json \
  --entitlements /data/entitlements.json
```

Exit 0 means every paid claim agrees. Exit 1 prints the subject, reason and the
expected/actual paid-through and status. The shadow comparison skips claims
updated inside `CUSTOM_DOMAIN_ENTITLEMENTS_SHADOW_GRACE_MS` so a payment one
poller applied first is not reported as a mismatch.

## Runbook

- **Pending forever:** check `/domains` on the apex, the on-chain declaration,
  and the CNAME/A records. `curl /api/domains/status?host=...` shows `dnsError`.
- **Certificate not issued:** `journalctl -u caddy`; `curl
  http://127.0.0.1:8785/ask?domain=...` should be 200 for active/grace/degraded/
  suspended-retained, 403 otherwise. Check CAA and another CDN.
- **Host certbot:** `sudo certbot renew --dry-run` should pass the nginx/webroot
  certs. `banksia-wildcard` is expected to show one `parsefail` on the host
  because the host certbot lacks the Cloudflare DNS plugin; the Docker cron
  `~/bin/renew-wildcard-cert.sh` renews it. Do not remove that renewal file.
- **Paid but not active:** check the seller account history for a `transfer` or
  `fill_recurrent_transfer` with the `banksia.kind = custom_domain` memo. The
  plan creation (`recurrent_transfer`) is not money. Deferred rows stay below
  the cursor and are retried; permanent rejects are written to
  `payments.<id>.reason` (`payer-mismatch`, `unsupported-product`, `underpaid`,
  `not-declared`, ...).
- **Overdue:** the control plane computes from the last fill. The first month is
  an immediate transfer; later months are fills. Do not delete the claim at
  cutoff; keep the 30-day suspended page.
- **Domain moved away or sold:** DNS checks report a routing mismatch once the
  records change; the old claim remains if the old TXT/records are still in
  place. The old owner must clear the on-chain declaration, or an operator must
  release it (`POST /api/domains/release` with the admin token). Never leave a
  claim serving after a domain changes hands.
- **Domain re-registered:** release the claim before the retention window ends.
  Never leave a live custom hostname pointing at a domain someone else now owns.
- **Backup:** `~/banksia-custom-domains/data/domains.json` is the entitlement
  ledger. Include it in the host backup set. It contains no keys, but losing it
  means reconstructing claims from chain history and DNS.

## Admin calls

```bash
TOKEN=...   # CUSTOM_DOMAIN_ADMIN_TOKEN
curl -fsS -X POST http://127.0.0.1:8784/api/domains/tick \
  -H "Authorization: Bearer $TOKEN"
curl -fsS -X POST http://127.0.0.1:8784/api/domains/release \
  -H "Authorization: Bearer $TOKEN" -H "content-type: application/json" \
  -d '{"host":"blog.example.com","reason":"domain transferred"}'
```

## Security

- No Hive keys are stored. The control plane reads public chain data only.
- A claim requires three agreements: on-chain blog declaration, DNS control and
  a payment from the blog account.
- Caddy's ask endpoint is loopback-only and denies unknown, pending and released
  hosts.
- The custom vhost sends HSTS **without** `includeSubDomains`/`preload`; the apex
  policy must never be reused on a customer domain.
- The SPA does not install a service worker on custom domains. Suspension
  therefore takes effect for returning visitors.
- The blog is read-only: no wallet, signing queue or reader key on a custom
  domain.
