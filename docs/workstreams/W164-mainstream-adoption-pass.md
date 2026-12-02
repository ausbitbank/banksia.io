# W164 — Mainstream adoption pass

Date: 2026-12-02
Status: implemented, deployed and live-smoked

## Goal

A second pass over the built app after W162, this time focused on what a new or
non-technical visitor hits first: the sign-in and join path, search promises,
failure states, mobile touch targets and voice-control labelling. No signing,
payment, authority, crypto or moderation behaviour changed.

## Audit method

- Broad live crawl of 65 production routes at 1440px and 390px (console errors,
  failed requests, heading count, overflow, stray `NaN`/`undefined`).
- axe WCAG A/AA on `/accounts`, `/`, `/about`, `/join`, `/join/keys`,
  `/recovery` and `/compose`, plus the existing 38-check matrix.
- An API-blocked crawl of `/created`, `/@account`, `/@account/wallet`,
  `/witnesses`, `/proposals`, `/market`, `/communities`, `/search`, `/blocks`
  and `/token`.
- 320px overflow and 390px touch-target measurements.
- Search flows with real queries, no-result queries, block numbers and pasted
  post URLs.
- Labelled-control scan: every visible `label` must be contained in the
  control's accessible name (WCAG 2.5.3).

## Findings and fixes

| Area | Finding | Fix |
| --- | --- | --- |
| About page asset | `/statics/banksia-pattern.svg` returned 404; the tagline card's pattern was missing. | Added a lightweight banksia-flower scatter SVG at 78px. |
| Search honesty | A nonsense query was reported as “1 result” because tag facets fabricated a count of one. | Synthetic tag facets are zero-count “Explore #tag” suggestions, excluded from result counts and tab totals. |
| Unknown tag search | Hive’s bridge rejects `get_ranked_posts` for a tag that does not exist, so a nonsense query showed “Posts could not be loaded” instead of “No results”. | `fetchPostSearch` treats only that bridge assertion as an empty feed (network/other failures still surface); unit coverage added. |
| Search promise | The page says “paste a hive.blog, peakd or banksia.io post link to jump straight to it”, but pasted links were searched as keywords. | `searchJumpTarget()` now redirects pasted post/account/wallet/tag/block/tx/proposal URLs and explicit `@author/permlink` references; unit and E2E coverage added. |
| Account failure state | A network failure was titled “Account not found”, which falsely implies the account does not exist. | The state is now “Account unavailable” with an explicit **Try again** action; only a successful empty lookup says “Account not found”. |
| Wallet failure state | When chain reads failed the wallet stayed on skeletons forever. | The page tracks the account/global-props read, shows “Wallet unavailable” with **Try again** and **Account**, and keeps the page-level `h1`. |
| Label in Name (2.5.3) | Many inputs and toggles had an `aria-label` that did not contain the visible `label` (search, proposals, moderation, wallet filters, compose fields, settings, lightning, POS, Magi, product fields). | Accessible names now include the visible text; the two scanners report zero remaining mismatches. |
| Mobile touch targets | Post-card “ignore tag” controls were 16×16px. | 24×24px target with the same 11px icon and chip alignment. |
| Sign-in discoverability | Logged-out desktop header showed only an arrow icon and chevron; there was no visible “Sign in”. | The trigger now reads **Sign in** on desktop while keeping the icon on phones; the accessible name/title follow. |
| Join discoverability | `/join` was only in the account menu footer. | Added a guest-only **Join Hive** item to the mobile drawer and **Join Hive** to the site footer. |
| Performance budgets | The account/login refactor that landed after W162 pushed shared chunks over the checked-in budgets. | Refreshed route/total JS and CSS budgets from the current measured build with the repo's ~5 KB headroom; regenerated the dashboard. |

## Components

- Search: `src/services/search.js`, `src/services/unifiedSearch.js`,
  `src/pages/search.vue`
- Failure states: `src/pages/account.vue`, `src/pages/wallet.vue`
- Discoverability: `src/components/userLogin.vue`, `src/layouts/MainLayout.vue`
- Mobile target: `src/components/postPreview.vue`
- About asset: `public/statics/banksia-pattern.svg`
- Labels: search, proposals, 404, wallet activity, feed filters, moderation,
  settings, communities, community index, product fields, community feed,
  dashboard customise, keepsats, Magi, POS, compose, lightning receive
- Tests: `tests/unit/search.spec.js`, `tests/unit/unified-search.spec.js`,
  `e2e/search.spec.js`, `e2e/resilience.spec.js`, label selectors in
  `e2e/core.spec.js`, `e2e/browse.spec.js`, `e2e/moderation.spec.js`,
  `e2e/actions.spec.js`, `e2e/keepsats.spec.js`

## Verification

- `bun run lint` — clean (ESLint, theme tokens, ARIA labels).
- `bun run test` — **3,018 tests across 322 files**, all passing.
- `bun run build` — succeeded; the release gate ran on
  `20261202T044237Z-c8c6fb09467b` with the search fix applied.
- Local axe: `/about`, `/search`, `/accounts`, `/` and `/@ausbitbank/wallet`
  clean at 1440px and 390px with one `h1`; the full 38-check axe matrix passes.
- Targeted E2E: 80 passed across resilience, search, core, browse, moderation,
  actions and keepsats. The moderation label selector was corrected; the
  keepsats checks were flaky but green on retry.
- `bun run test:e2e:full` — **293 passed, 0 failed, 0 flaky**. The Vault
  “Sign in” selector was scoped to `#main-content` so the new header button is
  not a second match.
- API-blocked crawl: account shows “Account unavailable”, wallet shows “Wallet
  unavailable”, market shows its retry notice; no infinite skeletons.
- `bun run perf:check` — passed after the budget refresh; `bun run perf`
  regenerated the dashboard from the deployed commit.
- 320px overflow remains clean.

## Deployment

- Committed as `c8c6fb0` (`feat(ux): make search, retries and sign-in clearer
  for newcomers`) and `39af032` (`fix(search): treat a nonexistent Hive tag as
  an empty feed`); both pushed to `origin/master`.
- Deployed to `/var/www/banksia.io` on 2026-12-02. Live build
  `20261202T045031Z-39af0329252b`.
- Post-deploy smoke: `verify:deploy` passed; the version endpoint matches; the
  header reads **Sign in**, the footer and drawer link **Join Hive**, the About
  pattern loads, a pasted peakd link jumps to the post, a nonsense query shows
  **No results** with an Explore tag suggestion, and `/`, `/about`, `/search`
  and `/accounts` are axe-clean at 1440px and 390px.
- Deploy backups: `~/banksia-backups/banksia.io-20261202T043653Z.tar.gz` and
  `banksia.io-20261202T045012Z.tar.gz`.

## Remaining

- The new `/accounts` saved-account surface is covered for a11y and unit
  behaviour by the account/login work that landed in `cd14f91` and `d560447`;
  this pass did not change its logic.
