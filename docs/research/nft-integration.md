# NFT integration — availability, protocol and opportunity brief

Date: 2026-12-31
Status: research brief from 2026-12-31; the read-only slices 1–4 and the
`/nodes` tracker probe (slice 6) shipped later the same day in
[`W230`](../workstreams/W230-nft-explorer.md). No NFT write path, signing change
or new backend was added. Live probes ran 2026-12-31 ~00:50–01:05 UTC against
Hive head ~112,991,000.
Base: current working tree (`banksia.io`, Hive explorer/wallet/creator toolkit).

This brief answers two questions: **what can Banksia actually read from the HAF
NFT tracker today**, and **what is worth building in Banksia from it?** Every
availability and protocol claim below was checked against the live public
endpoints, the tracker source, or the local source. The shipped scope is
read-only; NFT writes and the later/optional items below remain unbuilt.

---

## Verdict at a glance

| # | Slice | The real gap | Effort | Risk | Verdict |
|---|---|---|---|---|---|
| 1 | Tracker read client | No NFT read layer exists; `nft_tracker_api` is advertised by 8 nodes and already listed as a beacon feature, but never called | S–M | Low | **Build first.** Foundation for everything else. |
| 2 | Tx decode + tracker results | NFT `custom_json` renders as raw JSON; `tx.vue` never shows tracker success/error or created tokens | S–M | Low–Med | **Build.** Pure explorer value, no new route. |
| 3 | Collection directory + collection page | No way to see the 4 live collections, their metadata, or their instances | M | Low–Med | **Build.** The creator/community surface. |
| 4 | Account inventory | No "what NFTs does this account hold" anywhere; wallet and profile ignore NFTs | M | Med | **Build after 1.** Page plus lightweight wallet/account cards. |
| 5 | Collectibles chips / soulbound showcase | Profile badges only understand allowlisted PeakD/HiveBuzz credentials | S | Med | **Next**, needs a neutral-presentation decision; never "Verified". |
| 6 | `/nodes` tracker health probe | Feature coverage lists `nft_tracker_api` but does not probe it | S–M | Low | **Next.** Small, honest explorer addition. |
| 7 | Query Studio `nft_activity` / gateway aggregation | No account-wide tracker endpoint; inventory fans out per collection | M | Med | **Later.** Only when collection count or demand justifies it. |
| 8 | Hive-Engine NFT reads | Real NFT volume (160 collections, 37.6M supply) lives on a sidechain with per-symbol tables | M–L | Med | **Later / optional.** One featured collection at most; no global sweep. |
| 9 | Magi NFT indexer | 6 tiny collections, latest transfer 2026-11-18, third-party single point of failure | S–M | Med | **Optional, low priority.** |
| 10 | NFT writes (register/issue/transfer/burn/soulbind/set_data/update_tags) | Active-authority custom JSON; Guard does not classify it, Action Links rejects it | L | High | **No** in this phase. Separate security workstream. |

**Shipped 2026-12-31 (W230):** slices 1–4 plus the `/nodes` tracker host probe
(slice 6) are implemented read-only: `src/services/hive/nftTracker.js`,
`src/services/hive/nftHoldings.js` and `src/services/hive/nftProtocol.js`,
pages `/nfts`, `/nfts/:creator/:symbol` and `/@:username/nfts`, the
wallet/account cards, block/tx decoding and `/nodes` probes. Slices 5, 7–15
remain unbuilt; NFT writes (slice 10) remain out of scope.

**Explicitly not worth building now:** marketplace/listings, token-gated
members-only access or gating promises, "Verified" credentials from NFTs,
global activity/notification feed, holder leaderboards, collection totals,
full-supply crawls in the browser, separate legacy integrations
(NFTShowroom/dCity/Splinterlands), or a new Banksia backend/indexer.

---

## 1. What the live tracker provides

The HAF NFT tracker is an **active-authority native protocol** indexed by HAF
and exposed as a single read-only PostgREST surface at
`https://<host>/nft-tracker-api/`. All eight advertising beacon hosts serve the
same normalized API:

