# W223 — App workstreams batch: wallet, publishing, social, search, identity and UX

Date: 2026-12-22
Status: implemented and deployed; CI verified

## Scope

Delivered the 11 feature slices from the follow-up product scan as one batch:

- **Wallet and markets:** saved public portfolios, consolidated wallet tax
  pack, savings APR planner, Hive-Engine wrap/unwrap, DCA planner, price-alert
  center, market depth chart and market-rate helpers.
- **Publishing:** composer alt-text coverage, client-side image preparation,
  queue-aware publish receipts with draft restore, quick drafts and share
  import.
- **Blogs and shop:** blog follow/discovery helpers, reader tools on blog
  hosts, shop discovery/query refinements and membership callout links.
- **Social and feeds:** local authors, local feed views, local visits and seen
  state, visited-community cards, follow manager and short-form replies and
  thread helpers.
- **Search:** search operators, result filters, short-form search and quick
  result actions.
- **Identity and security:** authority-change preflight, device lockdown, key
  backup verifier, key rotation planner and HiveAuth session inventory.
- **Governance:** renewal center, governance journal, witness ballot compare,
  proxy ballot helpers and proposal threshold panel.
- **Offline and PWA:** offline reader/library (IndexedDB), explicit save/read
  controls and PWA share target/share launch.
- **Wrapped and analytics surfaces:** Wrapped archive panel, Wrapped comparison
  and chart accessibility helpers.
- **Cross-cutting UX:** cross-tab sync for local stores, delegation stress
  helpers, accessible chart summaries, negative-button contrast fixes and
  refreshed route metadata.

## Routes and components

- Wallet and market surfaces: `src/components/account/SavedPortfolio.vue`,
  `src/services/wallet/savedPortfolio.js`,
  `src/services/wallet/walletTaxPack.js`,
  `src/services/market/dcaPlanner.js`,
  `src/components/market/MarketDcaPlanner.vue`,
  `src/services/market/priceAlertCenter.js`,
  `src/components/market/PriceAlertCenter.vue`.
- Publishing and sharing: `src/services/altText.js`,
  `src/services/imagePrep.js`, `src/services/publishReceipt.js`,
  `src/services/quickDrafts.js`, `src/services/shareImport.js`,
  `src/services/shareTarget.js`, `src/pages/share.vue` and
  `src/boot/shareLaunch.js`.
- Social, feeds and search: `src/services/localAuthors.js`,
  `src/services/localFeedViews.js`, `src/services/localSeen.js`,
  `src/services/localVisits.js`, `src/components/feed/FeedViews.vue`,
  `src/services/search/searchOperators.js`,
  `src/services/search/resultFilters.js`,
  `src/services/search/shortFormSearch.js`,
  `src/components/blog/BlogFollowButton.vue`,
  `src/components/shortForm/ShortFormReply.vue` and
  `src/services/shortForm/shortFormThreads.js`.
- Identity and governance: `src/services/security/authorityPreflight.js`,
  `src/services/security/deviceLockdown.js`,
  `src/services/security/keyBackupVerifier.js`,
  `src/services/security/keyRotation.js`,
  `src/components/account/HiveAuthSessionsCard.vue`,
  `src/services/governance/governanceRenewal.js`,
  `src/services/governance/governanceJournal.js`,
  `src/services/governance/witnessBallotCompare.js`,
  `src/services/governance/proposalThreshold.js` and
  `src/services/governance/proxyBallot.js`.
- Offline, Wrapped and accessibility: `src/services/offlineLibrary.js`,
  `src/components/offline/OfflineReader.vue`,
  `src/components/offline/SaveOfflineButton.vue`,
  `src/services/wrappedArchive.js`,
  `src/components/wrapped/WrappedArchivePanel.vue`,
  `src/components/wrapped/WrappedComparison.vue` and
  `src/utils/chartA11y.js`.
- Cross-tab state and tests: local-store sync helpers, route metadata updates,
  the new unit specs under `tests/unit/` and updated E2E selectors/fixtures.
- Research notes carried with the batch:
  `docs/research/durable-media-anchors.md` and
  `docs/research/immutability-audiences-brainstorm.md`.

## Authority and privacy

No server-side key custody or new signing authority was introduced. New
features keep account data, alerts, offline libraries, drafts and local social
state in the browser unless the user explicitly queues or broadcasts an
existing action. Active-key operations remain behind the existing review and
queue boundaries. The new security cards are read-only verifiers/planners
except where they hand an existing reviewed operation to the normal signer.

Local-only state includes portfolios, price alerts, DCA plans, offline
library records, feed views, visited/seen markers and Wrapped archives. Share
target ingestion is parsed locally and never uploads the shared payload.
Offline library entries stay in IndexedDB until the user removes them.

## Verification

- `bun run typecheck` — passed.
- `bun run lint` — passed (ESLint, theme tokens, ARIA, security sinks and docs
  checks).
- `bunx vitest run tests/unit` — 492 files, 4,699 tests passed at batch merge.
- Full Chromium E2E lane — passed on master CI after selector/contrast fixes;
  the final master run on `0db1c626` reported 306 tests passed, including
  accessibility and performance-budget checks.
- Production deployment: build `20261222T025258Z-f83f57a694ab` from merge
  `f83f57a6` (2026-12-22). The post-deploy verification recorded a passing
  security-header, prerender-route, metadata-sidecar and browser CSP check.
- Post-deploy master changes through `0db1c626` are tests and performance
  budgets only; application code matches production.

## Remaining work

- No tracked follow-up is required for this batch. Browser-only and live-chain
  smoke coverage still applies to the same external systems listed in the
  roadmap (HiveAuth physical-device matrix, Lightning deposit/convert/pay,
  Vault tier and custom-domain payment smokes).
