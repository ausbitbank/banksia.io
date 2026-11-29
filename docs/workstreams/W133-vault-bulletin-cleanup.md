# W133 — Reuse and clean up Vault bulletin comments

Date: 2026-11-29
Status: implemented and verified

## Why

`@ausbit.vsc/banksia-vault` accumulated six bulletins in two days (seq 1–6) even
though only the newest one carried the live grant. Every issuance posted a new
comment, and the auto-issuer could queue another full bulletin while the previous
one was still indexing. That grows chain state, spends RC on redundant pointer
writes and comments, and leaves a noisy container thread.

## Shipped

### Reuse the current bulletin comment

- The creator dashboard reuses the current bulletin permlink when the current
  manifest was authored by the same account. It edits that comment in place with
  a higher inner `seq` and **skips the `account_update2` pointer write**, because
  the pointer already names the permlink.
- When the current bulletin belongs to another signer (for example a relay), the
  dashboard posts a new comment and updates the pointer.
- The relay reuses its own current manifest permlink the same way and falls back
  to a new comment only when the previous manifest was deleted or never existed.
- The inner signed `seq` is authoritative. `nextBulletinSequence` and the relay's
  `nextSeq` now read the comment metadata before falling back to the permlink
  suffix, so an edited permlink cannot reset the sequence.

### Delete superseded comments

- `planVaultCleanup` (website) and `planRelayCleanup` (relay) identify safe
  deletions: same blog/period, authored by the deleting signer, not the current
  manifest/part/shard, no replies, no votes, and optionally older than a grace
  window.
- The dashboard adds **Delete old bulletin comments**. It queues
  `delete_comment` operations for creator-authored obsolete comments and keeps
  the pointer target.
- The relay deletes its own superseded manifests/parts/shards after a publish and
  on an hourly cycle with a 15-minute grace. If a creator manifest is newer, the
  relay may also delete its own latest comment as superseded.
- `banksia-vault-relay cleanup` runs the relay pass immediately for an operator.
- Old periods are never deleted: they carry the archive keyring and grants.
  Comments with replies or votes are skipped because Hive refuses or weakens
  those deletes.

### Stop duplicate auto-issues

`shouldAutoIssue` now accepts a hold window. After a successful issue the
dashboard waits at least 60 seconds (or twice the configured batch interval)
before auto-issuing again, so pending rows that have not indexed yet cannot
produce a second full bulletin.

### Companion comments

Companion parts already reuse deterministic `<post>-vault-N` permlinks, so a
re-encrypt edits the existing parts in place. The spec now documents this.

## Verification

- `bun run test:unit` — 2,624 tests pass.
- `bun run lint` — clean.
- `bun run build` — succeeds.
- Vault e2e — 17 tests pass.
- Relay `npm run typecheck` and `npm test` — 69 tests pass.
