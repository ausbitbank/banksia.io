# Route atlas

This is the complete surface map for the current `master` branch. The README
keeps the product highlights; this page is the reference for every route.

This map tracks the current `master` branch. The last recorded production
build is `20261222T122425Z-8592a4ab91cc` (merge `8592a4ab`, 2026-12-22);
`master` has merged work through 2026-12-31 beyond that build, including decode
sync, the Hive NFT explorer, full-year ledger history, embeds sidecar
deployment wiring, Guard discoverability, route loading previews and PeakD
spoiler rendering. No newer production build is recorded in the repo, so routes
added or changed on `master` after the recorded build are not live until
deployed. A workstream record's `Status` line describes the state when it was
written; use [`docs/ROADMAP.md`](ROADMAP.md) for the current deployment state.

`/browse` redirects to `/created`; `/blog` redirects to `/blogs`; `/c` redirects
to `/communities`; `/profile` opens the remembered account or the newcomer
guide. `/dashboard` redirects home; `/explore` redirects to `/created`;
`/discover` redirects to `/front`; `/signup` and `/register` redirect to `/join`;
`/login` and `/signin` redirect to
`/start#signing-in`; `/help` and `/faq` redirect to `/start`; and
`/u/:username`, `/user/:username` and `/profile/:username` redirect to
`/@:username`; `/block/:blockNum` redirects to `/b/:blockNum`; `/drafts`
redirects to `/compose`; `/welcome` redirects to `/start`; and `/start-blog`
redirects to `/claim`. `/account/@:username` is an alias that renders the same
account overview as `/@:username`.

## Explore and search

| Route | What it does |
| --- | --- |
| `/` | Customisable dashboard with draggable widgets, built-in presets, named layouts, rows/masonry tiling and layout import/export. The public default starts with network status, a live block, coin prices, trending posts, a Hive news digest, community spotlight, HBD and witnesses. |
| `/front` | Content-first front page: `Front` (all Hive), `New`, `Top` and `My topics`, where `My topics` merges tags and communities followed in this browser. `?tab=mine&sort=top` deep-links the local view. |
| `/blocks`, `/b/:blockNum`, `/tx/:txId` | Latest blocks, block detail with grouped operations, transaction detail and raw JSON. NFT `custom_json` actions are decoded in operations and an NFT transaction shows tracker indexing results and created instances. |
| `/nfts`, `/nfts/:creator/:symbol` | Read-only explorer for the native Hive NFT protocol (`custom_json` id `"NFT"`) as indexed by the Hive NFT tracker: registered collections, paginated collection instances, tag filters, burned and soulbound badges and a tracker sync block. Unknown collections return empty; no supply totals are claimed. |
| `/@:username` | Account overview, activity filters, authorities, authority risk review, delegations, rewards and profile links. |
| `/account/@:username` | Alias of `/@:username` that renders the same account overview. |
| `/@:username/nfts` | Indexed collectibles held by an account, queried from the Hive NFT tracker per registered collection with bounded concurrency, load limits, progress, and burn-filtered active holdings. |
| `/@:username/delegations` | Incoming/outgoing Hive Power delegations, effective HP and recent delegation changes. |
| `/@:username/upvotes`, `/@:username/downvotes` | Received/given vote history for either direction: voter, weight, exact or estimated dollar impact, timing, patterns, comment context, target payout state, private notes, saved views, watchlist and per-voter local exclusion. |
| `/@:username/followers`, `/@:username/following` | Follower and following lists with live counts. |
| `/@:username/wrapped/:year?`, `/wrapped` | Hive Wrapped: a client-computed year in review with top tags, reply partners, most-discussed post, controversial post, HP grown and first/last post, plus a downloadable share card. No Wrapped backend. |
| `/@:username/vibe` | Shareable profile vibe card with badges, account age, follow counts and top posts, downloadable as a PNG for X, Bluesky, Mastodon or Discord. |
| `/@:username/posts`, `/@:username/blog`, `/@:username/feed`, `/@:username/replies`, `/@:username/comments` | Account-scoped post, blog, feed, reply and comment views. |
| `/search` | Unified search for accounts, posts, shorts, tags, communities, blocks, transactions, proposals and witnesses, plus Lightning invoice/address jumps, with facets, topic analytics, saved searches and optional AI semantic post search (HiveSense). |
| `/saved` | Local reading list: posts bookmarked in this browser, scoped to the signed-in account, with no chain write. |

