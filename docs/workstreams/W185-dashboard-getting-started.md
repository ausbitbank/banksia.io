# W185 — Dashboard getting-started card

Date: 2026-12-03
Status: implemented and verified locally
Scope: new optional dashboard card, its pure summary helper and registration.

## Why

New accounts land on a dashboard built for existing users. The review called for
a checklist that turns "what is this place?" into three concrete actions without
inventing private or unverifiable checks.

## Shipped

- **Getting started** dashboard widget (`gettingStarted`):
  - complete your profile, from profile metadata;
  - write your first post, from `post_count`;
  - follow a few people, from `condenser_api.get_follow_count`.
- A progress bar and a 0/3 count; completed steps stay visible.
- The follow step is marked "unknown" rather than incomplete when the count
  cannot be read, and the card says so.
- Read-only: every step links to the profile, composer or account directory.
- Optional, account-only, singleton and deferred; not in the default layout, so
  it adds nothing to the home route payload.
- Pure `gettingStartedSummary()` helper with unit coverage.

## Files

- `src/services/gettingStarted.js`
- `src/components/dashboard/WidgetGettingStarted.vue`
- `src/services/dashboardLayout.js`
- `src/components/dashboard/DashboardGrid.vue`
- `tests/unit/gettingStarted.spec.js`
- `e2e/dashboard.spec.js`

## Verification

- `bunx vitest run tests/unit/gettingStarted.spec.js` — passed.
- Targeted dashboard E2E (`mounts the getting-started card`,
  `offers the new account…`) — passed.
- Full dashboard suite after the final build: 37 passed with two workers.
- `bun run build` — succeeded.
- `bun run test` — 363 files, 3,398 tests passed.
- ESLint on changed files — clean.

## Remaining

- Joining a community and saving a recovery kit are deliberately not checkboxes:
  the first has no portable public signal and the second needs local/key context.
- A future revision could add "first comment" and "first vote" once the account
  history read is cheap enough.
