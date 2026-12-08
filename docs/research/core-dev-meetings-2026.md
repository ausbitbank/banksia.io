# Core dev meetings 2025–2026 — what is usable in Banksia

Date: 2026-12-08
Status: **research only**. No runtime, route, schema or authority change.
Base: `7cad2a77` (`docs: record the final W215 build`).
Sources: the monthly `@howo` core dev meeting posts and the live OpenAPI
documents served by `api.syncad.com`.

This brief answers one question: **which recent core-team developments are
worth adopting in Banksia, and in what order?** Every endpoint named below was
requested from the public node or read from its served OpenAPI document; every
Banksia capability was checked against the local source. Nothing here
authorises implementation. The committed slices are recorded in
[`W216`](../workstreams/W216-core-dev-follow-ups.md).

---

## 1. What was actually readable

Only five meetings in the recent run carry a written summary. The rest are
video-only posts, so their content is not recoverable from the blog alone.

| Meeting | Published | Written content |
| --- | --- | --- |
| #86 | 2026-12-07 | Full summary: quantum, lite accounts, `delegate_rc`, HAF apps, Magi, Wax |
| #85 | 2026-11-12 | Full summary: lite accounts API, HAF REST, FYP, API speedups, Denser |
| #84 | 2026-09-08 | Video only |
| #83 | 2026-08-05 | Video only |
| #82 | 2026-07-06 | Video only |
| #81 | 2026-06-02 | Video only |
| #80 | 2026-05 | Full summary: recurring-HBD HAF app, haf-stats/FYP, Velocity, Magi |
| #79 | 2026-04 | Full summary: HiveMind sync, K6, TVL, V2V |
| #78 | 2026-03-02 | Full summary: `ConvertDHFProposal`, Wax/Beekeeper size, image proxy |
| #75–#77 | 2025-11 → 2026-01 | Video only |

Live API documents checked on `https://api.syncad.com`:

| Service | Path | Status |
| --- | --- | --- |
| Lite accounts | `/lite-api/` | 200, OpenAPI 3.1, v1.0.0 |
| Hivemind REST | `/hivemind-api/` | 200 |
| Block explorer | `/hafbe-api/` | 200 |
| Network stats | `/haf-stats-api/` | 200 |
| Balance tracker | `/balance-api/` | 200 |
| HiveSense | `/hivesense-api/` | 200, already used by `src/services/hiveSense.js` |

The FYP service is described in the meetings as part of the HAF API node
bundle, but no public path was found on the nodes probed (`api.syncad.com`,
`api.hive.blog`, `api.openhive.network`, `techcoderx.com`). Treat it as
available-on-request rather than shipped.

---

## 2. Lite accounts — the headline opportunity

Meeting #85 says lite accounts are in testing with the API on `api.syncad.com`;
#86 describes the model: no RC, second-layer signatures, a gate broadcasts and
pays RC, and Denser supports them. The live spec fills in the details:

- A lite account is addressed as `did:lite:<name>`. A **gate** (an L1 account)
  broadcasts posts on its behalf and pays the RC.
- Posts render in **native mode**: the author is the `did:lite:` identity, and
  reputation is derived from L1 votes on posts the lite account attested.
  Replies and communities work the same way.
- The read surface is a `lite.*` JSON-RPC family, 20 methods, including
  vote-free variants: `lite.get_post_v2`, `lite.get_discussion_v2`,
  `lite.get_ranked_posts_v2`, `lite.get_account_posts_v2`.
- Identity and social reads: `lite.get_profile`, `lite.get_following`,
  `lite.get_followers`, `lite.get_follow_count`, `lite.account_notifications`,
  `lite.unread_notifications`, `lite.list_all_subscriptions`,
  `lite.get_community`, `lite.list_subscribers`, `lite.list_community_roles`,
  `lite.lookup_accounts`.
- `lite.get_info` is a capability probe listing the modes and methods a node
  serves. The `lite_social` extension (follows, mutes, communities,
  notifications) is optional per node.

Why this matters here: Banksia's onboarding is constrained by Account Creation
Tokens and the no-active-key rule (`docs/account-creation-plan.md`). A lite
account sidesteps both. The use case the core team names — "leave a comment on
a website as a guest and claim that identity later" — is exactly the shape of
the Banksia comment composer and claim wizard.

What is **not** proven yet:

- The claim/upgrade mechanics from a `did:lite:` identity to an L1 account.
- Gate availability, rate limits, and who operates the reference gateway.
- Whether a lite identity can be recovered or moved between browsers.
- Moderation semantics: gates can edit a post before attestation, and a gate's
  own reputation is replaced by the lite author's verdicts.

These are the questions to put to blocktrades before any write path is built.

---

## 3. HAF REST surface

Hivemind and the HAF apps now expose REST APIs, and #85 explicitly mentions
"an option to get discussions without vote data for lighter responses". The
public specs back this up.

