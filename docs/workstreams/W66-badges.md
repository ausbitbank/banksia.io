# W66 — Badge shelf

Date: 2026-11-23
Status: implemented, deployed and live-smoked

## Scope

A cached, fail-open badge client for PeakD and HiveBuzz, a curated credential
allowlist, and an author-selected badge shelf and detail dialog. Verification
is always issuer-based; nothing is self-claimed or editable.

## Sources

- **PeakD** — badge accounts are `badge-######` Hive accounts. A profile shelf
  already knows the up to six selected badge accounts from the theme, so each
  one is confirmed with the chain-native
  `bridge.get_relationship_between_accounts(badge, account)`; `follows: true`
  means the badge still applies. No third-party API or Worker proxy is used on
  profile views.
- **PeakD Studio picker** — to suggest badges the author has earned, the Studio
  paginates the public `condenser_api.get_followers` list and keeps
  `badge-######` accounts. This scan is cached for an hour and runs only while
  the author is editing a skin.
- Metadata for confirmed badge accounts is resolved with the existing cached
  `condenser_api.get_accounts` layer. Badges without a profile name or image
  are omitted.
- **HiveBuzz** — `https://hivebuzz.me/api/badges/<name>`; only `state: "on"`
  is earned. Descriptions are converted to plain text. The level image is
  `https://hivebuzz.me/api/level/<name>`.

Both sources are cached for one hour, deduplicated in flight, aborted on
navigation and fail open to an empty shelf. No badge request is made on post
pages or feeds.

## Security

- The profile path only asks the chain a yes/no follow question for the six
  badge accounts already encoded in the validated theme; arbitrary account ids
  and non-`badge-######` names are rejected.
- Badge images require HTTPS on a known image host; a broken or unknown image
  omits the badge.
- Badge descriptions are sanitized to plain text and rendered with `{{ }}`,
  never `v-html`.
- `src/data/badges/credentials.js` is the only source of “Verified”: NFT
  Showroom, Hive Learners, Lensy and Hive Verifieds. Every other badge shows its
  issuer without a check.

## Components

- `src/services/badges.js` — normalisation, direct membership confirmation,
  full follower pagination for Studio suggestions, HiveBuzz catalog/level and
  selection resolution.
- `src/data/badges/credentials.js` — curated credential allowlist.
- `src/components/theme/BadgeShelf.vue` — chips, issuer labels, keyboard
  detail dialog and `noopener noreferrer` issuer links.
- `src/components/theme/ProfileShelf.vue` — lazy badge resolution on the
  account page only.
- `src/pages/skinStudio.vue` — earned badge picker, level switch and preview.

## Follow-up — counts and level numbers (2026-12-09)

The first cut rendered HiveBuzz activity badges as a circular crop of a
`250x300` image. The count lives in the bottom strip of that image, so the chip
showed only the hexagon, the badge title and "HiveBuzz" — `Upvotes` had no
number and the level badge read as `HiveBuzz level / HiveBuzz`.

- `fetchHiveBuzzStats()` reads `/api/stats/<name>`, cached with the badge data.
  Activity badges get their real counter (`upvotes`, `posts`, `payout`, ...)
  and challenge badges keep their tier (`Lv 5`). The overall badge uses the
  stats `level` and is titled `Level 4`, not `HiveBuzz level`.
- Chips keep the whole badge image (`object-fit: contain`) and print the count
  as text: `Upvotes · 90.6K · HiveBuzz`. The dialog prints the full sentence
  (`90,631 upvotes made on HiveBuzz`).
- A showLevel-only profile now makes one stats request instead of loading the
  full badge catalog. If stats fail, the level badge is omitted rather than
  falling back to the unnumbered chip.
- Studio labels and the level toggle use the same values, so the picker,
  preview and published profile agree.

## Follow-up — unified picker and refresh (2026-12-09)

The Studio now uses one `BadgePicker` for both issuers instead of a single
multi-select menu:

- PeakD and HiveBuzz are separate sections with their own counts, hints,
  loading, empty and retry states. PeakD explains that its badges are badge
  accounts following the profile; HiveBuzz groups the level card with the
  activity and challenge badges.
- Every badge is a keyboard-operable selection card with image, title, issuer,
  count/tier and verification state. Selected badges sort first and the
  `n / 6 selected` counter is always visible.
- A search field filters by title, issuer, id or value.
- `Refresh` bypasses the one-hour cache and re-scans PeakD and HiveBuzz. The
  Studio also revalidates after the tab has been hidden for 15 minutes, so a
  newly awarded PeakD badge can appear without a manual refresh.
- The profile badge dialog has a `Refresh` action. It re-confirms selected
  PeakD memberships and refreshes HiveBuzz counts/level; new-badge discovery
  remains a Studio scan because a profile view must not paginate every follower.

## Verification

- `bun run lint` — clean for the badge files.
- `bun run test` — 140 files, 1,201 tests passing; the badge tests cover direct
  membership, full follow pagination, cache, HiveBuzz `state: "on"` filtering
  and sanitisation.
- `bun run build` and `bun run perf:check` — green.
- Chromium E2E with mocked chain reads — shelf, circle, dialog, sanitized
  description, issuer link, omitted unknown badge, Studio selection and no
  badge requests on a post page.
- The metadata Worker no longer carries a badge proxy route, so the badge shelf
  has no separate deployment step.
