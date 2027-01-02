# Workstream records

Each substantial change to Banksia is delivered as a numbered workstream. A
workstream record captures the scope, the components and
authorities it touches, the verification that was run and any known limits. The
records are implementation history, not a promise that every follow-up is
finished; open work lives in [`docs/ROADMAP.md`](../ROADMAP.md).

## How to read a record

- **Status** near the top of a record reflects the state at the time it was
  written. Later records can supersede an earlier follow-up.
- **Verification** lists the checks that actually ran. A local pass is not the
  same as a deployment or a live smoke, and the records distinguish them. Test
  counts are from the worktree and branch used at that time; the current count
  lives in [`docs/ROADMAP.md`](../ROADMAP.md).
- **Open work** at the end of a record lists items that were deliberately
  deferred. Those items are only current if they also appear in the roadmap.

## Writing a new record

Give the workstream the next free number (currently **W234**), use
`docs/workstreams/W<n>-<short-slug>.md`, and include: scope, affected routes and
components, authority and privacy impact, verification (lint, unit, build, E2E,
axe and live smoke as applicable), and remaining work. Update the roadmap in the
same change.

## Numbering collisions

Prefixes are not unique in a few places because parallel workstreams were
delivered independently. The filename disambiguates them:

- **W5** — performance/dependency sweeps and visual polish.
- **W6** — package additions and tests/CI.
- **W7** — proposals parity and its implementation log.
- **W25** — governance intelligence and the Obscura E2E suite.
- **W27** — UI polish and GitHub issue triage.
- **W36** — layer-2 nodes, the Lightning bridge and the short-form feed.
- **W62** — HiveAuth signing and the public community browser.
- **W65** — dashboard widget expansion and profile identity.
- **W67** — atmosphere/visual language and sharing/viewer control.
- **W73** — the moderation policy phases, downvote transparency, lists and the
  data spike.
- **W152** — account recovery hardening and Vault member revocation.
- **W160** — recovery console IA and creator dashboard density.
- **W205** — the first-paint reader pass and the creator claim/showcase slice.

The next free implementation workstream number is **W234**; **W233** makes the
i18n runtime and catalog coverage first-class (Quasar language packs, document
`lang`/`dir`, cross-tab locale changes, locale-aware formatting, complete Vue
copy and service-string coverage, offline/boot fallbacks, editorial
tone/terminology review and translation guide) across all 16 locales, **W232**
covers
Guard discoverability, route loading previews and PeakD spoiler rendering,
**W231** adds full-year Hive ledger history with historical USD prices, **W230**
adds the Hive NFT explorer and tracker integration, **W229** adds the
Banksia Home self-hosting CLI, **W228** adds Recipes, Action Links and Query
Studio, **W227** adds Wire, composer clip studio, Margin Notes and Embeds,
**W226** adds Basis, Treasury Desk, Payout Studio and Till, **W225** adds Kit,
Draft Rooms and the Media Vault, **W224** adds Banksia Guard, digest-bound
passkey approvals and the device trust registry; **W223** records
the app workstreams batch (wallet/markets, publishing, social, search, identity,
governance, offline/PWA and UX); **W222** adds
local QR device pairing for SmartLock accounts and Vault reader keys, **W221**
adds passkey-protected SmartLock and Vault reader keys, **W220** adds the
read-only revision lens, **W219** removes the app update prompt and banner,
**W218** is Hive Open Polls, **W216** is the
core-dev-meeting follow-up slice and **W195** is the optional-features
exploration brief. **W90** remains the separate
self-hosted relay implementation; its client-side companion is documented in
[`docs/integrations/vault-relay.md`](../integrations/vault-relay.md) and ships
under W89. The prompt in `docs/prompts/` is the starting point for that separate
service.

## Index