## Read, write and discover

| Route | What it does |
| --- | --- |
| `/@:author/:permlink` | Content-first post page, comments, replies and the native markdown composer. |
| `/:tag/@:author/:permlink` | Tagged post path that renders the same post page. |
| `/@:author/:permlink/revisions` | Read-only on-chain post and comment revision history with frozen views, diffs and verification. |
| `/@:author/:permlink/v/:version` | Frozen view of a specific historical post revision. |
| `/@:author/:permlink/notes`, `/margin-notes` | Margin Notes: quote/context anchors with fallback relocation, local notes, signed share fragments and explicit reviewed reply queueing. |
| `/drafts/rooms` | Encrypted Draft Rooms: local editorial rooms with revisions, anchored comments, approvals, three-way merge and passphrase-sealed `.banksia-room` export/import. |
| `/studio/media` | Creator Media & Rights Vault: IndexedDB originals with SHA-256, alt/credit/license/usages, health audit, snippets and metadata-only rights manifests. |
| `/wire` | Banksia Wire: build provenance-linked republish metadata and Markdown, prepare a posting-key comment for explicit queue review, track local entries and read verified Wire posts. |
| `/developers/embed` | Read-only Embeds builder: post/account/block cards with iframe snippets and oEmbed URLs, plus an iframe-only market card; strict CSP/no scripts/no cookies; runbook in `deploy/embeds/README.md`. |
| `username.banksia.io` | Account blog: a clean reading surface with five themes, reader light/dark, grid/list/magazine layouts, page width, typography, owner-defined sections (hero, pinned, archive, about, contact, text), custom CSS, custom logo/hero/favicon, a curated portfolio, a Hive Open Market shop with catalogue-wide search, tag/co-author sources, product pages, purchase-bound reviews and Product/Offer metadata, optional paid memberships with encrypted members-only posts, pinned posts, custom navigation, RSS, sitemap, robots and OG cards. It ships no explorer chrome and needs no account to read. |
| `/start` | Plain-language newcomer guide: what Hive is, the three ways in, a glossary and links to a free account and the first steps. |
| `/blogs` | Free Hive blog landing page: preview any account's `username.banksia.io`, see the reading themes, read the free/paid story and open the claim flow. |
| `/claim`, `/showcase`, `/import` | Creator path: a three-step blog claim wizard with a live theme preview, a curated public showcase, and an importer that turns Substack/Medium HTML, WordPress XML, Markdown or a Banksia draft export into local drafts. Nothing is published automatically. |
| `/share` | PWA share target and file handler: reviews shared title/text/URLs or text, Markdown, HTML and JSON files in the browser, strips HTML to readable text, and saves a local draft for the composer. Nothing is signed or published automatically. |
| `/domains` | Paid custom-domain hosting: declare a subdomain or apex in blog metadata, verify DNS, pay `@banksia-io` monthly or annually in HBD and track active/grace/degraded/suspended status. The blog stays read-only. |
| `/analytics` | Consent-gated creator analytics for an entitled account: page views, unique readers, top posts and products, and referrers from first-party events. No cookies, cross-site tracking or account name in the event. Direct-address until the analytics product is published. |
| `/customise/blog` | Claim or edit an account blog. Writes `banksia.io.blog` to posting metadata with the posting key: title, blog look, reader mode, layouts, typography, sections, custom CSS, branding, portfolio, shop source/tags/featured products/layout/sort, paid membership offer, pinned posts, contributors, community and a generated social card. The Look section has a live preview of the public blog and shows whether the skin, a built-in theme or custom CSS is controlling it. `/settings/blog` redirects here. |
| `/subscribe`, `/subscriptions` | Join a blog membership with a direct HBD payment and manage recurring payments, payment history and device reader keys. No platform fee, no escrow and no Banksia-held funds. |
| `/settings/blog/vault` | Creator membership dashboard: subscribers, renewals, access updates, premium posts, revenue CSV, share links, relay status and passphrase-encrypted vault backup. Content is encrypted in the browser; the posting key signs public setup and access updates. |
| `/relays`, `/relays/:author/:permlink` | Vault relay directory: self-hosting guidance and managed provider listings published as Hive Open Market subscriptions, with relay status and capacity read from the relay account's public metadata. `/settings/relay-provider` publishes or updates a provider listing. |
| `/relays/operator` | Read-only relay operator console: health, capacity, served blogs, certificate and bundle warnings, matched HBD payments and a payment CSV export, joined from the relay account's on-chain status and provider history. |
| `/shorts`, `/shorts/:format`, `/shorts/:format/@:author/:permlink` | Snaps, Waves, Threads, D.Buzz and Moments: per-format readers, composer, reactions, replies, reblogs and sats zaps. |
| `/compose` | Local-first creator workflow: autosaved drafts with history and archive, markdown/split preview, image uploads with per-image alt text, optional browser-side web optimization and EXIF stripping, media embeds, snippets and templates, community/tags, Hive Open Market product authoring and editing, cross-post attribution, beneficiaries, checklists, reminders, cross-tab sync and JSON backup. Queue-aware publish receipts correlate the queued signing action with the local draft snapshot, keep the draft until sent, restore or re-queue failed/cancelled actions and prune unchanged sent drafts. Edits show a collapsible body/title diff against the published version. Visual mode and portable galleries are deployed. |
| `/communities` (`/c`) | Public community browser: search all Hive communities by title, description, category or partial `hive-123` id with relevance ranking and paged matches; compare subscribers and active authors; sort by trending/subscribers/activity/newest; browse new, active and largest shelves; hide NSFW communities. |
| `/c/:username` | Community feed with subscriber, activity, top-author, payout and moderation insights. |
| `/c/:username/:sortMethod` | Sorted community feed; discontinued sort methods redirect via the router guard. |
| `/@:username/communities` | Community directory for an account: one card per community with description, role and live stats, role/name filters, plus a merged expanded feed across the communities it belongs to. |
| `/communities/create`, `/c/:name/manage` | Create a Hive community and manage its owner/admin/moderator team, settings and moderation from one console. |
| `/browse`, `/trending`, `/created`, `/hot`, `/payout`, `/payout_comments`, `/muted` | Post discovery with cards/list/table layouts and filters, including local ignored-tag filters; `/created` is the canonical new-posts surface and `/browse` redirects to it. |

