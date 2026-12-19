# Banksia roadmap

Last updated: 2026-12-19

This is the active roadmap. It lists the current state, the work that is still
open and the principles that constrain it. Delivered work and its verification
records live in [`docs/workstreams/`](workstreams/README.md); the index there is
the canonical implementation history.

## Current state

### Deployment

| Surface | State |
| --- | --- |
| **Apex SPA** | Live at <https://banksia.io> from `master`. <https://hive.ausbit.dev> permanently redirects to the apex; canonical, sitemap and robots entries are apex-only. |
| **Production build** | Last recorded production build: `20261216T111300Z-7b547145ce09` (commit `7b547145`, built 2026-12-16). It runs `master` through PR #350 and carries W216 slice 3, W217, W218 and the post-December-9 fixes listed below. Current `master` (`d706071e`) includes PRs #351–#364 merged after that build; deploy and refresh this row when they ship. |
| **Account blogs** | Live on `*.banksia.io`. Read-only, posting-key metadata, with RSS/sitemap/robots/OG served by the origin metadata service. |
| **Custom domains** | Edge live: HAProxy SNI split plus Caddy on-demand TLS. The monthly `@banksia-io` product is active; the annual product is deployed and listed on chain at 30 HBD, while its public listing still shows payments disabled pending testing. |
| **Banksia Vault** | Members-only posts, membership levels (W206), tiered sections (W207) and per-tier relay bundles are deployed. |
| **Entitlements** | `deploy/entitlements` runs in `shadow` mode behind `/api/entitlements`; the domain plane has not been cut over to authoritative mode. |
| **Analytics** | `deploy/analytics` v2 is live behind `/api/analytics`. `/analytics` is linked from the Blog Settings tools card and remains directly reachable, but it is not in the main navigation and the 1 HBD / 30-day product is not published. |
| **Origin metadata** | `deploy/origin` replaced the Cloudflare Worker on 2026-11-29. It serves link previews, blog hosts, RSS/sitemap/robots, custom-domain shells, public feeds and CSP reports on port 8790, with a 32 MiB byte cap on its metadata cache. |
| **Optional relay** | Self-hostable at <https://github.com/ausbitbank/banksia-vault-relay>. Managed hosting design: [`docs/integrations/vault-relay-hosting.md`](integrations/vault-relay-hosting.md). |

### Current branch

The last recorded production build is `7b547145` (built 2026-12-16). Current
`master` is `d706071e` (2026-12-19) with PRs #351–#364 merged after that build:
theme and Vault docs refreshes, wrapped archetype and seasonal-theme fixes,
queue batch fixes, route preview performance, blog poll rendering and incoming
power-down handling. Deploy before marking those surfaces live. The newest
merged work through the production build includes:

- **W218** adds Hive Open Polls: a post-page, feed, peek and short-form card
  with results, posting-key voting and a composer panel. Both interpretations
  work (one account one vote and token weighted), and live results are a
  default-on privacy setting because the indexer sees which post is read.
- **W217** turns `/customise` into one tabbed design surface, with
  site/profile/blog/library tabs and redirects from the old routes. It adds
  explicit scopes, live blog previews in Skin Studio, Blog Settings, Claim and
  the design library, the claim wizard's `auto` default and custom-CSS
  provenance warnings, with integration and in-app demo-looks follow-ups.
- **W216 slice 3** adds hardfork readiness: account history and `/delegations`
  recognise the injected `delegate_rc` operation without double counting, and
  proposals and the DHF ledger accept HBD or HIVE `ConvertDHFProposal` payouts
  while keeping the two assets separate. Slice 3 is covered by synthetic
  pre/post-fork unit fixtures; slices 1–2 (lite accounts, HAF REST adapter)
  remain planned.
- **Giphy GIF search** adds opt-in GIF search to the post composer and comment
  form, hidden unless `VITE_GIPHY_API_KEY` is configured (`93804232`,
  `569bad4b`; provider and privacy notes in
  [`docs/integrations/giphy.md`](integrations/giphy.md)).
