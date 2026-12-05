# Magi integration — exploration and opportunity brief

Date: 2026-12-06
Status: **exploration only** for slices 2–8. Slice 1 (complete account
activity) shipped as
[`docs/workstreams/W203-magi-account-activity.md`](../workstreams/W203-magi-account-activity.md).
No other runtime, route, schema or authority change.
Base: current working tree (`banksia.io`, Hive explorer/wallet/creator toolkit).

This brief answers one question: **where is Banksia's Magi integration shallow,
and what is the highest-value way to deepen it?** Every capability below was
checked against the live public endpoints, the local source, or the published
SDKs. Nothing here authorises implementation.

---

## Verdict at a glance

| # | Slice | The real gap | Effort | Risk | Verdict |
|---|---|---|---|---|---|
| 1 | Complete Magi account activity | The wallet only reads **ledger transfers**, so contract calls, stakes, unstakes, withdrawals and claims are invisible | M | Low | **Build first.** It fixes a correctness gap, not just a wishlist item. |
| 2 | Magi transaction + entity pages | No way to open a Magi tx, token or account page; contract IDs are dead ends outside `/magi` | M | Low | **Build.** Natural extension of an explorer; reuse existing table/route patterns. |
| 3 | Consensus console on `/nodes` | We list witnesses but ignore elections, schedules, per-witness detail and TSS keys | M | Low | **Build.** Strong differentiator; all read-only. |
| 4 | Token depth from the indexer | Tokens are a balance row + a hand-rolled price; supply, holders, swaps, volume, fees and LP positions are unused | M | Low–Med | **Build after 1–2.** Replaces bespoke price math with indexed data. |
| 5 | Magi swaps / MagiSats | No way to move value into, out of or across Magi; BTC-on-Magi is absent | M–L | Med–High | **Start read-only, then enable signing.** Official SDK builds Hive ops. |
| 6 | Magi governance | `findGovernanceProposals` (slash restores, reserve payouts, votes) has no UI | S–M | Low | **Cheap win.** Fits the witness/governance surfaces. |
| 7 | Asset actions (send/mint/deploy) | Wallet is read-only; token/NFT writes need an external terminal | L | Med–High | **Later.** Official headless SDK + existing queue make it feasible. |
| 8 | Magi market / NFT browser | Indexer exposes listings, auctions, rentals, offers; nothing is surfaced | L | Med | **Optional.** Only if Magi commerce is a product goal. |

The strongest recommendation is **1 → 2 → 3**: three read-only slices that turn
Magi from a sidecar balance card into a first-class explorer surface, with no
signing risk. **5** is the biggest differentiator and is now much cheaper than
it looks because Magi publishes operation-building SDKs that plug into the
existing Hive signing pipeline.

---

## What is shipped today

| Surface | File | What it does |
|---|---|---|
| Read model + node probes | `src/services/magi.js` | 13 GraphQL reads, endpoint failover, 60s cache |
| Network summary | `src/services/magiNetworkSummary.js` | Pure shaping for the dashboard widget |
| Wallet balances | `src/components/wallet/MagiBalances.vue` | HIVE/HBD/consensus/savings, RC, nonce, node mode, token list, delegation lookup |
| Account sidebar | `src/components/account/MagiAccountSummary.vue` | RC, nonce, node mode, consensus stake |
| Contract viewer | `src/pages/magi.vue` | Contract metadata, timelocked updates, outputs, state-key reader, call simulation |
| Node panel | `src/components/nodes/MagiNetworkPanel.vue` | Head, latency, version, witnesses at head |
| Dashboard widget | `src/components/dashboard/WidgetMagiNetwork.vue` | Head, version, latency, witnesses, recent contracts, token prices |
| Operations widget | `src/components/dashboard/WidgetOperations.vue` | Merges recent Magi **ledger transfers** into Hive operations |

### Query coverage today

Of the 27 query fields exposed by a Magi node, Banksia uses 13:

**Used:** `getAccountBalance`, `findLedgerTXs`, `getAccountRC`,
`getAccountNonce`, `getNodeDelegationMode`, `witnessStake`,
`witnessNodes`, `getConsensusDelegation`, `findContract`,
`findPendingContractUpdates`, `findContractOutput`, `getStateByKeys`,
`simulateContractCalls`, `localNodeInfo`.

**Unused:** `findTransaction`, `findLedgerActions`, `findLedgerClaims`,
`getWitness`, `witnessSchedule`, `getElection`, `electionByBlockHeight`,
`getTssKey`, `getTssRequests`, `findTssCommitments`, `getDagByCID`,
`findGovernanceProposals`, `submitTransactionV1`.

Of roughly 667 tables/views on the public token indexer, Banksia uses four:
`magi_token_balances`, `magi_token_overview`, `dex_pool_registry`,
`dex_pool_liquidity`.

### The correctness gap

`fetchMagiAccount()` calls `findLedgerTXs`, which returns **ledger transfer
records only**. Live check against `hive:techcoderx` shows the account's real
Magi history also contains `withdraw` actions and contract activity that the
wallet never shows. Any user who calls a contract, stakes, unstakes or claims
sees an incomplete history. This is the single clearest thing to fix.

---

## What Magi exposes that we do not use

### Node GraphQL (`https://vsc.techcoderx.com/api/v1/graphql`)

| Query | Shape (live) | Useful for |
|---|---|---|
| `findTransaction` | `id, type, status, anchr_height, op_types, required_auths, ledger, ledger_actions, output, error`; filters `byId/byIds/byAccount/byContract/byStatus/byType/fromBlock/toBlock/offset/limit` | Full account/contract activity, tx explorer, search |
| `findLedgerActions` | `id, status, amount, asset, to, memo, action_id, type, block_height, timestamp` | Stake/unstake/withdraw/savings actions |
| `findLedgerClaims` | `block_height, amount, tx_id, received_n, observed_apr, timestamp` | HBD interest claims and observed APR |
| `getWitness` | `account, enabled, delegation_mode, version_id, protocol_version, did_keys, peer_id, gateway_key` | Per-witness detail |
| `witnessSchedule` | `account, bn` | Block-production slots for the round |
| `getElection` / `electionByBlockHeight` | epoch, members, weights, total weight, proposer, settlement | Consensus committee / election view |
| `getTssKey` / `getTssRequests` / `findTssCommitments` | key status, public key, algo, epoch, signing requests, commitments | Threshold-signature transparency |
| `findGovernanceProposals` | `proposalId, type, status, creationBlock, beneficiary, amount, votes[]` | Slash-restore and reserve-payout governance |
| `getDagByCID` | raw JSON DAG node | Contract code / output / state CIDs |
| `submitTransactionV1` | base64url tx + sig → CID | Write path (only via SDK-built ops today) |

Live samples confirm the shapes work: recent `reserve_payout` proposals with
vote lists, `withdraw` ledger actions, HBD claims at ~9.7% observed APR, and
contract records (`marketplace`, `evm_mapping_mainnet`) all return data.

### Token indexer (`https://indexer.magi.milohpr.com/v1/graphql`)

Four large groups are unused:

- **DEX:** `dex_pool_registry`, `dex_pool_liquidity`, `dex_pool_recent_swaps`,
  `dex_pool_volume_24h/7d/30d/all`, `dex_pool_fees_*`,
  `dex_pool_lp_positions`, `dex_pool_pendulum_stats`.
- **Tokens:** `magi_token_overview` (name, symbol, decimals, supply, owner,
  paused), `magi_token_supply`, `magi_token_transfer_events`,
  `magi_token_balances`, allowances.
- **NFTs:** `magi_nft_overview`, `magi_nft_balances`, `magi_nft_token_info`,
  `magi_nft_*_events`.
- **Ecosystem/commerce:** `magi_market_*` (listings, auctions, bundles,
  rentals, offers, buy events), `btc_mapping_*` (BTC balances, deposits,
  sweeps, volumes), `lumen_ct_*`, `okinoko_*`, and `indexer_health`.

