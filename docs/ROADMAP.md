# Banksia roadmap

Last updated: 2026-12-07

This is the active roadmap. It lists the work that is still open and the
principles that constrain it. Delivered work and its verification records live in
[`docs/workstreams/`](workstreams/README.md) and are not repeated here.

## Current snapshot

- The 2026 revamp is deployed at <https://banksia.io>. The legacy
  <https://hive.ausbit.dev> host is compatibility-only: non-`@` paths 301 to
  the apex, literal `@` paths stay behind Cloudflare's managed challenge, and
  every canonical/sitemap/robots entry is apex-only.
- W207 adds **tiered post sections**: a post can carry several encrypted blocks,
  each bound to a membership tier. Higher tiers inherit lower-tier sections, and
  the relay issues one grant entry per inherited tier. See
  [`docs/workstreams/W207-tiered-post-sections.md`](workstreams/W207-tiered-post-sections.md).
- W206 adds optional **membership levels** to Vault: up to three support levels
  with their own price, cadence and benefits, one HOM product per level, a
  reader-facing level chooser, and dashboard aggregation across levels. W207
  turns those levels into optional content tiers. See
  [`docs/workstreams/W206-membership-levels.md`](workstreams/W206-membership-levels.md).
- W205 adds the creator path: a three-step claim wizard at `/claim` with a live
  theme preview, a curated `/showcase`, an `/import` surface that turns
  Substack/Medium HTML, WordPress XML, Markdown or a Banksia draft export into
  local drafts, a browser-only subscriber CSV cleaner, a real Buttondown/custom
  newsletter signup, a blog-host share action, reading progress and print
  styles, and newsletter/studio cards in blog settings. It reuses the existing
  posting-key claim and adds no new authority or custody.
  See [`docs/workstreams/W205-creator-claim-showcase.md`](workstreams/W205-creator-claim-showcase.md).
- The latest shipped slice covers local-first moderation (W73–W78), the
  user-selectable image proxy (W79), post quick look and feed position
  restoration (W80), the Banksia rebrand and banksia.io cutover (W81), CSP
  reporting, vhost hardening, dependency updates, the repaired E2E suite, the
  profile metadata editor with image uploads (W83), and account blogs on
  `*.banksia.io` (W84).
- W84 is deployed: `*.banksia.io` resolves, the origin metadata service proxies
  the apex shell and serves blog metadata, RSS, sitemap, robots, themed OG
  fallbacks and generated social cards, and the new SPA is live. A real claim
  has been tested and works, and the blog axe suite passes; custom domains
  remain. The KV-backed directory from this workstream was removed in W128.
- The Cloudflare metadata Worker was retired on 2026-11-29. Account/post
  previews, blog-host HTML/RSS/sitemap/robots and CSP reports now run in the
  origin metadata service (`deploy/origin/`) behind nginx, with the same
  five-minute cache and fail-open behaviour.
- W85 adds blog customisation parity and expansion: reader Light/Dark/System,
  five themes with opposite-mode variants, grid/list/magazine layouts, page
  width, typography, hero style, custom navigation, tags/reading-time toggles
  and accessibility preference support.
- W86 gives blog owners final control over the subdomain presentation: a
  block-based section builder (hero, pinned, archive, about, contact, text),
  sanitised custom CSS, custom logo/hero/favicon, and a 12 KB blog object.
- W87 adds the blog portfolio and Hive Open Market shop: a curated image
  gallery with a full-screen viewer, a product catalog from `content_type:
  "product"` posts, and a `/pay` handoff that derives the amount and purchase
  memo from chain data and queues an approved transfer on the apex.
- W88 makes the blog shop owner-usable: market-api discovery with chain
  fallback, tag/featured/filter/sort/search storefront, product detail pages
  with Product/Offer JSON-LD, a Product mode in the composer, a local cart,
  per-product checkout, and `/orders` reads of purchases, sales and
  subscriptions. The blog stays read-only; every payment and cancellation is
  queued on the apex for wallet review. The protocol reference, honest
  limitations, non-goal justifications and the plan for escrow, reviews,
  shipping, fiat on-ramps and independent indexing live in
  [`docs/HIVE_OPEN_MARKET.md`](HIVE_OPEN_MARKET.md).
- W89 adds Banksia Vault: a single-tier, text-only, self-sovereign beta for
  members-only blog content. A creator can lock a section or a whole post,
  publish a Hive Open Market membership product and a hidden grant container,
  and issue posting-key-signed bulletins that wrap a per-period ring key to each
  reader. Content is AES-256-GCM with P-256 ECDH + HKDF-SHA256 via WebCrypto;
  payments are direct HBD recurrent transfers with a 0% platform fee. The blog
  stays read-only and custom domains deep-link premium reads to the apex. W89
  is **deployed and fully live-smoked**: product/container, premium post,
  0.001 HBD payment, signed grant, desktop/mobile unlock, expiry, restore, a
  second reader key, and a real HF28 cancel were all verified on `ausbit.vsc` /
  `ausbitclank`. See
  [`docs/workstreams/W89-premium-memberships.md`](workstreams/W89-premium-memberships.md).
- W91 makes the shop Vault-aware: membership products are labelled and routed
  to `/subscribe` so the reader key is attached, `/pay` and cart checkout refuse
  a generic membership transfer, and `/orders` links membership management to
  `/subscriptions`. No Vault crypto, metadata or grant code changed. See
  [`docs/workstreams/W91-shop-vault-integration.md`](workstreams/W91-shop-vault-integration.md).
- W92 adds public seller context to shop product pages: account age, Hive
  reputation, post count, a Banksia profile link and a “seller edited this
  product” note from the chain `last_update`. It is explicitly contextual, not a
  buyer-protection score. See
  [`docs/workstreams/W92-shop-seller-trust.md`](workstreams/W92-shop-seller-trust.md).
- W93 fixes Vault subscription cancellation: a plan with access but no open
  recurring transfer no longer offers Cancel, and the cancel operation now
  carries a non-zero `pair_id` so HF28 can find the right plan. See
  [`docs/workstreams/W93-subscription-cancel-safety.md`](workstreams/W93-subscription-cancel-safety.md).