- **Explicit Unvote** adds an unvote action (vote weight 0) and optimistic
  unvote state across post, peek, preview and short-form surfaces.
- **DHF ledger categories** adds the "One-offs & corrections" bucket and
  paid-proposal-only funded/receiver accounting.
- **Lightning rate cushion** (W100) adds a 1% exact-spend safety margin so sats
  quotes stay ahead of settlement-rate drift (`64e15b3b`).
- **Safety floor** folds the visible `@hiveio` list into the default phishing
  safety floor and adds `hive-recovery.github.io` and `wallet-hive.blog` to the
  blocked-link list.
- **Direct video and UX fixes** include direct `.mp4/.m4v/.webm/.ogv/.ogg/.mov`
  links playing inline, unified PeakD/HiveBuzz badge editing (W66), the
  SmartLock setup dialog, and PWA update prompts suppressed on account blogs.
- **W215** adds the front page tab count and memory, OPML import, JSON Feed,
  feed cursors and a `/front` performance budget.
- **W214** is Theme System 2: portable `banksia.io/theme-pack@1` packs,
  generated blog skins from a profile manifest, rendered textures, hero focal
  points, designer/version credits, profile links and a latest-plus-pinned shelf.
- **W213** adds the content-first `/front`, browser-local tag and community
  follows and public RSS feeds.
- **W209** adds portable Markdown galleries to the composer and a read-only
  cross-client metadata verifier (`bun run verify:post-metadata`).
- **W206/W207** complete the Vault membership work: up to three support levels, a
  reader-facing level chooser and per-tier encrypted post sections.
- **W205** adds the creator claim wizard, public showcase and blog importer.
- W196, W197, W198, W199, W201, W202 and W204 are also deployed. Their records
  keep the local verification notes from when they were written.

The next free implementation workstream number is **W219** (W210 and W211 are
the deployment-status and documentation-guard passes, W212 is the DHF ledger
work, W213 is the front page/local-follow slice, W214 is Theme System 2, W215
is the front page polish/JSON Feed slice, W216 is the in-progress
core-dev-meeting follow-ups (slice 3 shipped; slices 1–2 planned), W217 is the
customisation IA/preview pass and W218
is Hive Open Polls).
**W90** remains the separate self-hosted relay implementation; its client-side
companion is
documented in [`docs/integrations/vault-relay.md`](integrations/vault-relay.md)
and ships under W89.

### Capability map

- **Explore and search.** Blocks, transactions, accounts, authorities,
  delegations, followers, received/given vote history, Hive Wrapped and profile
  vibes; a content-first `/front` with browser-local tag and community follows
  and public RSS feeds; unified search with facets, saved searches and HiveSense
  semantic post search.
- **Wallet and markets.** HIVE/HBD/Hive Power, savings, Hive-Engine tokens, Magi
  balances and activity, transfers, tax CSV; the internal market, external
  charts, HBD peg tools, the swap quote surface, Lightning receive/pay/keepsats
  and the Hive Open Market shop.
- **Publishing.** Markdown and lazy Tiptap visual modes, drafts/history,
  autosave, media uploads, opt-in Giphy GIF search in posts and comments,
  portable galleries, direct video playback, snippets, templates, reminders,
  beneficiaries, cross-posting and publishing checks.
- **Blogs, shop and Vault.** Free account blogs, custom domains, showcase,
  importer, portfolio, product authoring, cart/checkout/orders, purchase-bound
  reviews, memberships, tiered encrypted sections and the optional relay.
- **Social and moderation.** Community discovery and management, five short-form
  formats, explicit unvote, local-first moderation policy, the default `@hiveio`
  safety-floor source, profile skins, fifteen site themes, portable theme packs,
  generated blog skins and the theme wall.
- **Identity and safety.** Keychain, HiveAuth and SmartLock, account creation
  and gifting, recovery and owner-authority tooling, and an authority-aware
  signing queue.
- **Local tools.** Sixteen interface locales, on-device Pocket/system
  text-to-speech, Silero/Moonshine dictation and Harper grammar, all opt-in.