`indexer_health` is especially useful for operations: live row showed
`status: ok`, `seconds_since_poll: 1`, `tracked_contracts: 29` — alongside a
stale `last_error` from a previous MongoDB outage. That distinction (live
status vs historical error) is exactly what a health panel should show.

### Official SDKs (published on npm)

| Package | What it gives us |
|---|---|
| `@vsc.eco/crosschain-core` | Zero-dependency swap math + Hive op builders |
| `@vsc.eco/crosschain-sdk` | Pool/price/balance providers, `buildQuickSwap()` returning Hive ops |
| `@vsc.eco/crosschain-widget` | React/web-component swap UI (not a fit for Vue) |
| `@vsc.eco/token-core` | Zero-dependency NFT/token op builders |
| `@vsc.eco/token-sdk` | Indexer reads, chunked broadcast orchestrator, deployer client |
| `@vsc.eco/market-core` / `market-sdk` | Marketplace op builders + read providers |

The important detail from the SDK docs: **writes are normal Hive
`custom_json` ops with `id: "vsc.call"`**, and the SDKs expose
`buildQuickSwap()` / `transferOp()` returning ops that can be signed by the
host. That means Banksia does **not** need to implement Magi transaction
serialisation or `submitTransactionV1`; it can reuse its existing
Keychain/HiveAuth/hive-tx broadcast path and queue.

---

## Gap analysis

1. **Activity is incomplete.** Transfers are only one of several Magi event
   types. `findTransaction` + `findLedgerActions` + `findLedgerClaims` give a
   complete account history.
2. **Magi entities are dead ends.** A token row links to an external explorer;
   a transaction in the operations widget has no destination; a contract ID
   needs to be pasted into `/magi?contract=…`. There is no `/magi/tx/:id`,
   `/magi/token/:contractId` or `/magi/account/:name`.
3. **Consensus is a table, not a view.** `/nodes` lists witnesses at head but
   does not show the schedule, elections, per-witness detail, delegation
   policy or TSS state.
4. **The wallet is a read-only dead end.** Users can see HIVE/HBD and tokens on
   Magi but cannot move, swap or act on them without leaving for Altera or
   another terminal. The swap/BTC flow is the highest-value write slice.
5. **The indexer is a price afterthought.** Token prices are recomputed from
   raw pool reserves in `magiTokenPrices()`. The indexer already publishes
   volume, fees, swaps and LP positions; using them removes bespoke math and
   adds trend data.
6. **Operations has blind spots.** There is no indexer health, no Magi head
   lag vs Hive, and no alert when a node suspends processing.

---

## Recommended slices

### Slice 1 — Complete Magi account activity (build first)

**What:** Replace the transfer-only model with a unified activity feed built
from `findTransaction`, `findLedgerActions` and `findLedgerClaims`.

**Data:** One batched GraphQL query per account, cached ~60s. Normalise into a
single row shape (`kind`, `direction`, `asset`, `amount`, `counterparty`,
`memo`, `txId`, `blockHeight`, `timestamp`, `status`, `error`, `contractId`).
Keep the existing ledger rows for backwards compatibility.

**UI:** Extend `MagiBalances.vue` with a compact "Magi activity" list and link
each row to the new transaction page. Merge the same rows into
`WidgetOperations.vue` instead of only `magi.transactions`.

**Why first:** It is a correctness fix, purely read-only, and it produces the
data model that slices 2 and 5 need.

**Effort:** M. **Risk:** Low.

---

### Slice 2 — Magi transaction, token and account pages

**What:**
- `/magi/tx/:id` — status, type, anchor block, ops, ledger events, actions,
  contract outputs, error text.
- `/magi/token/:contractId` — symbol, name, owner, decimals, supply, holders,
  recent transfers, DEX pools, volume/fees, price, LP positions.
- `/magi/account/:name` (or an account tab) — balances, RC, nonce, node mode,
  delegation, activity.

**Routing/SEO:** Add routes, prerender entries and the nginx location list,
mirroring the `/magi` fix in `docs/workstreams/W43-magi-route-title-flash.md`.

**Search:** Add Magi to `unifiedSearch.js`:
- detect `vsc1…` contract IDs and `bafy…` CIDs;
- add a Magi transaction/contract result group;
- keep the existing 8 Hive categories intact and fall back cleanly.