- W94 adds a read-only Vault pending-grant badge to the account menu and makes
  the dashboard auto-issue interval visibility-aware. The badge is counted from
  public history and the verified bulletin, is cached for 60 seconds, and never
  signs anything. See
  [`docs/workstreams/W94-vault-pending-badge.md`](workstreams/W94-vault-pending-badge.md).
- W95 is a reliability sweep: post-detail caches now invalidate after a write,
  account-history filters rebuild instead of growing, malformed filter names no
  longer throw, empty filtered pages stop spinning, `/tip` and `/token` have
  loading/not-found/heading states, account-creation pollers pause on hidden
  tabs, and three legacy pages have a page-level `h1`. See
  [`docs/workstreams/W95-reliability-sweep.md`](workstreams/W95-reliability-sweep.md).
- W96 removes duplicated read work on the account, delegation, price, search,
  trail and wallet paths, and guards post navigation against stale responses.
  See
  [`docs/workstreams/W96-read-path-performance.md`](workstreams/W96-read-path-performance.md).
- W97 names icon-only controls, replaces mouse-only amount/preview actions with
  real buttons, removes the nested “Remember me” checkbox and makes the
  recently-voted carousel respect reduced motion with capped retries. See
  [`docs/workstreams/W97-component-a11y.md`](workstreams/W97-component-a11y.md).
- W98 makes the action queue verify the chain-required authority and the
  signed-in owner, stops active actions from auto-sending or auto-retrying, and
  binds self-reblogs, deletes and Vault companions to that owner. See
  [`docs/workstreams/W98-queue-authority.md`](workstreams/W98-queue-authority.md).
- W99 hardens the metadata layer, blog CSS/navigation/routes, RSS escaping and
  Hive Open Market price/quantity handling. See
  [`docs/workstreams/W99-blog-shop-hardening.md`](workstreams/W99-blog-shop-hardening.md).
- W100 adds amount-aware Lightning payment links: `amount` + `currency` on
  `/lightning?pay=…` prefills an exact HBD/HIVE wallet debit including the
  bridge fee, the pay dialog solves the recipient invoice sats out of the total,
  and the spend is still quoted and reviewed before a `manualOnly` queue item.
  See
  [`docs/workstreams/W100-lightning-amount-links.md`](workstreams/W100-lightning-amount-links.md).
- W101 hardens dashboard account switching, HiveAuth session storage/expiry,
  SmartLock memo and timeout boundaries, and the notification inbox races. See
  [`docs/workstreams/W101-dashboard-session-races.md`](workstreams/W101-dashboard-session-races.md).
- W102 fixes account search results, renders real facets, makes `?page=`
  authoritative, reports failed groups honestly and validates API-node URLs.
  See
  [`docs/workstreams/W102-search-settings.md`](workstreams/W102-search-settings.md).
- W103 scopes the action queue, settings, notifications and community
  subscriptions to the signed-in account, fixes cache de-dupe/invalidation and
  one-shot timers, and preserves settings during boot node probing. See
  [`docs/workstreams/W103-state-cache-scoping.md`](workstreams/W103-state-cache-scoping.md).
- W104 hardens HiveAuth image uploads, card-image proxying, code-fence image
  detection, claim authority matching, safe Hivedex payment links and the
  create/claim form state. See
  [`docs/workstreams/W104-media-account-hardening.md`](workstreams/W104-media-account-hardening.md).
- W105 protects search state and returning-user settings: a cleared query
  invalidates its in-flight read, account results merge once, re-submit and saved
  searches use resolved/submitted state, `Esc` works, the search status is a
  persistent live region, notifications drop the unused menu role, a guest boot
  read can no longer consume legacy settings, and every CSV export neutralises
  spreadsheet formulas. See
  [`docs/workstreams/W105-search-data-integrity.md`](workstreams/W105-search-data-integrity.md).
- W106 hardens the blog tenant and dashboard: contributor posts wait for tenant
  settings, pinned posts resolve contributors and stay post-filtered, dashboard
  fallback saves to the account scope, an identity switch closes the editor,
  widget reads are invalidated on unmount and account switch, explicit refresh
  bypasses the read cache, witness/wallet/operations state reports missing data
  honestly, polling skips overlapping async ticks, and social cards measure with
  the font they draw. See
  [`docs/workstreams/W106-dashboard-blog-reliability.md`](workstreams/W106-dashboard-blog-reliability.md).
- W107 adds opt-in post-creation delegation to `/create` and `/create/claim`:
  the sponsor can queue a posting-authority `rc` custom_json for Resource
  Credits and an active-authority `delegate_vesting_shares` for HP, each after
  the creation item and reviewed separately. See
  [`docs/workstreams/W107-account-delegation.md`](workstreams/W107-account-delegation.md).
- W108 keeps the dashboard grid mounted across Customise/Cancel and recycles
  live widgets when they scroll off-screen, so pollers stop and the edit
  transition no longer remounts every widget. See
  [`docs/workstreams/W108-dashboard-edit-lifecycle.md`](workstreams/W108-dashboard-edit-lifecycle.md).
- W109 fixes proposal and funding truth: vote reads are filtered to the
  requested proposal/voter, funding totals exclude the return proposal and
  implausible spam, the epoch sentinel is “never voted”, the detail page cannot
  claim “Funded” without the threshold, and upcoming/count labels are honest.
  See
  [`docs/workstreams/W109-proposal-governance-truth.md`](workstreams/W109-proposal-governance-truth.md).
- W110 hardens wallet, market and witness paths: claim rewards is posting
  authority, auto-send stops at a pending active item, Hive-Engine JSON is
  serialised, memo encryption is only offered where it exists, amount/ID/rounding
  validation is shared, and witness reads are identity-bound and filtered. See
  [`docs/workstreams/W110-wallet-witness-safety.md`](workstreams/W110-wallet-witness-safety.md).
- W111 pages proposal voters with a cursor and reserves an active powerdown
  before offering a delegation max. See
  [`docs/workstreams/W111-proposal-paging-delegation.md`](workstreams/W111-proposal-paging-delegation.md).
- W112 routes account-authority add/remove through the active signing queue,
  preserving keys, threshold, memo key and metadata, and refuses owner changes
  the queue cannot sign. See
  [`docs/workstreams/W112-authority-queue.md`](workstreams/W112-authority-queue.md).