- **Network and governance.** Witness directory and public witness pages,
  network health and node failover, Magi contract inspection, DHF proposals and
  ledger, and verified Hive signup providers.

### Verification snapshot

Counts were not re-measured for this roadmap update. The latest recorded full
unit run is W218 (2026-12-09): 4,155 tests in 435 files. The mocked functional
E2E lane now gates pull requests and was recorded as 301 passing tests in commit
`1308e10e` (2026-12-14). The last archived full Chromium snapshot (2026-12-07)
was 389 tests in 45 files; the tree now has 49 E2E spec files. Unit counts
include `slow`-tagged KDF and reconnect coverage. Rerun the suites before
quoting a count; workstream records keep their own historical numbers.

### Documentation map

The README is the product and setup overview. This roadmap is the open-work
list. [`docs/ROUTES.md`](ROUTES.md) is the complete route atlas,
[`docs/DEPLOYMENT.md`](DEPLOYMENT.md) is the operator reference, and
[`docs/workstreams/README.md`](workstreams/README.md) indexes delivered records.
[`docs/SECURITY.md`](SECURITY.md) owns the header and key model, and the deploy
directories own the service-level runbooks for metadata, entitlement, analytics,
custom domains and the optional relay.

## Vision

Make Banksia the fastest, most trustworthy Hive explorer for people who
use the chain every day: quick to open, resilient on weak or dead API nodes,
comfortable on mobile, and deep enough for governance, discovery and publishing
workflows.

## Product principles

1. **Fast by default.** Measure before changing. Enforce route and bundle budgets
   in CI. Prefer fewer requests, smaller payloads and progressive loading.
2. **Reliable under failure.** Every network path has a timeout, a fallback and a
   clear stale/error state. A dead node must not become a dead page.
3. **Evidence over guesses.** New behaviour gets unit tests, E2E coverage where it
   matters, and axe checks at desktop and mobile widths.
4. **Least privilege.** Posting keys stay posting; active actions stay active.
   Signing intent must be visible before broadcast.
5. **Accessible and mobile-first.** One page-level `h1`, semantic tables, visible
   focus, reduced-motion support and no horizontal overflow.
6. **Local-first by default.** Dashboards, drafts, appearance and moderation
   policy stay in the browser. There is no hidden global ban list.
7. **No unbounded scope.** Each workstream ships independently with a documented
   verification record.

## North-star metrics

| Area | Target |
| --- | --- |
| Initial route JavaScript | Keep the initial bundle below the CI budget |
| Route chunks | Each route-owned chunk stays within its budget |
| LCP / INP / CLS | LCP ≤ 2.5s, INP ≤ 200ms, CLS < 0.1 at p75 |
| API reliability | p95 read latency ≤ 1.5s; failed-request rate < 1% |
| Cache efficiency | > 70% of repeat reads served without a network call |
| Resilience | Dead-node failover, offline shell and queue survive smoke tests |
| Accessibility | Zero axe WCAG A/AA violations on key routes at 1440px and 390px |
| Quality gate | Lint + unit + E2E + build + live smoke green for every workstream |

## Open work

The items below are the remaining work that is not fully verified or explicitly
deferred. Optional ideas are labelled so they are not mistaken for commitments.

### 1. HiveAuth physical-device matrix — W72

The client-side resume, reconnect and queue behaviour are implemented, deployed
and covered by mocked tests. What remains is the repeatable hardware run:

- Tier 1 devices: Keychain Mobile on Android and iOS, Safari iOS, Chrome
  Android, desktop Chrome/Firefox with QR.
- Login, vote, comment, transfer, image upload, keepsats, rejection, timeout,
  session expiry and a 3-action auto-send.
- Record build SHA, device/OS/browser, wallet version, network and background
  duration for each run.

Record: [`docs/workstreams/W72-hiveauth-resume.md`](workstreams/W72-hiveauth-resume.md).

### 2. Composer follow-ups — issue #82

