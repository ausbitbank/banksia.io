# W137 — Paid custom blog domains (Caddy edge)

Date: 2026-11-30
Status: edge cutover and entitlement control plane deployed; the monthly plan is active on `blog.ausbit.dev` through 2026-12-30. The annual plan is implemented, deployed and listed active on chain at 30 HBD, and `/domains` exposes both plan payment actions; an end-to-end annual payment smoke has not been recorded.

## Scope

Let a blog owner attach a domain they already own to their Banksia blog
(`blog.example.com` or `example.com`) as a paid monthly hosting feature, without
selling the domain and without Cloudflare for SaaS or Workers.

- Non-Cloudflare TLS edge: HAProxy SNI splitter on one public IP. Existing
  hosts go to nginx with their current certificates; customer SNI goes to Caddy
  on-demand TLS with a loopback `ask` gate.
- Apex support through `A`/`AAAA` records, not CNAME flattening.
- Monthly HBD subscription sold by `@banksia-io` through the normal Hive Open
  Market product/queue stack, plus a one-time prepaid annual plan (30 HBD/year).
- First month paid immediately; the remaining 23 months are a Hive
  `recurrent_transfer` plan. Hive's 730-day cap is explicit in the product.
- 24-hour grace, 7-day cutoff, 30-day suspended-page retention.
- Control plane owns the host → account entitlement; the metadata service and
  SPA consume it.
- Read-only custom domains, no service worker, no premium key material.

Not in this workstream: domain registration, transfers, renewals, email, apex
`www` bundling, multi-host bundles, gifting, refunds and a browser-side operator
dashboard.

## Components

| Area | Files |
| --- | --- |
| Constants | `src/config/customDomains.js` |
| Shared contracts | `src/services/customDomains.js` |
| Purchase/status UI | `src/pages/domains.vue`, `src/router/routes.js`, `src/components/CommandPalette.vue` |
| Blog settings link | `src/pages/blogSettings.vue` |
| Runtime host resolution | `src/services/blogHost.js`, `src/router/index.js`, `src/stores/blog.js` |
| Degraded banner / no SW | `src/layouts/BlogLayout.vue`, `src/boot/pwa.js` |
| Metadata service | `deploy/origin/metadata-core.mjs`, `deploy/origin/metadata-server.mjs` |
| Control plane | `deploy/custom-domains/server.mjs`, `service.mjs`, `lib.mjs`, `store.mjs`, `hive.mjs`, `config.mjs` |
| Edge/origin config | `deploy/custom-domains/Caddyfile` (single-IP), `Caddyfile.direct` (dedicated IP), `haproxy.cfg`, `known-hosts.txt`, `deploy/nginx/custom-domains.conf`, `deploy/nginx/default-custom-domain-80.conf`, `deploy/nginx/snippets/banksia-*-custom-*.conf` |
| Deploy | `scripts/deploy-custom-domains.sh`, `scripts/apply-single-ip-edge.sh`, `scripts/apply-single-ip-edge-remote.sh`, `scripts/deploy-metadata.sh`, `scripts/apply-nginx-vhost-remote.sh` |
| Product tooling | `scripts/custom-domain-product.mjs`, `scripts/publish-custom-domain-product.mjs`, `docs/promotion/custom-domain-product.md` |
| Tests | `tests/unit/custom-domains.spec.js`, `custom-domain-service.spec.js`, `custom-domain-metadata.spec.js`, `custom-domain-store.spec.js`, `nginx-custom-domains.spec.js`, extended `blog-host.spec.js` |

## Data model

The control plane writes `domains.json`; the metadata service reads it.

```text
claim:   host, account, product, price, paidThrough, lastPaidAt, lastTxid,
         dnsOk, dnsCheckedAt, dnsError, onchainSeenAt, onchainCheckedAt,
         releasedAt, releaseReason, createdAt, updatedAt
payment: stable id, txid, block/op position, payer, host, product, amount,
         timestamp, periods
events:  bounded audit log (claim, payment, status, release)
```

A claim is created only after `readBlogSettings(account).settings.customDomain`
equals the host. Payment must come from the same account and name the same host.
DNS is verified against the configured CNAME target or ingress A/AAAA addresses
**and** a `_banksia.<host>` TXT record containing `banksia-verify=<account>`.
The TXT proof is what prevents one Hive account from squatting a domain another
account controls.

## Lifecycle

```text
pending -> active -> grace (24h) -> degraded (to day 7)
        -> suspended (30-day retention) -> released
```

`customDomainLifecycle()` is shared by the SPA, the control plane and the
metadata service. The edge uses it for TLS (`ask`) and the metadata service uses
it to choose between the blog, the degraded banner and the suspended page.

## Authority and privacy

- Blog declaration: posting key, `account_update2`, existing blog settings path.
- Payment: active key, explicit queue review. `@banksia-io` is the seller.
- No server-side Hive key. The control plane reads public history only.
- The customer domain never receives a Hive key, wallet, signing queue or Vault
  reader key.
- The control plane stores only public chain data, the hostname, account and
  payment tx references.
- Custom-domain HSTS is deliberately weaker than the apex policy; no
  `includeSubDomains`/`preload`.
- A custom-domain service worker is never registered and is actively
  unregistered if one is found.
- The `_banksia.<host>` TXT proof binds the hostname to one Hive account. A
  shared CNAME/A record alone is not enough: two accounts can declare the same
  hostname on chain, and only the TXT record proves which one controls DNS.

## Verification

Local:

- `bun run lint` — clean (ESLint + theme-token check).
- New and extended unit suites pass: `custom-domains`, `custom-domain-service`,
  `custom-domain-metadata`, `custom-domain-store`, `nginx-custom-domains` and
  `blog-host`.