## Feeds

| Route | What it does |
| --- | --- |
| `/front/feed.xml`, `/front/feed.json` | RSS 2.0 and JSON Feed 1.1 for the front page. Default to `created`; `?sort=trending|created|hot|payout` and `?limit=` are allowlisted. |
| `/tag/:tag/feed.xml`, `/tag/:tag/feed.json` | RSS 2.0 and JSON Feed 1.1 for one Hive tag. |
| `/c/:community/feed.xml`, `/c/:community/feed.json` | RSS 2.0 and JSON Feed 1.1 for one Hive community. |
| `/@:user/feed.xml`, `/@:user/feed.json` | RSS 2.0 and JSON Feed 1.1 for one account's posts. |

Feeds are generated by the origin metadata service from public bridge reads,
cached for five minutes, and written with titles, links, authors, dates and post
tags. A full page of 20 items advertises `atom:link rel="next"` (RSS) or
`next_url` (JSON Feed); pass `?start_author=&start_permlink=` from the last item
to read older pages. Account blogs keep their own `/rss.xml`.

## Wallet, markets and Lightning

| Route | What it does |
| --- | --- |
| `/wallet` | Wallet landing page: signed-in accounts open their own wallet, signed-out visitors can sign in or look up any account's wallet, and feature cards link to send/receive, power up, savings and tokens/Lightning. |
| `/@:username/wallet`, `/@:username/transfers` | Portfolio, liquid/saved/staked balances, pending actions, history, Hive-Engine tokens, lazy indexed collectibles card, Magi balances/tokens, transfers, a tax-friendly CSV export, optional keepsats and a local sats-received summary. |
| `/accounts` | Saved Hive identities on this device: switch accounts without signing out, with each tab able to hold a different account. |
| `/@:username/wallet/:token`, `/token/:token` | Hive-Engine token detail: metadata, price, volume, balances, order book and buy/sell/cancel orders. |
| `/@:username/pos` | Public Lightning point-of-sale keypad that creates a fresh invoice per sale; it records the sale and paid status in the local Till ledger and keeps no login or keys on the page. |
| `/@:account/till` | Persistent local merchant catalog, cart/sale builder, receipt printing, manual/bridge payment matching, explicit refund transfer preview and daily-close CSV. A local ledger, not a server-side ledger. |
| `/portfolio/ledger` | Basis local cost-basis and realized P&L ledger: FIFO/LIFO/HIFO/average, manual and CSV events, Hive history normalization, coverage warnings and tax CSV export. |
| `/treasury` | Treasury Desk: create portable TAPOS multisig requests, collect in-memory partial signatures, verify weights and fresh authority, then explicitly broadcast with reconciliation. |
| `/payout-studio` | Payout Studio: collaborator split presets, base-unit allocation preview, settlement ledger/CSV, explicit transfer operations and confirmation-gated queue insertion. |
| `/@:username/tip` | Hive and Lightning tip page with Lightning address, QR code and receive dialog. |
| `/market` | Hive internal market: order book, trades, open orders, balances, fees and limit orders. |
| `/markets` | External charts, HBD peg/premium, savings APR, HIVE/HBD conversion calculator and a live sats quote. |
| `/swap` | Curated HIVE → BTC, ETH, SOL, LTC, DOGE, XMR and XNO partner routes (SimpleSwap, SwapZone, Changelly) plus an on-demand SwapSpace widget for 1,500+ assets in either direction and exchange-ID tracking; HBD routes through the internal market. Partner custody; no keys. |
| `/hbd`, `/hbdstabilizer` | HBD debt ratio, haircut conditions and the HBD Stabilizer monitor. |
| `/lightning`, `/@:account/lightning` | Lightning addresses, receive invoices, payment links and Hive/HBD → Lightning payments bridged by v4v.app; the wallet adds the opt-in keepsats panel and zap buttons appear on posts. |
| `/pay`, `/cart`, `/checkout`, `/orders` | Review a Hive Open Market product, derive the seller, amount and purchase memo from chain data, and queue a direct Hive transfer or subscription. `/cart` and `/checkout` handle multiple products with one re-fetched post and one queued operation per line; `/orders` reads purchases, sales, failed renewals and active subscriptions from public history, with receipts, CSV export, calendar reminders and cancellations. |
| `/seller` | List the signed-in account's products and recent sales. |
| `/review` | Queue an opt-in purchase-bound review for a product the signed-in account bought. Reviews are normal Hive replies with a `banksia_review` metadata block; the blog host only reads them. |

