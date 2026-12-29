# Cross-chain swap integrations study

Status: **Phase 1–2 + Phase 5 widget shipped** (W204, 2026-12-06; revised
2026-12-30) — the read-only contract check, the public `/swap` curated
HIVE-out partner links with live quotes when a key is configured, and the
SwapSpace widget loaded on demand for long-tail assets in both directions
(1,500+ assets, Banksia affiliate key) with exchange-ID tracking. The native
deposit flow (Phase 3) is not built. Items marked **unverified** below could
not be confirmed live during research and must be re-checked before any
commitment — see §9. Contract results and the 2026-12-30 curation revision are
recorded in §11.

Scope: how Banksia could let users move **to and from other chains** (BTC,
Lightning, ETH, USDT, SOL, …) while staying inside the site, and which of those
paths can generate revenue for the operator.

## 1. TL;DR

- Hive L1 is **not** connected to the EVM/IBC bridge ecosystem (no THORChain,
  LI.FI, Wormhole, Squid, Socket support). For Hive the realistic rails are:
  1. **Custodial instant exchangers** (memo-based deposits; Changelly,
     ChangeNOW, SimpleSwap, SwapSpace, …) — the only mature, revenue-bearing
     option today.
  2. **v4v.app ↔ Lightning** — already integrated (W52–W58), covers BTC-via-LN
     both directions, no affiliate documented.
  3. **Magi / VSC** — the emerging on-chain rail (native BTC liquidity pools,
     HIVE/HBD gateway multisig, referral declared inside the Hive operation).
     Strategic, but docs are access-gated today.
  4. **CEX rails** (HTX etc.) — deposit-address handoffs, no affiliate.
- **Every serious candidate pays the integrator.** The realistic take is
  **~0.3–0.5% of swapped volume**, charged inside the partner's rate — Banksia
  never holds funds and never charges an on-chain fee of its own, so this does
  not collide with the "0% platform fee, no custody" model in
  `docs/workstreams/W195-optional-features-exploration.md`.
- **Recommended first partner: ChangeNOW or SimpleSwap** (both confirmed HIVE,
  published partner commission starting 0.4%, browser-callable key-parameter
  APIs, memo-based deposits that map onto the existing signing queue).
  **Changelly** is the best *breadth* + fiat option but its API uses HMAC
  secrets (server-side only) — use its widget/referral tools instead.
- **Best integration shape:** a native `/swap` dialog (quote → queued memo
  transfer → status polling) mirroring the Lightning pay dialog, with a widget
  or deep-link fallback for pairs no API covers. No server, no keys, no custody.

## 2. What exists today

| Surface | State | Gap |
| --- | --- | --- |
| `/market` internal HIVE⇄HBD book | Live | HBD→external chains needs a pre-swap leg |
| `/lightning` + v4v.app (HIVE/HBD ↔ LN) | Live (W52–W58) | BTC on-chain, EVM chains, stables — uncovered |
| `/markets` sats quote, HBD peg, TradingView | Live | No cross-chain quotes |
| Magi GraphQL reads (balances, contract viewer) | Live (`/magi`) | No write/swap path |
| Hive-Engine DEX (token buy/sell) | Live | Hive-Engine-only; not cross-chain |

The gap is exactly one product: **HIVE/HBD ⇄ external chains**, plus the
inverse (external → HIVE/HBD) which currently has no in-site path at all.

## 3. How partners pay (revenue models)

