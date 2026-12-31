# W231 — Full-year Hive ledger history with prices

Date: 2026-12-31
Status: implemented on `master` with unit coverage; no live deployment or live
account smoke is recorded in this record.

## Scope

Make the Basis local cost-basis ledger able to load a full year of Hive
account history with historical USD prices and mapped operations, so the
imported history is usable for tax review. Basis remains a local ledger; the
slice does not add custody, signing, a backend or automatic live trade import
from Magi/Hive-Engine.

## Shipped

- `src/services/account/accountHistory.js` — scans the full 365-day window with
  bounded concurrent history pages and aggregates witness reward rows.
- `src/services/prices.js` — fetches historical daily USD prices and exposes
  lookup helpers; HBD falls back to its $1 peg where market history is sparse,
  other assets stay blank rather than guessed.
- `src/services/wallet/costBasis.js` — maps power-downs, savings movements,
  delegations and order operations into the normalized ledger event shape,
  preserving uint64 filters as strings and merging history without duplicating
  manual edits.
- `src/pages/basis.vue` — full-year scan progress, pricing coverage and
  mapped-operation notices in the Hive history panel.

## Authority and privacy

Read-only Hive account-history and market-price queries; the normalized ledger
stays in the browser and no key, signing path or server-side account is added.

## Verification

- Added/extended `tests/unit/account-history.spec.js`,
  `tests/unit/basis-page.spec.js`, `tests/unit/cost-basis.spec.js` and
  `tests/unit/prices.spec.js`.
- No live production deploy or live account-history smoke is recorded in this
  record.

## Remaining work

- Automatic live Magi/Hive-Engine trade import into the same normalized event
  shape remains open; CSV and manual entry cover the gap today.
- Hardware/offline co-signer mobile UX for Treasury packets and live merchant
  bridge reconciliation remain tracked under the W224–W226 follow-ups.