`api.hive.blog`, `api.openhive.network`, `techcoderx.com`, `api.c0ff33a.uk`,
`rpc.mahdiyari.info`, `api.syncad.com`, `hiveapi.actifit.io`,
`hive.atexoras.com:2096`.

Beacon-reported coverage: 8 of 12 nodes advertise `nft_tracker_api`
(`api.deathwing.me` and `hapi.ecency.com` do not); all advertise account
history and broadcast. CORS is open (`Access-Control-Allow-Origin: *`,
OPTIONS 204), so direct browser reads work like HiveSense.

### Host snapshot (probed 2026-12-31 ~00:54 UTC)

| Host | `/version` commit | Small `/nfts` query | 1000-row instance page | Compression |
|---|---|---|---|---|
| `techcoderx.com` | `425e5fd` | 0.23–0.52 s | 0.33–0.55 s | gzip/zstd (~30 KB) |
| `hive.atexoras.com:2096` | `425e5fd` | 0.12–0.13 s | 0.22–0.37 s | zstd (~29.5 KB) |
| `api.syncad.com` | `591a9ca` | 0.30–1.00 s | 0.55–0.66 s | gzip/zstd (~30 KB) |
| `rpc.mahdiyari.info` | `591a9ca` | 0.46–0.77 s | 0.54–0.87 s | gzip/zstd (~30 KB) |
| `api.hive.blog` | `936764a` | 0.67–0.77 s | ~1.6 s | gzip (~29 KB) |
| `hiveapi.actifit.io` | `591a9ca` | 0.85 s | ~2.0 s | gzip (~29 KB) |
| `api.openhive.network` | `591a9ca` | 0.85 s | ~1.97 s | none (288 KB) |
| `api.c0ff33a.uk` | `425e5fd` | 0.87 s | 2.1–2.3 s | none (288 KB) |

- Three distinct tracker commits across the fleet; OpenAPI specs normalize to
  the same document (differences are only PostgREST version strings and example
  descriptions). No behavior differences found across hosts.
- Every host returned `200` for 8 rapid sequential requests; no `429`/`503` or
  `Retry-After` observed. All queries finished within a 20 s curl timeout.
- Snapshot freshness: every host's `/sync-status` `last_block_num` was within
  0–2 blocks of the RPC-reported head at the same second. Treat `/sync-status`
  as the freshness source anyway; the index is derived state and can lag.
- **Quirk:** `techcoderx.com` and `hive.atexoras.com:2096` sit behind
  Cloudflare and return `403` to Python-urllib's default User-Agent; curl,
  browser and Bun fetch work. Irrelevant to the SPA, relevant to scripts.
- Responses carry `Cache-Control: public, max-age=2` (Varnish/Cloudflare
  `DYNAMIC`), so data can be ~2 s stale even on one host. Do not cache longer
  than a few seconds for holdings, minutes for finalized tx results.

### Endpoints

Base: `/nft-tracker-api`. OpenAPI JSON at the base path.

| Endpoint | Params | Returns | Notes |
|---|---|---|---|
| `GET /version` | — | quoted commit hash | Cacheable (`max-age=100000`) |
| `GET /sync-status` | — | `{last_block_num, last_block_time}` | Freshness banner |
| `GET /nfts` | `count`, `last_id` | Type list | Ordered by internal integer `id`; default and cap 1000 |
| `GET /nfts/{creator}/{symbol}` | `holder`, `count`, `last_id` | Instance list | `holder` exact match, case-sensitive; ordered by 128-bit instance id |
| `GET /nfts/{creator}/{symbol}/{tags}` | same | Instance list | Pipe `\|` = OR groups, comma `,` = AND; max 4 tags, each ≤8 chars; exact case |
| `GET /nfts/by-trx/{trx_id}` | `count`, `last_id` | Instances **created** in that trx | Not instances transferred or modified by it |
| `GET /trx/{trx_id}/results` | `count`, `last_id` | Per-action results | Success/error text only; no payload |

Important contract details (all verified live on all hosts):

- **Unknown creator/symbol returns `200 []`**, not 404. Malformed/non-40-hex
  transaction id returns `400 P0001` (`Invalid transaction hash: expected 40
  hex characters, got: …`). Uppercase 40-hex hashes resolve normally.
