# W146 — Vault member search and filters

Date: 2026-12-01
Status: implemented and verified locally

## Why

The subscriber table was one flat newest-first list. Finding a member by
account or reader key, or answering "who is waiting / expiring / expired" meant
scrolling the whole table. That does not scale past a few dozen members.

## Shipped

- Search by Hive account, reader public key or the displayed thumbprint.
- Filter presets: All members, Needs access, Active, Expiring soon, Expired.
- The count reads "N of M subscribers" when a search or filter is active.
- An empty result says "No members match this search or filter" instead of the
  first-run "No members yet" copy.
- Selecting rows and the pending/issue actions still operate on the full
  subscriber set, not just the filtered view.

## Verification

- `bunx playwright test e2e/vault.spec.js --config=playwright.config.js` —
  **24/24** passing; the dashboard test now searches by account and thumbprint.
- `bun run build` — succeeded.
- ESLint clean for the changed files.

## Remaining

- No pagination or virtualization yet; the filter reduces rendering but the
  full row set is still loaded.
- No member detail drawer, per-member payment history, notes or segments by
  plan/date.
- Mobile still uses the horizontally scrolling table; a card layout is a
  separate CRM item.
