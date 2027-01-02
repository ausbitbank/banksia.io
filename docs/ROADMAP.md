# Banksia roadmap

Last updated: 2027-01-02

Active roadmap: current state, priorities and open work. Delivered work and
verification records live in [`docs/workstreams/`](workstreams/README.md); that
index is the canonical implementation history.

## Current state

| Surface | State |
| --- | --- |
| **Apex SPA** | Live at <https://banksia.io> from `master`. <https://hive.ausbit.dev> permanently redirects to the apex; canonical, sitemap and robots entries are apex-only. |
| **Production build** | Last recorded production build: `20261222T122425Z-8592a4ab91cc` from merge `8592a4ab` (2026-12-22), including the W224–W229 product waves; the apex nginx vhost was synced with the W224–W229 route locations in PR #391. `master` has merged work through 2026-12-31 beyond that build (decode sync, Hive NFT explorer, full-year ledger history, embeds sidecar deployment wiring, Guard discoverability, route loading previews and PeakD spoiler rendering); no newer production build is recorded. Next free workstream: **W234**. |
| **Account blogs** | Live on `*.banksia.io`. Read-only, posting-key metadata, with RSS/sitemap/robots/OG served by the origin metadata service. |
| **Custom domains** | HAProxy SNI split plus Caddy on-demand TLS is live. The monthly `@banksia-io` plan is active on `blog.ausbit.dev` through 2026-12-30; the annual plan (30 HBD, 12-month prepaid) is deployed and listed active on chain, and `/domains` exposes both payment actions. An end-to-end annual payment smoke is not recorded. |
| **Banksia Vault** | Members-only posts, up to three membership levels (W206), per-tier encrypted sections (W207) and per-tier relay bundles are live. The creator dashboard shows MRR, active members, next renewal and per-level breakdown. |
| **Entitlements** | `deploy/entitlements` runs in `shadow` mode behind `/api/entitlements`; the domain plane is not yet authoritative. |
| **Analytics** | `deploy/analytics` v2 is live behind `/api/analytics`. `/analytics` is direct-address only; the 1 HBD / 30-day product is not published. |
| **Origin metadata** | `deploy/origin` serves metadata, feeds, sitemaps, robots, custom-domain shells and CSP reports; metadata cache cap is 32 MiB. |
| **Optional relay** | Self-hostable at <https://github.com/ausbitbank/banksia-vault-relay>. Managed-hosting design: [`docs/integrations/vault-relay-hosting.md`](integrations/vault-relay-hosting.md). |

### Capability map

- **Explore and search:** blocks, transactions, accounts, authorities, delegations, vote history, a read-only Hive NFT explorer (collections, instances and account collectibles) with tracker host probes, on-chain post and comment revision history, Hive Wrapped and Wrapped archives/comparison, profile vibes, content-first `/front` with local tag/community follows and RSS, feed views, follow manager, faceted search with operators/filters, saved searches, short-form search and HiveSense semantic search, Query Studio and the read-only Query Gateway, Action Links handoff, plus an offline reader and library.
- **Wallet and markets:** HIVE/HBD/Hive Power, savings and APR planning, saved public portfolios, Hive-Engine and Magi balances, transfers, tax CSV and consolidated tax packs, Basis cost-basis/P&L with full-year Hive history and historical USD prices, Treasury Desk TAPOS multisig co-signing, Payout Studio, persistent Till merchant ledger, internal market, charts and depth chart, HBD peg tools, DCA planning, price alerts, Hive-Engine wrap/unwrap, `/swap`, Lightning keepsats and Hive Open Market.
- **Publishing:** Markdown and lazy Tiptap visual modes, drafts/history, autosave, quick drafts, encrypted Draft Rooms, composer clip studio, media uploads with alt-text coverage and client-side image preparation, creator Media & Rights Vault, queue-aware publish receipts, share import, opt-in Giphy search, portable galleries, direct video playback, PeakD `<details>`/blockquote spoiler rendering, snippets, templates, reminders, cross-posting, provenance-linked Banksia Wire, Margin Notes and read-only Embeds/oEmbed.
- **Blogs, shop and Vault:** free blogs, custom domains, showcase, importer, portfolio, blog follow/discovery and reader tools, product authoring, cart/checkout/orders, purchase-bound reviews, memberships, tiered sections and the optional relay.
- **Social, moderation, identity and tools:** communities with visited-community cards, five short-form formats with replies/threads, explicit unvote, local-first moderation with the `@hiveio` safety floor, profile skins, theme packs, generated blog skins, Keychain/HiveAuth/SmartLock (including passkey-protected keys), Banksia Guard signing firewall, digest-bound passkey approvals/scoped grants, revocable device trust, encrypted Banksia Kit, declarative Banksia Recipes, signed margin-note fragments, last-session inventory, authority preflight, key backup verification and rotation, device lockdown, recovery tooling, governance renewal/journal and ballot comparison, proposal thresholds, witness tooling, DHF views, sixteen locales, on-device TTS/dictation/grammar, accessible charts, cross-tab local sync and network failover.
- **Reader polish and signing safety:** route loading previews and error states, PeakD spoiler rendering, Guard discoverability in the command palette and settings, and fail-closed Guard checks on ambiguous signing inputs.

