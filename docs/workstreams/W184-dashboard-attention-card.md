# W184 — Dashboard attention card

Date: 2026-12-03
Status: implemented and verified locally
Scope: new read-only dashboard card, its pure summary helper and dashboard
registration.

## Why

The dashboard review identified "what needs my attention?" as the highest-value
daily question. Before this card, a signed-in user had to scan wallet actions,
notifications and drafts separately.

## Shipped

- **Needs attention** dashboard widget (`needsAttention`):
  - pending rewards;
  - an active power-down;
  - savings withdrawals;
  - open market orders;
  - pending conversions;
  - claimable HBD interest;
  - unread notifications;
  - local drafts;
  - pending signing-queue operations.
- The card is read-only. It links to the wallet, composer, notifications or
  signing queue; it never claims, cancels or broadcasts.
- It caps the list at six rows and says how many more items are available.
- It distinguishes "All clear" from "could not be checked": a failed wallet or
  notification read cannot produce a false all-clear.
- The card is optional, account-only, singleton and deferred; it is not part of
  the default layout and does not add to the home route payload.
- Added a pure `needsAttentionSummary()` helper so the prioritisation and
  cap/empty states are unit-testable without mounting Vue.

## Files

- `src/services/needsAttention.js`
- `src/components/dashboard/WidgetNeedsAttention.vue`
- `src/services/dashboardLayout.js` — registry entry
- `src/components/dashboard/DashboardGrid.vue` — async registration
- `tests/unit/needsAttention.spec.js`
- `e2e/dashboard.spec.js` — drawer and signed-in mount coverage

## Verification

- `bunx vitest run tests/unit/needsAttention.spec.js` — passed.
- Targeted dashboard E2E (`mounts the needs-attention card`,
  `offers the new account…`): 2 passed.
- Full dashboard suite after the final build: 37 passed with two workers.
  A four-worker run produced live-data flakes (creator stats, delegation and a
  page-mount wait) that all passed when rerun individually.
- `bun run build` — succeeded.
- `bun run test` — 363 files, 3,398 tests passed.
- ESLint on changed files — clean.

## Remaining

- Governance vote expiry and authority-change alerts are not included in this
  card yet; governance watch and account watchlist already own those details.
- A future settings panel could let the user hide wallet, notification or draft
  rows per instance.