| Model | Who uses it | How Banksia earns | Notes |
| --- | --- | --- | --- |
| **Volume commission** (partner fee charged inside the rate, paid to us) | ChangeNOW (0.4% default, customizable), SimpleSwap (0.4% default, up to 5%), SwapSpace (up to 50% of *their* share) | Per completed swap | Cleanest: the partner invoices the user and pays us; we never touch funds |
| **Revenue share** (share of the partner's own fee) | Changelly (50% of crypto-to-crypto revenue, 30% fiat — official terms §4.1), Trocador (50% of their commission, paid in XMR), ChangeHero (50% links, "up to 80%" claimed) | Per completed swap | Payouts usually in BTC/XMR/USDT; volume thresholds apply |
| **Custom markup via API** | Changelly (you set the extra commission, typically 0.1–1%), ChangeHero, SimpleSwap (configurable) | The markup itself | Higher markup = worse displayed rate = fewer conversions; keep ≤1% |
| **Referral in the swap operation** | Magi/VSC (referral declared inside the Hive custom_json, taken from output — per SwapsPro's fee doc) | Per completed swap | Hive-native, on-chain auditable; the only non-custodial-shaped earner |
| **None** | SwapsPro (Hive pairs are app-only; partner split contracts are EVM-only; widget carries no attribution), v4v.app, CEX links | — | Useful for reach, not revenue |

**Economics, honestly:** at a niche-Hive audience's realistic $5k–50k/month
swap volume, 0.4% is **$20–200/month**. The strategic return (keeping swap
volume inside the wallet, differentiation, onboarding non-Hive users) is larger
than the cash. Do not build a revenue projection on this alone.

## 4. Candidate matrix

| Service | HIVE | HBD | Commission (published) | Integration shape | Browser fit | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| **ChangeNOW** | ❌ not in public v2 list (2026-12-30) | ❌ not found (`/currencies/hbd` 404) | 0.4%+ of volume, customizable (terms 4.1) | Native API v2/v3, memo deposits, fiat buy/sell | Verified CORS in 2026-12-06 pass | **Removed from curated routes 2026-12-30** — public v2 currency list no longer includes HIVE |
| **SimpleSwap** | ✅ confirmed | ❌ HBD **delisted** (their coin page) | 0.4% default, up to 5% (affiliate terms) | Native API (key as query param) + widget | CORS verified (2026-12-06) | **Curated API partner** — also lists XNO (2026-12-30); USDT payouts |
| **Changelly** | ✅ confirmed Online (2026-11-15 after a delisting scare) | **unverified** | 50% of revenue (links/widget); API = own extra commission 0.1–1% | Widget (iframe) or referral links; API needs HMAC secret → **not browser-safe** | Widget needs `frame-src` CSP addition | Best **breadth + fiat** fallback; link/widget only |
| **SwapSpace** | ✅ ("trusted exchange partner of Hive") | **unverified** | Up to 50% of SwapSpace's share | b2b API (signup), widget, links | Unverified | Strong #3; explicitly Hive-friendly |
| **SwapZone** | ✅ | no | Aggregator affiliate (`refId`); terms not re-verified | Link-out; compares many exchange offers | Link only, no API adopted | **Curated link-out** using the recovered referral id; lists XNO (2026-12-30) |
| **Trocador** | **unverified** (not in published coin lists) | unverified | 50% of their commission, paid XMR | API + widget (privacy-focused) | Key-in-header | Only if HIVE confirmed; niche privacy audience |
| **ChangeHero** | **unverified** (likely — long history) | unverified | 50% links, up to 80% claimed; API markup | API + links | Unverified | Backup option |
| **Magi / VSC** | ✅ native | ✅ native | Referral inside the operation (per SwapsPro fee doc) | Direct: site already reads Magi GraphQL; HIVE/HBD → BTC through the gateway multisig | Docs **402-gated** — need operator contact | **Strategic pick, phase 3** — on-chain, auditable, fits "trustworthy explorer" |
| **SwapsPro** | App-only | App-only | Hive routes: **none** (API returns `UNSUPPORTED_PAIR` for Hive pairs; split contracts EVM-only; widget has no partner attribution) | Widget iframe or deep link | API CORS-open (`*`) but excludes Hive | Watch-list: revisit when Hive API support or a payable Hive referral lands |
| **v4v.app** | ✅ | ✅ | None documented (already integrated) | Existing bridge client | Verified CORS allowlist | Keep as the BTC-via-Lightning rail |
| **LEO LeoBridge** | Hive-Engine LEO only | ❌ | None documented | External link | — | Skip: niche, LEO-specific |
| **CEX (HTX…)** | ✅ | ✅ | None | Deposit-address handoff links | — | Convenience link only |

As of 2026-12-30, SimpleSwap and SwapZone both list HIVE/XNO pairs; Changelly
does not. ChangeNOW was removed after its public v2 currency list did not include
HIVE. The curated list and listing rules are maintained in
[`docs/swap-assets.md`](../swap-assets.md).

**HBD is the weak point.** Only v4v.app and the internal market reliably take
HBD out today. Compose the existing legs: **HBD →(internal market, 0% fee)→
HIVE →(exchanger)→ anything**, and say so in the UI.

## 5. Integration shapes, ranked for this codebase

### A. Native API dialog (recommended)

Same shape as the Lightning pay dialog (W100), reusing existing machinery:

1. **Quote** — GET the partner estimate (live min/max, fee, expiry).
2. **Deposit** — partner returns a HIVE account + memo (or a destination
   address + memo for the other chain). Show verbatim, with copy/QR.
3. **Queue** — a `manualOnly` queue item: normal `transfer` to the partner
   account with the memo, reviewed in the existing signing queue. Never
   auto-broadcast. Sidecar metadata (quote id, expected output, expiry) in
   `queueMeta`, exactly like the Lightning items.
4. **Track** — poll the partner's status endpoint with the visibility-aware
   timer pattern; classify resulting transfers in wallet activity + tax CSV
   (W56) as "Cross-chain swap out/in".
5. **Receipt** — gross, fee, net, tx links on both chains; de-duplicate the
   outgoing transfer and the inbound settlement.

Inbound direction (external → HIVE): show the partner deposit address/QR for
the chosen chain, poll status, and attribute the arriving transfer by known
partner sender accounts + memo.

Fit: no server, no keys beyond a partner **attribution** key (safe to expose if
it is not a signing secret — verify per partner), `connect-src https:` already
allows the API calls, everything testable with mocked fetch + E2E like the
Lightning specs.

### B. On-demand SwapSpace iframe (shipped 2026-12-20; lazy-loaded 2026-12-30)

`/swap` offers the SwapSpace widget iframe behind its own **Swap any asset**
tab. The iframe is created only after the user clicks **Open SwapSpace widget**,
so the default page makes no third-party widget request. The public partner
`key` covers both directions and 1,500+ assets and attributes completed swaps
to Banksia; the header CTA uses the `?ref=banksia` referral link. Costs:
`https://swapspace.co` in `frame-src` in the nginx configs and
`docs/SECURITY.md` (+ Cloudflare edge copy), fixed dark theme, weaker a11y
control, and SwapSpace's partner-support/KYC policies apply to every order.
`hideSupport=1` suppresses the FreshChat support script, and the sandbox omits
`allow-popups`, so in-widget `target="_blank"` links (Terms/Privacy) are
blocked. The curated routes are separate and do not fall back to guesses.

### C. Curated route links `/swap` (shipped 2026-12-30)

The **Popular routes** tab shows a small curated list of HIVE-out assets
(BTC, ETH, USDT TRC20, SOL, LTC, DOGE, XMR, XNO), each routed to the partners
that list it: SimpleSwap, SwapZone and Changelly, with XNO supported only by
SimpleSwap and SwapZone. Live SimpleSwap quotes appear when a key is configured;
otherwise rows say "Rate at partner" and link out. There are no CoinGecko
estimates and no invented ranking. The list and verification rules live in
`docs/swap-assets.md`; the contract check asserts every curated asset has at
least two partners and verifies partner currency and pair pages.

## 6. Recommended phases

| Phase | Scope | Why now |
| --- | --- | --- |
| **1. Contract check** ✅ W204 | Live CORS, auth-gate, HIVE asset and pair-page checks in `scripts/swap-contract-check.mjs` with a daily read-only workflow. Deposit mechanics/status/referral payout need partner accounts and stay open for Phase 3 | Nothing ships before the contract is proven (same lesson as v4v §3) |
| **2. `/swap` curated routes + quotes** ✅ W204 | Public route: curated HIVE → BTC/ETH/USDT (TRC20)/SOL/LTC/DOGE/XMR/XNO partner links, live SimpleSwap quotes when a key is configured, on-demand SwapSpace widget for 1,500+ assets, HBD → internal-market leg, explicit custody/fee copy | Utility with zero custody/risk; validates demand |
| **3. Native out-flow** | Quote → deposit account/memo → `manualOnly` queue item → status polling → receipt + wallet/tax classification, for **one** partner (SimpleSwap) | The actual product; reuses queue/sidecar/polling/tax machinery wholesale |
| **4. Native in-flow** | External deposit address + QR → poll → arriving transfer detected and labelled | Completes the loop; no signing at all |
| **5. Breadth fallback** ✅ | Lazy-loaded SwapSpace widget (with `frame-src` change) and curated link-outs for HIVE-out pairs; HBD pre-swap leg via internal market | Covers what single-partner APIs miss |
| **6. Magi direct** | Operator outreach for docs access; HIVE/HBD ⇄ BTC with the referral declared in the operation; explorer already renders Magi ops | The only on-chain, auditable, non-custodial-shaped earner; strategic |

Suggested first workstream is **Phase 1+2** (a W-sized slice): pure reads, one
new route, no signing changes, no CSP change.

## 7. Security and product rules (mirror the v4v contract)

1. Never send keys, SmartLock material or JWTs to any swap partner.
2. Never auto-broadcast; deposits are `manualOnly` queue items with the memo
   shown verbatim (a wrong memo = lost funds).
3. Read min/max/fee/expiry live from the partner; never hard-code.
4. Show gross, fee and net on both sides; label the partner fee as included in
   the rate.
5. Label custody plainly: "This swap is handled by <partner>. Banksia never
   holds your funds." Partner AML/KYC thresholds apply — link their terms.
6. Status is partner-reported: only claim settlement on their confirmed state
   **or** the on-chain arrival, never on a client timer.
7. Memo/amount privacy: memos are public forever; no personal data, no order
   text.
8. Attribution keys are not secrets, but rate-limit abuse is possible — keep
   the key rotatable and monitor the nightly contract check.
9. Keep the W195 stance on the shop: Banksia charges **no** on-chain fee of
   its own anywhere; all revenue is the partner's fee, disclosed in the UI.

## 8. Compliance and trust notes

- Instant exchangers run their own AML/sanctions screening; large swaps may be
  held for verification. Surface that expectation in the receipt flow.
- Changelly had a public HIVE delisting scare in 2026 (restored 2026-11-15) —
  never hard-depend on one partner's HIVE listing; the contract check must
  assert currency availability, not just CORS.
- Payouts arrive in BTC/XMR/USDT to a partner dashboard — that is operator
  revenue, off-platform, with its own tax handling. Nothing in the app should
  imply users earn anything.
- The site's audience is privacy-sensitive: prefer partners with published
  retention policies; disclose that swap deposit addresses correlate identity
  with the Hive account.

## 9. Open questions / verification checklist

- [x] CORS preflight from `https://banksia.io` for SimpleSwap (verified); SwapZone
      and Changelly are link-only. ChangeNOW removed 2026-12-30.
- [ ] HBD support: Changelly, SwapSpace, Trocador, ChangeHero (**unverified**);
      SimpleSwap does not support HBD (and ChangeNOW is removed).
- [ ] Exact HIVE deposit mechanics per partner (account name + memo format,
      fixed vs variable rate flows, expiry behaviour).
- [ ] Status endpoints and webhook/polling options; refund paths and SLAs.
- [ ] Commission payout currency, minimums, thresholds and reporting.
- [ ] Whether partner APIs allow browser-side calls with an attribution key, or
      require server-side signing (Changelly definitely requires HMAC).
- [ ] Magi docs access (currently HTTP 402) and the exact referral field in the
      swap `custom_json`.
- [ ] SwapsPro: re-check Hive API support and payable partner terms later.
- [ ] CSP: no change needed for native API flows; `frame-src` addition needed
      only if a widget ships.

## 10. Sources (2026-12-06)

- ChangeNOW: terms §4.1 (0.4% standard commission), integration guide,
  `/currencies/hive`, public `vip-api.changenow.io/v3/exchange/estimate`.
- SimpleSwap: affiliate terms (0.4–5%), API docs, `/coins/hive`,
  `/coins/hive-dollar` (delisted).
- Changelly: affiliate terms §4.1 (50%/30% revenue share), API docs (custom
  extra commission), supported currencies (HIVE Online, 2026-11-15).
- SwapSpace: affiliate page (up to 50% of their share), affiliate terms (widget,
  links, API).

## 11. 2026-12-30 curation revision

- `/swap` now separates **Popular routes** (curated, HIVE-out, no synthetic
  estimates) from **Swap any asset** (on-demand SwapSpace widget). The widget
  no longer loads as part of the default page.
- XNO (Nano) was added after issue #404: SimpleSwap and SwapZone both expose
  HIVE/XNO; Changelly does not. It is the only asset added on request, and only
  because two independent partners listed it.
- ChangeNOW was removed from the registry, contract check and UI because its
  public v2 currency list no longer includes HIVE.
- The CoinGecko estimate path was removed; the page shows only live partner
  quotes or a neutral "Rate at partner" link.
- Asset listings are maintainer-curated only: see `docs/swap-assets.md`, the
  notice-only issue template, and the workflow that auto-closes new listing
  requests.
- Trocador: affiliate page (50%, XMR payout), API docs; HIVE not seen in
  published coin lists.
- ChangeHero: affiliate pages (50% links, up to 80% claims), API docs.
- SwapsPro: `/docs/fees`, `/docs/sdk`, `/docs/widget`, `/docs/tools/partners`,
  `/llms-full.txt` — Hive excluded from SDK/API quoting; widget has no partner
  attribution; split contracts cover EVM venues only; Magi HIVE/HBD → BTC fee
  row describes a referral declared inside the Hive operation.
- Magi: Hive blog posts (@magi.network) on native BTC pools and the Hive
  Gateway multisig; `docs.magi.eco` returned HTTP 402.
- v4v.app: `docs/integrations/v4vapp-lightning.md` (integration contract and
  patterns reused throughout this study).

## 11. Implementation notes (W204, 2026-12-06)

Shipped in Phase 1–2:

- `src/config/swap.js` — partner registry, asset lists, fee defaults, deep-link
  builders and the shared estimate-request builder.
- `src/services/swap.js` — cached multi-asset prices, estimate math, live
  partner quotes and error mapping. No signing, no queue, no custody.
- `src/pages/swap.vue` — public `/swap`, prerendered and in the sitemap, linked
  from the drawer and `g x`.
- `scripts/swap-contract-check.mjs` + `.github/workflows/swap-contract.yml` —
  daily read-only alarm (CORS, auth gate, HIVE asset, pair page, optional live
  quote with repository secrets).

### Verified live contract (2026-12-06)

| Endpoint | ACAO with `Origin: https://banksia.io` | Auth | Result |
| --- | --- | --- | --- |
| `api.changenow.io/v2/exchange/estimated-amount` | echoes the request origin, `*` without one | `x-changenow-api-key` | browser-safe once a key is configured |
| `api.simpleswap.io/get_estimated` | `*` | `api_key` query parameter | browser-safe once a key is configured |
| `vip-api.changenow.io/v3/exchange/estimate` | fixed `https://changenow.io` | none | **not usable from our origin**; HIVE→BTC returns `PAIR_NOT_AVAILABLE`, BTC→HIVE works |
| `exolix.com/api/v2` | echoes the request origin | none | does not list HIVE at all |
| ChangeHero, LetsExchange, SwapSpace | Cloudflare 403 to datacenter requests | — | deferred; verify from a browser before adopting |

Corrections to earlier assumptions:

- **A keyless live HIVE quote does not exist** among the tested providers in the
  sell direction. The page therefore ships with a labelled CoinGecko estimate
  and upgrades to a live partner quote only when `VITE_SWAP_*_KEY` is set.
- ChangeNOW's keyless v3 API is CORS-pinned to its own site; it is not an option
  for a client-side integration.
- Both API partners currently list burst limits unknown to us; the page asks at
  most once per pair on load/change and the service de-duplicates price calls.

### Environment

| Variable | Purpose |
| --- | --- |
| `VITE_SWAP_CHANGENOW_KEY` | ChangeNOW `x-changenow-api-key` |
| `VITE_SWAP_CHANGENOW_LINK_ID` | ChangeNOW affiliate `link_id` |
| `VITE_SWAP_SIMPLESWAP_KEY` | SimpleSwap `api_key` |
| `VITE_SWAP_SIMPLESWAP_REF` | SimpleSwap `ref`; defaults to `95c23a08220b` |
| `VITE_SWAP_SWAPZONE_REF` | SwapZone `refId`; defaults to `HQhLzavlXg` |
| `VITE_SWAP_CHANGELLY_REF` | Changelly `ref_id` |
| `VITE_SWAP_<ID>_FEE_PCT` | Optional displayed-fee override |

### Recovered affiliate ids

The old navigation drawer carried affiliate links for SimpleSwap
(`?ref=95c23a08220b`) and SwapZone (`?refId=HQhLzavlXg`), plus Binance,
Bitrefill and Privex. Commit `d9886edd` removed the stale links. Both swap
referral ids are public by design and are now the compiled defaults on `/swap`;
the environment variables above override them. There is no ChangeNOW referral
id anywhere in the repository history, so that card stays link-out without
attribution until one is created.

Nightly CI uses the unprefixed `SWAP_CHANGENOW_KEY` / `SWAP_SIMPLESWAP_KEY`
repository secrets; without them it still asserts CORS and the auth gate.