- W113 makes composer drafts owner-scoped and autosave-safe, keeps unsaved work
  on draft switches/import/cross-tab deletion, restores Keychain reply
  `comment_options`, and aligns the publish checklist with the operation builder.
  See
  [`docs/workstreams/W113-composer-draft-integrity.md`](workstreams/W113-composer-draft-integrity.md).
- W114 hardens blog canonical/feed policy and shop attribution: unclaimed posts
  are noindex, disallowed contributors/products are rejected, feeds hide Vault
  plumbing, reserved/dotted permlinks use `/p/`, and order rows require the
  recipient to be the product author. See
  [`docs/workstreams/W114-blog-shop-seo.md`](workstreams/W114-blog-shop-seo.md).
- W115 re-verified stale `/api/blogs` entries against the on-chain directory
  flag, so an opted-out blog could not remain visible through the public API.
  Superseded by W128, which removed the KV-backed directory. See
  [`docs/workstreams/W115-blog-directory-optout.md`](workstreams/W115-blog-directory-optout.md).
- W116 adds a Keychain-only owner-authority add/remove flow and keeps every
  other signer fail-closed; active/posting edits stay queued. See
  [`docs/workstreams/W116-owner-authority.md`](workstreams/W116-owner-authority.md).
- W117 adds active/posting public-key add/remove through the signing queue while
  preserving every other authority field. See
  [`docs/workstreams/W117-authority-key-editing.md`](workstreams/W117-authority-key-editing.md).
- W118 adds batch-creation delegation: HP follows each create in the atomic
  active transaction, and RC is a separate posting action after the accounts are
  confirmed. See
  [`docs/workstreams/W118-batch-delegation.md`](workstreams/W118-batch-delegation.md).
- W119 adds “Duplicate as new” to the composer's edit view, so payout and
  beneficiary changes can be applied to a fresh post instead of silently
  ignored on the edit. See
  [`docs/workstreams/W119-duplicate-edit-draft.md`](workstreams/W119-duplicate-edit-draft.md).
- W120 warns before retrying a failed active queue item that the earlier
  broadcast may already have landed, with a link to the account's activity. See
  [`docs/workstreams/W120-active-retry-guidance.md`](workstreams/W120-active-retry-guidance.md).
- W121 reconciles a failed active queue item against the chain before retry:
  a known tx id is checked with `transaction_status_api.find_transaction`, and
  transfers/recurring transfers are matched in bounded account history. Found
  items become sent without another signature; an inconclusive lookup fails
  closed. See
  [`docs/workstreams/W121-active-retry-reconciliation.md`](workstreams/W121-active-retry-reconciliation.md).
- W122 verifies that Hive Keychain's dApp API cannot sign owner changes: its
  request schema accepts only posting/active roles and hard-codes active
  signing for authority requests. Owner authority is now read-only with an
  explained fail-closed path; active/posting edits are unchanged. Owner key
  replacement and owner thresholds remain blocked. See
  [`docs/workstreams/W122-owner-authority-blocker.md`](workstreams/W122-owner-authority-blocker.md).
- W123 shortened the public-directory re-verify window from six hours to 30
  minutes and made directory verification fail safe. Superseded by W128, which
  removed the KV-backed directory. See
  [`docs/workstreams/W123-blog-directory-staleness.md`](workstreams/W123-blog-directory-staleness.md).
- W128 removes the KV-backed blog directory and the Cloudflare KV binding.
  The metadata layer (then the Cloudflare Worker) no longer wrote or deleted KV
  entries on blog requests, so the free-tier delete storm stopped; blog hosts,
  OG previews, RSS and sitemap were unchanged. See
  [`docs/workstreams/W128-blog-directory-removal.md`](workstreams/W128-blog-directory-removal.md).
- W124 re-checks batch creation: HP remains inside the single active creation
  transaction, RC remains a separate posting transaction only for confirmed
  accounts, and failure states are now covered by 6 component tests. The
  operator testnet checklist is in
  [`docs/account-creation-testnet-smoke.md`](account-creation-testnet-smoke.md);
  a live run is blocked on testnet Keychain access. See
  [`docs/workstreams/W124-batch-testnet-checklist.md`](workstreams/W124-batch-testnet-checklist.md).
- W125 adds local ignored tags: browse, community, tag and dashboard feeds drop
  matching posts, while a post opened directly is never hidden. The list is
  managed in `/settings/moderation`, the browse filter dialog and quick tag
  actions. See
  [`docs/workstreams/W125-ignored-tags.md`](workstreams/W125-ignored-tags.md).
- W126 is a public-promotion UX pass for Banksia Vault: reader paywall hierarchy
  and recurrence copy, a plain-language subscribe page, blog membership
  discovery (nav link, callout and Members badges in blog cards, feeds and the
  quick look), an apex account membership
  card, in-context sign-in/account-creation paths, a one-action creator setup
  with advanced tools collapsed, reader access-end/renewal states, a creator
  next-step and waiting-time dashboard, a dashboard share-links card, and
  updated `/blogs` and README messaging. It also stops an account with no
  history from being reported as “Account not found”, fixes one-time grants to
  use the plan period, and adds a creator runbook/refund/support kit. Crypto,
  schemas, payment operations and authority are unchanged. Local gate: lint
  clean, **267 files / 2,524 unit tests**, build succeeded, **156 functional
  Chromium checks**, **223 full release-gate checks**, and **16/16 Vault checks**
  with axe at 390 and 1440, and `bun run perf:check` passed. Deployed on
  2026-11-29 at `20261129T023010Z-584598553373`; edge verification and a
  read-only live route smoke passed. The paid two-account live smoke remains.
  See
  [`docs/workstreams/W126-vault-public-ux.md`](workstreams/W126-vault-public-ux.md).
- W127 makes vote history work in both directions: `/@:username/upvotes` joins
  the existing downvotes page on one shared view, either route can show received
  or given votes for any account, and a new post-feed mode renders the filtered
  targets as previews. See
  [`docs/workstreams/W127-upvote-history-feed.md`](workstreams/W127-upvote-history-feed.md).
