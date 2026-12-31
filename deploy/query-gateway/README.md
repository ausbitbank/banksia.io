# Hive Query Gateway

A zero-dependency, read-only HTTP gateway for the same allowlisted query layer used by the **Hive Query Studio** page (`/developers/query`). It turns a small set of validated query parameters into fixed public Hive JSON-RPC / HAFBE requests, with cache-first reads, ETags, bounded rate limiting and honest JSON errors.

Nothing in this service signs, votes, transfers, reads cookies, accepts request bodies or proxies an arbitrary URL. Only `GET`, `HEAD` and `OPTIONS` are accepted.

## Runbook

Requirements: Node.js 18 or newer (global `fetch`, `URL` and `AbortController`). There are no npm dependencies and no build step.

```bash
# default: http://127.0.0.1:8788
node deploy/query-gateway/server.mjs

# custom bind address
QUERY_GATEWAY_HOST=0.0.0.0 QUERY_GATEWAY_PORT=8788 node deploy/query-gateway/server.mjs
```

Environment variables:

| Variable | Default | Meaning |
| --- | --- | --- |
| `QUERY_GATEWAY_HOST` | `127.0.0.1` | Bind host. Put a TLS reverse proxy in front for public deployments. |
| `QUERY_GATEWAY_PORT` | `8788` | Bind port. |
| `QUERY_GATEWAY_TRUST_PROXY` | unset | Comma-separated allowlist of reverse-proxy IPs trusted to supply `x-real-ip`. When unset, `x-real-ip` is ignored and the socket remote address is used. Invalid entries fail startup. The deploy script sets `127.0.0.1` to match the loopback nginx proxy. |

Programmatic usage:

```js
import { createGatewayHandler, startQueryGateway } from './deploy/query-gateway/server.mjs'

const server = await startQueryGateway({ port: 8788, host: '127.0.0.1' })
// later: server.close()

// Or mount the handler in an existing Node HTTP server / test harness:
const handler = createGatewayHandler({
  origin: 'https://api.hive.blog',
  hafbeOrigin: 'https://api.syncad.com/hafbe-api',
  timeoutMs: 8000,
  rateLimit: { windowMs: 60000, max: 60 },
  trustProxy: ['127.0.0.1'], // only trust x-real-ip from these proxy IPs
  cache: undefined // defaults to a bounded LRU query cache
})
```

Handler dependencies: `executeQuery` (injectable, defaults to the shared query layer), `cache` (object with `get`/`set`, or `null` to disable), `now`, `logger` (defaults to silent for `createGatewayHandler`; `console` for `startQueryGateway`), `origin`, `hafbeOrigin`, `timeoutMs`, `trustProxy` and `rateLimit` (`false`/`null` disables limiting). `trustProxy` defaults to ignoring `x-real-ip`; pass an allowlist of proxy IPs (or set `QUERY_GATEWAY_TRUST_PROXY`) or `true` only when direct traffic cannot reach the listener. Upstream origins are server configuration only and are never accepted from query parameters.

Smoke test:

```bash
curl -s http://127.0.0.1:8788/api/v1/health
curl -s 'http://127.0.0.1:8788/api/v1/posts?tag=hive&limit=5'
curl -s 'http://127.0.0.1:8788/api/v1/accounts/ausbitbank'
curl -s 'http://127.0.0.1:8788/api/v1/accounts?query=aus&limit=5'
curl -s 'http://127.0.0.1:8788/api/v1/communities?query=hive&sort=subs&limit=5'
curl -s 'http://127.0.0.1:8788/api/v1/communities/hive-123456'
curl -s 'http://127.0.0.1:8788/api/v1/proposals?status=active&sort=total_votes&limit=5'
curl -s 'http://127.0.0.1:8788/api/v1/witnesses?limit=5'
curl -s 'http://127.0.0.1:8788/api/v1/network'
curl -s 'http://127.0.0.1:8788/api/v1/block/100000000'
curl -s 'http://127.0.0.1:8788/api/v1/query?entity=posts&author=ausbitbank&limit=5'
```

Conditional request example:

```bash
curl -si 'http://127.0.0.1:8788/api/v1/posts?tag=hive&limit=5'
# copy the etag response header, then:
curl -si -H 'If-None-Match: "<etag>"' 'http://127.0.0.1:8788/api/v1/posts?tag=hive&limit=5'
# HTTP/1.1 304 Not Modified, empty body, ETag + Cache-Control present
```

Only `GET`/`HEAD`/`OPTIONS` are supported. A write attempt is rejected without reading a body:

```bash
curl -si -X POST 'http://127.0.0.1:8788/api/v1/posts' -d '{"author":"alice"}'
# HTTP/1.1 405 Method Not Allowed
# Allow: GET, HEAD, OPTIONS
# {"error":{"code":"method_not_allowed","message":"Only GET, HEAD and OPTIONS are supported."}}
```

## Deploy

The gateway is an optional loopback sidecar, like the embeds and analytics
services. `deploy/nginx/banksia.io.conf` proxies `/api/v1` to
`127.0.0.1:8806` through `snippets/banksia-query-gateway-api.conf`; the SPA
does not depend on it (see the Query Studio fallback behaviour below).

```bash
# Install the /api/v1 locations and proxy snippet on the origin host first.
bash scripts/apply-nginx-vhost-remote.sh --apply

# Build the single-file bundle, upload it, restart the container and probe
# both the loopback health endpoint and the public /api/v1/health path.
bun run query-gateway:deploy
```

`scripts/deploy-query-gateway.sh` bundles `deploy/query-gateway/server.mjs`
with Bun, copies the bundled image inputs to `~/banksia-query-gateway` on the
remote host, builds `deploy/query-gateway/Dockerfile` and runs the container
with a read-only root filesystem, a 256 MB memory cap, one CPU and a
`127.0.0.1:8806 -> 8788` port mapping. `QUERY_GATEWAY_PORT` overrides the
published host loopback port; the container always listens on `8788`. Do not run `docker build` directly on
the source directory: the image copies only `server.mjs`, so the bundle step
is required and the Dockerfile rejects unbundled source that imports `src/`.

The script sets `QUERY_GATEWAY_TRUST_PROXY=127.0.0.1` so the rate limiter uses
the `X-Real-IP` value set by nginx while ignoring that header from any other
peer. Override it with a comma-separated IP allowlist if the loopback proxy
uses a different address.

## Endpoints and parameters

All endpoints return JSON. Paths are exact; trailing slashes are tolerated. Unknown paths return `404`, unknown/duplicate parameters return `400`, and every entity route rejects the `entity` parameter.

| Method(s) | Path | Query parameters |
| --- | --- | --- |
| `GET`, `HEAD` | `/api/v1/health` | None. Liveness only: does not check upstream availability or readiness. Returns `{"ok":true,"service":"banksia-query-gateway","readOnly":true,"check":"liveness","upstream":"not_checked"}`. |
| `GET`, `HEAD` | `/api/v1/query` | Unified query: required `entity` (one of `posts`, `account`, `accounts`, `communities`, `community`, `proposals`, `witnesses`, `network`, `block`) plus that entity's filters, `limit`, `cursor`. |
| `GET`, `HEAD` | `/api/v1/posts` | `author`, `permlink`, `tag`, `community`, `sort`, `limit`, `cursor`. `permlink` requires `author`; `author` cannot be combined with `tag`/`community`; `tag` and `community` are alternatives. |
| `GET`, `HEAD` | `/api/v1/accounts` | `query` (required account-name prefix), `limit`. |
| `GET`, `HEAD` | `/api/v1/accounts/{name}` | Single account. Optional `limit` (normalised to one row). No conflicting `name` parameter. |
| `GET`, `HEAD` | `/api/v1/communities` | `query` (optional title/description search), `sort` (`rank`, `new`, `subs`), `limit`, `cursor`. |
| `GET`, `HEAD` | `/api/v1/communities/{name}` | Single community. |
| `GET`, `HEAD` | `/api/v1/proposals` | `status` (`all`, `active`, `inactive`, `expired`), `sort` (`total_votes`, `start_date`, `end_date`, `creator`), `limit`. |
| `GET`, `HEAD` | `/api/v1/witnesses` | `sort=votes`, `limit`. |
| `GET`, `HEAD` | `/api/v1/network` | None. Returns one dynamic global properties snapshot. |
| `GET`, `HEAD` | `/api/v1/block/{number}` | Block number as a positive whole number. `/api/v1/block?number=...` and `/api/v1/blocks/{number}` are also accepted. |
| `OPTIONS` | any | CORS preflight, `204 No Content`. |