The main composer workflow is shipped: drafts and history, autosave control,
leave guard, rename, media upload and embeds, snippets, templates, reminders,
community picker, checklist and publishing review. W196 delivered the Visual
WYSIWYG mode with Markdown/Visual/HTML parity. W209 delivered portable Markdown
galleries and a read-only cross-client metadata verifier
(`bun run verify:post-metadata`), which used `condenser_api.get_content` on two
nodes and the PeakD-rendered description/cover for a live Banksia post. GIF search shipped after the last roadmap update (commits `93804232` and
`569bad4b`, 2026-12-10): the post composer and comment form offer opt-in GIPHY
search, hidden unless `VITE_GIPHY_API_KEY` is configured. Provider, attribution
and privacy notes live in [`docs/integrations/giphy.md`](integrations/giphy.md).

The umbrella issue #82 is therefore closed; only optional product ideas remain:

- Richer media types: 3Speak upload remains optional (3Speak is embed/link only).
- Per-post analytics inside the composer remains optional (the plan-gated
  `/analytics` page is separate).

Cloud/shared drafts and true scheduled publishing are **not** planned: both need
server-side key custody, which conflicts with the local-first signing model.

### 3. Optional moderation work — issue #94

W73–W78 shipped the policy engine, downvote transparency, list
subscriptions, the phishing safety floor, community context and the local
overrides. The following remain explicitly optional:

- On-chain list creation from the local list directory.
- Cross-account aggregate downvote signals and third-party labelers.
- Notification opt-ins.

W75 already delivered the per-row Show anyway override in search; any new
moderation surface should reuse the same explainability and override pattern.

Non-goals: a hidden global list, automatic punishment from heuristics, or a
global downvoter leaderboard.

### 4. Lightning operator checks — issue #87

The bridge client, keepsats reads, on-chain keepsats actions, POS/zaps, search
and tax legibility are implemented and covered by unit/E2E tests. Issue #87 is
closed as a planning gate; these operator checks were never performed or
recorded. W100 also shipped a 1% exact-spend safety cushion for sats quotes
(`64e15b3b`, 2026-12-14). Remaining operator work:

- A live smoke of a small keepsats deposit, conversion and payment.
- Repeat the HiveAuth matrix above for the Lightning signing paths.

Records: [`W54`](workstreams/W54-keepsats-onchain-actions.md),
[`W55`](workstreams/W55-pos-zaps.md),
[`W58`](workstreams/W58-keepsats-send-summary.md).

### 5. KE accountability ratio validation — issue #86

GitHub issue #86 was closed as not planned on 2026-12-10. W65 shipped an
opt-in contextual accountability widget built on the KE ratio — `(author +
curation rewards) / staked HP`. No live validation is recorded; the unit tests
use synthetic/mocked history. Decide whether to validate the data source, the
history-window truncation behaviour and the failure modes before treating the
numbers as authoritative, or drop this item. The widget already states that
the ratio ignores witness, proposal and staking income, beneficiary splits and
legitimate reasons rewards leave the account, and it is explicitly not a score,
badge or ranking.

### 6. CI and delivery hygiene

- Keep the `ubuntu-24.04` runner pin. Playwright downloads its own Chromium, so
  the image only supplies `--with-deps`; pinning the OS keeps that setup
  deterministic, and `ubuntu-latest` currently resolves to 24.04 anyway.
- Action versions stay pinned by SHA, Node and Bun stay pinned (24 and 1.4.4),
  and the push job only runs on `master` and `v*` tags, so Dependabot branches
  do not create duplicate checks.
- `bun run verify:deploy` is the post-deploy gate. It checks CSP, the legacy
  host, route resolution, runtime asset MIME types, origin metadata and an
  inline-handler probe against the live edge.
- Pull-request gate: the `verify` job runs lint, typecheck, unit coverage, build
  and the mocked functional E2E lane (`1308e10e`, 2026-12-14). Live-node full
  E2E, axe and `perf:check` run post-merge/nightly, and a non-blocking
  `mobile-perf` job measures a throttled phone profile.