- W130 makes the optional Vault relay discoverable and gives creators a copyable
  operator handoff. It also adds a managed-relay marketplace: `/relays` puts
  self-hosting first, lists providers published as Hive Open Market
  subscriptions, and reuses the existing recurring HBD payment queue. Operators
  can publish a listing at `/settings/relay-provider`. The open-source relay is
  at <https://github.com/ausbitbank/banksia-vault-relay>; the managed-hosting
  design and phases are in
  [`docs/integrations/vault-relay-hosting.md`](integrations/vault-relay-hosting.md).
  Deployed on 2026-11-29 at `20261129T034739Z-3ec50b715b51`. See
  [`docs/workstreams/W130-vault-relay-discovery.md`](workstreams/W130-vault-relay-discovery.md).
- Local verification on 2026-11-28: `bun run lint` clean,
  `bun run test` green with **2,411 tests across 250 files**, `bun run build`
  succeeded, and the full Chromium suite passed **214 checks** (4 passed only
  after a retry and are reported as flaky). `bun run
  perf:check` passed in an isolated worktree; the shared worktree's uncommitted
  Vault changes push the same routes slightly over budget. Four E2E checks hit a
  missing `dist` while a concurrent session rebuilt the shared worktree and all
  four passed on isolated rerun. The four Playwright failures listed in the
  pre-W89 snapshot (badges shelf, login-key guide, header lockup, profile-skin
  scope) do not reproduce on this tree. The full Chromium suite remains the
  release gate.
- W134 is a first-run UX pass for the launch surfaces: a persistent blog
  settings save bar with unsaved-change guards, visual theme cards, owner-aware
  unclaimed-blog copy, direct sign-in buttons on blog/Vault/order/payment
  pages, “Review in signing queue” actions, friendly `/subscribe` and `/pay`
  empty states, a plain-language HBD help panel, and fixes for the missing
  `BlogHome.canEdit` and `VaultSettings.commitBenefits` bindings. No signing,
  payment or authority code changed. Verified locally; not deployed. See
  [`docs/workstreams/W134-first-run-blog-ux.md`](workstreams/W134-first-run-blog-ux.md).
- W135 is a second blog/Vault polish pass: pasted post links for pinned,
  portfolio and featured fields, inline branding image uploads, reserved-name
  guards, a blog post Share action and searchable 404s, owner-aware shop and
  portfolio empty states, membership help on the contact page, a metadata
  budget guard in the blog save bar, and reader-facing protocol copy replaced
  with “access update” and “private key”. No signing or payment logic changed.
  Verified locally; not deployed. See
  [`docs/workstreams/W135-blog-link-share-polish.md`](workstreams/W135-blog-link-share-polish.md).
- W136 fixes blog post not-found metadata: a missing or disallowed post (or a
  route without a permlink) now replaces the previous title, canonical, Open
  Graph card and JSON-LD with a `noindex` “Post not found” page. A loaded post
  still sets its article metadata as before. See
  [`docs/workstreams/W136-blog-post-notfound-meta.md`](workstreams/W136-blog-post-notfound-meta.md).
- W139 adds the account recovery and key safety console at `/recovery`:
  authority timeline, 30-day owner recovery window, pending trustee requests,
  recovery-account health, baseline fingerprints, signed public-key trustee
  request links, signed owner-key recovery drills, account-menu recovery alerts,
  owner-operation packets for external signing, active-authority panic actions,
  and a fresh witness signing-keypair generator. It also hardens the queue so
  owner-only operations fail closed instead of asking for active authority. See
  [`docs/workstreams/W139-account-recovery-key-safety.md`](workstreams/W139-account-recovery-key-safety.md).
- W140 polishes the Hive Open Market shop. Authoring, parsing and checkout share
  the HOM price and recurrence bounds; one-time products omit
  `subscription_recurrence`; a chain failure surfaces as an error instead of an
  empty catalogue; checkout falls back to the local cart and can remove
  unavailable lines; subscription re-adds no longer stack quantities; mixed
  HBD/HIVE price sorting is grouped and labelled; product descriptions render
  through the sanitised post renderer; and the “You bought this” badge is read
  from recent public history instead of dead cross-origin storage. See
  [`docs/workstreams/W140-shop-polish.md`](workstreams/W140-shop-polish.md).
- Local verification on 2026-11-30 on the integrated `origin/master` (W121–W124
  plus W136): `bun run lint` clean, `bun run test` green with **2,644 tests
  across 279 files**, `bun run build` succeeded, `bun run perf:check` passed,
  and `bun run test:e2e:full` passed **243 checks** with no retries. The blog
  post not-found state is axe-clean at 1440×900 and 390×844. Owner authority
  remains unsignable in dApp wallets; W139 adds an external owner-operation
  handoff, and the batch testnet smoke remains an operator run.
- W152 finishes the W139 recovery follow-ups: an offline owner signer that
  exports TAPOS/expiry packets and verifies recovered signer keys before
  broadcast, opt-in browser notifications with an always-on in-app alert list,
  printable recovery cards and locally rendered QR codes, single/2-of-2/2-of-3/
  guardian owner templates, key-age reminders, a recovery-mode queue flag, a
  SmartLock device review and local watchlist authority-change alerts. The live
  testnet recovery smoke is documented as an operator run in
  [`docs/recovery-testnet-smoke.md`](recovery-testnet-smoke.md) and was not
  executed because no testnet node or funded accounts were available. See
  [`docs/workstreams/W152-account-recovery-hardening.md`](workstreams/W152-account-recovery-hardening.md).
- W160 restructures the recovery console around the visitor's situation. A
  checkup, incident or trustee mode selects the default tab and a single next
  action; Overview, Review, Recover and Harden replace the 18-card wall, with
  deep links (`?view=review`), status dots for hidden findings, a collapsed
  readiness checklist and top-three signals. No feature or authority check was
  removed. See
  [`docs/workstreams/W160-recovery-console-ia.md`](workstreams/W160-recovery-console-ia.md).
- W161 consolidates the owner operation, templates and offline signer into one
  Prepare → Sign & broadcast → Templates workflow, and adds vesting withdrawal
  routes to the recovery audit: current routes are displayed, external routes
  warn in findings, the readiness checklist and the panic card, route changes
  appear in the authority timeline, and a route can be cancelled with active
  authority. See
  [`docs/workstreams/W161-owner-workflow-withdrawal-routes.md`](workstreams/W161-owner-workflow-withdrawal-routes.md).
