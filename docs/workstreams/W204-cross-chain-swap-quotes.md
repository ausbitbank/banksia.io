# W204 — Cross-chain swap routes (curated + long-tail widget)

Status: Phase 1 (contract check), Phase 2 (curated `/swap` routes) and the
Phase 5 on-demand SwapSpace widget are implemented (2026-12-06; revised
2026-12-30). Phase 3 (native deposit flow) is not built; see
[`docs/integrations/cross-chain-swaps.md`](../integrations/cross-chain-swaps.md)
for the phased plan and the 2026-12-30 curation revision.

## Scope

A read-only cross-chain swap surface for HIVE, plus the nightly contract alarm
that protects it. Banksia never holds funds, never asks for keys and never moves
money in this workstream: every swap completes on the partner's own site.

- **Route:** `/swap` (`pages/swap.vue`), public, indexable, prerendered. Two
  modes: **Popular routes** (curated HIVE-out links, live SimpleSwap quote when a
  key is configured) and **Swap any asset** (SwapSpace widget, loaded on demand
  after a user click). HBD links to the internal market instead of faking a
  cross-chain quote.
- **Configuration:** `src/config/swap.js` — curated partner registry
  (SimpleSwap, SwapZone, Changelly), network-aware asset list (BTC, ETH, USDT
  TRC20, SOL, LTC, DOGE, XMR, XNO), fee defaults, deep-link builders and the
  SimpleSwap quote request builder. There is no CoinGecko estimate data.
- **Service:** `src/services/swap.js` — live SimpleSwap quote fetch, error
  mapping and display formatting. No cached prices and no synthetic quotes.
- **Contract check:** `scripts/swap-contract-check.mjs` and
  `.github/workflows/swap-contract.yml` (daily, read-only).
- **Asset listing policy:** [`docs/swap-assets.md`](../swap-assets.md), the
  notice-only `.github/ISSUE_TEMPLATE/asset_listing.yml`, and the workflow that
  auto-closes listing requests.
- **Navigation:** drawer entry next to Lightning, `g x` shortcut, command
  palette (including `xno`/`nano` keywords), sitemap, prerender list, nginx
  static-route regex, SEO skeleton link and 16 locale catalogs.

### Partners in this phase

| Partner | Mode | HIVE | HBD | XNO | Revenue |
| --- | --- | --- | --- | --- | --- |
| SimpleSwap | live quote when a key is configured, else link | yes | no (delisted) | yes (2026-12-30) | 0.4% default partner commission; recovered `ref=95c23a08220b` |
| SwapZone | link-out only (aggregator; API not adopted) | yes | no | yes (2026-12-30) | `refId=HQhLzavlXg` (recovered affiliate id) |
| Changelly | link-out only (API needs a signing secret) | yes | not claimed | no | 50% of their revenue via referral |
| ChangeNOW | removed 2026-12-30 | no in public v2 currency list | no | no | — |

The SimpleSwap and SwapZone referral ids are defaults compiled into the app.
Both were already public in the old navigation drawer and were removed in
`d9886edd chore(nav): remove stale external links (#180)`; they are referral
ids, not credentials. `VITE_SWAP_*_REF` overrides either one. ChangeNOW's
referral id was not present in the repository and the partner is no longer
listed because its public v2 currency list did not include HIVE.

The page shows one row per curated partner that supports the chosen asset. A
row either displays a live partner quote (SimpleSwap with a key configured) or
links to the partner with a neutral "Rate at partner" label. There are no
estimated numbers and no computed ranking. Every row names the partner, links
to the partner's terms and opens the pair page in a new tab with
`rel="noopener noreferrer"`. HBD is not a curated cross-chain asset; the page
explains the internal-market leg instead.

## Configuration

Attribution keys are not signing secrets — they cannot move funds. Set them at
build time; without a key the page still works as a curated link-out.

| Variable | Purpose |
| --- | --- |
| `VITE_SWAP_SIMPLESWAP_KEY` | SimpleSwap API key (`api_key` query parameter) |
| `VITE_SWAP_SIMPLESWAP_REF` | SimpleSwap `ref` (defaults to the recovered id) |
| `VITE_SWAP_SWAPZONE_REF` | SwapZone `refId` (defaults to the recovered id) |
| `VITE_SWAP_CHANGELLY_REF` | Changelly `ref_id` |
| `VITE_SWAP_<ID>_FEE_PCT` | Optional fee override, shown in the UI |

For the nightly CI check, use the unprefixed `SWAP_SIMPLESWAP_KEY` repository
secret; without it the job still checks CORS, the auth gate, the curated
registry, partner currency listings and link resolution.

## Contract findings (2026-12-06; revised 2026-12-30)

| Endpoint | CORS from `banksia.io` | Auth | Notes |
| --- | --- | --- | --- |
| `api.simpleswap.io/get_estimated` | `*` | `api_key` query parameter | Works from the browser once a key is set; HIVE→BTC and HIVE→XNO pair pages both resolve |
| `api.changenow.io/v2/exchange/estimated-amount` | reflects request `Origin` | `x-changenow-api-key` | Funding API; removed from curated routes 2026-12-30 because the public v2 currency list no longer includes HIVE |
| `swapzone.io/exchange/hive/:to` | link-out | `refId` | HIVE→BTC and HIVE→XNO pages resolve |
| `changelly.com/exchange/hive/:to` | link-out | referral | Reference pair page is Cloudflare bot-blocked from scripts (403); verify in a browser; no XNO pair |

Consequences baked into the code:

- Live HIVE sell quotes need SimpleSwap's key; there is no keyless quote path
  and no synthetic estimate fallback.
- XNO is curated on SimpleSwap and SwapZone only; Changelly does not list it.
- ChangeNOW is not in the registry, quote builder, contract check or UI.
- HBD is not offered by any curated partner; the page routes users to the
  internal market instead.
- The SwapSpace widget is long-tail only and loads on demand; its catalog is not
  part of the curated list and is not an endorsement.

## Verification

- `bunx vitest run tests/unit/swap.spec.js tests/unit/i18n.spec.js` — 2 files,
  35 tests passed.
- `node scripts/swap-contract-check.mjs` — 50 checks, 0 failures, 3 warnings
  (2 live quotes skipped: no `SWAP_SIMPLESWAP_KEY` in this environment;
  Changelly pair page bot-blocked with HTTP 403).
- `bun run lint` — clean (`eslint` plus theme, ARIA, security-sink and docs
  checks).
- `bun run build` — succeeded (SPA; service worker build stamp written).
- `bun run test:e2e -- e2e/swap.spec.js` — 6 passed: curated HIVE routes with
  no fake quotes and lazy SwapSpace load, XNO on two partners, reverse query
  opening the widget tab, exchange-ID tracking, HBD internal-market note, and
  390px overflow/axe coverage.

## Remaining work

- Phase 3: native deposit flow (quote → deposit account/memo → `manualOnly`
  queue item → status polling → wallet/tax classification) for SimpleSwap.
- Re-check HBD support (Changelly/SwapSpace) and Trocador/ChangeHero HIVE
  coverage; asset additions remain maintainer-curated under
  `docs/swap-assets.md`.
- Revisit SwapsPro if it exposes Hive pairs through its API and a payable
  partner split.
- Magi/VSC direct HIVE ↔ BTC integration (docs currently 402-gated).
