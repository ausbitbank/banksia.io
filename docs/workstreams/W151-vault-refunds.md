# W151 — Vault member refunds

Date: 2026-12-01
Status: implemented and verified locally

## Why

Refunds were a support runbook, not a product action. A creator had to leave the
dashboard, open the wallet, reconstruct the amount and recipient, and remember
that a refund does not automatically revoke access.

## Shipped

- **Refund** on each subscriber row, mobile card and member detail panel.
- The confirmation names the member and amount, states that the active key is
  required, and says access is **not** revoked by the refund.
- The queued operation is an exact HBD `transfer` back to the member with the
  memo `Banksia Vault refund`. It uses the normal signing queue; nothing is
  broadcast automatically.
- The action only appears when a verified payment amount is available.

## Verification

- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **27/27** passing, including a refund queue-shape test.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- Revoke/remove access is separate: a refund keeps the grant until expiry.
  Immediate revocation needs a persistent block list so auto-issue does not
  re-grant an active subscriber.
- Comp/free access and grant extension need a local synthetic-grant store.
- Refund history is not recorded in the dashboard beyond the queued wallet
  transaction.