- `count` beyond 1000 is silently capped; `count=0` returns `[]`;
  `count=-1`, `count=abc` and overflow return `400`. Unknown query params
  (`page`, `page-size`) return `400 PGRST202`.
- The tag path is the only server-side filter besides `holder`: unknown or
  malformed tags return `[]`, not errors. Empty tags segment = no filter.
- Instance ids are **128-bit decimal strings** (37 digits today). Keep them as
  strings; use `BigInt` only to decode, never `Number`.
- Error bodies are JSON with CORS `*`, so browser fetch can read them.

### Live data (2026-12-31)

| Type | Creator / symbol | Name | Limits | Instances |
|---|---|---|---|---|
| 1 | `betterdev/TEST` | TEST1 | unlimited | 8,229 |
| 6 | `zingtoken/ZING` | — | unlimited | 49,609 |
| 7 | `omgomg/HERO` | — | unlimited | 4, all soulbound |
| 8 | `enrique89/BULLS` | HiveBull Warriors | max_count 11,360 | 0 |

Total: 57,842 instances across 4 collections. Instance `data` is arbitrary
JSONB (the TEST sample carries RPG stats and art metadata; HERO carries a
small game record; the schema is not shared). Tags are app-defined, ≤4 per
instance, each silently truncated to 8 characters. There is no global supply
or total count endpoint; a full crawl today is 61 pages (~55 s, ZING alone is
50 pages). Walked pages were stable on refetch and free of duplicates.

### Protocol semantics worth knowing

- Envelope: Hive `custom_json` with id `"NFT"` and **active authority**. JSON
  may be an object or an array; array elements are processed in order
  (`subsequent_no` = index) and failures do not abort later elements. Missing
  `action` or `symbol` writes only a warning, no result row.
- Actions: `register`, `modify`, `issue`, `soulbind`, `set_data`,
  `update_tags`, `transfer`. Namespace must equal the signing account on
  `register`; owner/creator is **not** auto-authorized to issue unless listed
  in `issuers`. `modify` is owner-only; `issue`/`soulbind`/`set_data`/
  `update_tags` are issuer-only; `transfer` is holder-only. No approval or
  consent model: an authorized issuer can rewrite another holder's `data`,
  `tags` or soulbound flag.
- `max_count` is positive or null (unlimited), must be ≥ issued; it can never
  be increased afterwards, and burning does not free capacity.
- `soulbound` is irreversible once true. Transfer of a soulbound token to any
  non-null account updates zero rows but is recorded as `success: true`.
  Transfer to the literal account `"null"` burns the token (even soulbound);
  the row stays, `holder` becomes `"null"`, and it still counts against
  `max_count`. With no instance-by-id endpoint, burned tokens remain only
  reachable via collection listing or creation trx.
- `updated_at` moves on any successful UPDATE (including no-ops), so it is not
  an activity signal. `operation_results` records success/error text with no
  payload, and there is **no history table**: previous holder/data/tags/
  soulbound values are overwritten. Current state equals the chain state as of
  `sync-status.last_block_num`, nothing earlier.
- Instance id encodes `(operation_id << 64) | ((type_id + 10_000_000) << 32) |
  subsequent_no`, where `operation_id = (block_num << 32) | global op position
  in block`. Standard RPC does not expose the global op position, so clients
  cannot reconstruct ids from a tx alone; decode an id to a block link or use
  `/nfts/by-trx/{trx_id}` to list created ids.

### Gaps and workarounds

| Gap | Workaround | Cost / limit |
|---|---|---|
| No account-wide NFT endpoint | `GET /nfts` once, then parallel `GET /nfts/{creator}/{symbol}?holder=<acct>` per type, paging only when a page is full | 4 requests today; O(types) as collections grow; holder results capped 1000/page |
| No history / activity endpoint | Hive `account_history_api.get_account_history` with `operation_filter_low=262144` (bit 18), filter `id == "NFT"`; or own indexer | Signer-only: incoming transfers to a non-signing holder are invisible; 50k ops ≈ 50 pages |
| No totals / supply count | Page per type, or show only `max_count` from type metadata | Full crawl ~55 s today, worse as supply grows; never in the browser |
| No filter by `data` field | Fetch pages, filter client-side | Wasteful; requires a server indexer for real search |
| No instance-by-id endpoint | Open detail from an already-loaded row, or via creation trx | No stable standalone `/nft/:id` deep link without extra state |