`/api/v1/health` is a liveness check for the gateway process only: it returns `200` even when upstreams are unavailable. Entity routes surface upstream failures as `502 upstream_error`; use those for readiness.

Allowed query parameter names are fixed to: `entity`, `limit`, `cursor`, `author`, `permlink`, `tag`, `community`, `query`, `sort`, `status`, `name`, `number`. The per-entity validator in `src/services/query/queryStudio.js` then rejects any field not valid for that entity. There is no raw method, raw RPC, URL, callback or path passthrough.

Example filters:

- Posts: `author=ausbitbank` (default sort `blog`), `author=ausbitbank&permlink=hello-world` (single post), `tag=hive` or `community=hive-123456` or neither (default sort `created`). Non-author sorts: `trending`, `created`, `hot`, `promoted`. Author sorts: `blog`, `feed`, `comments`, `reblogs`, `posts`, `replies`.
- Accounts: `query=aus` is a lowercase prefix lookup.
- Limit: integer `1`–`50`. Default is `20`; single-account/community/post/network/block queries default to `1`.

### Response shape

```json
{
  "entity": "posts",
  "rows": [
    {
      "author": "ausbitbank",
      "permlink": "example-post",
      "title": "Example",
      "community": "hive-123456",
      "tags": ["hive", "hive-123456"],
      "created": "2026-01-01T00:00:00",
      "payout": 12.34,
      "votes": 42,
      "children": 7
    }
  ],
  "count": 1,
  "cursor": null,
  "source": "network",
  "fetchedAt": "2026-12-22T00:00:00.000Z",
  "degraded": false,
  "etag": "\"abc123...\""
}
```

`source` is `cache`, `network` or `fallback`. `degraded: true` and `warning` appear when fallback data was used. Row fields are normalised to a stable allowlist per entity:

- `posts`: `author`, `permlink`, `title`, `community`, `tags`, `created`, `payout`, `votes`, `children`
- `account`: `name`, `created`, `reputation`, `postCount`, `balance`, `hbdBalance`, `vestingShares`, `witnessVotes`
- `accounts`: `name`
- `communities`: `name`, `title`, `about`, `subscribers`, `created`
- `community`: same fields as `communities`
- `proposals`: `id`, `creator`, `receiver`, `subject`, `permlink`, `dailyPay`, `totalVotes`, `status`, `startDate`, `endDate`
- `witnesses`: `owner`, `created`, `rank` (1-based position in the upstream response order), `votes`, `totalMissed`, `lastHbdUpdate`, `url`; `running` is included only when the upstream returns a real boolean value (the fixed `condenser_api.get_witnesses_by_vote` method does not)
- `network`: `headBlock`, `headBlockId`, `time`, `currentWitness`, `lastIrreversibleBlock`, `totalVestingFundHive`, `totalVestingShares`, `virtualSupply`, `currentSupply`, `currentHbdSupply`
- `block`: `number`, `previous`, `timestamp`, `witness`, `transactionMerkleRoot`

### Cursor pagination

`cursor` in the response is an opaque base64url token for `posts` and `communities` when a full page was returned; it is `null` otherwise. Pass it back as `cursor=...` on the next request. The token is validated as base64url JSON with a version, entity match, and safe account/permlink/last values; malformed, mismatched or injection-shaped cursors are rejected with `400 invalid_query`. Cursors are not supported for single posts or other entities. The studio's **Next page** button applies the returned cursor without changing the builder logic.

## Limits, CORS, caching and errors