### Feature waves W224–W229

- **W224 Trust layer:** `src/services/security/signingGuard.js` and `src/services/security/signingGate.js` (Guard policy/audit and pre-signer gate for queue and direct signing), `src/services/security/passkeyApprovals.js` (digest-bound approvals/grants), `src/services/security/deviceTrust.js` (revocable device registry), pages `guard`, `passkeyApprovals`, `devices`.
- **W225 Portable data:** `src/services/kit/banksiaKit.js`, `src/services/publishing/draftRooms.js`, `src/services/media/mediaVault.js` and their pages; all local/encrypted.
- **W226 Creator money:** `src/services/wallet/costBasis.js`, `src/services/wallet/treasuryDesk.js`, `src/services/publishing/payoutStudio.js`, `src/services/shop/till.js` and pages; Treasury uses real TAPOS transactions and explicit broadcast.
- **W227 Publishing 2.0:** `src/services/publishing/wire.js`, `src/services/composerSuggestions.js`, `src/services/publishing/marginNotes.js`, `deploy/embeds/server.mjs` and builder page.
- **W228 Automation and open web:** `src/services/automation/recipes.js`, `src/services/automation/recipeRuntime.js` (price/manual triggers, lazy boot), `src/services/actions/actionLinks.js`, `src/services/query/queryStudio.js`, `deploy/query-gateway/server.mjs`.
- **W229 Self-hosting:** `deploy/home/banksia-home.mjs` CLI and runbook.

### Feature waves W230–W233

- **W230 Hive NFT explorer:** `src/services/hive/nftProtocol.js`, `nftTracker.js` and `nftHoldings.js`, pages `nfts`, `nftCollection` and `accountNfts`, block/transaction/node/wallet/account wiring, nginx locations and unit tests; shipped on `master`, no live deployment smoke recorded.
- **W231 Full-year ledger history:** `src/services/account/accountHistory.js` and `src/services/prices.js` with full-year scan, historical USD pricing with HBD peg fallback, Basis ledger mapping and the Basis UI; shipped on `master`, no live deployment smoke recorded.
- **W232 Discoverability and UI polish:** Guard discoverability and fail-closed fixes, route loading previews and progressive surfaces, explicit community error/retry states, and PeakD spoiler rendering in `src/utils/postDetails.js`; shipped on `master`, no live deployment smoke recorded.
- **W233 First-class i18n across the app:** `src/i18n/index.js`, `src/i18n/quasar.js`, `src/boot/i18n.js` and `scripts/check-i18n.mjs`; all 16 catalogs at 15,948 keys; Quasar language packs, document `lang`/`dir`, cross-tab locale sync, locale-aware formatting, complete Vue copy coverage, service strings, offline/boot fallbacks, wallet tax/cost-basis/treasury messages, and locale-independent treasury preflight de-duplication; implemented with lint, full unit suite (5317 passed), build and onboarding E2E coverage, no live deployment smoke recorded; editorial tone/terminology review (2,492 catalog corrections), translation guide in `docs/TRANSLATIONS.md`; native-speaker proofreading, RTL/locale-prefixed routes and plural E2E remain.
- **Embeds deployment wiring:** the W227 embeds sidecar deployment script and nginx locations landed 2026-12-31; no live deployment smoke is recorded.

## Priorities

### 1. Launch readiness — do first

- **Analytics product:** publish `banksia-io/banksia-pro` (1 HBD / 30 days), run a live payment and nginx log-tail smoke, axe `/analytics` at 390/1440, then add the navigation entry. [`W177`](workstreams/W177-entitlements-analytics.md)
- **Claim wizard:** run a live two-account claim smoke, add functional E2E coverage and axe at 390/1440 before advertising. [`W205`](workstreams/W205-creator-claim-showcase.md)
- **Vault levels:** run a live two-level smoke with two product posts before advertising levels. [`W206`](workstreams/W206-membership-levels.md)
- **Custom domains:** run the annual payment smoke and verify the monthly-to-annual upgrade and renewal path. [`W137`](workstreams/W137-custom-domains.md)
- **Owner decisions:** settle `/pricing`, `/contact` and legal review of the Privacy and Terms copy. [`W178`](workstreams/W178-launch-ux.md)
- **Operator smoke:** HiveAuth physical-device matrix ([`W72`](workstreams/W72-hiveauth-resume.md)) and a live Lightning deposit/convert/pay smoke ([`W100`](workstreams/W100-lightning-amount-links.md)).