| Record | Topic |
| --- | --- |
| [W1-security](W1-security.md) | Security hardening |
| [W2-ux](W2-ux.md) | Mobile / UX / accessibility |
| [W3-seo](W3-seo.md) | SEO / meta / sitemap |
| [W4-features](W4-features.md) | Functionality |
| [W5a-perf](W5a-perf.md) | Performance / dependency sweeps |
| [W5b-visual](W5b-visual.md) | Visual polish |
| [W6-package-additions](W6-package-additions.md) | Package additions |
| [W6-tests](W6-tests.md) | Tests / CI |
| [W7-proposals](W7-proposals.md) | Proposals parity with PeakD |
| [W7-proposals-log](W7-proposals-log.md) | Proposals parity implementation log |
| [W8-block-view](W8-block-view.md) | Block detail view rebuild |
| [W9-post-reading](W9-post-reading.md) | Post reading and comment threads |
| [W10-transactions](W10-transactions.md) | Transaction detail pages |
| [W11-browse-previews](W11-browse-previews.md) | Browse listings and post previews |
| [W12-comment-composer](W12-comment-composer.md) | Comment composer and inline replies |
| [W13-home-dashboard](W13-home-dashboard.md) | Front page dashboard |
| [W14-wallet-account](W14-wallet-account.md) | Wallet and account overview |
| [W15-command-palette](W15-command-palette.md) | Command palette and navigation |
| [W16-wallet-rebuild](W16-wallet-rebuild.md) | Wallet page rebuild |
| [W17-witnesses-health](W17-witnesses-health.md) | Witnesses, network health and API nodes |
| [W18-markets](W18-markets.md) | Markets, HBD tools and the internal market |
| [W19-queue-login](W19-queue-login.md) | Queue, login and notifications |
| [W20-data-layer](W20-data-layer.md) | Data layer, shared UI and legacy page consistency |
| [W21-hardening](W21-hardening.md) | Quick wins and hardening |
| [W22-performance](W22-performance.md) | Performance measurement, dashboard and hard-reload startup |
| [W23-network-resilience](W23-network-resilience.md) | Network and data resilience |
| [W24-runtime-polish](W24-runtime-polish.md) | Runtime polish and startup |
| [W25-governance-intelligence](W25-governance-intelligence.md) | Governance and community intelligence |
| [W25b-e2e-obscura](W25b-e2e-obscura.md) | E2E performance — Obscura fast suite |
| [W26-drafts-creator-workflow](W26-drafts-creator-workflow.md) | Drafts and creator workflow |
| [W27-ui-polish](W27-ui-polish.md) | UI polish and visual consistency |
| [W27b-issue-triage](W27b-issue-triage.md) | GitHub issue triage (issues #30–#42) |
| [W28-search-discovery](W28-search-discovery.md) | Unified search and discovery |
| [W29-profile-communities](W29-profile-communities.md) | Profile communities directory and merged feed |
| [W30-editing-and-attribution](W30-editing-and-attribution.md) | Editing, deletion and cross-post attribution |
| [W31-api-nodes-beacon](W31-api-nodes-beacon.md) | API node upgrade (beacon parity) |
| [W32-hivesense-search](W32-hivesense-search.md) | HiveSense semantic search |
| [W33-customisable-dashboard](W33-customisable-dashboard.md) | Customisable home dashboard |
| [W34-issue-sweep](W34-issue-sweep.md) | GitHub issue sweep (issues #42–#72) |
| [W35-issue-followups](W35-issue-followups.md) | Re-opened issue follow-ups |
| [W36-layer2-nodes](W36-layer2-nodes.md) | Layer-2 nodes, Magi settings and contract viewer |
| [W36-lightning-bridge](W36-lightning-bridge.md) | Lightning receive and pay (v4vapp Phase 1–2) |
| [W36-short-form-feed](W36-short-form-feed.md) | Unified Following/Discover short-form feed with relevance filters |
| [W37-dashboard-magi-tokens](W37-dashboard-magi-tokens.md) | Dashboard Magi tokens |
| [W38-dashboard-followups](W38-dashboard-followups.md) | Dashboard refresh, community headers and layout follow-ups |
| [W39-issue-80-default-dashboard](W39-issue-80-default-dashboard.md) | Issue #80 default dashboard |
| [W40-issue-81-notifications-header](W40-issue-81-notifications-header.md) | Issue #81 notifications widget header |
| [W41-hivesense-api-contract](W41-hivesense-api-contract.md) | HiveSense API contract and search classification |
| [W42-issue-83-magi-autoprobe](W42-issue-83-magi-autoprobe.md) | Issue #83 Magi node auto-probe |
| [W43-magi-route-title-flash](W43-magi-route-title-flash.md) | `/magi` 404 title flash |
| [W44-issue-85-threads-images](W44-issue-85-threads-images.md) | Issue #85 raw image URLs in Threads |
| [W45-issue-84-3speak-feed-badge](W45-issue-84-3speak-feed-badge.md) | Issue #84 3Speak feed play badge |
| [W46-post-composer-media](W46-post-composer-media.md) | Post composer media, rewards and metadata |
| [W47-composer-embeds-preview](W47-composer-embeds-preview.md) | Composer embeds, split preview and editor tools |
| [W48-composer-snippets-templates](W48-composer-snippets-templates.md) | Composer snippets, templates and draft controls |
| [W49-composer-history-backup](W49-composer-history-backup.md) | Composer draft history and snippet/template backup |
| [W50-composer-reminders-lifecycle](W50-composer-reminders-lifecycle.md) | Composer draft lifecycle and reminders |
| [W51-composer-publishing-polish](W51-composer-publishing-polish.md) | Composer publishing polish |
| [W52-lightning-cors](W52-lightning-cors.md) | Lightning CORS-live hardening (v4vapp Phase 1) |
| [W53-keepsats-read-only](W53-keepsats-read-only.md) | Keepsats read-only session (v4vapp Phase 2) |
| [W54-keepsats-onchain-actions](W54-keepsats-onchain-actions.md) | Keepsats on-chain actions (v4vapp Phase 3) |
| [W55-pos-zaps](W55-pos-zaps.md) | Point of sale and post zaps (v4vapp Phase 4) |
| [W56-explorer-markets-tax](W56-explorer-markets-tax.md) | Explorer, markets and tax legibility (v4vapp Phase 5) |
| [W57-lightning-search](W57-lightning-search.md) | Lightning search and payment links |
| [W58-keepsats-send-summary](W58-keepsats-send-summary.md) | Keepsats user transfers and local sats summary |
| [W59-composer-upload-hardening](W59-composer-upload-hardening.md) | Composer upload hardening |
| [W60-cover-checklist-quality](W60-cover-checklist-quality.md) | Cover quality and checklist warnings |
| [W61-composer-community-picker](W61-composer-community-picker.md) | Composer community picker |
| [W62-hiveauth](W62-hiveauth.md) | HiveAuth (HAS) signing option |
| [W62-public-community-browser](W62-public-community-browser.md) | Public community browser |
| [W63-theme-system](W63-theme-system.md) | Theme system and profile skins |
| [W64-community-search-discovery](W64-community-search-discovery.md) | Community search and discovery |
| [W65-dashboard-widget-expansion](W65-dashboard-widget-expansion.md) | Dashboard widget expansion |
| [W65-profile-identity](W65-profile-identity.md) | Profile identity cleanup |
| [W66-badges](W66-badges.md) | Badge shelf |
| [W67-atmosphere-visual](W67-atmosphere-visual.md) | Atmosphere and visual language |
| [W67b-sharing-viewer-control](W67b-sharing-viewer-control.md) | Sharing and viewer control |
| [W68-small-wins](W68-small-wins.md) | Sats quote, metadata inspector and sats windows |
| [W69-my-communities-feed](W69-my-communities-feed.md) | My communities feed |
| [W70-composer-editor-polish](W70-composer-editor-polish.md) | Composer editor polish |
| [W71-theme-safety](W71-theme-safety.md) | Profile skin safety |
| [W72-hiveauth-resume](W72-hiveauth-resume.md) | HiveAuth background resume and device hardening |
| [W73-moderation-policy](W73-moderation-policy.md) | Moderation policy and explainability (Phase 1) |
| [W73-downvote-transparency](W73-downvote-transparency.md) | Downvote transparency (Phase 2) |
| [W73-lists-community](W73-lists-community.md) | Lists, community context and portable profiles (Phase 3) |
| [W73-list-spike](W73-list-spike.md) | Lists and community mute reasons data spike |
| [W73-moderation-implementation-plan](W73-moderation-implementation-plan.md) | Moderation implementation plan |
| [W74-composer-draft-safety](W74-composer-draft-safety.md) | Composer autosave control, leave guard and draft rename |
| [W75-search-moderation-override](W75-search-moderation-override.md) | Search result moderation override |
| [W76-moderation-transparency](W76-moderation-transparency.md) | Moderation transparency and honest partial indexes |
| [W77-safety-floor](W77-safety-floor.md) | Default-on phishing safety floor |
| [W78-community-moderation-context](W78-community-moderation-context.md) | Community moderation context |
| [W79-image-proxy](W79-image-proxy.md) | User-selectable image proxy |
| [W80-post-quick-look](W80-post-quick-look.md) | Post quick look and feed position restoration |
| [W81-banksia-rebrand](W81-banksia-rebrand.md) | Banksia rebrand and banksia.io cutover |
| [W82-account-creation](W82-account-creation.md) | Account signup, public-key claim links and static batch signing |
| [W83-profile-metadata-editor](W83-profile-metadata-editor.md) | Profile metadata editor and image uploads |
| [W84-blog-hosting](W84-blog-hosting.md) | Account blogs on `*.banksia.io` |
| [W85-blog-customisation](W85-blog-customisation.md) | Blog customisation parity and expansion |
| [W86-blog-owner-control](W86-blog-owner-control.md) | Blog sections, custom CSS and branding |
| [W87-blog-portfolio-shop](W87-blog-portfolio-shop.md) | Blog portfolio and Hive Open Market shop |
| [W88-shop-refinements](W88-shop-refinements.md) | Shop catalog, product authoring, cart, checkout and orders |
| [W89-premium-memberships](W89-premium-memberships.md) | Banksia Vault premium memberships |
| [W91-shop-vault-integration](W91-shop-vault-integration.md) | Shop routing and guards for Vault membership products |
| [W92-shop-seller-trust](W92-shop-seller-trust.md) | Public seller signals and product edit visibility |
| [W93-subscription-cancel-safety](W93-subscription-cancel-safety.md) | Only cancel open Vault subscriptions; match pair_id |
| [W94-vault-pending-badge](W94-vault-pending-badge.md) | Vault pending-grant badge and visibility-aware auto-issue |
| [W95-reliability-sweep](W95-reliability-sweep.md) | Cache, account filters, polling and page states |
| [W96-read-path-performance](W96-read-path-performance.md) | Account, delegation, price, search and trail reads |
| [W97-component-a11y](W97-component-a11y.md) | Named controls, real buttons and carousel motion |
| [W98-queue-authority](W98-queue-authority.md) | Authority checks, stable status and active retry safety |
| [W99-blog-shop-hardening](W99-blog-shop-hardening.md) | Worker, CSS, routes, RSS and shop input hardening |
| [W101-dashboard-session-races](W101-dashboard-session-races.md) | Dashboard account races, HiveAuth/SmartLock sessions |
| [W102-search-settings](W102-search-settings.md) | Account search, facets, page state and node validation |
| [W103-state-cache-scoping](W103-state-cache-scoping.md) | Account-scoped queue/settings/inbox and cache safety |
| [W104-media-account-hardening](W104-media-account-hardening.md) | Uploads, image proxy, claims and Hivedex safety |
| [W105-search-data-integrity](W105-search-data-integrity.md) | Search races, settings migration, saved searches and CSV safety |
| [W106-dashboard-blog-reliability](W106-dashboard-blog-reliability.md) | Blog tenant, dashboard scope, widget races and state honesty |
| [W107-account-delegation](W107-account-delegation.md) | Opt-in post-creation RC and HP delegation |
| [W108-dashboard-edit-lifecycle](W108-dashboard-edit-lifecycle.md) | Single grid for edit/view and off-screen live-widget recycling |
| [W109-proposal-governance-truth](W109-proposal-governance-truth.md) | Proposal vote filtering, funding outliers and epoch expiry |
| [W110-wallet-witness-safety](W110-wallet-witness-safety.md) | Claim authority, HE JSON, memo privacy, amounts, IDs and witness state |
| [W111-proposal-paging-delegation](W111-proposal-paging-delegation.md) | Cursor-paged proposal voters and powerdown-aware delegation limits |
| [W112-authority-queue](W112-authority-queue.md) | Account-authority edits through the active signing queue |
| [W113-composer-draft-integrity](W113-composer-draft-integrity.md) | Cross-account draft safety, autosave persistence and publish integrity |
| [W114-blog-shop-seo](W114-blog-shop-seo.md) | Canonical/feed policy, reserved blog paths and shop order attribution |
| [W115-blog-directory-optout](W115-blog-directory-optout.md) | Re-verify stale directory entries against the on-chain opt-in |
| [W116-owner-authority](W116-owner-authority.md) | Keychain-only owner-authority add/remove |
| [W117-authority-key-editing](W117-authority-key-editing.md) | Active/posting public-key add/remove through the queue |
| [W118-batch-delegation](W118-batch-delegation.md) | Batch creation with HP in the atomic tx and RC after confirmation |
| [W119-duplicate-edit-draft](W119-duplicate-edit-draft.md) | Duplicate an edited post as a fresh draft for payout changes |
| [W120-active-retry-guidance](W120-active-retry-guidance.md) | Inline warning before retrying a failed active broadcast |
| [W121-active-retry-reconciliation](W121-active-retry-reconciliation.md) | Verify a failed active broadcast against the chain before retrying |
| [W122-owner-authority-blocker](W122-owner-authority-blocker.md) | Fail closed on owner authority; Keychain signs posting/active only |
| [W123-blog-directory-staleness](W123-blog-directory-staleness.md) | 30-minute directory re-verify and chain-error retention |
| [W124-batch-testnet-checklist](W124-batch-testnet-checklist.md) | Batch create ordering coverage and operator testnet smoke |
| [W125-ignored-tags](W125-ignored-tags.md) | Local ignored-tag filters for feed listings |
| [W126-vault-public-ux](W126-vault-public-ux.md) | Vault paywall, subscribe, discovery and creator onboarding UX |
| [W127-upvote-history-feed](W127-upvote-history-feed.md) | Upvote and downvote direction parity, analytics and post feed |
| [W128-blog-directory-removal](W128-blog-directory-removal.md) | Remove the KV-backed blog directory and the Worker's KV binding |
| [W129-origin-metadata-service](W129-origin-metadata-service.md) | Retire the Cloudflare metadata Worker; serve account, post and blog metadata on the origin |
| [W130-vault-relay-discovery](W130-vault-relay-discovery.md) | Relay repository discovery, operator handoff and managed-hosting design |
| [W100-lightning-amount-links](W100-lightning-amount-links.md) | HIVE/HBD amount payment links with live sats conversion |
| [W131-blog-css-ergonomics](W131-blog-css-ergonomics.md) | Compressed blog CSS, stable nav/page hooks and the Wild Index demo |
| [W132-vault-compression](W132-vault-compression.md) | gzip before encryption for Vault content, keyrings and envelopes; relay parity |
| [W133-vault-bulletin-cleanup](W133-vault-bulletin-cleanup.md) | Reuse the current bulletin comment, delete superseded comments, stop duplicate auto-issues |
| [W134-first-run-blog-ux](W134-first-run-blog-ux.md) | Blog/Vault first-run UX: save bar, theme cards, sign-in and queue actions, empty states |
| [W135-blog-link-share-polish](W135-blog-link-share-polish.md) | Pasted post links, branding uploads, reserved names, share and owner-aware empty states |
| [W136-blog-post-notfound-meta](W136-blog-post-notfound-meta.md) | Noindex and fresh metadata for missing/disallowed blog posts |
| [W137-custom-domains](W137-custom-domains.md) | Paid custom blog domains on a Caddy on-demand-TLS edge |
| [W138-blog-visibility](W138-blog-visibility.md) | Hide individual blog posts or posts carrying configured tags |
| [W139-account-recovery-key-safety](W139-account-recovery-key-safety.md) | Recovery audit, trustee handoff, owner-key drill, owner packets, panic actions and witness keypair |
| [W140-shop-polish](W140-shop-polish.md) | Shop money/recurrence bounds, checkout recovery, honest sorting and chain-backed purchase badge |
| [W141-vault-wave0-safety](W141-vault-wave0-safety.md) | Vault auto-issue and dashboard safety |
| [W142-vault-reader-trust](W142-vault-reader-trust.md) | Vault reader trust: no paywall flash, no duplicate payment |
| [W143-vault-quick-wins](W143-vault-quick-wins.md) | Vault member export, edit and reader entry point |
| [W144-vault-balance-preflight](W144-vault-balance-preflight.md) | Vault subscribe balance preflight |
| [W145-vault-payment-truth](W145-vault-payment-truth.md) | Vault payment queue status and retry |
| [W146-vault-member-filters](W146-vault-member-filters.md) | Vault member search and filters |
| [W147-vault-relay-health](W147-vault-relay-health.md) | Vault relay live health and diagnostics |
| [W148-vault-unapplied-payments](W148-vault-unapplied-payments.md) | Vault unapplied payments surface |
| [W149-vault-member-detail](W149-vault-member-detail.md) | Vault member detail and mobile subscriber cards |
| [W150-vault-calendar-reminders](W150-vault-calendar-reminders.md) | Vault calendar reminders |
| [W151-vault-refunds](W151-vault-refunds.md) | Vault member refunds |
| [W152-account-recovery-hardening](W152-account-recovery-hardening.md) | Offline owner signer, recovery alerts, printable QR card, multisig templates, key age, recovery mode, SmartLock review and watchlist authority alerts |
| [W152-vault-revocation](W152-vault-revocation.md) | Vault member revocation and restore |
| [W153-vault-activity-notifications](W153-vault-activity-notifications.md) | Vault activity and desktop alerts |
| [W154-vault-receipts-rc](W154-vault-receipts-rc.md) | Vault receipts and RC preflight |
| [W155-blog-members-archive](W155-blog-members-archive.md) | Members-only blog archive filter |
| [W156-vault-attention-dismissals](W156-vault-attention-dismissals.md) | Attention-list noise and dismissals |
| [W157-vault-relay-payment-detection](W157-vault-relay-payment-detection.md) | Relay provider detection and short-payment explanation |
| [W158-relay-operator-comps](W158-relay-operator-comps.md) | Operator-comped relay tenants |
| [W159-dashboard-clarity](W159-dashboard-clarity.md) | Creator dashboard clarity pass |
| [W160-dashboard-density](W160-dashboard-density.md) | Creator dashboard density and language pass |
| [W160-recovery-console-ia](W160-recovery-console-ia.md) | Mode-aware recovery console with hero, tabs, deep links and progressive disclosure |
| [W161-owner-workflow-withdrawal-routes](W161-owner-workflow-withdrawal-routes.md) | Owner prepare/sign/templates workflow and withdrawal-route warnings |
| [W163-recovery-permissions-link](W163-recovery-permissions-link.md) | Recovery links to the existing account Permissions editor |
| [W162-mainstream-readiness-audit](W162-mainstream-readiness-audit.md) | Live-browser a11y, heading, payout and link audit with lint guard |
| [W164-mainstream-adoption-pass](W164-mainstream-adoption-pass.md) | Search jumps and honesty, retry states, label-in-name, sign-in/join discoverability |
| [W165-blog-image-lcp](W165-blog-image-lcp.md) | Blog cover/card/hero image proxy resize and lead-image LCP priority |
| [W166-guest-onboarding](W166-guest-onboarding.md) | Guest-only Hive explainer and free-account callout on the home page |
| [W167-search-quality](W167-search-quality.md) | Exact-first search ranking, entity labels, honest result wording and saved-search removal |
| [W168-seo-social-correctness](W168-seo-social-correctness.md) | Conservative apex/blog canonical policy, metadata parity, sitemap and structured data |
| [W169-shop-membership-recovery](W169-shop-membership-recovery.md) | Shop/membership empty states, order and subscription recovery, seller and fee clarity |
| [W170-blog-media-css-guardrails](W170-blog-media-css-guardrails.md) | Direct blog-body image resizing, portfolio lightbox delivery and custom-CSS contrast warnings |
| [W171-i18n-spike](W171-i18n-spike.md) | Scoped English/Spanish home onboarding, locale persistence and translated-region language tags |
| [W172-docs-accuracy](W172-docs-accuracy.md) | Documentation accuracy: counts, routes, CORS and Vault limits |
| [W173-keyboard-browsing](W173-keyboard-browsing.md) | Route focus and announcements, j/k feeds, expanded g map and shortcut discovery |
| [W174-tip-dialog-rebuild](W174-tip-dialog-rebuild.md) | Recipient, amount, memo, encryption and inline Lightning invoice tip modal |
| [W175-local-fix-integration](W175-local-fix-integration.md) | custom_json queue labels, phishing defanging, comment reputation and palette focus |
| [W176-i18n-expansion](W176-i18n-expansion.md) | Sixteen interface locales, translated chrome/settings/command palette, plurals and Intl formatting |
| [W177-entitlements-analytics](W177-entitlements-analytics.md) | Entitlement shadow read, domain cutover modes and the log-driven analytics plan |
| [W178-launch-ux](W178-launch-ux.md) | Newcomer guide, settings/wallet hubs, natural URLs, broken-link and plain-English launch pass |
| [W179-market-trading-revamp](W179-market-trading-revamp.md) | Intent-based trading ticket, depth-aware instant fills, price ladder, ladders, basket, two-sided quotes, inventory and alerts |
| [W180-market-charts-strategy](W180-market-charts-strategy.md) | Price and depth charts, live row activity, faster confirmation, market pulse and grid strategy workbench |
| [W181-dashboard-first-screen](W181-dashboard-first-screen.md) | Public/account dashboard defaults, the pulse bar, first-screen balance and guest/empty states |
| [W182-witness-console](W182-witness-console.md) | Witness control panel: signing, feed, rank, voters, earnings, safety, governance, operations and public witness page |
| [W184-dashboard-attention-card](W184-dashboard-attention-card.md) | Read-only needs-attention card for rewards, wallet actions, notifications and drafts |
| [W185-dashboard-getting-started](W185-dashboard-getting-started.md) | Three-step getting-started checklist for new accounts |
| [W186-content-browser-settings](W186-content-browser-settings.md) | Guided source picker and grouped display options for the Content browser |
| [W187-tts-follow-along](W187-tts-follow-along.md) | Current-word highlighting and smooth auto-scroll while the post reader speaks |
| [W188-local-tts-follow-along](W188-local-tts-follow-along.md) | Follow-along for Pocket/Kokoro/Supertonic plus a persistent stop/resume bar |
| [W189-retire-kokoro](W189-retire-kokoro.md) | Retire Kokoro, purge its cached weights, and clarify Pocket/Supertonic languages |
| [W190-supertonic-acceleration](W190-supertonic-acceleration.md) | Remove Supertonic Fast and add WebGPU/thread-aware acceleration (superseded by W192) |
| [W191-download-hardening](W191-download-hardening.md) | Phased download status, small-file buffering and per-file stall timeouts |
| [W192-pocket-multilingual](W192-pocket-multilingual.md) | Replace Supertonic and WebGPU with six-language Pocket TTS 100M; keep English on 18M |
| [W193-ux-seo-perf-reliability-sweep](W193-ux-seo-perf-reliability-sweep.md) | Sitemap, richer metadata, noindex miss shells, LCP/service-worker work, honest failure states and a11y fixes |
| [W194-technical-hardening-and-polish](W194-technical-hardening-and-polish.md) | Deterministic E2E fixtures, compose weight, chain-verified entity metadata, legacy-host 301, content-language hreflang and SEO checks |
| [W195-optional-features-exploration](W195-optional-features-exploration.md) | Decision brief for composer, moderation, Vault, shop escrow, blog nav and i18n routing |
| [W196-composer-visual-editor](W196-composer-visual-editor.md) | Lazy full WYSIWYG mode with Markdown/Visual/HTML parity, tables, task lists and raw-HTML preservation |
| [W197-vault-tier-isolation](W197-vault-tier-isolation.md) | Per-tier creator keys, tier-bound bulletin keyrings and fail-closed reader selection |
| [W198-vault-relay-tier-bundle](W198-vault-relay-tier-bundle.md) | Named-tier relay bundles, `tierKeyrings` and tier-aware delegated issuance |
| [W199-relay-operator-console](W199-relay-operator-console.md) | Read-only relay health, tenant, bundle and payment console for operators |
| [W200-vault-waiting-vs-renewal](W200-vault-waiting-vs-renewal.md) | Separate locked-out members from valid grants renewing soon on the Vault dashboard |
| [W201-smartlock-webcrypto](W201-smartlock-webcrypto.md) | WebCrypto PBKDF2/AES-GCM SmartLock envelope with legacy SJCL upgrade |
| [W202-shop-completion](W202-shop-completion.md) | Recurring-transfer correctness, catalogue discovery, seller tools, receipts and purchase-bound reviews |
| [W203-magi-account-activity](W203-magi-account-activity.md) | Merge Magi contract calls with transfers in the wallet and operations feed |
| [W204-cross-chain-swap-quotes](W204-cross-chain-swap-quotes.md) | Public `/swap` quotes with partner links, estimate fallback and a nightly contract check |
| [W205-first-paint-reader-pass](W205-first-paint-reader-pass.md) | Consent prompt off the LCP path, a Reader preset, post-row image states and skip-link contrast |
| [W205-creator-claim-showcase](W205-creator-claim-showcase.md) | Claim wizard, public showcase, blog share action, reading progress/print styles and newsletter/studio cards |
| [W206-membership-levels](W206-membership-levels.md) | Optional membership levels, paywall chooser, multi-level dashboard aggregation and studio status |
| [W207-tiered-post-sections](W207-tiered-post-sections.md) | Per-tier encrypted post sections, inherited tiers, creator section editor and tier-aware relay grants |
| [W208-default-hiveio-blacklist](W208-default-hiveio-blacklist.md) | Default-on @hiveio safety-floor source with a local opt-out |
| [W209-composer-gallery-metadata](W209-composer-gallery-metadata.md) | Portable Markdown galleries with a lazy picker and a read-only cross-client metadata verifier |
| [W210-docs-deployment-truth](W210-docs-deployment-truth.md) | Deployment status, route atlas and CI hygiene truth pass |
| [W211-docs-drift-guard](W211-docs-drift-guard.md) | Documentation drift guard, consistency sweep and lint cleanup |
| [W212-dhf-ledger-insights](W212-dhf-ledger-insights.md) | Actual DHF payout ledger, insights view and honest paid/requested values |
| [W213-front-page-local-follows](W213-front-page-local-follows.md) | Front page, browser-local tag/community follows and public RSS feeds |
| [W214-theme-system-2](W214-theme-system-2.md) | Portable theme packs, generated blog skins, textures, focal points, credits, profile links and demo gallery |
| [W215-front-polish](W215-front-polish.md) | Front page tab memory/count, OPML import, JSON Feed, feed cursors and a `/front` perf budget |
| [W216-core-dev-follow-ups](W216-core-dev-follow-ups.md) | In progress: hardfork readiness for `delegate_rc` and HBD/HIVE DHF payouts shipped; lite-account reads and the HAF REST adapter planned |
| [W217-customisation-ia](W217-customisation-ia.md) | Design hub, explicit site/profile/blog scopes, live blog previews, claim `auto` default and custom-CSS provenance |
| [W218-hive-open-polls](W218-hive-open-polls.md) | Hive Open Polls display, posting-key voting, composer, token weighting and a default-on results privacy setting |
| [W219-update-notice-removal](W219-update-notice-removal.md) | Remove the proactive app update prompt and banner while keeping silent service-worker updates and stale-chunk recovery |
| [W220-revision-lens](W220-revision-lens.md) | Read-only on-chain post and comment revision history with frozen views, diffs and verification |
| [W221-passkey-vault-keys](W221-passkey-vault-keys.md) | Passkey-protected SmartLock role keys and Vault reader keys with password/device-key fallbacks |
| [W222-device-pairing](W222-device-pairing.md) | Local QR device pairing for SmartLock accounts and Vault reader keys with on-device camera scanning and passkey enrollment |
| [W223-app-workstreams-batch](W223-app-workstreams-batch.md) | App workstreams batch: wallet/markets, publishing, blogs/shop, social, search, identity, governance, offline/PWA, Wrapped and UX |
| [W224-trust-layer](W224-trust-layer.md) | Banksia Guard signing firewall, digest-bound passkey approvals/scoped grants, revocable device trust registry |
| [W225-portable-data](W225-portable-data.md) | Encrypted Banksia Kit capsule, encrypted Draft Rooms with three-way merge, creator Media & Rights Vault |
| [W226-creator-money](W226-creator-money.md) | Basis cost-basis/P&L ledger, TAPOS Treasury Desk, Payout Studio, persistent Till ledger |
| [W227-publishing-2](W227-publishing-2.md) | Provenance-linked Banksia Wire, composer clip studio, Margin Notes, read-only Embeds/oEmbed |
| [W228-automation-open-web](W228-automation-open-web.md) | Declarative Banksia Recipes, fragment Action Links, Query Studio and read-only Query Gateway |
| [W229-banksia-home](W229-banksia-home.md) | Self-hosted Banksia Home origin CLI and compose bundle with doctor/backup/restore |
| [W230-nft-explorer](W230-nft-explorer.md) | Read-only Hive NFT explorer, tracker client, holdings inventory and block/tx/nodes/wallet wiring |
| [W231-full-year-ledger-history](W231-full-year-ledger-history.md) | Full-year Hive account-history scan with historical USD prices in the Basis ledger |
| [W232-discoverability-and-ui-polish](W232-discoverability-and-ui-polish.md) | Guard discoverability and fail-closed fixes, route loading previews and PeakD spoiler rendering |
| [W233-i18n-foundation-and-core-surfaces](W233-i18n-foundation-and-core-surfaces.md) | First-class i18n runtime, complete Vue and service-string coverage, offline fallbacks, 16-locale catalogs, tone/terminology review and translation guide |