**Effort:** M. **Risk:** Low (read-only, but route/SEO surface must be complete).

---

### Slice 3 — Consensus console on `/nodes`

**What:** Turn the Magi tab into a real consensus view:
- head lag vs Hive L1 and processing-suspended state;
- election for the current epoch (`electionByBlockHeight`), committee members
  and weights;
- witness schedule for the current round;
- per-witness detail (`getWitness`): delegation mode, protocol version,
  DID/peer/gateway keys;
- TSS key status, signing requests and recent commitments;
- indexer health (`indexer_health`) with live status separated from the last
  error.

**Why:** No mainstream Hive frontend shows Magi consensus. It is high-signal,
low-risk and reuses the existing `/nodes` table patterns.

**Gotchas:** `witnessSchedule` needs a valid height (returned empty at `0`).
Validate `witnessStake` semantics before displaying it; a live call returned
`1` for a witness, which looks like a view/scalar quirk rather than stake.

**Effort:** M. **Risk:** Low.

---

### Slice 4 — Token depth

**What:** Replace `magiTokenPrices()`'s hand-rolled pool math with indexer
reads where available, and add:
- 24h/7d/30d volume and fees per token/pool;
- recent swaps;
- LP positions for the viewed account;
- holder counts and transfer history.

Keep the existing pure formatter and contract-ID keying. Do not key by symbol.

**Effort:** M. **Risk:** Low–Med (indexer lag; always show "as of" and fall
back to node reads).

---

### Slice 5 — Swaps and MagiSats (read-only first)

**Phase A (read-only):** Add a "Swap" card to the Magi wallet section that
quotes HIVE ↔ HBD ↔ BTC using `@vsc.eco/crosschain-sdk` (or
`crosschain-core` if we only want the math). Show expected output, slippage,
route and the BTC deposit address flow. No signing.

**Phase B (signing):** Use `buildQuickSwap()` with the existing broadcast
pipeline (`onBroadcast` equivalent) to sign the returned Hive ops
(`transfer` + `custom_json vsc.call`) with the active key. Reuse the queue and
authority checks; never accept a typed WIF.

**Why:** This is the capability users currently leave Banksia to get. It also
connects the v4vapp Lightning work (`docs/integrations/v4vapp-lightning.md`)
to MagiSats.

**Risks:** active-key operations, slippage, referral fees, and BTC delivery
outside our control. Gate behind a setting/flag and start with quotes only.

**Effort:** M–L. **Risk:** Med–High.

---

### Slice 6 — Magi governance

**What:** A read-only governance panel (possibly a tab on `/proposals` or a
section on the witness console) listing `slash_restore` and `reserve_payout`
proposals with status, beneficiary, amount, creation block, applied block and
the recorded votes.

**Why:** It is small, novel and complements the existing Hive governance pages.

**Effort:** S–M. **Risk:** Low.

---

### Slice 7 — Asset actions (send / mint / deploy)

**What:** Use `@vsc.eco/token-core` operation builders + the existing queue to
offer token/NFT transfer, burn, mint and deploy for owned tokens/collections.

**Why:** It turns the wallet from a viewer into a Magi wallet. The SDK already
handles the ~5 `custom_json` per block limit with chunked batches.

**Effort:** L. **Risk:** Med–High (active key, irreversible mints, deployment UX).

---

### Slice 8 — Magi market / NFT browser

**What:** Read-only listings, auctions, rentals, bundles and offers from
`magi_market_*`, with links to the underlying NFT/token pages. Purchase flows
only after slice 7.

**Why:** Relevant to the creator/shop audience, but it is a separate product
surface.

**Effort:** L. **Risk:** Med.

---

## Architecture fit

- **Service layer:** keep `magi.js` for shared transport and move new read
  models into focused modules (`magiActivity.js`, `magiTokens.js`,
  `magiConsensus.js`, `magiGovernance.js`). Pure shaping stays separate and
  testable, like `magiNetworkSummary.js`.