- W162 is a mainstream-readiness audit of the built app against live chain data:
  one `h1` on every account subpage, axe-clean Hive-Engine token trades, named
  loading regions instead of illegal `aria-label` wrappers, readable tab count
  badges, full paid-post payouts and a lint guard against generic-role ARIA
  labels. No signing, payment, authority or crypto behaviour changed. Verified
  with 2,991 unit tests, a 33-route axe pass at 1440px and 390px, the full
  Chromium gate and a navigation/overflow crawl; stale bundle budgets were
  refreshed from a clean-HEAD measurement. See
  [`docs/workstreams/W162-mainstream-readiness-audit.md`](workstreams/W162-mainstream-readiness-audit.md).
- W163 links the recovery console to the existing account Permissions editor:
  the account Authorities card has a `#authorities` anchor, Harden has an
  **Existing Permissions editor** card, the owner workflow footer links to it,
  and active-authority findings route there instead of the top of the account
  page. See
  [`docs/workstreams/W163-recovery-permissions-link.md`](workstreams/W163-recovery-permissions-link.md).
- W164 is a second mainstream-adoption pass: honest zero-count tag suggestions,
  pasted-link search jumps, distinct “Account unavailable” and “Wallet
  unavailable” retry states, a visible Sign in trigger, Join Hive in the drawer
  and footer, 24px tag-ignore touch targets, a missing About pattern asset and
  WCAG 2.5.3 Label-in-Name across form controls. The account/login refactor is
  covered by the same checks. See
  [`docs/workstreams/W164-mainstream-adoption-pass.md`](workstreams/W164-mainstream-adoption-pass.md).
- W165 moves blog covers, logos, avatars, post covers and card/shop/portfolio
  thumbnails onto the reader's selected image proxy at display size, starts the
  blog post's lead body image eagerly, and stops the preload path waiting for
  every body image. Live logos and cards shrink by 48–99% (the live
  `ausbitbank` logo drops from 4.07 MB to 17 KB), and the demo blog home LCP
  falls from 1.87 s to 0.60 s at 1440px. No signing, payment, authority, crypto
  or moderation behaviour changed. Deployed on 2026-12-02 at
  `20261202T092212Z-8178ddf14beb`. See
  [`docs/workstreams/W165-blog-image-lcp.md`](workstreams/W165-blog-image-lcp.md).
- W166 adds a guest-only, dismissible Hive explainer above the home dashboard:
  one sentence on what Hive is, a link to `/about`, a 44px **Create a free
  account** link to `/join`, and a **Not now** choice stored locally. It is
  hidden for signed-in visitors and while editing, adds no network request, and
  leaves the home LCP and all performance budgets unchanged. Deployed on
  2026-12-02 at `20261202T101033Z-e4db6c0573e4`. See
  [`docs/workstreams/W166-guest-onboarding.md`](workstreams/W166-guest-onboarding.md).
- W167 tightens search quality without inventing data: exact tag/witness/
  proposal/community/title matches rank first, result groups name their entity
  (Account, Post, Tag, Community, Block, Transaction, Proposal, Witness), the
  status says “Showing N results”, and a zero-result query keeps its honest
  zero-count tag suggestion and links it in the empty state. Saved-search removal
  is covered end to end. Deployed on 2026-12-02 at
  `20261202T104240Z-65f37ee4fd92`. See
  [`docs/workstreams/W167-search-quality.md`](workstreams/W167-search-quality.md).
- W168 makes the apex/blog duplicate canonical policy explicit and shared by the
  SPA and the origin metadata service: an apex post stays self-canonical unless
  the author owns an explicitly claimed blog that publishes the post, in which
  case the stable `<account>.banksia.io` URL is canonical. Contributor and
  custom-domain duplicates stay on the apex, and canonical/`og:url`/Article URL
  now agree. The metadata sidecar also gains community RSS/sitemap inclusion and
  portfolio/shop sitemap entries. Deployed on 2026-12-02 at
  `20261202T105729Z-8236a6ab6bb1`, with the metadata sidecar rebuilt separately.
  The post budget grew by a documented ~2.3 KB. See
  [`docs/workstreams/W168-seo-social-correctness.md`](workstreams/W168-seo-social-correctness.md).
- W193 is a cross-surface UX, SEO, performance and reliability sweep. It adds a
  build-generated sitemap, richer social/article/breadcrumb metadata, noindex
  miss shells for unknown dynamic URLs, an archive-sized blog sitemap, LCP
  priority feed images, immutable service-worker caching, honest withdraw/RC
  failure states, bounded external reads, Save-Data-aware node probing, and a
  set of contrast, keyboard, focus and reduced-motion fixes. Performance budgets
  were refreshed for the added metadata code; initial JS and LCP budgets are
  unchanged. See
  [`docs/workstreams/W193-ux-seo-perf-reliability-sweep.md`](workstreams/W193-ux-seo-perf-reliability-sweep.md).
- W194 closes the follow-on engineering items: deterministic E2E account,
  wallet and proposal fixtures; ~28 KB gzip less compose startup for
  members-only tooling; chain-verified block/transaction/proposal metadata;
  a permanent legacy-host 301; content-language hreflang; an axe theme matrix
  with Solarpunk/Honeycomb contrast repairs; automatic blog-portfolio inclusion
  for the composer flag; and a repeatable SEO checker/runbook. See
  [`docs/workstreams/W194-technical-hardening-and-polish.md`](workstreams/W194-technical-hardening-and-polish.md).
- W169 improves shop and membership recovery without changing payment
  semantics: bulk removal of unavailable cart lines, clearer fee/active-key copy,
  retry/cart/catalogue/orders paths in empty and total-failure states, order
  transaction links, the visible account-history window, subscription history and
  retry states, seller context and explicit no-reviews/no-escrow copy. Deployed
  on 2026-12-02 at `20261202T111148Z-7cf956010b57`. See
  [`docs/workstreams/W169-shop-membership-recovery.md`](workstreams/W169-shop-membership-recovery.md).