- **Limits:** `limit` 1–50; query parameters bounded and validated before any network call. Request bodies are never read. Only fixed upstream methods per entity are used.
- **Timeouts:** `timeoutMs` defaults to `8000` ms per upstream request (clamped to 30 s). The gateway also enforces a hard execution deadline of `min(2 × timeoutMs, 30 s)` around an injected executor. Timeout aborts the fetch and counts as a primary error, so a fallback may be attempted once.
- **Rate limit:** default `60` requests per `60000` ms window per client IP, derived from the socket remote address. `x-real-ip` is used only when the socket peer is in the configured `trustProxy` allowlist (or when `trustProxy: true` is explicitly set); a malformed or multi-value header falls back to the socket address. Buckets are held in a bounded map (10,000 keys) so memory cannot grow without bound. Limited requests get `429` with `Retry-After` seconds and JSON error `rate_limited`. Configure or disable with `rateLimit: { windowMs, max }` / `rateLimit: false`.
- **CORS:** every response sends `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, HEAD, OPTIONS`, `Access-Control-Allow-Headers: If-None-Match, Accept`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`. Preflight `OPTIONS` returns `204` with `Access-Control-Max-Age: 600`. No cookies and no credentials are used.
- **Cache:** `executeQuery` is cache-first with a TTL LRU (`createQueryCache`, defaults `ttlMs=60000`, `maxEntries=200`). The gateway defaults to a 30 s TTL, 500-entry LRU (injectable, or `null` to disable). Fresh entries are served as `source: "cache"` without touching the network. Stale cache entries remain available for conditional upstream requests: the service sends `If-None-Match` with the cached ETag, and a `304` refreshes the cached entry's freshness and returns `source: "cache"`.
- **HTTP caching/ETag:** successful responses include an ETag, `Cache-Control: public, max-age=30, stale-while-revalidate=30`, `X-Query-Source` (`network`/`cache`/`fallback`) and `X-Query-Degraded: 1` when degraded. The gateway reuses a valid upstream ETag when one exists; otherwise it hashes the stable result representation (`entity`, `rows`, `cursor`, `degraded`, `warning`). If `If-None-Match` matches (weak comparison or `*`), the gateway returns `304 Not Modified` with ETag and `Cache-Control`, no body. `If-None-Match` is not a substitute for query validation; invalid queries still return `400`.
- **Error responses:** JSON shape `{"error":{"code":"...","message":"..."}}` with `Cache-Control: no-store` and CORS headers.

| Status | Code | Meaning |
| --- | --- | --- |
| `400` | `invalid_query` | Invalid syntax/parameter/limit/cursor/path value, unknown or duplicate parameter, invalid URL encoding. |
| `404` | `not_found` | Unknown API route. |
| `405` | `method_not_allowed` | Anything other than `GET`, `HEAD` or `OPTIONS`. `Allow: GET, HEAD, OPTIONS`. |
| `429` | `rate_limited` | Per-IP limit exceeded; `Retry-After` is seconds. |
| `500` | `internal_error` | Unexpected gateway failure (details are not leaked). |
| `502` | `upstream_error` | Both primary and fallback upstream attempts failed, timed out or returned an invalid result. |

## Upstream allowlist and degraded fallback

The primary upstream is fixed to `origin` (default `https://api.hive.blog`) and the service posts a single allowlisted JSON-RPC request per entity:

| Entity | RPC method | Notes |
| --- | --- | --- |
| `posts` (author + permlink) | `condenser_api.get_content` | Params `[author, permlink]`. |
| `posts` (author) | `bridge.get_account_posts` | `sort`, `account`, `limit`, optional `start_author`/`start_permlink`. |
| `posts` (tag/community/global) | `bridge.get_ranked_posts` | `sort`, `limit`, optional `tag`, optional `start_author`/`start_permlink`. |
| `account` | `condenser_api.get_accounts` | Params `[[name]]`. |
| `accounts` | `condenser_api.lookup_accounts` | Params `[prefix, limit]`. |
| `communities` | `bridge.list_communities` | `last`, `limit`, `query`, `sort`. |
| `community` | `bridge.get_community` | `name`, `observer: null`. |
| `proposals` | `database_api.list_proposals` | Order-specific `start`: `by_total_votes` uses `["-1"]`, `by_start_date` and `by_end_date` use `[""]`, and `by_creator` uses `["zzzzzzzzzzzzzzzz"]`; `limit`, mapped order, `order_direction: "descending"`, `status`. |
| `witnesses` | `condenser_api.get_witnesses_by_vote` | Params `["", limit]`. |
| `network` | `condenser_api.get_dynamic_global_properties` | Params `[]`. |
| `block` | `condenser_api.get_block_header` | Params `[number]`. |

