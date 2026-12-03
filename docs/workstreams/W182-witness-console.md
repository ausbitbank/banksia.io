# W182 — Witness console and public witness page

Date: 2026-12-03
Status: implemented and verified locally

## Scope

Turn `/witness` from a settings form into an owner control panel for a Hive
witness, and add a read-only public witness page at `/witness/:username`.
Multi-witness fleet management is intentionally out of scope.

## Owner console (`/witness`)

### Status and alerts

- Active vote rank (disabled witnesses skipped) plus raw rank, approval, top-20
  cutoff, buffer above the cutoff or gap to enter, and nearest neighbours.
- Alert strip for signing disabled, missing/stale feed, feed deviation, missed
  slot, version behind majority, outside top 20, thin rank buffer, governance
  expiry, low RC and signing-key reuse.
- Browser alert opt-in with a test action. Alerts are checked while the tab is
  open; the page no longer claims background monitoring.

### Signing and price feed

- Live signing status, current producer, last confirmed block, head gap, next
  shuffle, schedule position, producer rewards in the last 24 hours, HP from
  those rewards and a 24-hour bar chart.
- Feed card with current rate, age, deviation from the Hive median, whether the
  feed counts toward the median, and a `feed_publish` form.
- Presets for Hive median, market price and the current feed, plus JSON and
  `cli_wallet` previews.
- Feed reminder interval stored per account.

### Rank, voters and earnings

- Direct voter count (bounded pagination), voter count change since the last
  local snapshot, public/vote-ask sharing, and a self-vote action.
- Existing voter-segment analysis and vote-impact calculator reused, defaulting
  to the owner's witness.
- Producer rewards for the loaded 7-day window, HP/HIVE/USD totals, daily bars,
  a 30-day estimate, optional monthly server cost, net/runway and CSV export.

### Security, governance and operations

- Signing-key safety: null key, account-key reuse, key shared with another
  witness, plus a "paste the node key" comparison.
- RC budget estimates for feed publishes, witness updates and witness votes.
- Authority risk card, signing-key rotation checklist and maintenance guidance.
- Witness votes cast, proxy state, governance-vote expiry, DHF vote summary and
  a single-operation governance-vote refresh.
- Witness description editor using posting metadata (`account_update2`).
- Version panel (running, schedule majority, hardfork vote, required
  witnesses), release link, optional RPC probe and a placeholder `config.ini`
  template.
- Incident runbook for signing disabled, key compromise, node down, stale feed
  and version drift.

### Settings

- Existing witness update/registration form retained.
- Median witness-property comparison with a "use network median" action.
- Account-subsidy pool explanation: the pool is a budget, not a fixed account
  count; budget/decay control refill, while the chain sets the real per-account
  RC cost.
- Changes-only diff above the transaction preview.

## Public page (`/witness/:username`)

- Status banner, rank/approval/cutoff, feed, version, signing and direct-voter
  count.
- Signing/schedule facts, witness description, URL and profile links.
- Vote/unvote with active authority, proxy guard, login state and share links.
- Health warnings and owner link back to the console.

## Data and authority

- New pure services: `witnessControl.js`, `witnessFeed.js`,
  `witnessEarnings.js`, `witnessMonitorHistory.js`, `witnessPreferences.js`.
- New lazy reads: `witnessData.js` for the witness schedule and RC stats, kept
  out of shared `chainData.js`.
- `feed_publish` is now recognised as an active operation and invalidates the
  witness cache. `proposals.js` gained a multi-proposal refresh builder.
- No private keys are stored or requested. Feed, witness update, vote, proposal
  refresh and description actions use the existing queue and fail-closed
  authority checks.

## Verification

- `bun run lint` — clean (the concurrent post/share-links work in this
  worktree emits one unrelated warning but the command exits successfully).
- `bun run test:fast` — 357 files / 3,336 tests passing at the last full run;
  the final witness, proposal and queue-authority slice passes after the last
  page edits.
- `bun run build` — succeeded.
- `e2e/witness-console.spec.js` — console panels, feed queue, public page,
  overflow at 1440/390 and axe WCAG A/AA at both widths.
- `e2e/witness-key.spec.js` — existing key dialog flow still passes.

## Limits

- Local history is browser-only and capped at 30 snapshots, at most one every
  six hours. Voter change is a count delta, not a full identity diff.
- Producer rewards are exact for the loaded history window; 30-day figures are
  estimates. A top-20 witness produces roughly 1,400 reward rows per day.
- The schedule shuffle position is advisory because the chain can reshuffle at
  the next boundary.
- Browser alerts only run while the tab is open. A 24/7 monitor still needs a
  server-side watcher or a tool such as Hive Witness Essentials.
- Disabled-witness rank is computed from the loaded witness list (top 300).
