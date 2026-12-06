# W205 — First-paint and reader pass

Date: 2026-12-06
Status: implemented, verified locally (build + targeted E2E)
Scope: `/` consent prompt, dashboard presets, home post-row images and the
keyboard skip link.

## Why

A mainstream-readiness review flagged three first-impression issues:

- the analytics consent prompt mounted immediately and was the measured LCP
  element on `/`, so a first-time visitor saw a consent question as the largest
  thing on the page;
- every dashboard preset was dense, with no low-pressure reading option for
  visitors who are not trying to trade, run a witness or manage keys;
- home post-row covers rendered as blank slots while loading and stayed broken
  when a cover URL failed.

There was no signing, payment, authority, crypto or moderation change.

## Shipped

### Consent prompt off the LCP path

- `AnalyticsConsent` no longer mounts on load. It reveals on the first sign of
  intent — `pointerdown`, `keydown` or `wheel` — so the page's own content owns
  the first paint. Analytics remains consent-gated, so waiting cannot send
  anything early.
- The listeners are removed on reveal and on `beforeUnmount`.
- `e2e/perf.spec.js` now records the LCP element and asserts that the home LCP
  is not `.analytics-consent`.
- `e2e/consent.spec.js` asserts the prompt is absent before interaction and
  still appears, remembers Essential only and stores Allow.

### Reader dashboard preset

- Added a `reader` preset to `DASHBOARD_PRESETS`: eight trending posts in a
  list plus the news digest and community spotlight. No wallet, network or
  governance chrome, and no account-only widgets.
- It appears first in Customise → Layouts and is listed in the setup prompt.
- `tests/unit/dashboardLayout.spec.js` asserts its widget set and that none of
  its widgets require an account.

### Home post-row image states

- `HomePostRow` uses the `q-img` loading slot for a token-coloured skeleton and
  the error slot for a stable image fallback. The shimmer is disabled under
  `prefers-reduced-motion`.

### Skip-link contrast

Triggering the consent prompt with Tab exposed a real WCAG contrast failure in
the keyboard skip link: `a:link` (specificity 0,1,1) overrode `.skip-link`
(0,1,0), so the link used the link colour on the primary background. The rule is
now `a.skip-link`, which wins and uses the paired `--c-on-primary` token.

## Verification

- `bun run lint` — ESLint clean for changed files; theme-token and ARIA label
  checks clean. (One pre-existing unused-variable warning in
  `src/services/market.js` is unrelated.)
- `bun run test:fast` — 404 files, 3,788 tests passed (52 slow/skipped). This
  caught a missing `auto_stories` icon in the subsetted Material Icons font, so
  the Reader preset uses the existing `menu_book` glyph.
- `bunx vitest run tests/unit/dashboardLayout.spec.js` — 37 passed.
- `bunx vitest run tests/unit/dashboardGrid.spec.js
  tests/unit/dashboardPrefs.spec.js tests/unit/dashboardWidgets.spec.js` —
  51 passed.
- `bun run build` — succeeded, including the home snapshot, changelog, feed and
  sitemaps.
- `e2e/consent.spec.js` — 2 passed.
- `e2e/perf.spec.js` — 2 passed. Home LCP is now `wrapped-banner__text`
  (3,200 ms on the slow-4G profile), not the consent panel.
- `e2e/dashboard.spec.js -g "masonry presets collapse to one column on mobile|
  offers the new account"` — 2 passed.
- `e2e/core.spec.js -g "shows the login key guide|keyboard shortcuts open
  help"` — 2 passed.

## Known limits

- The consent prompt is intent-driven only. A visitor who never interacts is
  never asked, which is acceptable because no analytics are collected without
  consent. If a passive opt-in prompt is wanted later, it must not become an LCP
  candidate again.
- The Reader preset is one of several templates; the public guest default still
  shows the broader dashboard.
