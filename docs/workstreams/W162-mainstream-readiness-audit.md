# W162 — Mainstream-readiness audit

Date: 2026-12-02
Status: implemented, deployed and live-smoked

## Goal

Audit the built application the way a new visitor meets it — a real browser
against live public chain data — and fix the correctness and accessibility
defects that unit tests cannot see. The work is deliberately behaviour-preserving:
no signing path, payment, authority check, crypto schema or moderation policy
changed.

## Method

Four read-only audits ran against `dist/spa` served by `scripts/serve-dist.mjs`:

1. **Route crawl** — 53 routes at 1440px and 390px, recording console errors,
   failed requests, page errors, heading count, text overflow and stray
   `NaN`/`undefined`/`[object Object]` text.
2. **axe WCAG A/AA crawl** — 33 routes the existing a11y spec did not cover,
   at 1440×1100 and 390×844.
3. **Popup audit** — guest login menu, signed-in account menu, notifications,
   settings, mobile navigation drawer and command palette.
4. **Link and width crawl** — every internal link reachable from 17 seed pages
   (160 unique paths, individual posts excluded) plus a 320px overflow pass.

## Findings and fixes

| Area | Finding | Fix |
| --- | --- | --- |
| Account subpages | `/@account/wallet`, `/transfers`, `/upvotes`, `/downvotes`, `/followers`, `/following`, `/communities` and `/token` rendered two page-level `h1` elements: the shared account header plus the page title. | The account header now takes `headingTag="div"` on pages with their own `h1` (the existing `/tip` pattern), keeping one `h1` per page and the same visual styling. |
| Production token routes | A live smoke found `/token/LEO` and `/@account/wallet/LEO` returning a real 404 while `/token/leo` worked: the nginx token locations only matched lowercase. | Both locations accept `[A-Za-z0-9._-]`; the host check asserts them, the post-deploy gate probes `/token/LEO` and `/@hive.blog/wallet/LEO`, and a config unit test prevents a case regression. |
| Hive-Engine token page | axe found unnamed icon-only refresh/settings buttons, invalid `role="list"` children (clickable items become buttons), a nested interactive trade row, and a 400px minimum width that overflowed narrow phones. | Every icon button has an `aria-label`/`title`; metric lists use `role="group"`; the trade history row is no longer clickable; the summary card is `width: 100%; max-width: 500px`. |
| Token metadata | A missing or non-JSON `metadata` field, or a missing market field, could break rendering. | Metadata parsing is guarded, and the four market metrics go through one numeric parser so a missing value renders `0` instead of `NaN` or a thrown render error. |
| Followers / following tabs | The count badge used the default white-on-primary pairing inside an 85%-opacity inactive tab, failing AA on the blue theme. | Badges use the theme's paired `--c-on-primary` colour and inactive tabs stay fully opaque. The same pattern was fixed in `/orders`. |
| Loading and content groups | More than 30 generic `<div>` elements carried `aria-label`, which ARIA prohibits on the generic role and axe reports as `aria-prohibited-attr`. The `/upvotes` loading skeleton made the release gate intermittently flaky. | Loading regions are `role="status"`; named content groups (product preview, proposal topics, voter avatars, theme grid, credentials, relay status, skin badge) are `role="group"`. |
| Notification and menu popups | `q-list` defaults to `role="list"` while clickable rows derive `role="button"`, which is invalid list structure. | Mixed-content popup lists use `role="group"` with a label, matching the existing wallet-menu pattern. |
| Post payout accuracy | Paid-out posts loaded through condenser have no numeric `payout`; the shared helper ignored `total_payout_value` and `curator_payout_value`, so feed/quick-look cards reported `0 HBD`. The post page showed only the author share, and the community insight aggregation could count a settled post as zero. | `postPayoutValue` now accepts numeric or chain-string payouts and falls back to author + curator. The post page and community aggregation use the same helper, so a paid post reports the full payout (verified at 128.845 HBD instead of 68.769 HBD). |
| Wallet CSV toast | The success message claimed every loaded row was exported, while the tax CSV intentionally contains transfers and Lightning keepsats rows only. | The toast states what the file contains. |
| v4v.app docs | The source comment and the integration study still said `banksia.io` was missing from the bridge CORS allowlist. | Updated both to the verified state: both production origins are allowed; localhost is not, which is expected. |
| Performance budgets | `bun run perf:check` failed on a clean `HEAD` build: the checked-in budgets predated W152/W160/W161 feature work. | Refreshed the route JS/total JS budgets from the clean-HEAD measurement with the repo's usual ~5 KB headroom. This audit added no measurable bytes. |

