# W218 — Hive Open Polls

Date: 2026-12-09
Status: implemented and verified locally
Protocol: <https://gitlab.com/peakd/hive-open-polls>

## Scope

Banksia can now display, vote on and create polls that use the shared
**Hive Open Polls** protocol: a normal post whose `json_metadata` carries
`content_type: "poll"`, the question, choices and timing, with votes sent as
`custom_json` operations under `id: "polls"`.

Decisions taken with the product owner:

1. Both interpretations are offered and displayed: one-account-one-vote
   (`number_of_votes`) and token-weighted (`tokens`).
2. Results come from the public PeakD indexer. Reading them is a per-account
   privacy setting, **on by default**, because the indexer learns which post and,
   through the voter list, which account is being read.
3. The article stays first on the post page. A poll badge in the hero links down
   to the poll card; the card sits after the body.
4. Short-form posts, the quick-look peek and feed cards all render or label polls.

## Protocol contract

- Definition keys: `content_type`, `version`, `question`, `choices`,
  `preferred_interpretation`, `token`, `end_time`, `max_choices_voted`,
  `allow_vote_changes`, `filters.account_age`, `ui_hide_res_until_voted`,
  `community_membership`.
- `end_time` is written as Unix seconds (the protocol); the reader also accepts
  ISO timestamps and the 3Speak `poll.options` / `poll.ends_at` duplicate.
- A vote is `custom_json` `{ poll, action: "vote", choices: [...] }` signed by
  the posting key. `choices: []` retracts a vote. Poll identity is the poll
  transaction id when known, otherwise the indexer's legacy `author/permlink`.
- Metadata is immutable by convention: an edit never rewrites an existing poll,
  and turning the panel off removes every poll key so other clients stop
  rendering a stale definition.

## Components

- `src/services/polls.js` — protocol constants, tolerant definition reader,
  composer normalisation and validation, metadata builder, vote operation,
  eligibility rules, result tallying, and the TTL-cached indexer reads.
- `src/components/pollCard.vue` — question, choices, result bars, countdown,
  selection limit, hidden-results rule, vote retraction and the privacy notice.
  Refreshes with `pollWhileVisible` and never blocks the article if the indexer
  is down.
- `src/components/PollFields.vue` — composer panel: question, choice list,
  interpretation, token, end time, choices per voter, hidden results, vote
  changes and minimum account age.
- `src/pages/post.vue` — hero **Poll** badge linked to `#post-poll`; card after
  the article body.
- `src/components/postPreview.vue`, `src/components/HomePostRow.vue` — poll
  badges on feed cards and compact rows.
- `src/components/PostPeek.vue`, `src/pages/ShortFormPost.vue` — poll card in
  quick look and on short-form post pages.
- `src/services/publish.js` — poll metadata in `buildPostMetadata`, with product
  and poll mutually exclusive because both own `content_type`.
- `src/services/drafts.js`, `src/pages/compose.vue` — draft field, edit
  hydration, checklist item, publish summary and mutual exclusion with products.
- `src/services/queue.js` — the `polls` namespace shows as “Poll vote”.
- `src/services/cacheInvalidation.js` — a signed poll vote clears the poll read
  cache.
- `src/stores/hive/state.js`, `src/components/settings.vue`,
  `src/i18n/messages/en.js` — the default-on “Show live poll results” privacy
  setting.

## Privacy and authority

- Voting uses the existing queue and posting-key flow. No new signing path and
  no active key.
- The indexer is contacted only when the privacy setting is on. With it off, the
  definition and vote controls still work; the post is voted against
  `author/permlink`, which the indexer also accepts.
- A failed indexer request resolves to no results, never an error page.
- The card states that a hidden result is hidden, and that a vote still goes on
  chain when results are unavailable.

## Verification

- `bun run lint` — clean (ESLint, theme tokens, ARIA labels, security sinks,
  documentation guard).
- `bun run build` — succeeded.
- `bun run test:unit` — **435 files, 4,155 tests passed**. New coverage lives in
  `tests/unit/polls.spec.js`: definition parsing (open keys, malformed input,
  3Speak nested options, Unix/ISO times), composer validation, metadata
  building, vote operation shape and retraction, eligibility, result tallying
  for both interpretations, indexer failure handling, the card's hidden-results
  and posting-key queue behaviour, and the panel's emitted fields. Publish
  integration covers product/poll exclusion and immutable poll definitions on
  edit.
- `bun run icons:subset` — added the new ligatures
  (`check_box`, `check_box_outline_blank`, `radio_button_checked`,
  `radio_button_unchecked`, and `poll` from the protocol literal).
- `bun run test:e2e -- e2e/polls.spec.js` — **2 passed**: the card renders after
  the article with the hero badge anchor, and results stay hidden until a vote.

## Remaining work

- Token-weighted polls display and create with `HIVE:HP`, `HE:<symbol>` and
  community tokens. The card uses the indexer totals; Banksia does not snapshot
  balances itself.
- Community-membership filters are read but not surfaced in the composer yet.
- No poll notifications or “polls you voted on” index.