---

## 2. Other NFT ecosystems (context, not a build plan)

| Ecosystem | Scale today | Read path | Verdict |
|---|---|---|---|
| HAF `nft_tracker` | 4 collections, 57.8k instances | Tracker API above | **Primary** |
| Hive-Engine `nft` | 160 collections, 112 issuers, 37.6M supply / 36.6M circulating; active `STAR`/`NFTSR` markets | Existing HE RPC transport: `find('nft','nfts')`, per-symbol `<SYMBOL>instances` (indexes `account`, `ownedBy`), `<SYMBOL>sellBook`, `<SYMBOL>openInterest`, `<SYMBOL>tradesHistory` | **Secondary** only for an allowlisted/featured collection; global sweep infeasible (per-symbol tables, no counts, huge collections) |
| Magi (ex-VSC) | 6 collections, 44 types, 118 balances, latest transfer 2026-11-18 | Node GraphQL has **no** NFT queries; third-party Hasura indexer `magi_nft_*` with reflected CORS | Optional, feature-flagged; single point of failure |
| NFTShowroom / dCity | HE collections `NFTSR` / `CITY` (CITY market dormant since 2025-10-16) | Same HE path | No separate integration |
| Splinterlands | HE `SPLCARD` supply 0; real data in closed `api.splinterlands.com` (1,178 card definitions) | Off-chain API | Skip unless a specific product need appears |

There is **no common index** spanning these ecosystems. Hive-Engine and Magi
use per-collection dynamic tables or third-party indexers; HAF is the only
native Hive protocol with current state, active-key ownership and a homogeneous
schema. Any cross-ecosystem presentation must be an explicit set of adapters
and should be scoped to an account's holdings, not a global registry.

---

## 3. What Banksia has today

The read-only NFT layer shipped in W230: `src/services/hive/nftTracker.js`
(beacon-selected tracker hosts, static fallback, timeouts, abort, TTLs,
BigInt-safe ids), `nftHoldings.js` (bounded per-collection holder queries,
burn filtering) and `nftProtocol.js` (`custom_json` id `"NFT"` decoding and
authority classification). The explorer routes are `/nfts`,
`/nfts/:creator/:symbol` and `/@:username/nfts`; wallet, account, block, tx and
nodes pages wire the cards/panels. No NFT writes, Hive-Engine or Magi NFT reads,
badge semantics or new backend exist.

Before W230 the only mentions were the beacon feature label
(`src/services/network.js:274`, `:337`, shown by
`src/components/nodes/NodeFeatureCoverage.vue`), outbound NFTShowroom links
(`src/components/UserServices.vue`, `src/utils/profileServices.js`,
`src/data/badges/credentials.js`), and documentation notes (Magi NFT tables
unused; members-only NFTs as badge/bond, not confidentiality). Hive-Engine
reads tokens/market only; Magi reads tokens/ledger; neither touches NFTs.

### Integration points and patterns to reuse