The **only** fallback path is when the primary request errors (network error, HTTP error, RPC error, invalid response/JSON, timeout). Validation errors never fall back.

- **Single post (`posts` with `author` + `permlink`)**: HAFBE REST GET to
  `${hafbeOrigin}/accounts/{url-encoded author}/operations/comments/{url-encoded permlink}?operation-types=1&direction=desc&page=1&page-size={limit}`
  where `hafbeOrigin` defaults to `https://api.syncad.com/hafbe-api`. The response's `operations_result` is requested newest-first and the first matching `comment_operation` is used; its `value` (plus operation timestamp) is normalised into the normal post row.
- **All other entities**: the same allowlisted JSON-RPC method is retried once against `new URL(hafbeOrigin).origin` (default `https://api.syncad.com`).

If the fallback succeeds, the result has `source: "fallback"`, `degraded: true` and a `warning` explaining that the primary source failed. If both primary and fallback fail, the gateway returns `502 upstream_error` and logs only a concise warning through its logger (never rows, cookies or request bodies). Fallback responses also use ETag/304 handling with cached entries where available.

No raw RPC method, no arbitrary URL, no arbitrary headers, no private fields and no write operations are reachable from any query parameter. Upstream origins (`origin`, `hafbeOrigin`) are server/deployment configuration only.

## Hive Query Studio fallback behaviour

The **Hive Query Studio** page (`/developers/query`) uses `executeQuery` from `src/services/query/queryStudio.js` directly in the browser. It does not require this gateway to be running:

1. The studio validates and normalises the query client-side before any network request. Invalid syntax, fields, limits or cursors stay local (`400`-equivalent) and never reach an upstream.
2. On run, it calls the fixed public API origin (`https://api.hive.blog` by default) with the same allowlisted methods listed above, using a local cache-first TTL LRU (`60 s`, `200` entries) and the fixed HAFBE fallback only after a primary error.
3. Therefore, when the gateway is unavailable, undeployed or blocked by a network policy, the studio continues to work against the public Hive API directly and surfaces the same honest error/degraded warnings. The gateway is an optional shared, CORS-enabled cache/rate-limit layer for non-browser clients or deployments that want one egress point.
4. Cached or fallback results are clearly labelled in the studio (`Cache hit`, `Fallback` with warning banner). No query path writes to the chain, signs with a key, uses local storage for secrets or reads cookies.

Query syntax and share URL examples for the studio:

```text
from posts sort=created desc limit 5
from posts where author=ausbitbank limit 5
from posts where tag=hive sort=trending desc limit 5
from account where name=ausbitbank
from accounts where query=aus limit 5
from communities where query=hive sort=subs desc limit 5
from proposals where status=active sort=total_votes desc limit 5
from witnesses sort=votes desc limit 5
from network
from block where number=100000000
```

Compact share parameters: `/developers/query?entity=posts&limit=5&tag=hive&sort=trending`. Encoded share parameters: `/developers/query?q=<base64url JSON query>`; `q` cannot be combined with other parameters. Both forms round-trip through `buildQueryShareParams` / `parseQueryShareParams` and are validated with the same rules as API requests. A shared URL with `cursor` resumes from that cursor; the page's **Next page** button uses the cursor returned by the last result.

## Tests

Targeted unit tests cover syntax parsing/validation, share params, all entity execution paths, limit/cursor handling, fallback, cache-first behaviour, 304, timeout, CSV quoting and the gateway HTTP surface (health, query routes, 304, 400/404/405/429/502, CORS, HEAD, rate limiting, no arbitrary proxy):

```bash
npx vitest run tests/unit/query-studio.spec.js
```