### 2. Creator tools

Shipped: creator dashboard metrics (MRR, active members, next renewal and per-level breakdown).

- Re-upload imported images to Hive/IPFS instead of keeping source URLs. [`W205`](workstreams/W205-creator-claim-showcase.md)
- Add a first-party newsletter option that does not require a third-party form. [`W205`](workstreams/W205-creator-claim-showcase.md)
- Optional: removable "Powered by Banksia" supporter badge, per-post analytics link in the composer, 3Speak upload and portfolio topic filters.

### 3. Reader retention — candidates, confirm before building

- Full-page `/notifications` route; the inbox is currently a header popup and dashboard widget. [`W178`](workstreams/W178-launch-ux.md)
- Saved-post collections and read/unread state; `/saved` currently stores only local bookmarks.
- "Polls you voted on" index. [`W218`](workstreams/W218-hive-open-polls.md)
- Explicit notification opt-ins for moderation, communities and Vault activity.

## Other open work

### Vault and relay — W89

- Hosted relay write control plane: authenticated `/v1/tenants`, bundle PUT and suspend/resume/delete; dashboard-side control-plane status. Tenant onboarding remains CLI-only, and control-plane detail beyond on/fix status and paid-through remains open.
- Managed portal bundle upload and automatic lazy monthly bundle rotation are shipped; self-host bundle upload is manual.
- Encrypted media; v1 is text-only and media URLs leak.
- Trials, gifts/claim codes, annual and lifetime plans.
- Billing, grace periods and automatic suspension; per-tenant isolation (currently one shared SQLite suite); alert routing and a tenant support runbook.
- HF28 multi-pair cancellation testnet confirmation.

### Core dev follow-ups — W216

- Shipped: hardfork readiness for `delegate_rc` and HBD/HIVE DHF payouts. Testnet and post-deploy live smoke are not recorded.
- Planned: lite accounts (`lite.*`/`lite.get_info` probing, native rendering, guest comment entry) and the HAF REST adapter (vote-free post headers, on-demand votes, hardfork history, witness vote-change-by-cause, `hafbe`/`haf-stats` failover).
- Optional and unowned: FYP ranking, HiveSense filters, Magi swap routing, moderation audit trail, Vault envelope alignment, post-quantum memo wrapping and block-explorer parity pages.

### Account creation — W82

- Open: test multi-operation `create_claimed_account` batch signing on Hive testnet; run one live Hivedex payment smoke; apply the Discord preset and add `/join/claim-status` to E2E/a11y route coverage.
- Shipped: opt-in post-creation RC/HP delegation (W107) and the free sponsor-pool recovery policy on `/join#recovery`.
- Keyless Worker queue remains deferred; Butter Auth and v4vapp onboarding are later experiments.

### Blog, customisation and shop — W84–W88

- Unclaimed previews stay public with `noindex, follow` and no sitemap entry; revisit only after the first abuse report.
- Blog side navigation and per-post layout override remain deferred; locale-prefixed URLs await a translation and indexing decision.
- Store: portfolio topic filters, the 3,000-row account-history order limit and the absence of a versioned HOM RFC.
- Full axe coverage across all themes and variants remains open (site E2E covers 4 of 15 themes; blog axe covers Paper light/dark only).

### Entitlements and delivery

- Run `scripts/compare-entitlements.mjs` against production copies, watch a clean shadow renewal cycle, then set `CUSTOM_DOMAIN_ENTITLEMENTS_MODE=authoritative`. [`runbook`](integrations/entitlements-cutover-runbook.md)
- Make build and performance checks deterministic: home snapshot, feed, LCP shell and route measurements still read live Hive and market hosts; stub or record fixtures.
- Current gates: PR runs lint, typecheck, unit coverage, build and mocked E2E; live E2E, axe and `perf:check` run post-merge/nightly; `bun run verify:deploy` is the post-deploy gate.

### Moderation, metrics and polish

- Moderation remains optional: on-chain list creation and cross-account aggregate signals/labelers; reuse the existing explainability and override pattern.
- KE accountability ratio (W65): validate the data source, history truncation and failure modes or drop the widget. It is contextual and explicitly not a score.
- `W178` polish: URL state for orders tabs and wallet activity filters (community header subscriber/activity error and retry states shipped in W232).
- **W233 i18n follow-up:** native-speaker proofreading for idiom and domain tone after the 2027-01-02 editorial tone/terminology review; add coverage guards and dedicated E2E/component tests for plural, RTL and offline fallback rendering; keep the contributor workflow in `docs/TRANSLATIONS.md` current; defer locale-prefixed routes/RTL locale as tracked in W233.

