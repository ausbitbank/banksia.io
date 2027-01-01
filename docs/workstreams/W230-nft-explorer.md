# W230 — Hive NFT explorer and tracker integration

Date: 2026-12-31
Status: implemented on `master` with unit coverage and production nginx locations;
no deployment or live tracker smoke is recorded in this record. Builds on the
read-only research in [`docs/research/nft-integration.md`](../research/nft-integration.md).

## Scope

Read-only support for the native Hive NFT protocol (`custom_json` id `"NFT"`)
through the public HAF NFT tracker API. This slice adds the tracker client,
NFT operation decoding, collection and inventory pages, and lightweight
wallet/account/nodes/tx wiring. NFT writes, badge semantics, Hive-Engine or
Magi NFT reads, a new backend/indexer and claimed supply totals remain out of
scope.

## Shipped

- `src/services/hive/nftTracker.js` — beacon-selected `nft_tracker_api` host
  lookup with static 8-host fallback, timeouts, abort support, TTL caching and
  BigInt-safe instance ids.
- `src/services/hive/nftHoldings.js` — per-collection holder queries with
  bounded concurrency, burn-filtered active holdings and per-collection error
  handling.
- `src/services/hive/nftProtocol.js` — `"NFT"` custom JSON decoding, active
  authority classification, action descriptions and collection/type links.
- `src/services/hive/nftMedia.js` — best-effort instance artwork: reads common
  image fields from instance data (`image`, `image_url`, `thumbnail`, nested
  `{ url }` objects, `ipfs://` converted to the public gateway) and falls back
  to Holozing's public `/haf-art/*.webp` assets for known `zingtoken/ZING`
  item names. Only `https:` URLs are returned; cards hide images that fail to
  load. Also exposes collection artwork/monogram helpers for collection cards
  and account summaries.
- `src/services/hive/nftAttributes.js` — best-effort display attributes from
  arbitrary instance JSON: name, issue number, type, rarity, numeric stats
  with bars relative to the instance's own largest stat, simple traits and
  OpenSea-style `attributes`, plus loaded-row type/rarity snapshots. Missing
  fields are omitted, raw JSON stays available, and snapshots never claim
  collection totals.
- Visual collector layer: `NftCollectionGlyph.vue` (Holozing ZING artwork or
  deterministic monogram), `NftRarityTag.vue`, grid galleries on collection and
  account inventory pages, stats/trait panels on instance cards, artwork in
  transaction instance rows, and loaded-snapshot breakdowns in the collection
  header.
- Routes `/nfts` (collection directory), `/nfts/:creator/:symbol` (paginated
  instances, tag filters, load more, burned/soulbound badges and tracker sync
  block) and `/@:username/nfts` (account inventory), registered lazily in
  `src/router/routes.js` with route coverage in `docs/ROUTES.md`.
- Components in `src/components/nft/`: `AccountNftsCard.vue`,
  `NftCollectionCard.vue`, `NftInstanceCard.vue`, `NftTrackerPanel.vue` and
  `NftTrxPanel.vue`.
- `src/components/BlockOperation.vue` decodes NFT operations on block and
  transaction views; `src/pages/tx.vue` shows tracker results and created
  instances; `src/pages/nodes.vue` adds on-demand tracker host probes;
  `src/pages/wallet.vue` adds the lazy Collectibles section and
  `src/pages/account.vue` adds the sidebar collectibles card.
- Production nginx locations for `/nfts`, `/nfts/:creator/:symbol` and
  `/@account/nfts` are added before the generic account post proxy; the
  `/nfts` page is prerendered and covered by nginx/verify-deploy checks.

## Authority and privacy

All tracker calls are read-only public GETs from the browser; no key or signing
path is added and no Banksia server or indexer is introduced. Tracker state is
derived index state and is labelled with the tracker sync block/time; unknown
or failed lookups are shown as unknown or unavailable, never as unowned.

## Verification

- Added `tests/unit/nft-tracker.spec.js`, `tests/unit/nft-holdings.spec.js`,
  `tests/unit/nft-account-card.spec.js`, `tests/unit/nft-media.spec.js`,
  `tests/unit/nft-attributes.spec.js`, `tests/unit/nft-collection-glyph.spec.js`
  and `tests/unit/nft-instance-card.spec.js`; extended
  `tests/unit/block-operation.spec.js`.
- Added nginx route assertions in `tests/unit/nginx-routes.spec.js` and
  extended prerender/verify-deploy checks.
- No live production deploy or physical-device smoke is recorded in this
  record.

## Remaining work

- Decide whether collectibles get a neutral profile badge/allowlist or stay a
  plain card.
- Query Studio `nft_activity` and gateway inventory aggregation are not built.
- Hive-Engine and Magi NFT reads remain optional and unbuilt.
- NFT writes would need a separate security workstream first: Guard must
  classify active-authority custom JSON, Action Links needs an explicit active
  NFT schema, and confirmation copy must surface silent no-op traps.
