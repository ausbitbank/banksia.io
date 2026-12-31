# Banksia Embeds

Read-only Hive cards for authors, apps and docs: server-rendered HTML embeds plus
an oEmbed 1.0 endpoint. Zero new dependencies — one Node ESM entrypoint using
`node:http`, the public Hive RPC API and the shared account-name validator.

The service never signs, requests keys, queues or broadcasts anything, and never
reads Vault, drafts or private data. It serves escaped HTML with no scripts and
sets no cookies. Upstream public RPC is injected for tests and can only be pointed
at via the operator-controlled `ORIGIN` environment variable; request input never
selects an upstream URL.

## Run

```sh
# Loopback by default; put a reverse proxy / TLS terminator in front.
PORT=8793 HOST=127.0.0.1 ORIGIN=https://api.hive.blog \
PUBLIC_ORIGIN=https://banksia.io \
node deploy/embeds/server.mjs
```

| Env | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8793` | Listen port |
| `HOST` | `127.0.0.1` | Listen host (loopback; use a reverse proxy) |
| `ORIGIN` | `https://api.hive.blog` | Public Hive JSON-RPC origin (https; http only for loopback) |
| `PUBLIC_ORIGIN` | `https://banksia.io` | Origin used for canonical links, oEmbed provider URL and iframe `src` |
| `EMBED_TIMEOUT_MS` | `8000` | Upstream RPC timeout in milliseconds |

`ORIGIN` must be an https URL without credentials. A malformed origin fails at
startup instead of falling back to another host. Requests are limited to `GET`
and `HEAD`; the public RPC method and parameters are fixed by route.

## Routes

| Route | Result |
| --- | --- |
| `GET /embed/v1/post/@author/permlink` | Post card (title, author, excerpt, created, payout, allowlisted thumbnail, canonical link) |
| `GET /embed/v1/account/:account` | Account card (display name, handle, about excerpt, reputation, allowlisted avatar) |
| `GET /embed/v1/block/:blockNum` | Block card (number, timestamp, witness, transaction count, block ID) |
| `GET /embed/v1/market` | HBD/HIVE ticker summary (latest, 24h change, bid/ask, volume) |
| `GET /oembed?url=...` | oEmbed 1.0 JSON (`type: "rich"`) wrapping the matching `/embed/v1/...` iframe |
| `GET /health` | Liveness probe for the container and deploy script (`{"ok":true,"service":"banksia-embeds"}`) |

All embeds accept `?theme=light|dark` and `?compact=1`.
oEmbed accepts `maxwidth`, `maxheight`, `theme` and `compact=1` options and
understands public post/account/block URLs on `https://banksia.io`,
`https://www.banksia.io`, `https://hive.blog` and `https://www.hive.blog`
(`/@author/permlink`, `/<tag>/@author/permlink`, `/@account`, `/b/<block>`).

### curl examples

```sh
curl -i 'http://127.0.0.1:8793/embed/v1/post/@hiveio/permlink?theme=dark'
curl -i 'http://127.0.0.1:8793/embed/v1/account/alice?compact=1'
curl -i 'http://127.0.0.1:8793/embed/v1/block/12345678'
curl -s 'http://127.0.0.1:8793/oembed?url=https%3A%2F%2Fbanksia.io%2F%40hiveio%2Fpermlink'
curl -sI 'http://127.0.0.1:8793/embed/v1/post/@hiveio/permlink'    # HEAD: headers only
curl -i -X POST 'http://127.0.0.1:8793/embed/v1/post/@hiveio/permlink' # 405 + Allow: GET, HEAD
```

Generate an iframe snippet from an oEmbed response:

```sh
curl -s 'http://127.0.0.1:8793/oembed?url=https%3A%2F%2Fbanksia.io%2F%40hiveio%2Fpermlink' \
  | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).html))"
```

## Security model

Every HTML embed response carries exactly this CSP header:

```
Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; form-action 'none'; frame-ancestors *
```

- No scripts, connections, fonts, frames, forms or cookies are allowed inside the
  card. Inline styles are the single permitted active resource and are server
  controlled; only user text reaches the page after HTML escaping.
- `frame-ancestors *` allows the card to be framed by embed consumers. Frames
  are not sandboxed by this service beyond CSP; also set an iframe `title`.
- Text fields are escaped and excerpts go through `plainExcerpt`: HTML/Markdown
  markup is stripped, angle brackets cannot survive, then the text is escaped.
