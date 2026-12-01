# W144 — Vault subscribe balance preflight

Date: 2026-12-01
Status: implemented and verified locally

## Why

A reader could approve a recurring HBD payment with an empty HBD balance and
only discover the failure in the wallet or signing queue. The subscribe page
already reads the plan, the account and its recurring transfers; it can say the
balance is short before the reader signs anything.

## Shipped

- `checkMembership` also reads the signed-in account and compares its liquid
  `hbd_balance` or `balance` with the plan price (HBD or HIVE).
- When the wallet is short, the pay form shows the current balance, the
  membership amount and a plain "Add HBD before paying" instruction. It is a
  warning, not a hard block: the reader may top up or pay from another wallet.
- The check is advisory. A failed account or transfer read leaves the pay form
  available and does not invent a balance.

## Verification

- `bunx vitest run tests/unit/vault-subscribe.spec.js tests/unit/vault-render.spec.js`
  — **55 tests** passing.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **23/23** passing, including a new short-balance test.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- RC (resource credits) preflight is not included; a wallet rejection still
  needs the signing-queue status surface.
- Savings HBD is not counted because it is not immediately spendable.
- The balance read is one account read per subscribe page load; it uses the
  shared account cache.
