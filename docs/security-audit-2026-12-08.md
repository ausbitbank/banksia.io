# Banksia security audit — 2026-12-08

Base commit: `2b227ab3` (`master`)
Auditor: OpenCode agent
Status: **fixed, merged and deployed** as `8b2bb8b6` + `1f045e73`
(PR [#238](https://github.com/ausbitbank/banksia.io/pull/238)) and the
client-IP follow-up `389b76a3` (PR
[#239](https://github.com/ausbitbank/banksia.io/pull/239)).
Production verification passed; see the deploy record at the end.

> Historical record of the 2026-12-08 audit. For current policy see
> [`docs/SECURITY.md`](SECURITY.md); some accepted risks below have since been
> addressed (for example CSP no longer allows inline scripts).

## Scope and method

Read the whole application surface and the origin stack:

- Client crypto and keys: `src/services/vault*`, `src/services/hiveTx.js`,
  `src/components/smartlock/*`, `src/services/hiveauth/*`, `v4vappAuth.js`,
  `accountRecovery.js`, `offlineOwnerSigner.js`, `queueAuthority.js`,
  `src/stores/hive/*`, `src/components/queue.vue`.
- Render/XSS: `src/utils/safeRichHtml.js`, `safeUrl.js`, `safeHtml.js`,
  `src/components/render.vue`, `blogCss.js`/`blogSettings.js`,
  `recoveryCard.js`, all `v-html`, `document.write`, `innerHTML` and
  `:href`/`:src` sinks.
- Money paths: `shopCart.js`, `shopOrders.js`, `vaultPayments.js`,
  `customDomains.js`, `subscribe.vue`, `pay.vue`, `checkout.vue`.
- Origin services: `deploy/origin`, `deploy/entitlements`,
  `deploy/analytics`, `deploy/custom-domains`, `deploy/relay-portal`.
- Edge: all `deploy/nginx/*.conf` and snippets, Caddy, HAProxy, Cloudflare
  real-IP generator.
- Supply chain: `package.json`, `bun.lock`, `bun audit`, GitHub Actions,
  Dependabot, deploy/update scripts, secret handling.

Verified with `bun run test:fast` (423 files / 3948 passing, 52 skipped),
`bun run lint` (clean), `bun run build` (succeeded), and targeted Vitest runs.

---

## Findings fixed in the audit

### 1. Medium — Attacker can permanently wedge analytics log ingestion
**Files:** `deploy/analytics/parse.mjs`, `deploy/analytics/service.mjs`

`parseAnalyticsLine` called `decodeURIComponent()` on the first path segment
without a guard. nginx logs `$request_uri` verbatim, so any client could request
e.g. `GET /@%ZZ/hello`. The malformed escape throws `URIError`; `ingestLogs`
aborted before `setCursor`, so every tick re-read the same bad line and the
analytics log tail stopped ingesting permanently (and logged an error every
minute). A malformed line could also discard the rest of its batch.

**Fix:** safe percent-decode returning `''` on failure, plus a per-line
`try/catch` so one bad row is skipped instead of aborting the batch. Added
regression tests in `tests/unit/analytics-parse.spec.js` and
`tests/unit/analytics-service.spec.js` (a bad line followed by a good line must
insert 1 and advance the cursor).

### 2. Medium — Unpaid entitlement claim could squat any hostname
**File:** `deploy/entitlements/service.mjs` (`claim`)

`POST /api/entitlements/claim` is public. For a host plan it created an
unpaid, pending record tied to the caller. The rightful owner then received
`409 subject_taken`, so one account could reserve any hostname indefinitely
(no money or admin action involved). No funds were at risk, but it is a
griefing/denial-of-claim issue.

**Fix:** an existing record is transferable when it is **unpaid, unrevoked,
`source: "claim"` and not admin-blocked**. Paid periods, grants and blocks stay
protected. Transfer is recorded as a `claim-reassigned` audit event. Added two
tests: unpaid takeover succeeds, paid claim still returns `subject_taken`.

### 3. High (per this project’s threat model) — HTTP/2 re-enabled at the origin
**File:** `deploy/nginx/files.banksia.io.conf`

`listen 127.0.0.1:443 ssl http2;` re-enabled the HTTP/2 path on the assets
vhost, directly contradicting `docs/SECURITY.md` (“CVE-2026-123007 and
friends: keep every vhost TLS `listen` free of `http2`”). Cloudflare provides
client HTTP/2/3; the origin leg must stay HTTP/1.1.

**Fix:** removed `http2`, added a regression test that recursively scans every
`deploy/nginx/**/*.conf` for `http2`, `http3` or `quic` on a `listen` directive.

### 4. Low/Medium — Service worker cached `/api/*` responses
**File:** `public/sw.js`

All same-origin GETs used stale-while-revalidate and were written to the shared
shell cache. That included `/api/analytics/*`, `/api/entitlements/*` and
`/api/domains/*`. Responses can be account-scoped, operator-only, or stale
after a cancellation, and they persisted after logout.

**Fix:** `/api` and `/api/*` bypass the service-worker cache entirely.

### 5. Low — Client-supplied `X-Banksia-Custom-Domain` reached the metadata core
**File:** `deploy/nginx/snippets/banksia-metadata-proxy.conf`

Only the custom-domain vhost should set this marker; the normal proxy forwarded
a client header, letting a request trip the fail-closed “custom domain
unavailable” branch (self-inflicted 503; not cacheable, but confusing).

**Fix:** `proxy_set_header X-Banksia-Custom-Domain "";` on the normal metadata
proxy. The custom-domain snippet still sets `1`.

### 6. Low — Unbounded per-IP rate-limiter maps
**Files:** `deploy/analytics/server.mjs`, `deploy/entitlements/server.mjs`,
`deploy/custom-domains/server.mjs`, `deploy/relay-portal/server.mjs`

Every unique client address stayed in a `Map` for the life of the process.
Behind Cloudflare this grows without bound. Added pruning once a map exceeds
10,000 entries. Behaviour for active buckets is unchanged.

### 7. Low — SmartLock logged the key-parser error object
**File:** `src/components/smartlock/index.js`

`validateKey()` did `console.error('Error validating private key: ', error)`.
A malformed WIF/parser message can contain the input, and any same-origin
script can read the console. Now logs a generic message only.

### 8. Low — Vault notification click accepted arbitrary URLs
**File:** `src/services/vaultAlerts.js`

`notification.onclick` assigned `href` directly. All current callers pass app
paths, but a future caller passing chain data could turn a click into
`javascript:` or an off-site navigation. Now only same-origin `/...` paths
(not `//...`) are followed.

### 9. Medium — Custom-domain rate limit was one shared bucket
**Files:** `deploy/custom-domains/haproxy.cfg`, `deploy/custom-domains/Caddyfile`,
`deploy/nginx/banksia-metadata.conf`,
`deploy/nginx/snippets/banksia-metadata-proxy-custom.conf`

Caddy saw `127.0.0.1` as the remote host for every customer, so the custom-domain
vhost's `limit_req_zone $binary_remote_addr` put every customer domain in one
bucket. One noisy client could make every custom-domain blog return 429.

**Fix:** HAProxy sends PROXY protocol v2 to Caddy; Caddy's listener wrapper
trusts only `127.0.0.1/32`, parses the header before TLS and forwards the real
customer address as `X-Real-IP`. A new `banksia_custom_rl` zone is keyed on
`$http_x_real_ip` (loopback fallback), so each customer gets their own bucket
and the apex zone is unaffected.

### 10. Medium — HAProxy fronted nginx without PROXY, collapsing known-host IPs
**Files:** `deploy/custom-domains/haproxy.cfg`,
`deploy/nginx/banksia.io.conf`, `deploy/nginx/files.banksia.io.conf`,
`scripts/deploy-metadata.sh`, `scripts/deploy-custom-domains.sh`,
`scripts/check-nginx-host.sh`

The single-IP cutover puts HAProxy in front of nginx on `127.0.0.1:443`, but the
nginx listeners did not accept PROXY protocol and HAProxy did not send it.
nginx therefore saw `127.0.0.1` for every known-host request: the Cloudflare
real-IP restore was bypassed, the apex metadata `limit_req` bucket was shared by
all users, analytics stored a loopback `ip`, and the relay portal's `X-Real-IP`
was loopback.

**Fix:** `send-proxy-v2` on both HAProxy backends and `listen … ssl
proxy_protocol;` on the loopback `banksia.io` and `files.banksia.io` listeners.
Direct loopback deploy checks now send `curl --haproxy-protocol`. With PROXY in
place, `$remote_addr` is the Cloudflare edge (or a direct client), so
`cloudflare-realip.conf` restores the end-user address as designed.

### 11. Medium — Relay portal trusted a spoofable `CF-Connecting-IP`
**Files:** `deploy/relay-portal/server.mjs`,
`deploy/relay-portal/nginx.conf.example`, `deploy/relay-portal/README.md`

The portal keyed its rate limiter on `cf-connecting-ip`, which a direct-to-origin
client can set and rotate. `POST /api/claim` then scans up to 5,000 Hive history
rows per call, so this could amplify into Hive-RPC/portal load.

**Fix:** the portal now uses only `X-Real-IP` (set by nginx from the restored
socket address) with a socket fallback. The example vhost inherits the main
host's Cloudflare real-IP file (or takes an opt-in include on a standalone
relay host) and adds a `10 r/m` per-client nginx limiter on `/api/claim` (empty
key for every other path). Added a behavioural test that rotates
`CF-Connecting-IP` 31 times and still gets a 429.

### 12. Medium — Real client IP not restored through the Cloudflare → HAProxy → nginx chain
**Files:** `deploy/nginx/cloudflare-client-ip.conf` (new),
`deploy/nginx/banksia.io.conf`, `deploy/nginx/banksia-metadata.conf`,
`deploy/nginx/snippets/banksia-{analytics,entitlements,custom-domains}-api.conf`,
`deploy/nginx/snippets/banksia-metadata-proxy.conf`,
`deploy/nginx/cloudflare-realip.conf`, `scripts/refresh-cloudflare-ips.mjs`,
`deploy/relay-portal/nginx.conf.example`

After finding 10 put HAProxy in front with PROXY v2, `real_ip_header
proxy_protocol` made `$remote_addr` the Cloudflare edge, but nginx had no
mechanism to substitute `CF-Connecting-IP` on that hop. Access logs, the apex
`limit_req` zone and backend `X-Real-IP` therefore still used the Cloudflare
edge address (effectively one shared bucket per edge node), not the end user.

**Fix:** the Cloudflare-IP generator now also emits `cloudflare-client-ip.conf`:

```nginx
geo $proxy_protocol_addr $banksia_from_cloudflare { ...cloudflare ranges 1... default 0; }
map $banksia_from_cloudflare $banksia_client_ip {
    1       $http_cf_connecting_ip;
    default $proxy_protocol_addr;
}
```

`$banksia_client_ip` is used for the analytics log, the apex limiter, the
analytics/entitlements/domains `X-Real-IP`, and both relay vhosts. Header
spoofing is not possible: the CF header is trusted only when the PROXY source is
an actual Cloudflare range; direct clients fall back to their PROXY source
address. The apex limiter zone was renamed `banksia_meta_rl` →
`banksia_meta_rl2` because nginx refuses to change a `limit_req_zone` key on
reload (the reload otherwise silently does nothing).

Verified live: a real request logs `ip` == `cf_ip` (the end-user IPv6), and the
relay portal returns 200 for requests 1–30 then 429 for request 31 from one
client, confirming per-client buckets.

---

## Accepted risks and remaining recommendations

### A. Accepted — Relay auto-updates from unsigned git tags
`deploy/relay-portal/update.sh` + `install-update-timer.sh` daily check out the
newest `v*` tag and rebuild/restart. You confirmed this is intentional during
testing and rapid evolution. It remains a supply-chain risk: a compromised or
malicious tag in the relay repo gets code execution on the relay host, which
holds the relay posting WIF. Revisit before the relay is treated as a stable
production service: signed tags (`git verify-tag` with an allowed-signers file),
a pinned digest, or an operator-approved update.

### B. Accepted for now — Public entitlement claims can grow the JSON store
Each successful `POST /api/entitlements/claim` adds a record and rewrites the
whole JSON document. This is publicly reachable. It is **not** an access or money
bypass: a new record is `pending` with no `paidThrough`, so `access.enabled` is
false. Growth is bounded by the plan caps (10 custom-domain hosts, 3 relay, 1
analytics per account), the 60/min per-IP limiter, and the cost of creating the
Hive accounts needed for new subjects. The hostname-squatting impact is already
fixed by the unpaid-claim takeover. No code change made; if you want a hard
guard, add a configurable total-record cap (e.g. 50,000) or require the admin
token for host claims. Neither is needed for the current volume.

### C. Low — Dev-only dependency advisories
`bun audit` reports 9 advisories, all in build/test tooling with no production
runtime package flagged:
- `cross-spawn` critical/high (Windows argument/command injection) via
  `@quasar/app-vite` and `eslint`.
- `glob`/`minimatch` moderate/low via `@vue/test-utils`/`eslint`.
- `terser` moderate (sourcemap `sourcesContent` leak) via `vite`.

Run `bun audit fix` on a normal checkout and re-run the suite; do not hand-edit
the lockfile. None of these ship in `dist/spa`.

### D. Accepted risk — CSP still allows inline scripts
`script-src 'unsafe-inline'` exists because Cloudflare injects a per-request
snippet. `script-src-attr 'none'` is the load-bearing line and is present. When
Cloudflare injection can be disabled, move to a nonce/hash policy.

### E. Defense-in-depth — Origin trusts `Host` / `X-Forwarded-Proto`
`metadata-server.mjs` builds the canonical origin from `Host`. nginx cache keys
include the host, so this is not a cross-user cache-poisoning bug, but keep the
origin loopback-only (it is today) and consider rejecting unknown hosts if that
ever changes.

### F. Minor — `server_name *.banksia.io` matches nested labels
The apex `map` only accepts one label, and `resolveBlogHost` rejects nested
labels, so this is not exploitable; tighten the vhost to a single-label regex
if you want the edge and app rules to match exactly.

### G. Minor — `Math.random` fallbacks for nonces/client IDs
`accountClaim.js`, `recoveryPacket.js`, `recoveryDrill.js`,
`usageAnalytics.js` and `v4vappSession.js` fall back to `Math.random` when
WebCrypto is unavailable. These values are not secrets, but failing closed (or
using `crypto.getRandomValues` unconditionally in a browser-only app) removes a
class of “works in old/instrumented environments” surprises.

### H. Minor — Analytics accepts a client-supplied content owner
`normalizeCollectBody` trusts `event.owner`. A consenting client can inflate
another creator’s analytics. It is not an auth boundary, but deriving the owner
from the route/host server-side would make creator numbers harder to spoof.

---

## Verified strong (no action needed)

- **Vault crypto:** AES-256-GCM with random 12-byte IV per operation, AAD
  binds blog/permlink/kid/mode (and tier/section in v2), HKDF-SHA256 with salt
  `epk || reader key || prefix`, P-256 ECDH, plaintext SHA-256 check, keyring
  hash recomputed locally, `signer === blog`, delegated bulletins rejected
  unless certificate-gated, award expiry checked before decryption, no partial
  plaintext on tag/hash failure.
- **SmartLock:** PBKDF2-SHA256 600k, per-role AAD, non-extractable AES key,
  unlocked keys in memory only, idle lock enforced at the signing boundary,
  legacy SJCL records upgraded after a successful unlock, old plaintext cache
  purged.
- **Signing/queue:** the queue authority map fails closed for owner-only and
  unknown operations; posting vs active is re-derived from the operation, the
  signed-in owner is re-checked on insertion and send; SmartLock holds active
  actions for individual review; Keychain/HiveAuth show each transaction.
- **Money paths:** shop, Vault, Vault relay and custom-domain payments derive
  recipient, amount, currency and memo from a freshly fetched product post, not
  from URL/local storage; txid uniqueness and time windows are checked.
- **Rendering:** only four `v-html` sinks; all are DOMPurify-sanitized or
  fully escaped. DOMPurify iframe host allowlist is shared with the renderer.
  `safeExternalUrl` rejects control characters, protocol-relative URLs and
  non-http(s); custom blog CSS strips backslash escapes, `@import`,
  `expression`, `data:`, `javascript:`, `behavior`, `-moz-binding` and restricts
  `url()` to https or root-relative paths; the style is applied via
  `textContent`.
- **Recovery:** owner operations are handed off as public packets; pasted
  signatures are recovered and matched against the current/eligible previous
  owner authority before broadcast; no owner WIF is requested.
- **Services:** containers run non-root, read-only, `no-new-privileges`, with
  loopback-only publishes; admin APIs use timing-safe bearer comparison; JSON
  stores write temp + fsync + rename; custom-domain claims require an on-chain
  declaration **and** a `_banksia` TXT proof binding the host to the account;
  Caddy’s on-demand TLS `ask` is loopback-only and denies unknown/pending/
  released hosts.
- **Supply chain/CI:** GitHub Actions pinned by SHA, `permissions: contents:
  read`, no `pull_request_target`, no secrets on fork PRs; Dependabot weekly.
- **Secrets:** `.env` ignored; no live WIF/API token committed (the WIFs in
  `tests/unit/hive-tx-service.spec.js` are fixtures).

---

## Diff summary

```
deploy/analytics/parse.mjs                         safe percent-decode
deploy/analytics/service.mjs                       per-line parse guard
deploy/analytics/server.mjs                        bound rate-limit map
deploy/custom-domains/Caddyfile                    PROXY v2 listener + real IP
deploy/custom-domains/haproxy.cfg                  send-proxy-v2 to nginx + Caddy
deploy/custom-domains/README.md                    PROXY/real-IP + curl note
deploy/custom-domains/server.mjs                   bound rate-limit map
deploy/entitlements/service.mjs                    unpaid claim takeover
deploy/entitlements/server.mjs                     bound rate-limit map
deploy/nginx/banksia.io.conf                       nginx listens with proxy_protocol
deploy/nginx/cloudflare-client-ip.conf             CF-aware $banksia_client_ip map (new)
deploy/nginx/cloudflare-realip.conf                real_ip_header proxy_protocol
deploy/nginx/files.banksia.io.conf                 no http2 + proxy_protocol
deploy/nginx/banksia-metadata.conf                 per-client custom-domain zone + rl2
deploy/nginx/snippets/banksia-analytics-api.conf   X-Real-IP from $banksia_client_ip
deploy/nginx/snippets/banksia-custom-domains-api.conf  X-Real-IP from $banksia_client_ip
deploy/nginx/snippets/banksia-entitlements-api.conf    X-Real-IP from $banksia_client_ip
deploy/nginx/snippets/banksia-metadata-proxy.conf  strip client custom-domain header
deploy/nginx/snippets/banksia-metadata-proxy-custom.conf  use per-client zone
deploy/relay-portal/server.mjs                     trust X-Real-IP, not CF header
deploy/relay-portal/nginx.conf.example             real-IP include + claim limiter
deploy/relay-portal/README.md                      real-IP/limiter install note
docs/DEPLOYMENT.md                                 single-IP PROXY topology
docs/SECURITY.md                                   origin listener PROXY note
public/sw.js                                       bypass /api/* cache
scripts/apply-nginx-vhost-remote.sh                PROXY install note
scripts/check-nginx-host.sh                        --haproxy-protocol
scripts/deploy-custom-domains.sh                   --haproxy-protocol
scripts/deploy-metadata.sh                         --haproxy-protocol
src/components/smartlock/index.js                  stop logging key errors
src/services/vaultAlerts.js                        same-origin notification href
tests/unit/analytics-parse.spec.js                 regression test
tests/unit/analytics-service.spec.js               regression test
tests/unit/entitlements-service.spec.js            takeover/protection tests
tests/unit/nginx-custom-domains.spec.js            per-client zone test
tests/unit/nginx-metadata-config.spec.js           no http2/http3/quic regression
tests/unit/relay-portal.spec.js                    spoofed CF header test
tests/unit/single-ip-edge.spec.js                  PROXY + HTTP/1.1 assertions
```

## Commit, merge and deploy record

Commits:
- `8b2bb8b6` — `fix(security): harden edge trust, service inputs and client key handling`
- `1f045e73` — `fix(deploy): stop reusing the SPA REMOTE_DIR for sidecar services`
- `389b76a3` — `fix(nginx): restore the real client IP through Cloudflare and PROXY`
- PR [#238](https://github.com/ausbitbank/banksia.io/pull/238) merged to `master`
  (`57c6a35f`); PR [#239](https://github.com/ausbitbank/banksia.io/pull/239)
  merged as `c0028a84`. Required CI checks passed on both.

Deployed to production on 2026-12-08:
- **Edge:** HAProxy `send-proxy-v2` to nginx and Caddy; all ten active loopback
  TLS vhosts use `proxy_protocol`; Caddy has the `proxy_protocol` listener
  wrapper; custom-domain limiter uses `banksia_custom_rl` keyed on `X-Real-IP`.
  Validated with `nginx -t`, `caddy validate` and `haproxy -c`, with temporary
  backups of the replaced edge configuration.
- **SPA:** `./scripts/deploy.sh` completed and its edge verification passed.
- **Analytics + entitlements:** rebuilt bundles hot-swapped into the running
  containers; both healthy and serving config/plans.
- **Custom domains:** rebuilt and recreated on the canonical
  custom-domains data store; `blog.ausbit.dev` claim is active again.
  (The first run hit the `REMOTE_DIR` collision and used a fresh store; the
  script was fixed and the service was redeployed to the canonical data before
  final verification.)
- **Relay portal:** repo `server.mjs` deployed, image rebuilt and portal
  restarted; healthy.
- **Metadata:** unchanged; `/@hive.blog` still returns `x-hive-meta: hit`.
- **Client-IP follow-up (`389b76a3`):** `cloudflare-client-ip.conf` installed,
  the CF-aware map and `banksia_meta_rl2` zone reloaded. Because the first
  reload failed silently on the zone-key change, the zone was renamed and the
  reload re-applied; fresh workers confirmed the change. A temporary backup of
  the replaced config was kept.

Live verification after the follow-up:
- Access log: `ip=2403:5817:1873:0:7e0d:a162:cd7e:d5da`,
  `cf_ip=2403:5817:1873:0:7e0d:a162:cd7e:d5da` — end user, not loopback/edge.
- Relay portal: `/api/health` returns 200 for requests 1–30, then 429 for
  request 31 from the same client (per-client rate limit working).
- `nginx -T` shows the limiter keyed on `$banksia_client_ip`, the analytics log
  using `$banksia_client_ip`, and `real_ip_header proxy_protocol`.
- SPA build stamp: `20261208T054547Z-57c6a35f5661`.

Final public checks: `banksia.io` 200, `relay.ausbit.dev` and
`relay.banksia.io` `/api/health` 200, `blog.ausbit.dev` 200,
`/api/analytics/config`, `/api/entitlements/plans` and `/api/domains/config` 200.

Pre-existing issue found during deployment: the origin certificate for
`ausbit.dev` does **not** include
`relay.ausbit.dev` in its SANs, so a direct `curl --resolve` to the origin fails
TLS validation for that host. The public host works through Cloudflare and
`relay.banksia.io` has a matching wildcard cert. Reissue the cert with
`relay.ausbit.dev` (or serve the portal only on `relay.banksia.io`) when
convenient.

## Re-verification

```bash
git log --oneline -3        # c0028a84 (PR #239), 389b76a3, 57c6a35f (PR #238)
bun run test:fast           # 423 files, 3949 passed, 52 skipped at audit time
bun run lint                # clean
bun run build               # succeeded
```

Operational notes after the deployed cutover:
- Any future additional vhost on this host must use loopback +
  `proxy_protocol`, or HAProxy will send a header nginx does not expect.
- If you change a `limit_req_zone` **key**, rename the zone (e.g.
  `banksia_meta_rl2` → `banksia_meta_rl3`); nginx logs a reload failure but the
  old workers keep serving, so `systemctl reload` can look successful.
- If `certbot --nginx` is re-run, confirm it did not rewrite the loopback
  `listen` lines without `proxy_protocol`.
- The paired HAProxy/nginx reload has a short TLS-failure window; keep the two
  changes in one maintenance window.