## Governance, network and tools

| Route | What it does |
| --- | --- |
| `/witnesses`, `/witness`, `/witness/:username` | Witness directory, public witness pages, health warnings, vote concentration, feed freshness, version drift, missed-block trends, voting, proxies, vote-weight calculator and witness settings. |
| `/proposals`, `/dao`, `/proposals/:id` | DHF proposals, funding status, votes, funding outlook, creator/receiver/topic mix and voter overlap. |
| `/health`, `/nodes` | Network health and node latency/failover for Hive L1, Hive-Engine and Magi, including beacon reliability, feature coverage, Magi consensus/witness data, and on-demand NFT tracker host probes. |
| `/magi` | Read-only Magi contract viewer: metadata, timelocked updates, recent outputs, state keys and call simulation. |
| `/join` | Verified Hive signup providers and the public-key-only claim-link flow. |
| `/join/keys` | Generate a master password and owner/active/posting/memo keys locally, then copy a claim link for a sponsor. |
| `/join/hivedex` | Paid instant signup: generate keys locally, pay Hivedex in crypto, and keep the private keys. |
| `/join/claim-status` | Bookmarkable noindex status check for a public-key-only claim link (`#claim=…`): shows the username, key fingerprint, claim age and whether the public chain already has a matching account. Reads public chain data only; never signs or stores keys. |
| `/create` | Existing-user account gifting: create with an account token or HIVE, with Keychain/SmartLock import. |
| `/create/claim` | Sponsor path for a claim link: review public keys and create the account with a token or HIVE. |
| `/create/batch` | Advanced Keychain batch signing: create several claimed accounts from public-key-only links in one transaction. |

## Appearance and trust