## Regression guards

- `e2e/a11y.spec.js` now asserts **exactly one `h1`** on every audited route,
  and adds `/transfers`, `/followers`, `/communities` and `/token/LEO` to the
  axe matrix.
- `e2e/dashboard.spec.js` scopes its Save/Cancel/Apply clicks to the editor bar
  and settings dialog with exact names. A live post tagged `#kwiksave` made the
  unscoped `getByRole('button', { name: 'Save' })` match both the dashboard
  button and the tag-ignore button, which broke the release gate on live data.
- `scripts/check-aria-labels.mjs` fails `bun run lint` when a template puts
  `aria-label`/`aria-labelledby` on a `<div>`, `<span>` or `<p>` without a role.
  It is wired into `bun run lint` beside the theme-token check.
- `tests/unit/posts.spec.js` covers condenser paid posts, chain-string payouts
  and pending posts.

## Verification

- `bun run lint` — clean (ESLint, theme tokens, ARIA label check).
- `bun run test` — **2,991 tests across 320 files**, all passing.
- `bun run build` — succeeded; build `20261201T151145Z-2538be6baa5d`.
- `bun run test:e2e` — **196 functional Chromium checks passed** in 3.9m
  against the final rebuilt bundle.
- Final-build targeted re-run after the community payout aggregation change:
  `e2e/dashboard.spec.js` + `e2e/governance.spec.js` — **39/39 passed**.
- `bun run test:e2e:full` — **282 passed, 2 flaky, 0 failed**. The two retried
  checks were the slow-4G LCP smoke and the offline reblog queue check; both
  passed on retry. The first gate run exposed the live-tag Save selector issue,
  which is fixed above.
- `bun run perf:check` — passed. The checked-in budgets were stale: a clean
  `HEAD` worktree measured the same sizes as this tree, so the budgets were
  refreshed from the clean-HEAD measurement with the usual ~5 KB headroom. One
  live-latency LCP note (post 3504 ms vs 3500 ms) is advisory and non-blocking.
  `bun run perf` regenerated `docs/performance/README.md`, `latest.json` and
  `history.jsonl` from this build.
- axe at 1440×1100 and 390×844 — **33/33 audited routes clean**, each with
  exactly one `h1`; the popup audit is clean for the guest login menu,
  account menu, notifications, settings, mobile drawer and command palette.
- The `@ausbitbank` / `token` a11y subset passed 12/12 after the fixes; the
  `/upvotes` loading-state flake did not recur.
- 160 internal paths from the navigation crawl resolved; no dead internal
  links. Every audited route is free of horizontal overflow at 320px.
- Live spot checks: paid post payout, `/token/LEO` at 390px and the wallet page
  at 1440px/390px were reviewed visually after the heading change.

## Deployment

- Committed as `724425f` (`fix(a11y): make account pages and loading states
  accessible`) and `1834302` (`fix(nginx): accept uppercase Hive-Engine token
  routes`); both pushed to `origin/master`.
- Deployed to `/var/www/banksia.io` on 2026-12-02. The live build is
  `20261201T234558Z-18343027fd9c` from the clean `origin/master` worktree.
- Post-deploy smoke: `verify:deploy` passed; `/token/LEO`,
  `/token/SWAP.HIVE`, `/@ausbitbank/wallet/LEO` and `/@ausbitbank/wallet`
  return 200; the audited production routes are axe-clean at 1440px and
  390px with one `h1`; the 2021 post still reports 128.845 HBD.
- The nginx token regex fix was applied with a rollback backup at
  `hurgenburgen:/etc/nginx/banksia.io.bak-20261201T233859Z`.
- Deploy backups: `~/banksia-backups/banksia.io-20261201T233104Z.tar.gz`,
  `banksia.io-20261201T234048Z.tar.gz` and `banksia.io-20261201T234535Z.tar.gz`.

## Notes

- Node-failure console noise on `/nodes` is the health checker probing watched
  nodes (including a currently NXDOMAIN `hapi.ecency.com`); the page reports
  those nodes as offline by design.
- v4v.app requests fail from `127.0.0.1` because localhost is not on the
  bridge's CORS allowlist. Both production origins work, and the UI already
  degrades to its "blocked" state.
