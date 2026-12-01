# W154 — Vault receipts and RC preflight

Date: 2026-12-01
Status: implemented and verified locally

## Receipts

- `src/services/vaultReceipts.js` builds a self-contained printable HTML
  receipt from public payment fields: payer, creator, amount, date, transaction
  or block, product and issue time.
- `/subscriptions` adds **Download** to each payment row. The file is named
  after the transaction and can be opened or printed to PDF in any browser.
- Text is HTML-escaped; no keys, memos or private data are included. The footer
  explains the direct-HBD, no-fee, final-payment model.

## RC preflight

- `src/services/vaultPreflight.js` parses `rc_api.find_rc_accounts`, applies the
  five-day regeneration curve and reports the current percentage.
- `/subscribe` warns below **10%** resource credits: the payment may fail to
  broadcast. It is advisory; the wallet/chain remains authoritative.
- HBD balance preflight from W144 is unchanged and sits beside it.

## Verification

- `bunx vitest run tests/unit/vault-receipts.spec.js tests/unit/vault-preflight.spec.js`
  — receipt escaping/filename and RC regen/low/healthy cases.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **30/30** passing, including a low-RC warning and a receipt action assertion.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Limits

- The receipt is HTML, not a signed PDF. It is a local record, not a
  creator-issued tax document.
- RC is estimated from the public mana bar; a failed broadcast still surfaces
  through the signing-queue status.
- Savings HBD is not counted toward the spendable balance.
