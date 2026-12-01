# W148 — Vault unapplied payments surface

Date: 2026-12-01
Status: implemented and verified locally

## Why

`collectVaultPayments` already separated valid payments from duplicates and
invalid rows, but the dashboard only kept the valid payments. A payment that
matched the product but failed verification, a duplicate transaction, or a
failed recurring renewal disappeared. The creator saw a missing member with no
explanation.

## Shipped

- Failed verification results now carry the public payment fields (`from`, `to`,
  `amount`) alongside the reason, so the dashboard can show who paid what.
- `failed_recurrent_transfer` is reported as an invalid renewal instead of being
  skipped.
- The dashboard keeps `invalid` and `duplicates` and renders **Payments needing
  attention**: date, payer, amount, reason and transaction link. Duplicates are
  labelled "Already used for a grant"; invalid rows show the verification reason.
- The card only appears when there is something to review.

## Verification

- `bunx vitest run tests/unit/vault-payments.spec.js` — **30 tests** passing,
  including a failed-renewal row with public fields.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **25/25** passing, including a duplicate-payment attention test.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- The card is read-only. Manual grant, refund and dismiss actions are the next
  member-operations item.
- A one-time payment older than the 40-day window is still reported as invalid
  rather than offering a late-grant override.
- The history scan caps at 3,000 verified payments; a HAF/index path remains
  the high-volume answer.