- `bun run build` — succeeded (build `20261130T132657Z-14f5fc35d0a6`).
- `bun run test` — 290 files / 2,745 tests passing.
- `bun run test:e2e` targeted `e2e/domains.spec.js` — 1 passing, with axe.
- `bun run perf:check` — passed after adding 1 KB of headroom to Home initial /
  Home route JS, Block route JS, Market route JS and Search route JS. The new
  lazy route and shared working-tree additions cross the old values by
  0.1–0.3 KB; no other budget changed.
- `bun build deploy/custom-domains/server.mjs` and
  `deploy/origin/metadata-server.mjs` — both bundle for Node.
- `bash -n` on the deploy scripts.
- `haproxy -c` against the staged single-IP config and `caddy validate` against
  both Caddy profiles — pass.
- Single-IP default price: 3.000 HBD/month, 24 total payments. Annual is
  30.000 HBD as a one-time prepaid 12-month product and is live on chain.
- Free edge smoke on 2026-11-30 (temporary manual claim, no payment):  Caddy issued a Let's Encrypt certificate for `blog.ausbit.dev`, the blog served
  with the correct canonical and injected tenant meta, RSS and robots worked,
  `/sw.js` and `/api/domains` returned 404, and the degraded/suspended states
  rendered correctly. The temporary claim was removed and the store restored to
  empty.
- nginx custom-domain HTML cache reduced from 5 minutes to 30 seconds so a
  released/suspended claim stops serving the last 200 promptly.
- Seller-history paging clamps the next `start` to `limit - 1`. After the
  incremental scanner deploy, the first live tick read 6 matching rows
  (`transfer`/`fill_recurrent_transfer` only) and advanced the cursor to the
  newest index; the next tick read the one-row probe and scanned 0. The old
  scanner fetched 3 × 1,000 unfiltered rows every tick.

Operator acceptance still required:

- Run one annual payment smoke when HBD is available.
- Verify the annual upgrade path end to end: selecting Annual on an active
  monthly claim updates the claim product, and the 30 HBD manual renewal
  extends from the current paid-through date.

Live state on 2026-11-30:

- The single-IP cutover has been applied. nginx is on `127.0.0.1:443`, HAProxy is
  on `185.130.44.77:443`, Caddy is on `127.0.0.1:8444`, and the control plane is
  on `127.0.0.1:8784/8785`.
- `domains.banksia.io` and `blog.ausbit.dev` are DNS-only; the TXT proof returns
  `banksia-verify=ausbitbank`.
- `banksia.io`, `asgarth.banksia.io`, `domains.banksia.io` and
  `blog.ausbit.dev` return 200 through the public IP; `/api/domains/config`
  returns 200.
- `api.ausbit.dev` returns 502 through nginx because its own backend is down;
  the proxy path itself is working.
- The monthly product is active on chain at `3.000 HBD` with the public listing.
  The first 3 HBD transfer was accepted and `blog.ausbit.dev` is active through
  2026-12-30. The second (recurring) transfer failed for lack of HBD, so there
  is no automatic renewal and the domain will follow the normal degrade/cutoff
  path if it is not renewed or switched.
- The annual one-time product is published active at 30.000 HBD
  (`banksia-io/custom-domain-annual`), and `/domains` shows both Monthly and
  Annual as available.
- `/domains` now shows the active paid-through date and days remaining, detects
  whether a recurring Hive plan exists, offers a manual top-up transfer, and
  offers “Set up monthly renewals” when no plan exists. Both money actions are
  gated on an explicit confirmation checkbox. Selecting Annual on an active
  monthly claim switches the claim product so the manual top-up buys a year.
- Recurring setup explains that Hive schedules the first automatic payment one
  recurrence (730 h) after creation; when that lands after the current
  paid-through date, the card recommends a manual top-up first.
- Live Playwright checks confirmed the page updates after a simulated sign-in
  without a full reload, the Refresh button clears its loading state, and the
  action buttons stay disabled until their checkboxes are ticked.
- Host certbot dry-run: 0 renewal failures. `banksia-wildcard` remains the one
  expected host parse failure because the wildcard is renewed by the Docker
  DNS-01 cron.

## Remaining

- No self-service refund/cancel proof UI; cancellation is the Hive wallet.
- No automated `www` alias; each hostname is a separate claim.
- No multi-tenant operator dashboard; admin release/tick are token-gated HTTP
  routes.
- No DNS-01 fallback for customers behind another CDN; HTTP-01/TLS-ALPN-01 is
  the supported path.
- Let's Encrypt rate limits are not queued globally; a large burst of new claims
  needs a shared issuance queue or a commercial CA.
- Payment discovery is incremental: an idle tick asks for one filtered history
  row and stops below the stored cursor; an active tick pages only `transfer`
  and `fill_recurrent_transfer` down to the cursor. The first scan after an
  upgrade backfills `CUSTOM_DOMAIN_HISTORY_PAGES × CUSTOM_DOMAIN_HISTORY_LIMIT`,
  then later scans use `CUSTOM_DOMAIN_HISTORY_ACTIVE_LIMIT` (100) pages. Rows
  waiting for DNS, the on-chain declaration or confirmations stay below the
  cursor and are retried, so a late payment is not lost. Virtual recurrent fills
  use the history index as their payment id because Hive reports a zero
  `trx_id`; an open `recurrent_transfer` is never treated as money.
- Both plans are implemented: monthly 3.000 HBD (24 payments) and annual
  30.000 HBD one-time prepaid (12 months, manual renewal). The annual listing is
  live and `/domains` enables the payment actions; an end-to-end annual payment
  smoke has not been recorded.
- Caddy/HAProxy are one ingress host; high availability needs shared
  certificate/storage or an anycast front end.