### Product-wave follow-ups — W224–W229

- **W224:** real hardware authenticator and physical QR device smoke tests.
- **W225:** optional cross-device transport adapters (WebDAV or a user relay) and media sync; originals stay device-local.
- **W226:** automatic live Magi/Hive-Engine trade import into the Basis ledger; hardware/offline co-signer mobile UX for Treasury packets; live merchant bridge reconciliation smoke against a real test sale.
- **W227:** optional published-post wire badges on the main post page (feeds already read the metadata); the embeds sidecar is deployed.
- **W228:** query gateway production deployment wiring (server and runbook exist in `deploy/query-gateway`; no production nginx/Compose wiring or live gateway smoke is recorded, and deployment wiring is being added separately) and recipe triggers beyond price/manual, which remain unsupported until data adapters exist.
- **W229:** fresh-host operator smoke and the first production TLS issuance/update cycle; the Banksia Home compose bundle (`deploy/home/docker-compose.template.yml`) packages origin, metadata and optional analytics/entitlements but lacks the embeds sidecar and query gateway.

### Test coverage gaps

- Among trust and money pages, page-level tests exist for `draft-rooms-page.spec.js`, `media-vault-page.spec.js` and `basis-page.spec.js`; `guard`, `passkeyApprovals`, `devices`, `kit`, `treasury`, `payoutStudio` and `till` have service-level tests only.
- Devlog modules collect, tour, shots, package and history have no tests, and the devlog package bug is not pinned by a regression test.

## Non-goals

- No server-side proxy for v4v.app (CORS is live and a proxy only adds a hop).
- No auto-broadcast of active-key actions, key custody server, cloud drafts or scheduled publishing.
- No global moderation list, hidden punishment, global downvoter leaderboard or uninspectable site-wide algorithmic feed.
- No escrow, shipping calculation, fiat checkout or buyer protection for the HOM shop MVP.
- No custom JavaScript on blog hosts; custom-domain blogs stay read-only and premium reads/signing stay on the apex.

## Product principles

1. **Fast by default.** Measure first; enforce route and bundle budgets in CI.
2. **Reliable under failure.** Every network path has a timeout, fallback and clear stale/error state.
3. **Evidence over guesses.** New behaviour gets unit tests, E2E coverage where it matters and axe checks at 1440/390.
4. **Least privilege.** Posting keys stay posting; signing intent is visible before broadcast.
5. **Accessible and mobile-first.** One page-level `h1`, semantic tables, visible focus, reduced-motion support and no horizontal overflow.
6. **Local-first by default.** Dashboards, drafts, appearance and moderation policy stay in the browser; no hidden global ban list.
7. **No unbounded scope.** Each workstream ships independently with a documented verification record.

## Definition of done

- A `docs/workstreams/W*-*.md` record with scope, components, authorities, verification and notes, plus a roadmap update in the same change.
- `bun run lint`, `bun run test`, `bun run build` and `bun run test:e2e:full` green; use `test:e2e` for the local loop, Obscura optional.
- Axe at 1440px and 390px for affected routes.
- Browser smoke of key flows, including stale/error states.
- Deploy with `./scripts/deploy.sh` and live-smoke production; report unit/E2E counts, build/deploy status and backup path.
- Commit and push to `origin/master` with a clean working tree; update [`docs/SECURITY.md`](SECURITY.md) when the header or key model changes.

## Standards

- Vue 3 + Quasar 2 + Vite; design tokens and shared UI primitives under `src/components/ui/`.
- One page-level `h1`; section headings are `h2`.
- Sanitized UGC; `noopener noreferrer` on external links.
- Posting/active queue authorities preserved exactly.
- Central API client and cached read layer; visibility-aware polling only.
- Semantic tables, real buttons and keyboard-operable surfaces; expandable raw JSON on explorer pages.

## Documentation map

[`README.md`](../README.md) is the product and setup overview. This roadmap is
the open-work list. [`docs/ROUTES.md`](ROUTES.md) is the route atlas,
[`docs/DEPLOYMENT.md`](DEPLOYMENT.md) is the operator reference,
[`docs/SECURITY.md`](SECURITY.md) owns headers and the key model,
[`docs/workstreams/README.md`](workstreams/README.md) indexes delivered records,
and deploy directories own service runbooks for metadata, entitlements,
analytics, custom domains and the optional relay.

**Working rule:** pick one open item, give it the next free W-number if it needs
a workstream, write its record alongside the code, and update this roadmap in
the same change.