| Surface | Current shape | NFT insertion |
|---|---|---|
| Network client | `src/services/hive/hiveSense.js` — beacon feature filter, static fallback hosts, `requestAcrossHosts`, `{ok, data, host}`, timeout, injectable fetch/hosts | New `src/services/hive/nftTracker.js` cloned from this shape; `CACHE_TTL` entries |
| Beacon known features | `src/services/network.js` already lists `nft_tracker_api` | No change needed |
| Transaction page | `src/pages/tx.vue` (`loadTx` uses `transaction_status_api.find_transaction`, `getBlockAsync`, fallback); `src/components/BlockOperation.vue` custom_json branch renders generic badge | Decode `id === "NFT"`; add tracker results/created-instances panel only when an NFT op is present |
| Account page | `src/pages/account.vue` single scroll; sidebar has `MagiAccountSummary`; quick links | On-demand async "Collectibles" card; link to inventory page |
| Wallet | `src/pages/wallet.vue` anchored sections; `#tokens` renders `HiveEngineTokens.vue`; `#magi-balances` | Lightweight async `#nfts` section after `#tokens`, or only a link to the account inventory page to protect the wallet budget |
| Badges/profile | `ProfileShelf.vue`, `src/data/badges/credentials.js` allowlist, `profileServices.js` | Separate collectibles grouping; do **not** route through the credential slot |
| Nodes | `src/pages/nodes.vue` probes Hive/HE/Magi; feature matrix is static beacon data | Optional probe of tracker `/sync-status` + `/version` on demand |
| Query Studio / gateway | `src/services/query/queryStudio.js` fixed entities; `deploy/query-gateway/server.mjs` fixed allowlist, 60/min, 30 s cache | Optional `nft_activity` entity; gateway aggregation only if justified |
| Actions / queue / Guard | `signingInputs.hiveEngineOperation` uses active `custom_json`; `signingGuard.js` does not inspect `custom_json` id/required_auths; `actionLinks.js` allowlists only follow/community | **Not ready for NFT writes**; Guard gap must be fixed before any active custom JSON action is exposed |

### Constraints the design must respect

- **Security/sinks:** no `v-html`/`innerHTML`/unsafe URLs from NFT metadata;
  plain text interpolation only. Images must be HTTPS raster via
  `imageProxy.js` (reader IP privacy), never raw hotlinks, inline SVG/HTML, or
  new iframe hosts. CSP `img-src https:` is wide but the repo policy is proxy.
- **Trust:** tracker state is derived index state. Label "indexed at block X"
  with a `/sync-status` timestamp and trx/block links; never "verified" or
  "owned forever". A failed/slow fetch is "could not check", never "not
  owned". Only the curated credential allowlist may say "Verified".
