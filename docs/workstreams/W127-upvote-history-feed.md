# W127 — Upvote history, direction parity and a post feed

Date: 2026-11-29
Status: implemented in the worktree

## Scope

Make the vote-history transparency surface work in both directions. The
existing `/@:username/downvotes` page becomes a shared vote-history page, a new
`/@:username/upvotes` route renders the same analytics for upvotes, and both
routes can show received or given votes for any account. A post-feed mode turns
the filtered targets into readable post previews.

## Routes and components

- `/@:username/upvotes` — new, `pages/votes.vue` with `kind: 'up'`.
- `/@:username/downvotes` — same component with `kind: 'down'`; existing output
  and class names are preserved.
- Account header gains an `upvotes` tab next to `downvotes`; the narrow-screen
  tab grid now wraps in groups of five (and multiple groups when the tip tab is
  present).
- Command palette gains an `Upvotes` account jump.
- nginx and the metadata Worker reserve the `upvotes` sub-path.

## Behaviour

- Direction toggle is available on both routes for any account, not only the
  viewer's own account. Received reads rows where the account is the author;
  given reads rows where the account is the voter.
- `votesFor()` selects the signed weight (`< 0` for downvotes, `> 0` for
  upvotes). The history loader now keeps both signs in one cached read.
- `upvotesFor()` and `withVoteValues(..., { kind: 'up' })` reuse the existing
  weight/valuation math. Upvote estimates use the current voting manabar;
  downvote estimates keep the HF21 pool rule.
- `annotateVoteImpact()` is direction-aware: an upvote contributes the same
  `|rshares| / net_rshares` share of the post payout that a downvote removes.
  A vote replaced by the opposite direction is `offset`; a vote missing from
  `active_votes` is `inactive`; post-payout votes remain signals.
- Upvote pages relabel the financial panel as reward contribution, keep the
  timing, age, hour, voter-week heatmap, top voter/target panels and support
  patterns, and hide the downvote coordination card.
- `Compare with earnings` uses `compareVoteToRewards()`: upvotes show the share
  of actual author rewards contributed, downvotes keep the counterfactual
  reduction.
- A prominent segmented control row under the header selects Upvotes/Downvotes,
  Received/Given and Table/Post feed. The active choice is filled and the
  remaining choices are outlined, so the current direction is unambiguous. A
  viewing line repeats the active combination in plain language.
- A `View` selector switches between the audit table and a post feed. The feed
  hydrates filtered target posts through the existing bounded `get_content`
  cache, de-duplicates one card per target and orders by the newest matching
  vote. `post-preview` renders each card.
- Query parameters gain `dir=received|given` and `view=table|feed`; saved views
  include both. Existing filter parameters are unchanged.

## Authorities and privacy

- Read-only. No new signing, queue items or chain writes.
- Received and given vote history is public chain data. The previous
  own-account-only restriction on the Given view was a UI choice, not a data
  boundary; this change makes the public data consistently reachable.
- Local ignored voters, notes, tags, watchlists and saved views remain
  device-local and scoped to the signed-in account.

## Verification

| Check | Result |
| --- | --- |
| `bun run lint` | clean; theme token check clean |
| `bun run test:fast` | **263 files / 2,423 tests** passed, 48 slow-tagged skipped |
| `bun run build` | green |
| `e2e/moderation.spec.js` + axe | upvotes, downvotes and both a11y routes **5/5 green** |
| Full `bun run test` | 2,471 passed; 8 pre-existing `blog-directory-worker` failures caused by the uncommitted `wrangler.jsonc` KV/route removal in the same worktree, not this change |

## Known limits

- History vote rows still carry only signed weight. Dollar values remain exact
  only when the target post and the voter's current `active_votes` entry are
  readable; otherwise they are labelled estimates.
- The feed hydrates at most the existing `DOWNVOTE_TARGET_CAP` (500) target
  posts per pass and shows a missing-target count while hydration runs.
- The account header now has ten default tabs; narrow screens use rows of five,
  and the tip page is the only view that may add an eleventh tab.
