# W129 — Origin metadata service

Date: 2026-11-29
Status: deployed; Cloudflare Worker routes and script removed

## Scope

Retire the Cloudflare metadata Worker and keep the same crawler and social
surfaces on the origin. The SPA still renders in the browser; the origin fills
the title, description, image, canonical and JSON-LD for clients that do not run
JavaScript.

- Account and post previews for `/@account` and `/@account/permlink`.
- Blog-host HTML, RSS, sitemap and robots on `*.banksia.io`.
- Blog product pages with Hive Open Market `Product`/`Offer` JSON-LD.
- CSP reports on `/csp-report`.
- Five-minute response caching, fail-open behaviour and the same
  `x-hive-meta` observability header.

nginx no longer claims `*.banksia.io` in the apex server. A dedicated blog
vhost terminates a `*.banksia.io` wildcard certificate, serves shared assets
from the docroot and proxies page/feed requests to the metadata service.

## Components

| Area | Files |
| --- | --- |
| Metadata core | `deploy/origin/metadata-core.mjs` |
| Node HTTP wrapper | `deploy/origin/metadata-server.mjs` |
| Container | `deploy/origin/Dockerfile` |
| Deploy | `scripts/deploy-metadata.sh` |
| Wildcard renewal | `scripts/renew-wildcard-cert.sh` |
| nginx upstream/cache | `deploy/nginx/banksia-metadata.conf` |
| nginx proxy snippets | `deploy/nginx/snippets/banksia-metadata-proxy.conf`, `banksia-csp-proxy.conf`, `banksia-security-headers.conf` |
| Apex and blog vhosts | `deploy/nginx/banksia.io.conf` |
| Tests | `tests/unit/metadata-server.spec.js`, `tests/unit/blog-metadata.spec.js`, `tests/unit/csp-report.spec.js`, `tests/unit/hive-memo-xss.spec.js` |

## Runtime

- `node:24-bookworm-slim` container, non-root, read-only filesystem.
- Binds `127.0.0.1:8790`; nginx is the only client.
- Mounts `/var/www/banksia.io` read-only and reads the deployed `index.html`.
- In-process TTL/LRU cache (5 minutes, 2,000 entries) plus nginx
  `proxy_cache` with `proxy_cache_lock` and stale-on-error.
- Hive RPC timeout is 2.5 s; a failure returns the untouched shell with
  `x-hive-meta: miss`/`error`.

## Certificate

The origin uses a Let's Encrypt DNS-01 wildcard for `banksia.io` and
`*.banksia.io`, stored at `/etc/letsencrypt/live/banksia-wildcard/`. The apex
vhost keeps its existing `banksia.io` / `www.banksia.io` / `hive.ausbit.dev`
certificate.

Renewal runs in the `certbot/dns-cloudflare` container from the user crontab:

```cron
17 3 * * * /home/ausbitbank/bin/renew-wildcard-cert.sh >> /home/ausbitbank/logs/wildcard-renew.log 2>&1
```

The host certbot `renew_before_expiry` for this certificate is 7 days, so the
Docker cron renews at 30 days and the host timer does not try to load a plugin
it does not have.

## Verification

- `bunx vitest run` on the four metadata test files: 33 passing.
- `bun run test:fast`: 260 files, 2,423 tests passing.
- `bun run lint`: clean.
- Origin probes: blog root, blog post, `/about`, RSS, sitemap, robots, assets,
  apex post, legacy `hive.ausbit.dev`, CSP 204/413/415.
- Public probes through Cloudflare after route removal: `cache-control:
  no-cache`, `cf-cache-status: DYNAMIC`, real titles and canonicals.
- Cloudflare worker routes and the `banksia-metadata` script no longer exist.

## Notes

- `robots.txt` is still cached by Cloudflare's special static-file handling for
  up to four hours. It changes only on claim/unclaim, so the lag is acceptable.
- The old Worker source remains in git history. `deploy/cloudflare/` now only
  holds the WAF/traffic-rule plan.
- Apex post/account HTML still includes the home snapshot, matching the Worker.
  Blog HTML strips it.