- W172 brings the public and operator documentation back in line: verified test
  counts and routes, the Vault 512-shard/~140,000-member ceiling and `shardAlg:
  2`, dated v4v.app CORS observations, the implemented `/@:account/pos` surface,
  and the missing W141–W161/W167–W169 index entries. Documentation-only, merged
  after the W169 build. See
  [`docs/workstreams/W172-docs-accuracy.md`](workstreams/W172-docs-accuracy.md).
- W170 finishes the blog media follow-up: direct body images that survive the
  render helper get display-sized, responsive proxy copies with a one-time
  original fallback; the portfolio lightbox uses the shared responsive image;
  and the blog settings editor warns when owner CSS sets text/background pairs
  below WCAG AA, including a manual-check note for variable/image/gradient
  pairs. Deployed on 2026-12-02 at `20261202T121548Z-3bba029df30e`. See
  [`docs/workstreams/W170-blog-media-css-guardrails.md`](workstreams/W170-blog-media-css-guardrails.md).
- W171 is a scoped i18n spike: English and Spanish for the home header, quick
  links and guest onboarding, with browser-language detection, a persisted
  **Interface language** choice in Settings, English fallback and `lang="es"` on
  the translated regions. Dashboard labels, posts and the rest of the app stay
  in their own language; RTL, pluralisation and locale-aware metadata remain
  follow-up. Deployed on 2026-12-02 at `20261202T123451Z-b7b35a5a7c42`. See
  [`docs/workstreams/W171-i18n-spike.md`](workstreams/W171-i18n-spike.md).
- W173 completes the keyboard-browsing path: focus and screen-reader
  announcements follow client-side navigation, feed cards support `j`/`k`,
  the `g` map covers every main surface, the shortcut list is in the drawer,
  and the header keycap adapts to the platform modifier. No authority or
  signing path changed. See
  [`docs/workstreams/W173-keyboard-browsing.md`](workstreams/W173-keyboard-browsing.md).
- W174 rebuilds the tip flow as a focused modal: recipient identity, HBD/HIVE/
  Lightning rails, presets, custom amounts, balance and Max, an optional
  encrypted memo, inline Lightning invoices through a reusable receive form, and
  a queued-for-signing state. Existing receive and Zap surfaces keep working.
  See [`docs/workstreams/W174-tip-dialog-rebuild.md`](workstreams/W174-tip-dialog-rebuild.md).
- W175 integrates four local fixes: plain-language `custom_json` queue labels,
  phishing defanging for encoded and lookalike `hive.blog` references, correct
  bridge comment reputation scaling, and command-palette focus before the
  opening transition ends. No authority or signing path changed. See
  [`docs/workstreams/W175-local-fix-integration.md`](workstreams/W175-local-fix-integration.md).
- W176 expands the i18n spike into a real interface layer: sixteen locales,
  translated site chrome, settings, command palette and shared UI, plural rules
  through `Intl.PluralRules`, and locale-aware number/date/relative-time
  formatting. Posts stay in their author's language and the command catalog
  keeps English search aliases. See
  [`docs/workstreams/W176-i18n-expansion.md`](workstreams/W176-i18n-expansion.md).
- W177 adds the entitlement shadow read and the first new product on the shared
  billing loop. The domain control plane gains `off` / `shadow` / `authoritative`
  modes (authoritative also syncs the entitlement gate) and an offline
  comparison CLI; the `analytics` plan is enabled at 1 HBD per 30 days with an
  explicit-consent first-party event pipeline, SQLite event store, creator and
  browser operator summaries, and a `/analytics` creator page (direct-address
  only until launch). The operator panel unlocks with a posting-key challenge
  for `ausbitbank` and `banksia-io`. nginx snippets for
  `/api/entitlements` and `/api/analytics` are installed. Local gate: lint clean,
  **3,217 fast unit tests**, build succeeded, and analytics/consent E2E checks
  with axe. See
  [`docs/workstreams/W177-entitlements-analytics.md`](workstreams/W177-entitlements-analytics.md).
- W178 is a public-launch newcomer pass: a plain-English `/start` guide,
  real `/settings` and `/wallet` hubs, Privacy and Terms pages, natural-URL
  redirects, a sign-in menu that reveals its methods while typing, unload guards
  for generated keys, and fixes for witness, notification, 404-search and
  community-header dead ends. Primary copy on join, markets, Lightning,
  proposals, witnesses, wallet and publishing is rewritten in plain English.
  No authority, signing, payment or Vault semantic changed. See
  [`docs/workstreams/W178-launch-ux.md`](workstreams/W178-launch-ux.md).
- W187 adds follow-along reading to the post reader. The system voice reports
  word boundaries, the current word is highlighted, and the viewport scrolls
  only when it leaves the middle reading band. The Reader menu has a
  **Follow along** toggle. See
  [`docs/workstreams/W187-tts-follow-along.md`](workstreams/W187-tts-follow-along.md).
- W188 extends follow-along to Pocket, Kokoro and Supertonic by mapping each
  worker's speech span to the article and interpolating a word position on the
  audio clock. Pocket uses sentence spans and actual completed-audio durations;
  installed local engines warm in the background; the slow engines use a larger
  initial buffer. A fixed Reading controls bar adds Stop and Resume follow after
  the menu closes, `Escape` stops playback, and manual scrolling pauses
  auto-scroll. Local timing remains approximate rather than forced-aligned. See
  [`docs/workstreams/W188-local-tts-follow-along.md`](workstreams/W188-local-tts-follow-along.md).
- W189 retired Kokoro. A startup cleanup sweeps Kokoro-named cache entries and
  repairs a stored Kokoro provider preference. See
  [`docs/workstreams/W189-retire-kokoro.md`](workstreams/W189-retire-kokoro.md).
- W190 trialled Supertonic acceleration: it removed the low-quality 2-step
  “Fast” profile and added an off-by-default WebGPU toggle with a CPU retry.
  WebGPU never beat CPU reliably, and Supertonic was retired in W192. The
  thread-aware WASM helper remains and activates when the document is
  cross-origin isolated. See
  [`docs/workstreams/W190-supertonic-acceleration.md`](workstreams/W190-supertonic-acceleration.md).
