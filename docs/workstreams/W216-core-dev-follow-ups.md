# W216 — Core dev meeting follow-ups: lite accounts, HAF REST and hardfork readiness

Date: 2026-12-08
Status: **in progress**. Slice 3 (hardfork readiness) shipped; slices 1–2 remain
planned. Read paths only — no route or authority change.
Base: `7cad2a77` (`docs: record the final W215 build`).
Research: [`docs/research/core-dev-meetings-2026.md`](../research/core-dev-meetings-2026.md).

## Why

The core dev meetings published between March and December 2026 shipped three
things Banksia can use without waiting on a hardfork: the lite-account identity
model, REST variants of the Hive APIs with vote-free responses, and a HAF-side
fix that puts RC delegations into account history as a real operation. The same
run also flagged two hardfork changes that will silently corrupt values we
display if we are not ready for them.

This workstream covers the three highest-value slices. The rest of the research
(block-explorer parity, Magi routes, the moderation audit trail, Vault envelope
alignment, post-quantum memo wrapping) stays in the brief until it is picked up.

## Slice 1 — Lite-account read and guest-comment spike

**Goal:** prove a reader can participate in a thread with a `did:lite:` identity
and no L1 account or RC, and that a later claim can be offered.

Scope:

- Add a `lite.*` client (host selection from the beacon feature list with a
  static fallback, same pattern as `src/services/hiveSense.js`) and use
  `lite.get_info` as the capability probe.
- Render native-mode posts from `lite.get_ranked_posts_v2`,
  `lite.get_discussion_v2` and `lite.get_post_v2` in the existing post and
  comment components, including the vote-free distinction.
- Add a "Continue as guest" entry point to the comment composer on the post
  page, generating and storing a local lite identity. **No broadcast** until the
  gateway questions below are answered.
- Link the upgrade story to the existing claim flow
  (`src/pages/claimAccount.vue`, `src/pages/claim.vue`) behind a feature flag.
- Fall back cleanly when a node does not advertise the `lite` methods.

Acceptance:

- A post thread containing lite authors renders without errors and links to a
  lite profile view.
- `lite.get_info` failure leaves the app on the current behaviour with no
  console errors and no retry loop.
- No key material leaves the browser; no new signing path is introduced.

Open questions for the core team (blocking the write path):

- How does a `did:lite:` identity claim or upgrade to an L1 account?
- Who operates the reference gateway, and what are its rate limits and
  attribution rules?
- Can a lite identity be recovered or moved between browsers/devices?
- What are the moderation semantics when a gate edits a post before attestation?

## Slice 2 — HAF REST adapter

**Goal:** stop paying for vote data in list reads and add the two history pages
the explorer is missing.

Scope:

- Extend `src/services/api.js` with a typed REST helper for `api.syncad.com`
  paths: `/hivemind-api/`, `/hafbe-api/`, `/haf-stats-api/`, honouring the
  existing timeout, retry and cooldown behaviour.
- Use `hivemind-api /posts/{a}/{p}/header` for feed rows and previews, and
  `/posts/{a}/{p}/votes` where votes are shown on demand instead of in the list
  payload.
- Add a hardfork history view from `hafbe-api /hardforks`.
- Add witness vote-change-by-cause using `hafbe-api /witnesses/{name}/votes/history`
  on the witness page; keep the existing analytics intact.
- Use `hafbe-api /hbd/status` as a cross-check for the `hbdPeg.js` model, not a
  replacement.
- Keep JSON-RPC as the fallback when a REST route is unavailable.

Acceptance:

- Feed and thread reads succeed through REST and fall back to `bridge.*` when
  the REST host is down.
- `/hardforks` lists activation blocks and links to the block page.
- Witness vote history renders with cause categories and a no-data state.
- No change to write paths.

## Slice 3 — Hardfork readiness

Status: **implemented** (HBD and HIVE payouts; `delegate_rc` recognition).

**Goal:** be correct on the first block after the next hardfork.

Scope:

- Account history and `/delegations` recognise the injected `delegate_rc`
  operation as well as the `rc` custom_json, without double counting when both
  appear in one transaction. Keep the existing queue labelling.
- Tolerate an expiry-related shape (virtual op or extension) without breaking;
  the core team has not settled this yet.
- Accept HBD or HIVE payout assets from `ConvertDHFProposal`, including the
  converted-Hive field, in `src/services/proposals.js` and
  `src/services/dhfLedger.js`. Do not assume HBD.
- Add scoped tests against a testnet node reflecting both pre- and post-fork
  shapes.

Acceptance:

- A history window containing both the custom_json and the injected operation
  shows one RC delegation, with a timestamp.
- A proposal paid in HIVE under the haircut displays the correct asset and
  amount, and the DHF ledger totals stay consistent.
- Tests cover the pre-fork and post-fork row shapes.

## Non-goals

- No broadcast through a lite gateway in this workstream.
- No new global feed ranking; FYP stays in the research brief.
- No Magi swap routing, no Moderation audit UI, no post-quantum work.
- No change to key handling, signing authority or the queue model.

## Authority and privacy impact

- Slice 1 introduces a local, non-chain identity. It must be clearly presented
  as browser-local, must not be sold as an account, and must not be able to
  sign L1 actions.
- Slices 2 and 3 are read-only, apart from the existing RC delegation flow,
  whose operation shape is unchanged.

## Files

- `src/services/api.js`, `src/services/hiveNodes.js`, `src/services/beacon.js`
- `src/services/hiveSense.js` (pattern reference), new `src/services/liteAccounts.js`
- `src/components/post/` comment components, `src/pages/post.vue`,
  `src/pages/claimAccount.vue`, `src/pages/claim.vue`
- `src/services/delegations.js`, `src/services/accountDelegation.js`,
  `src/services/queue.js`
- `src/services/proposals.js`, `src/services/dhfLedger.js`
- `src/pages/votes.vue`, `src/components/witness/WitnessAnalytics.vue`
- `src/services/hbdPeg.js`
- New tests under `tests/unit/` for the REST adapter and payout parsing;
  component coverage for the lite-author rendering and the hardfork pages.

## Verification plan

- `bun run lint`
- `bun run test:affected` during work, `bun run test` before the PR
- `bun run build`
- `bun run test:e2e -- e2e/<affected spec>` and axe at 1440px and 390px
- Testnet confirmation for the post-fork history and payout shapes
- Live smoke after deploy: REST fallback, hardfork page, witness vote history

## Remaining work

Everything in the research brief outside these three slices, in particular:
FYP ranking, HiveSense filters, Magi swap routing and bridge status, the
moderation audit trail, Vault envelope alignment
([brief](../research/encrypted-content-standard-alignment.md)), post-quantum
memo wrapping, and the block-explorer parity pages.
