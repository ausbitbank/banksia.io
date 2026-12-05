# W203 — Complete Magi account activity

Date: 2026-12-06
Status: implemented

## Scope

The Magi wallet and operations widget read `findLedgerTXs` only. That returns
transfer, deposit and withdrawal records, so contract calls, stakes, unstakes
and other transactions with no ledger movement never appeared. This remains a
read-only change: no signing, no new key authority and no new third-party data
source.

## What changed

### `src/services/magi.js`

- Added `ACCOUNT_ACTIVITY_QUERY`, which keeps the balance and `findLedgerTXs`
  reads and adds `findTransaction(filterOptions: { byAccount, limit })` with
  operation types, contract actions, ledger events, ledger actions and output
  CIDs.
- `fetchMagiAccount()` now reads that query and falls back to the ledger-only
  query if a node does not expose `findTransaction`, so balances and transfers
  keep working on older hosts.
- Added `magiTransactionRows()` — one activity row per transaction, with:
  - the operation type and contract action (`claimTradeFees`, `register`, …);
  - the contract ID from `ops.data.contract_id` (falling back to a
    `contract:` ledger counterparty);
  - the output CID for pure calls;
  - the anchored Hive block as `block`, so the operations widget links to
    `/b/<height>`;
  - a `call` direction for calls with no money movement.
- Added `magiActivityRows()` — merges transfers with the transactions that have
  no ledger row. A call that already has a transfer keeps the ledger amount but
  inherits the call label, contract and action summary, so money is not shown
  twice and the call is not hidden.
- `magiLedgerRows()` now also returns `kind`, `filter`, `block` and a derived
  `txId` (from `tx_id` or the `#in`/`#out` suffix), which the merge and the
  operations widget need.
- Reads a little deeper than the visible window (`size × 2`, capped at 50) so
  the merged list still fills the requested count.

### `src/components/wallet/MagiBalances.vue`

- Recent activity shows a bolt icon for pure calls, the output CID in the
  amount column, and the action/contract summary under the timestamp.
- Transfer rows keep their existing in/out styling and amount.

### `src/components/dashboard/WidgetOperations.vue`

No code change was needed: it already merges `magi.transactions` into the live
operations feed. Magi rows now arrive with `filter`, `block`, `label` and
`summary`, so contract calls render with the correct icon, link to the Hive
anchor block and sort correctly with Hive operations.

## Authority and privacy

- No key material is read, derived, stored or broadcast.
- Uses the same configured/failover Magi GraphQL endpoints as the existing
  wallet reads.
- Activity is public chain data already exposed by the node.
- No indexer dependency was added.

## Verification

- `bunx vitest run tests/unit/magi.spec.js tests/unit/layer2-nodes.spec.js` —
  23 tests passed. New coverage: pure call rows, merged transfer/call rows
  without duplication, and the merged limit.
- `bun run test:affected` — 147 files, 1634 tests passed, 3 skipped.
- `bun run lint` — clean except the pre-existing `market.js` unused-variable
  warning; theme-token and ARIA checks pass.
- Live GraphQL check on `vsc.techcoderx.com` with `hive:ausbitbank` returned
  10 transfers and 10 transactions; the joined query resolves the action,
  contract and output fields without errors.

## Limits and follow-up

- `findLedgerClaims` has no account filter, so per-account HBD interest claims
  are still not part of the feed.
- There is no Magi transaction or contract page yet; rows carry `txId`,
  `contractId` and `outputId` for the future `/magi/tx` and `/magi/token`
  routes.
- The `findTransaction` fallback hides calls on nodes that do not support the
  field; the wallet stays correct for transfers.
- `docs/research/magi-integration.md` records the wider opportunity set
  (entities, consensus, indexer depth, swaps, governance, asset actions).
