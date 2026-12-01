# W152 — Vault member revocation and restore

Date: 2026-12-01
Status: implemented and verified locally

## Why

A creator could refund a payment but not remove access. With a cumulative
bulletin, simply issuing again re-granted every active subscriber, and
auto-issue would restore a member on the next payment. The dashboard needed an
explicit block that survives reloads.

## Shipped

- `src/services/vaultBlocks.js` keeps a per-blog, non-secret list of blocked
  Hive accounts in local storage. It contains no keys, amounts or reader keys.
- **Revoke** on subscriber rows, mobile cards and member details:
  - confirms the account and explains that the recurring payment is not
    cancelled;
  - records the block locally;
  - queues a new bulletin without the member's keys when the vault is unlocked.
- **Restore** removes the block and queues a new bulletin when the member still
  has an active payment.
- A blocked member cannot be selected or auto-issued, does not count toward
  pending grants, and is excluded from the carry-forward merge so a truncated
  history scan cannot restore their key.
- Blocked members remain visible with a **Blocked** pill and can be found with a
  new **Blocked** filter.
- Revoking the last active member cannot produce an empty bulletin; the
  dashboard says the current grant remains until expiry and suggests rotating
  the period.

## Verification

- `bunx vitest run tests/unit/vault-blocks.spec.js` — **3 tests** passing.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **29/29** passing, including revoke/restore persistence, the queued
  `account_update2` revocation list, and a two-member bulletin that contains
  only the non-revoked reader key.
- Relay: `npm run typecheck` and `npm test` — **108 tests** passing, including a
  revoked-account bulletin test and the revocation parser.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Durable revocation

- `blog.vault.revoked` is a creator-signed, public array of up to 30 Hive
  accounts. Revoking writes it through the normal posting queue; restoring
  removes the account.
- The dashboard merges the public list with a local block list, so a queued
  metadata update takes effect immediately on this device.
- The relay reads the public list (up to 1,000 entries for forward
  compatibility), omits revoked accounts and their registered device keys, and
  skips revoked gift recipients.
- A block list larger than 30 accounts needs a signed comment-based document;
  the current limit keeps the vault object inside its 1,200-byte budget.

## Remaining

- Revocation is effective when the new bulletin is approved and broadcast; the
  UI states this.
- The reader's recurring payment is not cancelled by the creator. Supporting a
  refund-and-cancel runbook remains manual.
- The public list is visible in account metadata, like the rest of the blog
  settings. It contains no key material or payment data.
