# W156 — Attention-list noise, dismissals and compact member actions

Date: 2026-12-01
Status: implemented and verified locally

## Problems

- The "Payments needing attention" list included the creator's own outgoing
  refunds and unrelated dust/memo-spam transfers from long before Vault was
  enabled. A transfer from the blog account can never be a membership payment.
- There was no way to dismiss old test rows.
- The subscriber table's Actions column stacked five text buttons, made rows
  very tall and pushed the column off-screen.

## Shipped

- `collectVaultPayments` now ignores any operation whose `from` is the blog
  account. It only surfaces an invalid row when the payment goes **to** the blog
  and carries a Vault memo (or names the product/Banksia). Failed recurring
  transfers to the blog remain actionable.
- `src/services/vaultDismissals.js` stores per-blog dismissals in local storage:
  individual transaction ids and a "dismissed before" timestamp.
- The attention card has:
  - **Dismiss** per row;
  - **Dismiss all shown** (sets the cutoff to the newest visible payment);
  - **Restore dismissed** once something is hidden;
  - a note that dismissals are local and that outgoing refunds/dust are ignored.
- The subscriber table Actions column is a compact overflow menu (Details,
  Re-issue, Refund, Copy cancel link, Copy reader key, Revoke/Restore). Mobile
  cards keep their direct actions.
- Member table cells and row actions use `nowrap` inside the horizontal scroll
  container, so a long action set no longer stretches every row.

## Verification

- `bunx vitest run tests/unit/vault-payments.spec.js tests/unit/vault-dismissals.spec.js`
  — **34 tests** passing, including outgoing/dust filtering and dismissal
  persistence.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **30/30** passing; the attention test now dismisses and restores a row, and
  the member-action tests use the overflow menu.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Limits

- Dismissals are per browser/device and are not written on chain.
- A generic HBD transfer with no Vault memo is ignored; it would not carry a
  reader key and could not be granted automatically anyway.
- The list still scans the same bounded history window.