- Remaining: make the build and performance checks deterministic enough for a PR
  gate. The home snapshot, feed, LCP shell and route measurements still read
  live Hive and market hosts (`scripts/generate-home-snapshot.mjs`,
  `generate-feed.mjs`, `inject-lcp-shell.mjs`, `perf-baseline.mjs`); W95 made
  LCP/CLS advisory while keeping bundle-size budgets blocking, and live
  LCP-shell image bytes are excluded from the transfer budget. Options remain
  stubbing those hosts in CI or replacing the live snapshot with a recorded
  fixture.

### 7. Account creation follow-ups — W82

The static signup and claim-link phase is implemented: `/join`, `/join/keys`,
`/create`, `/create/claim` and `/create/batch`, with public-key-only links and
no stored active authority. Remaining work:

- Test the multi-operation `create_claimed_account` batch signing against Hive
  testnet before using it with live account tokens.
- Run one small live Hivedex payment smoke (invoice → pay → account → status)
  before advertising the paid flow.
- ~~Add opt-in `delegate_rc` / `delegate_vesting_shares` after account creation.~~
  Delivered for `/create` and `/create/claim` in
  [`W107`](workstreams/W107-account-delegation.md) and for `/create/batch` in
  [`W118`](workstreams/W118-batch-delegation.md), with ordering tests and the
  operator checklist in [`W124`](workstreams/W124-batch-testnet-checklist.md).
  The batch page wires both delegation paths in `src/pages/batchCreate.vue`.
- Keyless Worker queue deferred by the operator; the static batch page is the
  current substitute.
- Later experiments: Butter Auth Google/GitHub/Discord signup and v4vapp
  Lightning onboarding.
- Publish a recovery-account policy before advertising the free pool.

Record: [`W82`](workstreams/W82-account-creation.md).

### 8. Blog hosting follow-ups — W84

The free account blog at `<account>.banksia.io` is deployed for public
previews, and the claim flow is verified. Remaining work:

- ~~Custom domains via Cloudflare for SaaS custom hostnames, with a verification
  UI.~~ Delivered without Cloudflare in
  [`W137`](workstreams/W137-custom-domains.md): HAProxy SNI split + Caddy
  on-demand TLS, a hostname/entitlement control plane, `/domains`, apex
  A/AAAA support and a monthly `@banksia-io` HBD product. Keep custom-domain
  blogs read-only for signing and premium reads on the apex.
- ~~Canonical policy for the duplicate: the apex
  `banksia.io/@author/permlink` page still canonicalizes to itself, so a
  claimed blog post exists at two URLs. Decide whether the apex post should
  canonicalize to the blog or both should remain indexable.~~ Decided and
  implemented in
  [`W168`](workstreams/W168-seo-social-correctness.md): the apex URL stays
  canonical by default and only defers to the author's own claimed blog when
  that blog publishes the post. `src/services/blog/blogPostPolicy.js` owns the rule
  and `src/pages/post.vue` applies the canonical tag.
- Decide whether unclaimed previews stay public or become claim-only after the
  first abuse report. Current behaviour: previews are public, unclaimed blogs
  and feeds are `noindex, follow`, and unclaimed blogs are excluded from the
  sitemap.

Record: [`W84`](workstreams/W84-blog-hosting.md).

### 9. Optional blog customisation follow-ups — W85

W85 shipped reader mode, layouts, width, typography, hero style, custom nav,
tags/reading time and two more themes. Explicitly deferred:

- Side navigation and a per-post layout override.
- Locale coverage beyond the sixteen interface locales; posts stay in their own
  language.
- A full axe pass for every theme and both variants (token contrast is already
  validated for all variants; the E2E covers Paper light/dark).

Record: [`W85`](workstreams/W85-blog-customisation.md).

### 10. Optional blog owner-control follow-ups — W86

W86 shipped page sections, custom CSS and branding. Explicitly deferred:

- Side navigation and a per-post layout override.
- Premium reads continue to deep-link to the apex; blog hosts stay read-only.
- A full axe matrix for every theme and both variants.
- Custom JavaScript is a non-goal: the blog stays read-only and signing stays on
  `banksia.io`.

Record: [`W86`](workstreams/W86-blog-owner-control.md).

### 11. Optional portfolio/shop follow-ups — W87/W88

W87 shipped the curated portfolio and the first Hive Open Market catalog. W88
shipped the owner-usable shop (catalog filters, product pages, authoring, cart,
checkout and orders). Explicitly deferred or out of scope:

- Escrow, shipping calculation, fiat checkout and buyer protection. W202
  delivered opt-in purchase-bound reviews, but the open-market MVP still has no
  escrow, shipping or fiat path; every payment surface warns and relies on direct
  transfers.
- Portfolio topic filters. The composer "Show in portfolio" flag shipped in W194
  and merges flagged posts into the published portfolio.
- A background subscription scheduler or any server-side order database. The
  cart is local and orders are re-read from public history.
- Order history beyond the most recent 3,000 account-history rows.
- Full axe matrix for every theme and both variants.
- The canonical HOM spec still has no versioned RFC; re-check the reference
  backend before changing metadata semantics.

Records: [`W87`](workstreams/W87-blog-portfolio-shop.md),
[`W88`](workstreams/W88-shop-refinements.md).

### 12. Banksia Vault follow-ups — W89

W89 shipped the self-sovereign membership beta: keyring/full archive, locked
section and whole post, HOM product plus hidden container,
AES-256-GCM/P-256/HKDF and a 0% fee. W206 added up to three support levels and a
reader-facing chooser; W207 added per-tier encrypted sections. Remaining work:

- Refresh the deployed Vault smoke checklist when Vault code changes.
  [`docs/promotion/vault-launch.md`](promotion/vault-launch.md) (2026-11-30)
  still describes one plan per blog and no multi-tier, trial, gift, claim-code,
  annual or lifetime plans after W197/W198/W206/W207. (The old `compose.vue`
  import blocker is fixed.)
- Bulletin signing is bound to the blog account; delegated bulletins require a
  valid relay certificate (see `docs/integrations/vault-relay.md`).
- The self-hosted relay is at <https://github.com/ausbitbank/banksia-vault-relay>.
  The dashboard creates the certificate, exports the bundle and generates the
  operator `init` / `doctor` / `run` handoff.
- Paid hosted relay: `deploy/relay-portal` implements the tokenized
  claim/upload/status portal, worker tenant bundle/secret/config writes, lazy
  rotation and upload retry, payment audit/grace/suspension/restoration and a
  read-only operator console. Still open: the authenticated tenant/operator
  write control-plane API described in
  [`docs/integrations/vault-relay-hosting.md`](integrations/vault-relay-hosting.md)
  (`/v1/tenants`, bundle PUT, suspend/resume/delete) and dashboard-side
  control-plane status.
- Encrypted media (encrypted blobs or signed URLs); v1 is text-only and media
  URLs leak.
- Trials, gifts/claim codes, annual and lifetime plans remain absent. W206
  delivered up to three named membership levels, each a HOM product with a
  reader-facing chooser; W197/W198/W206/W207 deliver per-tier key isolation,
  relay `tierKeys` and multi-product relay support.
- HF28 zero-amount cancel matching was verified live; multi-pair cancellation
  still needs a testnet confirmation before promising every wallet/browser path.
- Full axe coverage for every theme and variant remains deferred: the E2E theme
  matrix covers 4 of 15 site themes, and blog E2E axe checks cover Paper
  light/dark only.

Record: [`W89`](workstreams/W89-premium-memberships.md). Protocol:
[`docs/integrations/vault-protocol.md`](integrations/vault-protocol.md).

### 13. Core dev meeting follow-ups — W216

The March–December 2026 core dev meetings surfaced three things worth adopting
now: lite accounts (`did:lite:` identities that sign second-layer transactions
and pay no RC), REST variants of the Hive APIs with vote-free responses, and RC
delegations appearing in account history as a real operation. The same run
flagged two hardfork changes that will corrupt displayed values if unhandled.

