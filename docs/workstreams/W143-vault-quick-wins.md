# W143 — Vault quick wins: member export, edit and a reader entry point

Date: 2026-12-01
Status: implemented and verified locally

## Shipped

- **Members CSV** on the creator dashboard. One row per subscriber/device with
  account, reader key, device count, plan, status, grant status, last payment,
  next payment and grant expiry. The payments CSV is unchanged.
- **Memberships** in the account menu links to `/subscriptions?account=…`, so a
  reader can find what they pay for without opening an unlocked post first.
- **Premium content actions** replace the permanently disabled Re-encrypt
  button with **Edit** (opens the existing composer edit flow, which already
  re-encrypts when the plaintext changes) and **View**. A **Write a members-only
  post** action is shown for the owner, and the list now states its 100-post
  window.
- **Renewal banner** on `/subscriptions` when one or more memberships end within
  seven days, naming the end date for a single plan and the count for several.
- Read-only viewers see no premium-content actions.

## Verification

- `bunx vitest run tests/unit/vault-*.spec.js` — passing.
- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **22/22** passing; the dashboard test now also asserts the Members CSV action.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- The premium-content inventory still scans only the latest 100 posts; a
  paginated archive or index is a later CRM/content item.
- The Edit flow requires the creator vault on the device; the dashboard says so
  in the composer.
- Members CSV has no date-range filter yet; payments CSV remains the revenue
  export.
