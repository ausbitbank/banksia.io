# W166 — Guest first-run onboarding

Date: 2026-12-02
Status: implemented and verified locally, deployment pending

## Goal

The home page is polished but assumes the visitor already knows what Hive is.
W164 made Sign in and Join Hive discoverable in the header, drawer and footer,
but a first-time guest still landed on a live dashboard with no explanation of
the chain or why an account is useful. This adds one compact, dismissible
explainer above the dashboard — no modal, no tour, no new network request.

## Implementation

- `src/components/onboarding/GuestWelcome.vue` (new):
  - guest-only; hidden for a signed-in visitor and while the dashboard is being
    edited.
  - one `h2` (“New to Hive?”) under the page's existing `h1`, with a one-sentence
    explanation, a **See how it works** link to `/about`, and a **Create a free
    account** link to `/join`.
  - **Not now** dismisses it and stores the choice in `$q.localStorage` under
    `banksia_guest_welcome_v1`; a storage failure still hides it for the page.
  - 44px action targets, token colours, wraps to a stacked card at 320px.
- `src/pages/Index.vue` renders it after the home header and before the
  dashboard grid.
- Tests: `tests/unit/guest-welcome.spec.js` and `e2e/onboarding.spec.js`.

## First-paint effect

The callout is synchronous markup: no image, font or API request. On the final
build `bun run perf:check` measured the home route at **604 ms LCP** (592 ms on
the W165 build) and **490.4 KB total transfer** (489.8 KB before), i.e. within
measurement noise and +0.6 KB. All budgets pass unchanged.

## Verification

- `bun run lint` — clean (ESLint, theme tokens, ARIA label check).
- `bun run test` — **3,040 tests across 324 files**, all passing.
- `bun run build` — succeeded.
- `bun run test:e2e:full` — **295 passed, 0 failed, 0 flaky**.
- Final `created`-hook build: the onboarding spec passed 2/2 and the home axe
  route passed 1/1; the lifecycle change only removes a one-frame flash for a
  returning guest whose dismissal is already stored.
- axe — the home route is clean at 1440×1100 and 390×844, and a focused check on
  `.guest-welcome` is clean at both widths.
- 320px — no horizontal overflow; **Create a free account** and **Not now** are
  each 44px tall.
- Visual smoke — desktop, 390px and 320px screenshots reviewed.

## Authority and privacy impact

- No signing, payment, authority, crypto or moderation code changed.
- No account or chain data is read by the callout.
- The only persistence is the dismissal boolean in local storage; nothing is
  sent to a server and no analytics were added.

## Deployment

- Committed as `e4db6c0` (`feat(home): explain Hive to first-time guests`) and
  pushed to `origin/master`.
- Live build: **`20261202T101033Z-e4db6c0573e4`** at <https://banksia.io>.
- Deploy backup:
  `hurgenburgen:~/banksia-backups/banksia.io-20261202T101013Z.tar.gz`.
- Rollback:
  `./scripts/rollback.sh ~/banksia-backups/banksia.io-20261202T101013Z.tar.gz`.
- Live smoke at 1440, 390 and 320px: the callout is visible for a guest with
  both links, one `h1`, no horizontal overflow, 44px actions and no console
  errors; axe is clean at 1440px; **Not now** hides it and a reload keeps it
  hidden. The live build id matches the pushed commit.

## Remaining

- The copy is English-only; the scoped i18n workstream can move it to interface
  strings later.
- A richer “What is Hive?” page could reuse this entry point, but the existing
  `/about` page is the current destination.
