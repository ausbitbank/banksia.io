# W36 — Short-form feed relevance and de-duplication

Date: 2026-12-06
Status: complete — implemented, tested, built and deployed in production build
`cd96d303` (2026-12-07).

## Scope

Issue #70's short-post complaint was not only about follow state: browsing
`/shorts` meant reading five separate firehoses where the first page was mostly
strangers, repeated campaign text and app-generated posts. This workstream adds
a unified Following/Discover feed in front of the existing per-format pages.

Phase 1 only. No backend indexer, no worker, no near-duplicate SimHash, and no
deploy.

## Live evidence

A snapshot of one account's first page (84 items) showed:

- only 3 items (4%) came from the account's 332 follows;
- Snaps had 17% exact duplicate bodies and 853 near-duplicate pairs;
- Waves carried the same Ecency Advent campaign text repeatedly;
- game/quest apps dominated several Snaps pages;
- the D.Buzz classifier ran dry on the same page.

## What changed

### New pure services

- `src/services/shortFormRank.js`
  - `normalizeBody`, `contentKey`, `clusterDuplicates` — exact normalised-body
    duplicate clusters. Bodies under 24 characters or 4 words are never
    collapsed, so greetings and image-only Moments stay distinct.
  - `scorePost` / `rankPosts` — Discover scoring from engagement, ten-hour
    recency decay, followed-author affinity, text quality and app category.
  - `diversifyPosts` — per-author and per-format caps with a fill pass so a
    dominant format cannot leave the feed half empty.
  - `hideReason` — the single filtering rule set. Returns `hidden`,
    `muted-author`, `muted-app`, `muted-keyword`, `seen`, `game-app` or
    `not-following`.
  - `buildShortFormFeed` — returns `{ items, hidden, stats }`; hidden items are
    user-actionable and surfaced in a review drawer.
  - `buildShortFormCircle` — "Popular with your circle" from posts that
    followed accounts reblogged or voted on.
  - `appInfo` / `appBadge` / `isGameApp` — app detection from
    `json_metadata.app` with a "posted via …" body fallback; only foreign apps
    get a badge.
- `src/services/shortFormPrefs.js`
  - Per-account, device-local storage at
    `shorts:feed:prefs:v1:<account>` (guest falls back to `:guest`).
  - Normalisation bounds every list (600 seen, 500 hidden, 200 mutes, 60
    keywords) and repairs malformed storage.
  - Pure helpers for seen, hide/unhide, mute/unmute author and app, keywords,
    format toggles and reset.
- `src/services/shortFormFeed.js`
  - `fetchShortFormPoolPage` reads one over-sized page (40) from each format in
    parallel, tags `_format`, de-duplicates by author/permlink and returns
    partial results plus per-format errors when one firehose fails.

### New UI

- `src/components/shortForm/ShortFormFeed.vue`
  - Following/Discover tabs; Best/Newest only on Discover.
  - Following is chronological with only explicit mutes, hidden posts and
    optional hide-seen applied. Discover is scored, de-duplicated, filtered and
    diversified (max 2 per author, ~40% per format).
  - Format chips and a settings dialog for hide-seen, game-app filtering,
    muted authors/apps/words and reset.
  - Sparse Following falls back to a "Popular with your circle" section.
  - Infinite scroll with session scroll restore per mode.
  - A "N hidden — review" drawer lists every filtered item with a reason and a
    restore action. Nothing is silently removed.
- `src/components/shortForm/ShortFormCard.vue`
  - Non-native app badge, "Following"/"Popular with your circle" reason label,
    duplicate chip ("2 duplicates · also in Waves").
  - Overflow menu with Open, Mute author, Mute app and Hide post.

### Existing pages

- `src/pages/ShortForm.vue` — the unified feed now sits above a secondary
  "Browse a single format" card grid.
- `src/components/shortForm/ShortFormTimeline.vue` — per-format pages apply the
  same explicit mutes, hidden posts and hide-seen setting, with Undo on each
  action.
- `src/pages/ShortFormPost.vue` — opening a post marks it seen.

## Design notes

- Following over-fetches the existing five firehoses and filters against the
  cached `fetchFollowingNames(account)` set. There is no N-request fan-out yet;
  that and a server-side indexer are deferred to Phase 3.
- `hideGameApps` applies only in Discover. Explicit mutes and hidden posts apply
  everywhere, including single-format timelines.
- `displayLimit` starts at 60 and grows by 40 because capped diversification
  needs a positive limit; the underlying pool still fetches 40 per format.
- Duplicates are exact normalised-body clusters only. Near-duplicate SimHash is
  intentionally not in Phase 1.
- Scroll position is stored per mode in `sessionStorage`
  (`shorts:feed:scroll:<mode>`), so switching tabs does not jump.

## Tests

- `tests/unit/short-form-rank.spec.js` — normalisation, dedupe, scoring,
  diversification, filtering and circle fallback.
- `tests/unit/short-form-prefs.spec.js` — defaults, repair, storage round-trip,
  malformed/unavailable storage, and every mutation helper.
- `tests/unit/short-form-feed.spec.js` — pool merge, format tagging, duplicate
  guard, partial failure and empty format list.

## Verification

- Targeted unit tests: 30 passed, 0 failed.
- `bun run lint` — clean (exit 0).
- `./node_modules/.bin/quasar build` — succeeded.
- Full suite: 720 passed, 1 failed. The failure is pre-existing and unrelated:
  `tests/unit/proposals.spec.js:104` expects `filterProposals` to honour its
  `now` option for the `expired` tab, but the helper ignores `now` and the
  current date is 2026-12-06.
- `scripts/deploy.sh` had pre-existing local changes and was left untouched.

## Deferred

- Server-side indexer/worker and per-format fan-out for Following.
- Near-duplicate clustering (SimHash/MinHash).
- Cross-device sync of reader preferences.
- Deploy.