- W191 hardens TTS downloads after a Chromium stall at `config.json`: files up
  to 64 MB are buffered instead of tee'd into the Cache API, every file has a
  stall timeout with a clear error, the dialog reports requesting,
  downloading, verifying and storing phases, and a hung Cache API write offers
  **Repair browser storage** (caches and service worker only, keeping Vault
  keys and settings). See
  [`docs/workstreams/W191-download-hardening.md`](workstreams/W191-download-hardening.md).
- W192 replaces Supertonic with Pocket TTS 100M, removes WebGPU entirely, and
  adds six per-language INT8 ONNX bundles (French, German, Spanish, Italian,
  Portuguese and Dutch). English stays on Pocket 18M after the 100M English
  voice sounded worse. Supertonic cache entries and preferences are purged on
  boot. See
  [`docs/workstreams/W192-pocket-multilingual.md`](workstreams/W192-pocket-multilingual.md).
- W195 is a decision brief for the remaining optional feature workstreams
  (composer, moderation, Vault tiers/media, shop escrow, blog navigation and
  i18n routing); it changes no runtime behaviour. See
  [`docs/workstreams/W195-optional-features-exploration.md`](workstreams/W195-optional-features-exploration.md).
- W196 adds the composer's Visual mode: a lazy Tiptap editor with Markdown as
  the canonical body, tables, task lists, code languages, undo/redo and
  byte-preserving raw HTML/embed round-trips. It adds no new authority and the
  compose route remains inside its performance budget. See
  [`docs/workstreams/W196-composer-visual-editor.md`](workstreams/W196-composer-visual-editor.md).
- W197 makes a named Vault tier a real key boundary. Per-tier creator key sets,
  tier-bound sealed keyrings, per-reader tier entries and a fail-closed reader
  replace the previous shared-ring-key behaviour; pre-tier bulletins remain
  readable through a narrow legacy fallback. No tier UI or pricing shipped. See
  [`docs/workstreams/W197-vault-tier-isolation.md`](workstreams/W197-vault-tier-isolation.md).
- W198 carries named tiers through the relay wire contract: the bundle may carry
  `tierKeys`, the relay seals `tierKeyrings`, and delegated issuance uses the
  product tier's key set or fails closed. See
  [`docs/workstreams/W198-vault-relay-tier-bundle.md`](workstreams/W198-vault-relay-tier-bundle.md).
- W199 adds a read-only relay operator console at `/relays/operator`. It joins
  the relay account's public status (health, capacity, tenants, certificates and
  bundle periods) with the provider's matched HBD payment history, sorts tenants
  needing review first and exports the payment ledger as CSV. It adds no signing,
  key, bundle or billing authority. See
  [`docs/workstreams/W199-relay-operator-console.md`](workstreams/W199-relay-operator-console.md).
- W201 moves SmartLock to a WebCrypto PBKDF2-SHA256 (600,000 iterations) +
  AES-256-GCM envelope with role-bound authenticated data. Legacy SJCL AES-CCM
  records still decrypt and are upgraded per role after a successful unlock, so
  the first unlock pays the old cost once and later unlocks use native crypto.
  See
  [`docs/workstreams/W201-smartlock-webcrypto.md`](workstreams/W201-smartlock-webcrypto.md).
- W202 completes the Hive Open Market shop loop: recurring transfers now derive
  executions from their recurrence and enforce Hive's 2-payment/730-day limits;
  `fill_recurrent_transfer` and failed renewals are modelled as payments;
  checkout shows the exact entitlement memo and clears queued handoffs; cart
  totals only include payable lines; catalogue search/tag/co-author filters use
  the market API and URL state; sold-out products are hidden by default; and
  `/seller`, receipts, CSV export, calendar reminders and opt-in purchase-bound
  reviews ship without a server-side order database. See
  [`docs/workstreams/W202-shop-completion.md`](workstreams/W202-shop-completion.md).
- W203 completes Magi account activity: the wallet and operations widget now
  merge `findTransaction` contract calls, actions and output CIDs with ledger
  transfers, so calls with no money movement no longer disappear. A call that
  has a transfer keeps the ledger amount but inherits the call label and action
  summary, and pure calls link to their anchored Hive block. Read-only, with a
  ledger-only fallback for nodes without `findTransaction`. See
  [`docs/workstreams/W203-magi-account-activity.md`](workstreams/W203-magi-account-activity.md).
- W204 adds the cross-chain swap quote surface (Phase 1–2 of
  [`docs/integrations/cross-chain-swaps.md`](integrations/cross-chain-swaps.md)):
  a public `/swap` page that estimates HIVE → BTC/ETH/USDT/SOL/LTC/DOGE/XMR,
  links to ChangeNOW, SimpleSwap and Changelly with configurable referral ids,
  and falls back to a labelled estimate when no partner API key is present.
  A nightly, read-only contract check asserts partner CORS, the estimate auth
  gate, the HIVE sell asset and the public pair pages. No custody, no signing
  and no on-chain fee; HBD routes through the internal market. See
  [`docs/workstreams/W204-cross-chain-swap-quotes.md`](workstreams/W204-cross-chain-swap-quotes.md).
  The next free implementation workstream number is **W205**. **W90** remains
  the separate self-hosted relay implementation; its client-side companion is
  documented in
  [`docs/integrations/vault-relay.md`](integrations/vault-relay.md) and ships
  under W89.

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
nodes and the PeakD-rendered description/cover for a live Banksia post. The
umbrella issue #82 is therefore closed; only optional product ideas remain:

- Richer media types (3Speak upload; GIF search needs a provider, key and
  privacy posture).
- Per-post analytics inside the composer.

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
and tax legibility are implemented and covered by unit/E2E tests. Remaining
operator work:

- A live smoke of a small keepsats deposit, conversion and payment.
- Apply the checked-in vhost update that adds `/@account/pos` to the SSI
  metadata route; the repository line exists, so this is only a host reload.
- Repeat the HiveAuth matrix above for the Lightning signing paths.

Records: [`W54`](workstreams/W54-keepsats-onchain-actions.md),
[`W55`](workstreams/W55-pos-zaps.md),
[`W58`](workstreams/W58-keepsats-send-summary.md).

### 5. Research: the KE accountability ratio — issue #86

