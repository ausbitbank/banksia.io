# W204 — Cross-chain swap quotes (Phase 1–2 + Phase 5 widget)

Status: Phase 1 (contract check), Phase 2 (public `/swap` link-out with quotes)
and the Phase 5 SwapSpace bridge widget with its public affiliate key and
exchange-ID tracking are implemented (2026-12-06; widget updated 2026-12-20).
Phase 3 (native deposit
flow) is not built; see
[`docs/integrations/cross-chain-swaps.md`](../integrations/cross-chain-swaps.md)
for the phased plan.

## Scope

A read-only cross-chain quote surface for the wallet's HIVE balance, plus the
nightly contract alarm that protects it. Banksia never holds funds, never asks
for keys and never moves money in this workstream: every swap completes on the
partner's own site.

- **Route:** `/swap` (`pages/swap.vue`), public, indexable, prerendered.
- **Configuration:** `src/config/swap.js` — the partner registry, asset lists,
  fee defaults, deep-link builders and the shared estimate request builder.
- **Service:** `src/services/swap.js` — cached multi-asset USD prices,
  estimate math, live partner quotes, error mapping and formatting.
- **Contract check:** `scripts/swap-contract-check.mjs` and
  `.github/workflows/swap-contract.yml` (daily, read-only).
- **Navigation:** drawer entry next to Lightning, `g x` shortcut, sitemap,
  prerender list, nginx static-route regex, SEO skeleton link, 16 locale
  catalogs.

### Partners in this phase

| Partner | Mode | HIVE | HBD | Revenue |
| --- | --- | --- | --- | --- |
| ChangeNOW | live estimate when a key is configured, else estimate + link | yes | no | 0.4% default partner commission |
| SimpleSwap | live estimate when a key is configured, else estimate + link | yes | no (delisted) | 0.4% default partner commission; recovered `ref=95c23a08220b` |
| SwapZone | link-out only (aggregator; API not adopted) | yes | no | `refId=HQhLzavlXg` (recovered affiliate id) |
| Changelly | link-out only (API needs a signing secret) | yes | not claimed | 50% of their revenue via referral |

The SimpleSwap and SwapZone referral ids are defaults compiled into the app.
Both were already public in the old navigation drawer and were removed in
`d9886edd chore(nav): remove stale external links (#180)`; they are referral
ids, not credentials. `VITE_SWAP_*_REF` overrides either one. No ChangeNOW
referral id exists anywhere in the repository history.

The page shows a local estimate from CoinGecko prices and the partner's
published fee when no attribution key is present, and a live partner quote when
one is. Every card names the partner, shows the fee, links to the partner's
terms and opens the pair page in a new tab with `rel="noopener noreferrer"`.

### Configuration

Attribution keys are not signing secrets — they cannot move funds. Set them at
build time; without them the page still works in estimate mode.

| Variable | Purpose |
| --- | --- |
| `VITE_SWAP_CHANGENOW_KEY` | ChangeNOW API key (`x-changenow-api-key`) |
| `VITE_SWAP_CHANGENOW_LINK_ID` | ChangeNOW affiliate `link_id` |
| `VITE_SWAP_SIMPLESWAP_KEY` | SimpleSwap API key (`api_key`) |
| `VITE_SWAP_SIMPLESWAP_REF` | SimpleSwap `ref` (defaults to the recovered id) |
| `VITE_SWAP_SWAPZONE_REF` | SwapZone `refId` (defaults to the recovered id) |
| `VITE_SWAP_CHANGELLY_REF` | Changelly `ref_id` |
| `VITE_SWAP_<ID>_FEE_PCT` | Optional fee override, shown in the UI |

For the nightly CI check, use the unprefixed `SWAP_CHANGENOW_KEY` /
`SWAP_SIMPLESWAP_KEY` repository secrets; without them the job still asserts
CORS and the auth gate.

## Live contract findings (2026-12-06)

| Endpoint | CORS from `banksia.io` | Auth | Notes |
| --- | --- | --- | --- |
| `api.changenow.io/v2/exchange/estimated-amount` | reflects the request `Origin` (`*` when absent) | `x-changenow-api-key` | works from the browser once a key is set |
| `api.simpleswap.io/get_estimated` | `*` | `api_key` query parameter | works from the browser once a key is set |
| `vip-api.changenow.io/v3/exchange/estimate` | fixed to `https://changenow.io` | none | keyless but unusable from our origin; HIVE is buy-only there |
| `exolix.com/api/v2` | reflects the request origin | none | does not list HIVE |
| `api.hero.io` / LetsExchange / SwapSpace | Cloudflare 403 to datacenter requests | — | deferred |

Consequences baked into the code:

- Live HIVE **sell** quotes need a partner key; no keyless endpoint supports
  HIVE in the sell direction.
- ChangeNOW v3 is deliberately not used: its CORS header is pinned to
  changenow.io and HIVE→BTC currently returns `PAIR_NOT_AVAILABLE`.
- HBD is not offered by any partner in this phase; the page routes users to the
  internal market instead of faking a quote.

## Verification

- `bun run lint` — clean (one pre-existing warning in `src/services/market.js`).
- `bun run test` — 403 files, 3,780 tests passed (includes the new
  `tests/unit/swap.spec.js`; the targeted five-file run was 54 tests).
- `node scripts/swap-contract-check.mjs` — 19 checks, 0 failures, 2 warnings
  (live quotes skipped: no keys in this environment).
- `bun run build` — the SPA compiles; a stale `dist/` was removed first so the
  service-worker stamper saw the placeholder again (local artefact, not a code
  change).
- `bun run test:e2e -- e2e/swap.spec.js` — 3 passed: quote + partner link, the
  HBD internal-market leg, and 390px overflow/axe coverage.
- `/swap` is in the full-suite a11y route list for the release gate.

## Remaining work

- Phase 3: native deposit flow (quote → deposit account/memo → `manualOnly`
  queue item → status polling → wallet/tax classification) for one partner.
- Create the partner accounts and confirm the exact referral parameter names
  before shipping keys.
- Re-check HBD support (Changelly/SwapSpace) and Trocador/ChangeHero HIVE
  coverage.
- Revisit SwapsPro if it exposes Hive pairs through its API and a payable
  partner split.
- Magi/VSC direct HIVE ↔ BTC integration (docs currently 402-gated).