Slice 3 (hardfork readiness) shipped in commit `2e3fffab`; its tests use
synthetic pre/post-fork fixtures, and the testnet confirmation and post-deploy
live smoke in the W216 verification plan are not recorded. The other two
slices are planned:

- **Lite accounts:** a `lite.*` client with `lite.get_info` probing, native-mode
  rendering of lite authors, and a guest-comment entry point that does not
  broadcast until the gateway and claim mechanics are confirmed.
- **HAF REST adapter:** vote-free post headers and on-demand votes, a hardfork
  history page, witness vote-change-by-cause, and `hafbe`/`haf-stats` reads
  behind the existing `api.js` failover.
- **Hardfork readiness — shipped:** account history and `/delegations` recognise
  the injected `delegate_rc` operation without double counting, and the
  proposals and DHF ledger views accept HBD or HIVE payouts from
  `ConvertDHFProposal`, keeping the two assets separate.

Everything else in the brief (FYP ranking, HiveSense filters, Magi swap routing,
the moderation audit trail, Vault envelope alignment
([brief](research/encrypted-content-standard-alignment.md)), post-quantum memo
wrapping and the block-explorer parity pages) is optional and unowned.

Record: [`W216`](workstreams/W216-core-dev-follow-ups.md). Research:
[`docs/research/core-dev-meetings-2026.md`](research/core-dev-meetings-2026.md).

## Deferred and non-goals

- No server-side proxy for the v4v.app bridge; CORS is live and a proxy would
  only add a hop.
- No auto-broadcast of active-key actions and no key custody server.
- No global moderation list, automatic punishment or global downvoter
  leaderboard.
- No site-wide algorithmic feed that cannot be inspected or turned off.

## Definition of done

Every workstream must include:

- A `docs/workstreams/W*-*.md` record with scope, components, authorities,
  verification and notes.
- `bun run lint`, `bun run test`, `bun run build` and `bun run test:e2e:full`
  green. Use the fast functional Chromium suite for the local loop; the Obscura
  lane is optional.
- Axe checks at 1440px and 390px for affected routes.
- A browser smoke of the key flows, including stale/error states.
- Deploy with `./scripts/deploy.sh` and a live production smoke.
- Unit/E2E test counts, build/deploy status and backup path reported.
- Commit and push to `origin/master`, with a clean working tree.

## Standards

- Vue 3 + Quasar 2 + Vite.
- Design tokens and `.home-card` / `.home-panel` patterns.
- One page-level `h1`; section headings are `h2`.
- Sanitized UGC and `noopener noreferrer` on external links.
- Posting/active queue authorities preserved exactly.
- Expandable raw JSON on explorer pages.
- Shared UI primitives under `src/components/ui/`.
- Central API client and cached read layer for chain data.
- Visibility-aware polling; no background polling without intent.
- Prefer semantic tables, real buttons and keyboard-operable surfaces.
- Update [`docs/SECURITY.md`](SECURITY.md) when the header or key model changes.

## Suggested new-session prompt

> Read `docs/ROADMAP.md` first. Open work is listed there; completed features and
> their verification records are in `docs/workstreams/`.
>
> Pick one open item, give it the next free W-number if it becomes a workstream,
> and write its `docs/workstreams/W*-*.md` record alongside the code.
>
> Follow the standards in this roadmap: design tokens, one page-level `h1`,
> posting/active authority correctness, sanitized UGC and `noopener noreferrer`.
>
> Run `bun run lint`, `bun run test`, `bun run build` and `bun run test:e2e`
> locally, then the full Chromium suite before release; run
> axe at 1440px and 390px, smoke the key flows, deploy with
> `./scripts/deploy.sh`, and live-smoke production. Update `docs/workstreams/`
> and this roadmap, report unit/E2E counts, build/deploy status and backup path,
> then commit and push the verified work with a clean working tree.
>
> Do not redo finished workstreams except for integration fixes.