W65 shipped an opt-in contextual accountability widget built on the KE ratio —
`(author + curation rewards) / staked HP`. The open work is narrower than the
original research question: validate the data source, the history-window
truncation behaviour and the failure modes before treating the numbers as
authoritative. The widget already states that the ratio ignores witness,
proposal and staking income, beneficiary splits and legitimate reasons rewards
leave the account, and it is explicitly not a score, badge or ranking.

### 6. CI and delivery hygiene

- Decide whether the `ubuntu-24.04` runner pin can be dropped.
  `@playwright/test` is already on `1.65.1`, but `.github/workflows/ci.yml`
  still carries the older 1.58.x comment; verify the current Playwright version
  on the `ubuntu-latest` image before changing either.
- Keep action versions pinned by SHA, Node and Bun pinned in CI, and Dependabot
  branches out of duplicate push runs.
- Make the build and performance checks deterministic enough for a PR gate.
  The home snapshot, feed and route measurements currently read live Hive and
  market hosts; W95 made LCP/CLS advisory while keeping bundle-size budgets
  blocking. The remaining options are stubbing those hosts in CI or replacing
  the live snapshot with a recorded fixture.
- Verify the deployed site after a deploy with `bun run verify:deploy`.

### 7. Account creation follow-ups — W82

The static signup and claim-link phase is implemented: `/join`, `/join/keys`,
`/create`, `/create/claim` and `/create/batch`, with public-key-only links and
no stored active authority. Remaining work:

- Test the multi-operation `create_claimed_account` batch signing against Hive
  testnet before using it with live account tokens.
- Run one small live Hivedex payment smoke (invoice → pay → account → status)
  before advertising the paid flow.
- ~~Add opt-in `delegate_rc` / `delegate_vesting_shares` after account creation.~~
  Delivered for `/create`, `/create/claim` and `/create/batch` in
  [`W107`](workstreams/W107-account-delegation.md); the batch page wires both
  delegation paths in `src/pages/batchCreate.vue`.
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
  that blog publishes the post. `src/services/blogPostPolicy.js` owns the rule
  and `src/pages/post.vue` applies the canonical tag.
- Decide whether unclaimed previews stay public or become claim-only after the
  first abuse report.

Record: [`W84`](workstreams/W84-blog-hosting.md).

### 9. Optional blog customisation follow-ups — W85

W85 shipped reader mode, layouts, width, typography, hero style, custom nav,
tags/reading time and two more themes. Explicitly deferred:

- Side navigation and a per-post layout override.
- Localization of interface strings; posts stay in their own language.
- A full axe pass for every theme and both variants (token contrast is already
  validated for all variants; the E2E covers Paper light/dark).

Record: [`W85`](workstreams/W85-blog-customisation.md).

### 10. Optional blog owner-control follow-ups — W86

W86 shipped page sections, custom CSS and branding. Explicitly deferred:

- Side navigation and a per-post layout override.
- Custom domains (W84). Premium entitlements are tracked in W89.
- A full axe matrix for every theme and both variants.
- Custom JavaScript is a non-goal: the blog stays read-only and signing stays on
  `banksia.io`.

Record: [`W86`](workstreams/W86-blog-owner-control.md).

### 11. Optional portfolio/shop follow-ups — W87/W88

W87 shipped the curated portfolio and the first Hive Open Market catalog. W88
shipped the owner-usable shop (catalog filters, product pages, authoring, cart,
checkout and orders). Explicitly deferred or out of scope:

- Escrow, shipping calculation, fiat checkout, reviews and buyer protection.
  The open-market MVP has none of these; every payment surface warns and relies
  on direct transfers.
- Automatic portfolio inclusion via a post flag and topic filters.
- A background subscription scheduler or any server-side order database. The
  cart is local and orders are re-read from public history.
- Order history beyond the most recent 3,000 account-history rows.
- Full axe matrix for every theme and both variants.
- The canonical HOM spec still has no versioned RFC; re-check the reference
  backend before changing metadata semantics.

Records: [`W87`](workstreams/W87-blog-portfolio-shop.md),
[`W88`](workstreams/W88-shop-refinements.md).

### 12. Banksia Vault follow-ups — W89

W89 shipped the self-sovereign membership beta: single tier, text-only,
keyring/full archive, locked section and whole post, HOM product plus hidden
container, AES-256-GCM/P-256/HKDF, 0% fee. Remaining work:

- The earlier `compose.vue` import blocker (`hasVaultMarker` /
  `vaultMarkerIndex` from `vaultPayload.js`) is fixed: the page imports them
  from `vaultCompose.js` and `bun run build` succeeds. Keep the deployed smoke
  checklist current when Vault code changes.
- Bulletin signing is bound to the blog account; delegated bulletins require a
  valid relay certificate (see `docs/integrations/vault-relay.md`).
- The self-hosted relay is at <https://github.com/ausbitbank/banksia-vault-relay>.
  The dashboard creates the certificate, exports the bundle and generates the
  operator `init` / `doctor` / `run` handoff.
- A paid hosted relay needs a write control plane, bundle upload, monthly
  rotation and billing; the design and phases are in
  [`docs/integrations/vault-relay-hosting.md`](integrations/vault-relay-hosting.md).
- Encrypted media (encrypted blobs or signed URLs); v1 is text-only and media
  URLs leak.
- Multi-tier UI and pricing, trials, gifts/claim codes, annual and lifetime
  plans. W197 delivered the per-tier key isolation and W198 extended the relay
  bundle with `tierKeys`; the dashboard still issues one plan tier, so a
  multi-product relay remains a follow-up.
- Bulletin splitting for large subscriber lists is implemented and verified by
  tests and the dashboard shard preview.
- Multi-device access is implemented through account metadata device
  authorization; the `banksia.vault.reader_key` registry remains reserved for
  indexers.
- HF28 zero-amount cancel matching was verified live; multi-pair cancellation
  still needs a testnet confirmation before promising every wallet/browser path.
- W126 completed the reader/creator public-UX pass and axe checks for the main
  Vault surfaces. Full axe coverage for every theme/variant remains deferred.

Record: [`W89`](workstreams/W89-premium-memberships.md). Protocol:
[`docs/integrations/vault-protocol.md`](integrations/vault-protocol.md).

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
  green (use the fast Obscura suite for the local loop).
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
