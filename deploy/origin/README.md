# Origin metadata service

`deploy/origin/` is the replacement for the retired Cloudflare metadata Worker.
It is a small Node process behind nginx that fills link-preview and crawler
metadata from the Hive chain for:

- apex account and post URLs: `/@account`, `/@account/permlink`;
- blog hosts on `*.banksia.io`: page HTML, `/rss.xml`, `/rss`, `/sitemap.xml`
  and `/robots.txt`;
- blog product pages and Hive Open Market `Product`/`Offer` JSON-LD;
- custom-domain HTML (resolved from `domains.json`), including the suspended
  and pending pages;
- CSP reports on `/csp-report`.

The SPA still renders in the browser. Crawlers and link unfurlers do not run
JavaScript, so the server has to supply the real title, description, image,
canonical and JSON-LD before Vue mounts.

## Files

| File | Purpose |
| --- | --- |
| `metadata-core.mjs` | Routing, Hive RPC, HTML rewriting, RSS/sitemap/robots and the in-memory cache. Runtime-neutral and unit-tested. |
| `metadata-server.mjs` | Node HTTP wrapper, reads `/var/www/banksia.io/index.html`, exposes `/health`. Source here; the image uses the bundle from `scripts/deploy-metadata.sh`. |
| `Dockerfile` | `node:24-bookworm-slim`, non-root user, healthcheck. Expects the bundle, not the source. |
| `../custom-domains/store.mjs` | Read-only host resolver over `CUSTOM_DOMAIN_STORE` (default `/var/lib/banksia-custom-domains/domains.json`). |

nginx side:

| File | Purpose |
| --- | --- |
| `deploy/nginx/banksia-metadata.conf` | `proxy_cache_path` and the `banksia_metadata` upstream (`127.0.0.1:8790`). Install as `/etc/nginx/conf.d/banksia-metadata.conf`. |
| `deploy/nginx/snippets/banksia-metadata-proxy.conf` | Proxy/cache settings for HTML, RSS, sitemap and robots. |
| `deploy/nginx/snippets/banksia-csp-proxy.conf` | Uncached CSP report proxy with a 204 fallback. |
| `deploy/nginx/snippets/banksia-security-headers.conf` | Shared security headers for the blog-host vhost. |
| `deploy/nginx/banksia.io.conf` | Apex routes plus the `*.banksia.io` vhost. |

## Deploy

```bash
./scripts/deploy-metadata.sh
```

The script bundles `metadata-server.mjs`, uploads it to
`$REMOTE:~/banksia-metadata`, builds the container and restarts
`banksia-metadata`. It waits for `/health` and prints the container log on
failure. After health it also verifies the nginx proxy, so a healthy container
that nginx is not actually routing to fails the deploy.

The Dockerfile expects the bundle produced by `scripts/deploy-metadata.sh`. It
copies only `metadata-server.mjs`, so a direct source build
(`docker build deploy/origin`) fails at build time with a clear error: the
source imports `./metadata-core.mjs`, which the image does not contain. Use the
script instead of a direct build.

Initial server setup:

```bash
sudo mkdir -p /etc/nginx/snippets /var/cache/nginx/banksia-meta
sudo chown -R www-data:www-data /var/cache/nginx/banksia-meta
# install deploy/nginx/banksia-metadata.conf to /etc/nginx/conf.d/
# install deploy/nginx/snippets/*.conf to /etc/nginx/snippets/
sudo nginx -t && sudo systemctl reload nginx
```

Docker publishes the service on `127.0.0.1:8790` only; the process listens on
`0.0.0.0` inside the container. It mounts `/var/www/banksia.io` and
`~/banksia-custom-domains/data` read-only and has
`--restart unless-stopped`, so it survives a reboot without a systemd unit or
additional sudo rights.

## Cache and failure behaviour

- rewritten HTML, RSS, sitemap and robots are cached in-process for 5 minutes;
- the in-process cache is bounded by both entry count (`CACHE_MAX`, default
  2000) and bytes (`CACHE_MAX_BYTES`, default 32 MiB). The byte limit matters:
  a crawler walking unknown paths fills the cache with full HTML shells, and an
  entry-only limit can exhaust the Node heap;
- nginx also caches 200 responses for 5 minutes with `proxy_cache_lock` and
  stale-on-error;
- a Hive RPC timeout (2.5 s) or a missing post returns the untouched shell with
  `x-hive-meta: miss`/`error`, never a broken page;
- browser HTML stays `no-cache`; only the origin cache and Cloudflare see the
  5-minute TTL.

The `x-hive-meta` response header reports what happened:

| Value | Meaning |
| --- | --- |
| `hit` | Account or post metadata rewritten from chain data |
| `miss` | Chain lookup failed; shell served unchanged |
| `blog` | Blog page rewritten |
| `blog-rss` / `blog-sitemap` / `blog-robots` | Generated feed or crawler file |
| `blog-miss` / `blog-error` | Blog lookup failed; shell served unchanged |
| `pass` | Reserved host or non-metadata request; shell served unchanged |
| `csp-report` | CSP report accepted |

## Wildcard certificate

Blog hosts need a `*.banksia.io` origin certificate because Cloudflare proxies
those hostnames to nginx. The certificate is a Let's Encrypt DNS-01 wildcard:

```bash
# one-off, using the existing Cloudflare DNS token
docker run --rm \
  -v /etc/letsencrypt:/etc/letsencrypt \
  -v /var/lib/letsencrypt:/var/lib/letsencrypt \
  -v "$HOME/.config/banksia/cloudflare.ini:/cloudflare.ini:ro" \
  certbot/dns-cloudflare:latest certonly \
  --dns-cloudflare --dns-cloudflare-credentials /cloudflare.ini \
  -d '*.banksia.io' -d banksia.io --cert-name banksia-wildcard \
  --non-interactive --agree-tos --register-unsafely-without-email
```

Renewal is in `scripts/renew-wildcard-cert.sh`, installed as
`~/bin/renew-wildcard-cert.sh` and run from the user crontab. The vhost reads
`/etc/letsencrypt/live/banksia-wildcard/`, so renewal does not copy files.

## Logs

```bash
ssh "$REMOTE" 'docker logs --tail 100 banksia-metadata'
ssh "$REMOTE" 'docker logs -f banksia-metadata'
ssh "$REMOTE" 'tail -f /var/log/nginx/banksia.blog.access.log'
```

CSP reports are one compact JSON line each in the container log. Metadata
requests log host, path, status, `x-hive-meta` tag and duration.

The `/health` payload includes both `cache` (entries) and `cacheBytes`.

## Tests

```bash
bunx vitest run tests/unit/metadata-server.spec.js tests/unit/blog-metadata.spec.js \
  tests/unit/csp-report.spec.js tests/unit/hive-memo-xss.spec.js
```

The former Worker tests were moved to these files; `rewriteHead` and the
untrusted-metadata escaping tests are unchanged.
