# W186 — Content browser settings

Date: 2026-12-03
Status: implemented and verified locally
Scope: the Content browser widget's Configure dialog and feed-source model.

## Why

The Content browser exposed five overlapping source fields at once: a raw feed
reference, an account, an account feed type, a network sort and a community/tag.
The only hint about precedence was buried in the reference field, so it was easy
to fill the wrong field or wonder why a choice was ignored.

## Shipped

- New guided **Posts source** selector:
  - Network feed
  - My communities
  - One account
  - Community or tag
  - Paste a Hive path
- Only the fields for the selected source are shown.
- Changing source clears the inactive source fields so a stale value cannot
  override the new choice.
- A live summary line states what the card will show, for example
  `@ausbitbank · Feed`, `#hive-dev · Trending` or a pasted path.
- Display options are grouped below the source: count, list/compact/cards,
  inline body, sort switcher and auto-refresh.
- Added an explicit `sourceMode` setting so an empty account/path panel stays
  open while the user types. Existing layouts without it still infer the mode
  from the old fields.
- Account mode with an empty account now falls back to the signed-in account in
  the card's feed resolver.

## Files

- `src/components/dashboard/ContentBrowserSettings.vue`
- `src/components/dashboard/WidgetSettingsDialog.vue`
- `src/components/HomeTrendingPosts.vue`
- `src/services/dashboardEditing.js`
- `src/services/dashboardLayout.js`
- `e2e/dashboard.spec.js`

## Verification

- Targeted dashboard E2E for network, account, reference and community/tag
  settings — passed.
- Full dashboard suite — see the final run recorded with the merge.
- `bun run build` — succeeded.
- ESLint on changed files — clean.

## Remaining

- The card itself still shows the source in its header; a future “Change source”
  shortcut could open this dialog directly from the card.
- Short-form references remain part of the pasted-path mode; a dedicated
  “Short posts” mode could be added if that becomes a common default.