| Endpoint | What it gives Banksia |
| --- | --- |
| `hivemind-api /posts/{author}/{permlink}/header` | Header-only post fetch for feed rows and previews |
| `hivemind-api /posts`, `/posts/{a}/{p}`, `/posts/{a}/{p}/replies`, `/posts/{a}/{p}/discussion` | Post and thread reads without the `bridge.*` method surface |
| `hivemind-api /posts/{a}/{p}/votes`, `/blog/votes`, `/blog/reblogs` | Fetch vote state separately from content, so lists can skip it |
| `hivemind-api /search/posts`, `/tags/trending`, `/accounts/{name}/pending-author-rewards`, `/pending-curation-rewards` | Search, trends and pending reward panels |
| `hafbe-api /witnesses/{name}/votes/history` | Witness vote-change-by-cause chart (there is none today) |
| `hafbe-api /hardforks`, `/hardforks/{block}` | A hardfork history page (there is none today) |
| `hafbe-api /accounts/{name}/authority`, `/proxy-power` | Authority and witness-proxy power views |
| `hafbe-api /accounts/{name}/operations/comments/{permlink}` | Comment operation history for a post |
| `hafbe-api /hbd/status` | Authoritative HBD supply and interest-rate history |
| `hafbe-api /proposals/{id}/votes/history`, `/proposals/votes` | Per-proposal vote history and current votes |
| `hafbe-api /transaction-statistics`, `/operation-type-statistics`, `/total_wallet_addresses` | Network charts |
| `haf-stats-api /account/{name}/rc-footprint`, `/rc-footprint-timeline`, `/financial-summary`, `/content-stats`, `/dapp-footprint`, `/community-activity` | New account-page panels: RC cost, DApp usage, financial summary |
| `haf-stats-api /network/top-accounts`, `/rc-utilization`, `/hp-distribution`, `/daily-active-users` | Network and holder views |
| `haf-stats-api /witnesses/missed-blocks` | Witness reliability cross-check |

Banksia already lists `https://api.syncad.com` in `src/services/hiveNodes.js`
and reads HiveSense from it, so adopting these is an adapter in
`src/services/api.js`, not new infrastructure.

---

## 4. `delegate_rc` becomes a real operation

Meeting #86: account history will now contain the RC delegation that actually
took effect, extracted from the `custom_json` and inserted immediately after it
in the same transaction, as the operation that becomes native after the next
hardfork. The block API still returns the original transaction, so signatures
remain valid.

Banksia currently creates RC delegations as the `rc` custom_json in
`src/services/accountDelegation.js`, labels them in `src/services/queue.js` and
reads them in `src/services/delegations.js`. After the hardfork, history
consumers can see both the `custom_json` and the injected operation. The work
is to:

- avoid double counting when both shapes appear in one history row set;
- show the new operation in `/delegations` with timestamps;
- keep accepting expiry-related shapes, which the meeting says are still being
  decided (a virtual op for expiries was proposed but deferred).

---

## 5. Magi L2

Meeting #86 reports vault rotation live (TSS regeneration every two weeks,
manual for now), proof-of-authority node joining, an EVM bridge for ETH + USDC
using ZK proofs on Succinct's prover network (~5 cents per swap), a five-asset
DEX paired against HBD, and refund/escrow for funds sent to the wrong place. A
feature freeze and audit phase is underway.

Banksia already reads Magi DEX pools and token balances for prices in
`src/services/magi.js` and has `/magi`. The gaps worth closing:

- `/swap` only routes through third-party aggregators (Swapzone, SimpleSwap,
  ChangeNOW, Changelly). A Magi route (HBD pairs, visible escrow/refund policy)
  would be the only in-app self-custody option.
- The `/magi` page does not show vault rotation, bridge status or the audit
  phase. Those are the questions an explorer reader actually has.
- The DEX's refund/escrow behaviour is a UX story Banksia can surface honestly
  instead of hiding behind a quote.

---

## 6. Moderation audit log

Meeting #85: a new HiveMind table logs every mod action (mute, unmute, pin, set
role) with three endpoints (log, per account, moderator activity), no
performance impact because mod actions are rare.

Banksia has `src/services/communityModerationAnalytics.js` and `/moderation`,
but no "who changed what, when" trail. This is a small, high-trust addition to
community management and aligns with the transparency posture in
`docs/SECURITY.md`.

---

## 7. Encrypted content and post-quantum

Two separate threads:

- Meeting #80: howo is drafting a design doc for encrypted on-chain paid
  content (Patreon/Substack style, paid in HBD). Banksia Vault already
  implements AES-256-GCM with P-256/HKDF wrapping over on-chain posts
  (`src/services/vaultCrypto.js`, `vaultCompose.js`, `vaultEnvelope.js`).
  Aligning the envelope with the upstream design would make Vault posts
  readable by other clients and is the strongest content moat available.
- Meeting #86: the team agreed there is no imminent quantum threat, but optional
  post-quantum keys are a good marketing point; PQ signatures are larger and
  would cost more RC, so they would be used for important operations rather
  than votes. Bartek noted memo/data encryption with PQ algorithms is client
  side and needs no hardfork.

The actionable part today is the client-side one: memo and Vault payload
wrapping with a post-quantum hybrid KEM, presented as "quantum-ready" without
claiming on-chain PQ signatures. Banksia has `src/services/memoEncryption.js`
and Vault key wrapping to extend.