- `safeImageUrl` accepts only `https:` images on allowlisted Hive image hosts
  (`images.hive.blog`, `files.peakd.com`, `cdn.steemitimages.com`,
  `images.ecency.com`, `i.imgur.com`, IPFS gateways, and subdomains of
  `hive.blog`, `peakd.com`, `ecency.com`) with no credentials or non-default
  port. Other images are omitted rather than proxied; the server never fetches
  arbitrary image URLs.
- Account, permalink and block inputs are validated before any RPC call. The
  RPC method and endpoint are fixed; no request parameter changes them.
- Errors are minimal, honest cards: invalid input 400, unknown resource 404,
  upstream failure 502, misconfiguration 500. They use fixed messages, retain
  the CSP header and are `Cache-Control: no-store`; no fake or cached-on-error
  data is rendered.
- `HEAD` returns the same status/headers as `GET` with no body. Non-GET/HEAD
  receives 405 with `Allow: GET, HEAD`. Oversized URLs or query strings receive
  414; malformed or invalid parameters receive 400.
- oEmbed JSON sets `Access-Control-Allow-Origin: *`. Embeds do not enable CORS.
  No cookies, analytics, localStorage, signer or wallet APIs are used anywhere.

## Caching

Successful embeds return `Cache-Control: public, max-age=...` and a weak-safe
strong `ETag` (quoted SHA-256 prefix of the body). `If-None-Match` returns `304`
with an empty body when it matches; `HEAD` keeps the representation headers.

| Route | `Cache-Control` |
| --- | --- |
| post | `public, max-age=300` |
| account | `public, max-age=300` |
| block | `public, max-age=600` |
| market | `public, max-age=60` |
| oEmbed | `public, max-age=300` |

In-process upstream results are cached for 60 seconds in a bounded map (500
entries) created per handler. Caching is a performance hint only: disabled or
missing caches still serve requests, and errors are never cached.

## Deploy

Production runs the sidecar as a loopback-only Docker container
(`127.0.0.1:8793`) behind the shared `banksia.io` vhost:

```sh
bun run embeds:deploy          # bundle, upload, build, restart, health + proxy check
bash scripts/apply-nginx-vhost-remote.sh apply   # installs the embed locations
```

`scripts/deploy-embeds.sh` bundles `server.mjs` into a single file, builds
`deploy/embeds/Dockerfile`, restarts the `banksia-embeds` container, waits for
`/health`, then probes `/embed/v1/account/ausbitbank?theme=light&compact=1` and
`/oembed?url=...` through nginx. The nginx config lives in
`deploy/nginx/snippets/banksia-embeds-proxy.conf` and is included by the
`/embed/` and `/oembed` locations in `deploy/nginx/banksia.io.conf`; it
deliberately omits `X-Frame-Options` and `frame-ancestors 'none'` because the
sidecar supplies the embed CSP (`frame-ancestors *`). `scripts/verify-deploy.mjs`
re-checks the live card CSP and oEmbed JSON on every deploy.

## Reverse proxy (Caddy or nginx)

Keep the service on loopback and proxy the two public paths (adjust the upstream
port and public origin). The production vhost includes
`deploy/nginx/snippets/banksia-embeds-proxy.conf`, which re-declares the
non-framing security headers so the apex framing deny is not inherited:

```nginx
location ^~ /embed/ {
    include snippets/banksia-embeds-proxy.conf;
}
location = /oembed {
    include snippets/banksia-embeds-proxy.conf;
}
```

Minimal form without the apex header policy:

```nginx
location /embed/ {
    proxy_pass http://127.0.0.1:8793;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
location = /oembed {
    proxy_pass http://127.0.0.1:8793;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Caddy equivalent:

```caddyfile
handle /embed/* {
    reverse_proxy 127.0.0.1:8793
}
handle /oembed {
    reverse_proxy 127.0.0.1:8793
}
```

Do not strip or override `Content-Security-Policy`, `ETag` or `Cache-Control`.
If an edge cache is added, respect `Cache-Control: no-store` on error responses
and keep `HEAD`/405 behaviour intact.

## Tests and validation

```sh
npx vitest run tests/unit/banksia-embeds.spec.js
npx eslint deploy/embeds/server.mjs src/pages/embedBuilder.vue tests/unit/banksia-embeds.spec.js
```

Tests inject `fetchImpl`, `now` and `cache` so no network or real clock is used.