- **Privacy/server:** no Banksia backend or account. Direct CORS calls to
  beacon-selected tracker hosts fit the existing model (public nodes see the
  reader's IP). The only sanctioned server is the fixed read-only query
  gateway; a new aggregation route must keep its allowlist, rate limit and
  cache shape.
- **Performance:** strict per-route JS budgets (`docs/performance/budgets.json`);
  lazy routes with `*Gate` pattern where heavy; async components keep the
  tracker service out of shell/wallet chunks; cap pages and concurrency, abort
  on navigation, never poll, never auto-crawl a full collection.
- **Routing/i18n/tests:** new routes need `routes.js`, `docs/ROUTES.md`,
  budget entries, `router/prefetch.js` mapping; all 16 locale catalogs must
  carry identical keys; tests follow the observable-behavior rules in
  `AGENTS.md` and mock tracker HTTP at the boundary.

---

## 4. Brainstorm: prioritized opportunities

| # | Idea | Surface | User value | Data path | Effort | Risk | Verdict |
|---|---|---|---|---|---|---|---|
| 1 | `nftTracker` read client | new `src/services/hive/nftTracker.js` | One failover/caching layer: beacon `nft_tracker_api` host selection, static 8-host fallback, timeout, abort, TTLs, BigInt-safe ids | `fetchBeaconNodes` filter + `/nfts`, `/nfts/{c}/{s}`, `/sync-status`, tx endpoints | S–M | Low | **Build first** |
| 2 | NFT `custom_json` decoding | `BlockOperation.vue` custom_json branch → `tx.vue`, `block.vue`, account ops | Humans read action, `namespace/SYMBOL`, instance ids, `to`, data keys instead of raw JSON; active-auth indicator | No network: parse `opData.json` (object or array), catch malformed JSON, render as text | S | Low | **Build** |
| 3 | Tracker panel on tx page | `tx.vue` operations tab, only when an `"NFT"` op is present | Shows per-action `success`/`error_message` and instances created, explains failures like missing instances | `/trx/{trx_id}/results` + `/nfts/by-trx/{trx_id}`, 40-hex guard, sync timestamp, never treat `success:true` as proof of state change | M | Low–Med | **Build** |
| 4 | Collection directory `/nfts` | New lazy route + nav/profile link | Discover the 4 live collections, creator, metadata, instance counts observable only by paging | `GET /nfts?count=24&last_id`; client-side filter; link to collection page | M | Low–Med | **Build** |
| 5 | Collection page `/nfts/:creator/:symbol` | New lazy route with tag filter + instance list | Browse instances, holders, soulbound, timestamps; filter by tags; load more | Resolve metadata via type list (unknown type is `200 []`); `/nfts/{c}/{s}` and `/nfts/{c}/{s}/{tags}`; `count=24–50`, explicit "load more" with `last_id`, cap pages | M | Low–Med | **Build** |
| 6 | Account inventory `/@:username/nfts` | Lazy route + profile quick link | "Tracker reports N indexed tokens in M collections" with per-collection sections, burned toggle, soulbound badges | Type list cached + parallel per-type `?holder=<acct>&count=20–100`, concurrency 3–4, paging only on full page, abort on nav | M | Med | **Build after 1** |
| 7 | Wallet + account cards | `wallet.vue` async section after `#tokens`; `account.vue` aside async card | Surface collectibles where users look without bloating the pages | Same holder query with `count=10–20`; fetch on expand/intersection/idle, fail-open empty | S–M | Med (budget) | **Build after 1** |
| 8 | Instance detail drawer | Shared drawer opened from a loaded row | Full `data` JSON (existing JSON viewer), tags, holder, soulbound, decoded block link | No by-id endpoint: use the loaded row; decode `id` with `BigInt` for `/b/{block}` | S | Low | **Build with 5/6** |
| 9 | Burn / soulbound / freshness UI states | Shared badges/banner | Honest states: `holder === "null"` = burned and excluded from active holdings; soulbound irreversible; sync lag banner | Row fields + `/sync-status`; never infer from `updated_at` | S | Low | **Build with 5/6** |
| 10 | Neutral collectibles chip | Profile collectibles grouping, not credentials | Recognition: "Soulbound · omgomg/HERO" or "Holds an indexed collection" | Prefer soulbound or allowlisted collections; same holder query cached ~1h | S | Med | **Next**; needs allowlist/display decision |
| 11 | `/nodes` tracker probe | `nodes.vue` + feature coverage detail | Shows which advertising hosts respond and how far behind they are | `/version` + `/sync-status` per advertising host, on demand, 8 s timeout | S–M | Low | **Next** |
| 12 | Query Studio `nft_activity` | `queryStudio.js` entity + examples | Devs list NFT custom JSON signed by an account without hand-writing RPC | `account_history_api.get_account_history` with `operation_filter_low=262144`, client filter `id === "NFT"`, bounded pages | M | Med | **Later** (label signer-only) |
| 13 | Gateway inventory aggregation | `deploy/query-gateway` route | One cached account-inventory response instead of N tracker calls | Gateway lists types, queries holders with bounded concurrency, filters burned, caches 30–60 s, existing rate limit | M | Med | **Later**; only if types grow (~>20) or gateway is deployed anyway |
| 14 | Hive-Engine read-only adapter (featured collection) | One allowlisted collection page or wallet row | Reach where real NFT activity is (`STAR`, `NFTSR`) | Existing HE transport: `find('nft','nfts')`, per-symbol instances/sellBook/tradesHistory | M–L | Med | **Later / optional** |
| 15 | Magi NFT reads | Optional feature-flagged card | Small Magi collections | Third-party Hasura `magi_nft_*` via existing `queryEndpoint` pattern | S–M | Med (SPOF, tiny) | **Optional, low priority** |
| 16 | NFT writes | queue/action builder/Guard | Register/issue/transfer/soulbind/set_data | Active-auth custom JSON id `"NFT"` | L | High | **No** in this phase |

### Recommended sequence

1. **Foundation + explorer value (small, no new routes):** `nftTracker.js`
   client, `"NFT"` custom JSON decoding in `BlockOperation.vue`, tx tracker
   results panel. This immediately makes existing NFT transactions readable and
   gives the service a tested home.
2. **Discovery:** `/nfts` collection directory (lazy route, 1–2 pages of type
   metadata + spot checks) and `/nfts/:creator/:symbol` paginated instance list
   with tag filter, burned/soulbound badges, sync banner. No totals.
3. **Holdings:** `/@:username/nfts` inventory page plus lightweight async
   wallet/account cards, with `last_id` "load more", concurrency caps, abort,
   and fail-open error language.
4. **Polish:** neutral collectibles chip (only after deciding the allowlist
   rule), `/nodes` tracker probe, share/meta support on new routes.
5. **Later, only with demand:** Query Studio entity, gateway aggregation,
   featured Hive-Engine collection. Magi and writes stay out.

### Design rules for every slice

- **Honest coverage:** the tracker only knows its own protocol. Say "indexed by
  the HAF NFT tracker" and show the sync block/time. Do not blend Hive-Engine
  or Magi NFTs into counts.
- **Fail soft per collection:** show partial holdings with per-collection error
  strips rather than blanking the page; abort in-flight work on navigation;
  dedupe in-flight requests; rotate host on timeout/5xx.
- **Cap work:** `count` 20–100 for UI, 1000 only for the type list; explicit
  load-more with `last_id`; stop when `rows.length < count`; UI cap (~3 pages
  or 150 rows) per collection; never auto-page a 50k collection.
- **No invented schema:** render `data` as text/pretty JSON (`JsonViewer`
  pattern). Images only when a per-collection adapter defines a media field;
  until then no thumbnails from arbitrary metadata, and never `v-html`.
- **Empty vs unknown vs lag:** empty `[]` from a known collection = no rows;
  unknown collection is also `200 []`, so resolve against the type list before
  showing "not found"; network failure = "could not check", never "not owned".
- **Cache TTLs (starting point):** types 5–10 min, sync-status 15–30 s,
  holder/collection pages 15–30 s, tx results 60 s–5 min (finalized results
  immutable, but tracker lag may fill in shortly after; offer refresh).

---

## 5. Open decisions

- Do collectibles get a neutral badge/allowlist in addition to the shipped
  plain wallet/account cards? Never present tracker state as "Verified".
- The collection directory `/nfts`, collection page `/nfts/:creator/:symbol`
  and account inventory `/@:username/nfts` shipped as top-level routes in W230
  with route-atlas entries and budget coverage.
- Is the optional query gateway deployed anywhere? Gateway aggregation and
  Query Studio items depend on it; `deploy/query-gateway` currently contains the
  server and runbook without production deployment wiring.
- Is Hive-Engine NFT support in scope at all? If yes, start with one
  allowlisted collection and do not promise account-wide coverage.
- Any NFT write surface needs a preceding security workstream: Guard must
  classify active-authority custom JSON (currently it ignores
  `required_auths`/`id`), Action Links must gain an explicit active NFT
  schema, and confirmation copy must surface silent no-op traps (unknown `to`,
  soulbound transfer, irreversible soulbind, issuer data rewrite).

## Sources checked

- Live tracker endpoints on all 8 beacon hosts (`/`, `/version`, `/sync-status`,
  `/nfts`, instance/tag/holder/by-trx/trx-results queries, edge cases), Hive RPC
  head and `account_history_api`, beacon node list, HAFBE OpenAPI, Hive-Engine
  RPC `contracts find`/market tables, Magi indexer GraphQL, Splinterlands API.
- Tracker source `openhive-network/nft_tracker` (`db/schema.sql`,
  `db/nft_actions.sql`, `db/main_loop.sql`, README, regression fixtures);
  deployed commit `591a9ca2d72cc04010e6bf30aed17cb6b56e4251` DB behavior is
  diff-identical to master.
- Banksia source: `src/services/hive/{hiveSense,hiveNodes,hiveTx,hiveEngine}.js`,
  `src/services/network.js`, `src/pages/{account,wallet,tx,nodes,magi}.vue`,
  `src/services/query/queryStudio.js`, `src/services/security/*`,
  `src/data/badges/credentials.js`, `deploy/query-gateway/server.mjs`, and the
  prior research docs cited above.
