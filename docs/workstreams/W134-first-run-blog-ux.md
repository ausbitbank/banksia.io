# W134 — First-run clarity for blogs and Vault

Date: 2026-11-30
Status: implemented and verified locally; deployed in production build
`cd96d303` (2026-12-07).

## Why

The blog and membership surfaces are the launch features, but several
first-run paths assumed a reader already knew the product:

- `/settings/blog` is a long form with the save action only at the very bottom.
- A signed-out reader was told to find a sign-in control in the header instead
  of getting a button.
- A bare `/subscribe` or `/pay` visit reported a broken link instead of
  explaining how to find a blog or product.
- The theme select was a text dropdown, so creators could not see a theme
  before choosing it.
- `BlogHome` referenced a `canEdit` value that did not exist, so the owner-only
  claim copy never rendered.
- `VaultSettings` bound a `commitBenefits` handler that did not exist, so
  editing the benefit list produced a Vue warning and did not commit on blur.
- The dev entry script left the boot splash in flow because the hide rule used
  an adjacent-sibling selector.
- The blog landing page said “Three ways to read” above five themes and still
  described team features as planned.

## What changed

### Blog settings

- Added a fixed save bar with the current state (“Unsaved changes”, “Waiting
  for approval”, “Nothing is published until you claim”), a Save/Claim button,
  copy-link and view-blog actions, a sign-in button for readers, and safe-area
  padding.
- Added a three-step setup card for unclaimed blogs that jumps to Look,
  Content and Memberships.
- Replaced the theme dropdown with accessible theme cards using the real blog
  theme tokens, including “Match my profile skin”.
- Added unsaved-change tracking, a `beforeRouteLeave` prompt, a `beforeunload`
  guard, and a confirmation before discarding edits with “Reload from chain”.
- Removed the duplicate bottom save button now that the save bar owns that
  action.
- Added a direct sign-in button to the signed-out banner and a “New to Hive?”
  link.
- Reworded the page lede and the `/blogs` claim steps away from raw
  posting-metadata jargon.

### Blog landing and blog host

- The theme heading now uses the actual theme count.
- Removed the stale “team features are planned” copy.
- Added live username validation (“Your blog address: …”), a reader path to
  new posts and communities, and a free Hive account link.
- `BlogHome` now resolves `canEdit`; unclaimed previews say “Is this your
  account?” for visitors instead of asking every reader to claim the blog.
- The blog footer uses the same owner-aware claim wording.

### Memberships and payments

- Added direct sign-in buttons to `/settings/blog/vault`, `/orders`, `/pay`,
  `/checkout`, `/appearance`, `/settings/skin` and the tip page signed-out
  states.
- Added “Review in signing queue” actions to the blog settings queue banner,
  `/subscribe`, `/pay`, `/checkout` and `/orders`, backed by a new
  `banksia:open-queue` event and `openSigningQueue()` helper. The helper keeps a
  short-lived pending request so a queue that mounts after the click still
  opens.
- `/subscribe` without a blog now explains how to find one instead of reporting
  “Membership unavailable”.
- `/pay` without a product now explains how to choose one instead of reporting
  “Payment unavailable”.
- Added a plain-language “Need HBD first?” help panel to `/subscribe`.
- Added immediate toasts after queueing blog settings, checkout and pay actions
  so feedback is not only in a banner above the fold.
- Fixed `VaultSettings` benefit commits and added a sign-in button there.

### Global

- Boot splash hide rule now uses a general sibling selector so the dev entry
  script cannot leave the splash in flow after mount.
- Added a Blogs quick link to the home dashboard.
- Kept the back-to-top control above the new blog save bar and reserved enough
  footer space for the bar.
- Restyled Quasar notifications as flat dark cards with a semantic left edge.
  The old bright semantic fills were marginal for AA contrast while animating
  and did not match the slate card language.
- Replaced the paywall’s emoji lock with the Material `lock` icon.

## Authorities and data

- No signing, key, payment, envelope, bulletin or authority code changed.
- No new network calls. All new actions are local UI or existing queue/login
  events.
- No custom-domain, crypto or protocol behaviour was added.

## Verification (local)

- `bun run lint` — clean, theme-token check clean.
- `bun run test` — 277 files passed, 2,630 tests passed.
- `bun run test:fast` — 273 files passed, 2,581 tests passed, 49 skipped.
- Targeted unit tests — `open-signing-queue.spec.js` and
  `vault-settings-ui.spec.js` pass.
- `bun run build` — succeeded.
- `bun run test:e2e -- e2e/blog.spec.js` — 26 passed.
- `bun run test:e2e:full -- e2e/vault.spec.js` — 17 passed.
- `bun run test:e2e:full -- e2e/a11y.spec.js` — 31 passed.
- `bun run test:e2e:full -- e2e/polish.spec.js` — 4 passed.
- `bun run test:e2e -- e2e/core.spec.js` — 7 passed.
- `bun run test:e2e -- e2e/relays.spec.js -g "a creator can buy"` — passed
  after the notification restyle fixed the toast contrast.
- Full functional Chromium suite — **170 passed, 2 failed**. Both failures are
  the live `@ausbitbank` wallet transfer specs; they pass in isolation and fail
  only under parallel live-API load (the “Manage Liquid HIVE” button never
  arrives). They are unrelated to this change.
- `bun run test:e2e -- e2e/actions.spec.js -g "wallet transfer dialog"` — 3
  passed in isolation.
- Browser smoke at 1440px and 390px: `/blogs`, `/settings/blog`,
  `/settings/blog/vault`, `/subscribe`, `/orders`, `/pay`, the demo blog home,
  post, portfolio and shop. No horizontal overflow, no Vue “property not
  defined” warnings across 60 routes, and every route had an `h1`.
- `bun run perf:check` still reports the pre-existing route-JS overruns on
  `/post`, `/wallet` and `/compose`; the new signing-queue helper is a separate
  small chunk and the changed routes (blogs, settings, subscribe, orders, pay,
  checkout) are not in that failure set. Re-run the budget in an isolated
  worktree before treating it as a release blocker for this slice.

## Deploy gate

Not deployed. Run the full Chromium release gate, deploy with
`./scripts/deploy.sh`, then smoke `/blogs`, `/subscribe`, `/settings/blog` and
one paid two-account membership before announcing.
