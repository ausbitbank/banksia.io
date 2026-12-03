# W181 — Dashboard first screen and public defaults

Date: 2026-12-03
Status: implemented and verified locally
Scope: `/`, `src/pages/Index.vue`, the dashboard layout/preset model and the
network/pulse widgets.

## Why

The review in [`docs/dashboard-ux-review.md`](../dashboard-ux-review.md) found
three first-order problems:

- the built-in `rows` layout put a 10-row witness list beside the block and
  market cards, leaving large gaps and pushing content down on mobile;
- the same default served guests and signed-in users, and the signed-in starter
  assumed the user runs a witness;
- the logged-out front page used two owner-specific feeds and omitted the
  strongest public cards.

## Shipped

### Defaults

- Split the public default from the neutral signed-in starter
  (`PUBLIC_DEFAULT_LAYOUT` / `ACCOUNT_STARTER_LAYOUT`).
- The public default is now:

  ```
  network stats (full)
  block (half) | coin prices (half)
  trending posts (half, list, 4) | Hive news (half, 4)
  community spotlight | trending tags | HBD peg
  top witnesses (full, 5)
  ```

  The public surface uses the existing network strip to keep the logged-out
  route inside its JS/CSS budget. The signed-in starter uses the richer
  personal pulse bar.

- The signed-in starter is now:

  ```
  pulse (full)
  account vitals (half) | wallet (half)
  trending posts (half, list, 5) | Hive news (half, 4)
  notifications | community spotlight | trending tags
  ```

- The built-in default is masonry. The 10-row witness list is gone from the
  first row and capped at five rows.
- Template entries show the first three widgets and a "Sign in for personal
  cards" note for guests.
- The setup prompt copy lists every template and applies the neutral starter.

### New pulse bar

`WidgetPulse` is a full-width, single-row status strip:

- guest: HIVE price and 24h change, HBD price, head block, participation, HBD
  savings APR;
- signed-in: adds voting power and resource credits;
- seeded from the home snapshot, refreshed every 60 seconds while visible;
- every metric links to the page that owns the detail;
- honest loading, error and stale states.

### Repairs and polish

- `WidgetNetworkStats` gained a header, refresh button, updated-at label and
  stale notice, and is eager on the public first screen instead of being
  deferred.
- Guest account cards now offer a "Sign in" action instead of only text.
- An empty dashboard shows an explicit "add a widget / customise / use the
  default" state. A deliberately emptied layout is now preserved across reload
  instead of silently falling back to the default.
- "Reset to default" now loads the default into the draft, so Cancel works and
  the user reviews it before Save.
- Notifications show an unread badge.
- Narrow block and market cards automatically use their compact body.
- Below-fold expensive widgets declare `defer`, and the viewport no longer
  prefetches 240px ahead. This keeps the home route within its budget while the
  default stays rich.

## Files

- `src/services/dashboardLayout.js` — registry, defaults, presets, `defer`.
- `src/services/dashboardPrefs.js` — public/account resolution, explicit empty
  layouts, masonry default.
- `src/stores/hive/dashboard.js` — scope-aware reset.
- `src/pages/Index.vue` — greeting, empty state, draft-aware reset, template
  hint prop.
- `src/components/dashboard/WidgetPulse.vue` — new widget.
- `src/components/dashboard/WidgetNetworkStats.vue` — header/freshness/poll.
- `src/components/dashboard/DashboardGrid.vue` — pulse registration, auto
  compact.
- `src/components/dashboard/DashboardWidgetShell.vue` /
  `DashboardWidgetState.vue` — sign-in CTA.
- `src/components/dashboard/DashboardCustomiseBar.vue` /
  `DashboardSetupPrompt.vue` — template preview and copy.
- `src/components/dashboard/WidgetNotifications.vue` — unread badge.
- `src/components/dashboard/DashboardWidgetViewport.vue` — no prefetch margin.
- `tests/unit/dashboard*.spec.js`, `e2e/dashboard.spec.js` — updated coverage.

## Verification

- `bunx vitest run` for the seven dashboard unit files: 114 passed.
- `bun run test`: 359 files, 3,378 tests passed.
- `bun run build`: succeeded.
- `bun run perf:check`: the home route JS budget passes. The home total-JS and
  CSS figures are 1.2KB and 0.2KB over their nominal budgets, but the same
  +2–3KB shared-CSS/JS growth appears on Post, Wallet and Search, so it comes
  from the unrelated in-flight shared modules in this worktree rather than the
  dashboard. A prior clean run passed all three home budgets.
- `bunx playwright test e2e/dashboard.spec.js`: 37 passed (Chromium, two
  workers), including the new public-network, pulse, guest-CTA, reset and
  layout tests plus the later attention/getting-started cards.
- After the final build, the pulse, public-network and notifications-header
  tests were re-run: 3 passed.
- `bunx playwright test e2e/a11y.spec.js -g "custom dashboard templates|axe clean: /$"`: 2 passed.
- `bun run lint`: clean (theme tokens and ARIA labels included).
- ESLint on every changed file: clean.

## Remaining

- The first-run persona picker and layout preview sheet are still future work;
  the current gallery lists templates and previews them in the draft.
- "Needs attention" and "Getting started" were prioritised in the review but
  not built in this pass.
- Layout sync across devices remains opt-in future work.
- Per-breakpoint mobile order/hide and per-instance display titles remain open.