- **Transport:** reuse `queryMagi()` (configured node first, public fallbacks
  next) and `loadCached()`. Add indexer failover only if a second mirror is
  available; otherwise show an honest "indexer unavailable" state.
- **Signing:** writes are Hive `custom_json` (`vsc.call`), so they belong in
  the existing queue/keychain/hive-tx path, not a new signer.
- **Bundle:** avoid the React widgets. Use the headless SDK/core packages only,
  or a small local op builder, to keep the Vue bundle lean.
- **Routes/SEO:** every new route needs `scripts/prerender.mjs`,
  `deploy/nginx/*` and the sitemap/route tests updated (see W43).
- **Tests:** unit tests for every formatter/normaliser; one live endpoint smoke
  is enough per slice. Do not mock private helpers.

---

## Risks and gotchas

| Risk | Detail | Mitigation |
|---|---|---|
| Indexer is third-party | `indexer.magi.milohpr.com`; live `last_error` showed a past Mongo outage even while `status: ok` | Treat indexer as optional enrichment; keep node reads authoritative; surface "as of" and stale states |
| Node availability | `api.vsc.eco` timed out during this review; `vsc.techcoderx.com` answered | Keep the existing configured-first failover; never block the wallet on one host |
| Units | Ledger amounts are 3-decimal integers; token amounts are `10^decimals` raw integers | Reuse `magiAmount()` and `formatMagiTokenAmount()`; never `Number()` large raw balances |
| Identity | Accounts are `hive:<name>`; contract IDs are `vsc1…`; tx IDs can be Hive hex or `bafy…` CIDs | Centralise normalisation in `magiAccountName()` + new parsers |
| Writes | `vsc.call` needs the active key and is irreversible | Gate behind explicit UI, authority checks, queue and confirmation; no typed WIF |
| Empty results | `witnessSchedule(height: 0)` returned `[]` | Always pass a real head height and handle empty as "unknown", not "no witnesses" |
| Route/SEO regressions | `/magi` already needed a dedicated nginx location | Add route + prerender + nginx + test in the same slice |
| Scope creep | The indexer exposes an entire app ecosystem (market, DAO, lottery, subscriptions) | Cap the scope at explorer/wallet primitives unless commerce is an explicit goal |

---

## Decisions needed

1. **Is Magi a first-class product area or a wallet sidechain?** If first-class,
   slices 1–4 are roadmap work. If sidechain, only slice 1 is urgent.
2. **Are write flows in scope?** Swaps/MagiSats (5) and asset actions (7) are
   the highest-value but introduce active-key and fund risk.
3. **May we add the official `@vsc.eco/*` packages** as dependencies, or should
   we vendor small op builders to keep the dependency surface minimal?
4. **Do we want a Magi referral fee** on BTC swaps (the SDK supports it), and if
   so, which account receives it?
5. **Is the public indexer trusted enough** for balances/volume, or should the
   app show node-derived values only and use the indexer for discovery?

---

## Verification notes

- Node introspection on 2026-12-06: 27 query fields; live samples for
  `findGovernanceProposals`, `findTransaction`, `findLedgerActions`,
  `findLedgerClaims`, `findContract` and `witnessSchedule` (empty at `0`).
- Indexer introspection: ~667 query fields; live samples for `indexer_health`,
  `dex_pool_volume_24h`, `btc_mapping_balances`, `dex_pool_recent_swaps`,
  `magi_token_overview`.
- npm registry: `@vsc.eco/crosschain-sdk@0.0.3`,
  `@vsc.eco/token-sdk@0.0.2`, `@vsc.eco/market-core@0.0.1` and companion
  packages; READMEs describe Hive `custom_json` (`vsc.call`) writes and
  build-only op output.
- Local source: `src/services/magi.js`, `magiNetworkSummary.js`,
  `components/wallet/MagiBalances.vue`, `components/account/MagiAccountSummary.vue`,
  `components/nodes/MagiNetworkPanel.vue`,
  `components/dashboard/WidgetMagiNetwork.vue`, `pages/magi.vue`,
  `services/unifiedSearch.js`, `docs/workstreams/W36-layer2-nodes.md`.