---

## 8. Explorer parity items

Meeting #86 lists block-explorer work that Banksia mostly does not have:
witness vote changes by cause, hardfork history, top holders (liquid +
savings), HBD paid per proposal, a VESTS ↔ HP/HBD converter, governance weight,
bulk CSV lookup and an HBD health chart (debt ratio, market-cap share, savings
rate). Items Banksia already covers and should not rebuild: order book,
HBD peg/haircut model (`src/services/hbdPeg.js`), DHF ledger
(`src/services/dhfLedger.js`), network health and node pages.

---

## 9. Feed, search and wallet depth

- **FYP**: algorithm 1.4.1 (48-hour candidate pool, configurable weights,
  skips posts the reader already voted on) is the default on fresh HAF nodes.
  It is a plausible optional "For you" tab in `/front`, but the endpoint must
  be confirmed first.
- **HiveSense**: author and time-range filters are on the test API, with
  tag/community/category in progress. `src/services/hiveSense.js` already
  exposes search; adding filters to `/search` is contained work.
- **Wallet depth**: the block explorer now shows full/partial balance breakdown
  (open orders, pending conversions, savings under withdrawal, escrow) and
  incoming/outgoing RC delegations with timestamps. Banksia has
  `WalletPendingPanel.vue`; check what it already covers before adding.
- **Shop/POS**: meeting #80 describes a HAF app for HBD recurring transfers with
  an endpoint that answers "is this invoice paid, how many failures". Banksia
  already scans `transfer` and `fill_recurrent_transfer` memos in
  `src/services/shopOrders.js`; the endpoint would remove history walking, not
  add a capability.

---

## 10. Watch list

Not work now, but things that will bite if ignored:

- **`ConvertDHFProposal`** (#78): under the haircut, proposals pay HIVE with a
  `converted_hive` field. `src/services/proposals.js` and
  `src/services/dhfLedger.js` assume HBD; the change is intended to be
  downstream-compatible but needs a test.
- **`delegate_rc` operation ids**: a new history row type and an expiry
  decision still pending offline.
- **PQ keys**: optional account security setting in a future hardfork; larger
  signatures imply bigger blocks and higher RC.
- **Image proxy** (#78): swapping `images.hive.blog` for another host breaks
  same-origin protections and exposed SVG XSS. If `src/services/imageHost.js`
  gains a new default, keep the CSP and sanitisation story.
- **Denser replacing Condenser** (#85/#86): changes hive.blog behaviour and
  ecosystem links; nothing to build.
- **Wax size** (#78/#86): cut to under 0.5 MB. Not relevant; Banksia signs with
  `hive-tx`.

---

## 11. Opportunity ladder

| # | Slice | Real gap | Effort | Risk | Verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | Lite-account read + guest comment spike | No zero-cost identity path; every comment needs an L1 account and RC | M | Medium | **Do first** |
| 2 | HAF REST adapter (vote-free reads, witness/hardfork endpoints) | `bridge.*` payloads and missing history pages | M | Low | **Do second** |
| 3 | Hardfork readiness (`delegate_rc`, `ConvertDHFProposal`) | Silent double counting or wrong payout asset after the fork | S | Low | **Do before the fork** |
| 4 | Moderation audit trail | No accountability view for community mod actions | S | Low | Recommended |
| 5 | Magi route in `/swap` + bridge/vault status on `/magi` | Only third-party routes; L2 state invisible | M/L | Medium | Recommended |
| 6 | Vault envelope alignment + PQ memo wrapping | Vault is single-client; no quantum story | M | Medium | Optional |
| 7 | Explorer parity pages | Missing charts/holders/hardfork/converter | S each | Low | Optional |
| 8 | FYP tab + HiveSense filters | Ranking is local-only; search has no time/author filter | S/M | Low | Optional |

Effort: S ≤ 1 day, M ≤ 1 week, L > 1 week of focused work.

---

## 12. Recommendation

The first three slices are committed as
[`W216`](../workstreams/W216-core-dev-follow-ups.md):

1. **Lite accounts**: probe, render and prototype the guest path without a
   broadcast until the gateway questions are answered.
2. **HAF REST adapter**: vote-free post/thread reads plus the witness vote
   history and hardfork pages.
3. **Hardfork readiness**: `delegate_rc` dual-shape handling and
   `ConvertDHFProposal` payout assets, tested on testnet.

Everything else stays in this brief until an owner picks it up.

## Sources checked

- `https://banksia.io/@howo/core-dev-meeting-86-if-you-are-worried-about-quantum-watch-the-core-team-talk-about-it`
- `https://banksia.io/@howo/core-dev-meeting-85`
- `https://banksia.io/@howo/core-dev-meeting-80`
- `https://banksia.io/@howo/core-dev-meeting-79`
- `https://banksia.io/@howo/core-dev-meeting-78`
- `https://banksia.io/@howo/core-dev-meeting-75` through `-84` (video-only)
- `https://api.syncad.com/lite-api/`, `/hivemind-api/`, `/hafbe-api/`,
  `/haf-stats-api/`, `/balance-api/`, `/hivesense-api/`