| Route | What it does |
| --- | --- |
| `/guard` | Banksia Guard local signing policy: caps, allowlist/new-recipient holds, authority/owner blocks, quiet hours, typed confirmations, panic lock and bounded audit ledger; the queue and direct signing paths check every action before the signer. |
| `/security/approvals` | Digest-bound passkey approval and scoped signing grant management; PRF approval tokens gate configured signing flows and grants never auto-sign or broadcast. |
| `/devices` | Local P-256 device trust registry with non-extractable self keys, scoped QR enrollment codes, explicit revocation and audit. |
| `/kit` | Banksia Kit: passphrase-encrypted `.bkit` capsule of allowlisted local state with secret exclusion, merge preview/conflict review and tombstones. |
| `/recipes` | Banksia Recipes: declarative local rules over price/manual triggers and supported actions; simulation is non-persisting, and outputs are notifications/local drafts only, never signing/queueing/broadcasting. |
| `/actions/review`, `/developers/actions` | Unsigned `HIVE-ACTION-1` fragment Action Links: strict allowlisted packets, explicit account/authority review and confirmation-gated queue insertion, plus a local builder. |
| `/developers/query` | Query Studio: visual/syntax read-only Hive queries, cache-first execution, shareable URLs, cursor paging and JSON/CSV export; gateway runbook in `deploy/query-gateway/README.md`. |
| `/customise/appearance` | The site-theme tab of the single Customise surface. Fifteen site themes including Hive Dark (default), Hive Light and seasonal year-end palettes with app-owned background scenes, system-follow, motion, high-contrast, profile-skin visibility, calm effects, status/extras visibility and adopted palettes. Site themes are local to this device and never change a blog subdomain or another account’s profile. `/appearance` redirects here. |
| `/customise/profile` | The profile-skin tab. Skin Studio: palette, light/dark variants, status line, Hive Circle, badges, atmosphere, visual language, latest/pinned post, profile and blog previews, generated blog stylesheet, theme codes and publishing with posting authority. `/settings/skin` redirects here. |
| `/customise/blog` | The blog tab of the Customise surface. The full blog settings and live Look preview are documented in the Read, write and discover table. `/settings/blog` redirects here; `/settings/blog/vault` remains the membership dashboard. |
| `/customise/library` | The design-library tab. Site themes, published profile skins from followed accounts, five built-in blog looks and demo skins. Includes previews, filters, remixing, profile-skin palette previews and unambiguous scope labels. `/themes` redirects here. |
| `/settings`, `/settings/moderation` | Settings hub plus local-first moderation policy: Open/Balanced/Strict/Follow-only/Custom presets, per-surface rules, distinct mute/blacklist layers, ignored-tag feed filters, a curated list directory with explicit subscriptions and owner-only export references, overrides and versioned JSON export/import. The default `@hiveio` blacklist is a local, opt-out safety-floor source. |
| `/recovery`, `/recovery/@:username`, `/recovery/request`, `/settings/recovery` | Account recovery and key safety audit: authority timeline, 30-day owner recovery window, trustee request links, offline owner-signing packets, recovery mode, SmartLock device review and local authority-change alerts. |
| `/about`, `/privacy`, `/terms` | Product story, the Banksia name and mark, design principles, license and source links; plain-language privacy and terms pages, including the analytics consent choice. |

## Keyboard and workflow

- `Ctrl/⌘ K` or `/` opens search and jump; `f` opens the full search page,
  which supports arrow-key navigation and saved searches.
- `j` and `k` move focus to the next and previous post in a feed; press Enter to
  open the focused post.
- `?` opens the keyboard shortcut list. The same list is in the site drawer
  under **Keyboard shortcuts**.
- `g` then `h/e/t/b/o/w/p/m/n/s/c/l/x/a/r/j` jumps to Home, Explore posts,
  Trending, Blocks, Communities, Witnesses, Proposals, Markets, API nodes,
  Network health, Compose, Lightning, Cross-chain swap, Accounts, Account
  recovery or Join Hive.
- After an in-app navigation, keyboard focus moves to the new page region and
  screen readers hear the new page heading.
- In the composer, `Ctrl/⌘ S` saves, `Ctrl/⌘ Enter` queues the post, and
  `Ctrl/⌘ B/I/K` formats text, italicises or inserts a link.
- Back-to-top appears on long pages; blocks, transactions, accounts and
  proposals have copy/share menus.
- The 404 page accepts direct account, tag, block, transaction and proposal
  searches.
- The production app registers an offline shell, manifest and RSS feed.

## Blog-host routes

A `<account>.banksia.io` host has its own small route table and never loads the
explorer bundle:

| Route | What it does |
| --- | --- |
| `/` | Blog home, sections and archive. |
| `/about`, `/contact`, `/portfolio` | Owner-defined blog pages. |
| `/shop`, `/shop/:permlink`, `/shop/@:author/:permlink` | Shop catalogue and product pages. |
| `/p/:permlink`, `/@:author/:permlink`, `/:permlink` | Post views, including canonical and fallback paths. |
