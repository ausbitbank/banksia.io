<p align="center">
  <a href="https://banksia.io">
    <img src="public/statics/app-logo-banksia-128x128.png" width="88" height="88" alt="Banksia logo">
  </a>
</p>

<h1 align="center">Banksia</h1>

<p align="center">
  <strong>Explore, trade and create on Hive — from one fast, local-first app.</strong><br>
  Blocks, accounts, posts, governance, markets, wallets and layer-2 data, read directly from public Hive APIs.
</p>

<p align="center">
  <a href="https://banksia.io"><img alt="Live site" src="https://img.shields.io/badge/live-banksia.io-E31337?style=flat-square"></a>
  <a href="https://github.com/ausbitbank/banksia.io/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/ausbitbank/banksia.io/actions/workflows/ci.yml/badge.svg?branch=master"></a>
  <a href="LICENSE"><img alt="License: Unlicense" src="https://img.shields.io/badge/license-Unlicense-blue?style=flat-square"></a>
  <a href="https://hive.io"><img alt="Hive" src="https://img.shields.io/badge/chain-Hive-E31349?style=flat-square"></a>
  <a href="https://vuejs.org"><img alt="Vue 3" src="https://img.shields.io/badge/Vue-3-42B883?style=flat-square"></a>
  <a href="https://quasar.dev"><img alt="Quasar 2" src="https://img.shields.io/badge/Quasar-2-1976D2?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://banksia.io"><img src="docs/screenshots/readme/home.webp" alt="banksia.io home dashboard showing a live block, prices, witnesses and community posts" width="1200"></a>
</p>

**Banksia** is an open-source block explorer, wallet and creator toolkit
for the [Hive](https://hive.io) blockchain. It reads from public Hive APIs, so
most of the app works without an account. When you do sign in, keys stay under
your control through Hive Keychain, HiveAuth on a mobile wallet, or the built-in
encrypted SmartLock.

Every Hive account also gets a clean reading page at
`username.banksia.io`: a fast, themeable blog with no explorer chrome, no
account required to read, and a free one-click claim from
[`/settings/blog`](https://banksia.io/settings/blog).

There is no site-wide ban list, no site-controlled feed ranking and no account
required to explore. Your dashboard, drafts, theme, moderation choices and saved
searches live in your browser.

<p align="center">
  <a href="#project-status">Status</a> ·
  <a href="#feature-tour">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#stack">Stack</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#local-setup">Quick start</a> ·
  <a href="#testing">Testing</a> ·
  <a href="#deployment">Deployment</a> ·
  <a href="#documentation">Docs</a>
</p>

## Project status

This README tracks the current `master` branch. Production runs the last
deployed build, so a surface described here can land in `master` before its next
deploy. [`docs/ROADMAP.md`](docs/ROADMAP.md) is the source of truth for what is
live, what is still open and what is deliberately deferred.

| Surface | Current state |
| --- | --- |
| **Apex app** | Live at <https://banksia.io>. The legacy `hive.ausbit.dev` host serves the same build as a compatibility alias. |
| **Account blogs** | Live on `*.banksia.io`. Paid custom domains use the separate HAProxy + Caddy control plane. |
| **Banksia Vault** | Members-only posts and tiered sections are deployed. The relay is optional and self-hostable. |
| **Creator analytics** | Deployed at `/analytics` behind the 1 HBD / 30-day analytics plan; direct-address until the product is published. |
| **Origin services** | nginx, the metadata/CSP service, the entitlement plane and the analytics collector run on the origin host. |
| **Newest work in `master`** | W208 adds a default-on `@hiveio` warning list. W209 adds portable composer galleries and a read-only cross-client metadata check. |

Verification counts are recorded under [Testing](#testing).

## What is inside

| | |
| --- | --- |
| **Explore the chain**<br>Blocks, transactions, accounts, authorities, delegations, followers, upvote/downvote history and a unified search across eight chain categories plus Lightning invoice/address jumps. | **Own your wallet**<br>HIVE, HBD, Hive Power, savings, Hive-Engine tokens, Magi balances, transfers and a tax-friendly CSV export. |
| **Create and publish**<br>A local-first composer with drafts, history, media uploads, embeds, snippets, templates, checklists and cross-posting. | **Find your people**<br>Public community discovery, per-account community feeds, short-form readers and Lightning tips. |
| **Trade and earn**<br>The internal Hive market, external charts, HBD peg tools, witness and proposal governance, and sats quotes. | **Sign your way**<br>Keychain, HiveAuth or SmartLock. Posting and active actions stay separated, reviewed and queued. |
| **Make it yours**<br>Ten built-in themes, draggable dashboard layouts, profile skins, badges and a theme wall. | **Moderate locally**<br>Open, Balanced, Strict, Follow-only or custom moderation policy with explainable decisions, overrides, ignored-tag feed filters and portable JSON. |
| **Publish your own site**<br>Free account blogs, paid custom domains, a curated showcase, a Substack/Medium/WordPress/Markdown importer, creator analytics and member-only posts. | **Use it your way**<br>Sixteen interface locales, plus optional on-device dictation, Harper grammar and Pocket text-to-speech that download only when you ask. |

## Screenshots

| Wallet | Markets |
| --- | --- |
| ![Wallet portfolio showing HIVE, Hive Power, HBD and savings](docs/screenshots/readme/wallet.webp) | ![Hive markets with TradingView chart, HBD peg and sats quote](docs/screenshots/readme/markets.webp) |

| Composer | Communities |
| --- | --- |
| ![Post composer with markdown editor and publish checklist](docs/screenshots/readme/composer.webp) | ![Public Hive community directory with search and shelves](docs/screenshots/readme/communities.webp) |

| Lightning | DHF proposals |
| --- | --- |
| ![Lightning page with a v4v.app address and QR code](docs/screenshots/readme/lightning.webp) | ![Decentralized Hive Fund proposal browser](docs/screenshots/readme/proposals.webp) |

| Witnesses | Account |
| --- | --- |
| ![Witness directory with health warnings and vote controls](docs/screenshots/readme/witnesses.webp) | ![Account overview with balances, activity and profile links](docs/screenshots/readme/account.webp) |

## Feature tour

### Explore and search

| Route | What it does |
| --- | --- |
| `/` | Customisable dashboard with draggable widgets, built-in presets, named layouts, rows/masonry tiling and layout import/export; the default shows live blocks, prices, witnesses, trending posts, an account blog and the HiveDevs community feed |
| `/blocks`, `/b/:blockNum`, `/tx/:txId` | Latest blocks, block detail with grouped operations, transaction detail and raw JSON |
| `/@:username` | Account overview, activity filters, authorities, authority risk review, delegations, rewards and profile links |
| `/@:username/delegations` | Incoming/outgoing Hive Power delegations, effective HP and recent delegation changes |
| `/@:username/upvotes`, `/@:username/downvotes` | Received/given vote history for either direction: voter, weight, exact or estimated dollar impact, timing, patterns, comment context, target payout state, private notes, saved views, watchlist and per-voter local exclusion |
| `/@:username/followers`, `/@:username/following` | Follower and following lists with live counts |
| `/@:username/wrapped/:year?`, `/wrapped` | Hive Wrapped: a client-computed year in review with top tags, reply partners, most-discussed post, controversial post, HP grown and first/last post, plus a downloadable share card. No Wrapped backend. |
| `/@:username/vibe` | Shareable profile vibe card with badges, account age, follow counts and top posts, downloadable as a PNG for X, Bluesky, Mastodon or Discord. |
| `/@:username/posts`, `/@:username/blog`, `/@:username/feed`, `/@:username/replies`, `/@:username/comments` | Account-scoped post, blog, feed, reply and comment views |
| `/search` | Unified search for accounts, posts, tags, communities, blocks, transactions, proposals and witnesses, plus Lightning invoice/address jumps, with facets, topic analytics, saved searches and optional AI semantic post search (HiveSense) |
| `/saved` | Local reading list: posts bookmarked in this browser, scoped to the signed-in account, with no chain write. |

### Read, write and discover

| Route | What it does |
| --- | --- |
| `/@:author/:permlink` | Content-first post page, comments, replies and a native markdown composer |
| `username.banksia.io` | Account blog: a clean reading surface with five themes, reader light/dark, grid/list/magazine layouts, page width, typography, owner-defined sections (hero, pinned, archive, about, contact, text), custom CSS, custom logo/hero/favicon, a curated portfolio, a Hive Open Market shop with catalogue-wide search, tag/co-author sources, product pages, purchase-bound reviews and Product/Offer metadata, optional paid memberships with encrypted members-only posts, pinned posts, custom navigation, RSS, sitemap, robots and OG cards. It ships no explorer chrome and needs no account to read. |
| `/start` | Plain-language newcomer guide: what Hive is, the three ways in, a glossary and links to a free account and the first steps. |
| `/blogs` | Free Hive blog landing page: preview any account's `username.banksia.io`, see the reading themes, read the free/paid story and open the claim flow. |
| `/claim`, `/showcase`, `/import` | Creator path: a three-step blog claim wizard with a live theme preview, a curated public showcase, and an importer that turns Substack/Medium HTML, WordPress XML, Markdown or a Banksia draft export into local drafts. Nothing is published automatically. |
| `/domains` | Paid custom-domain hosting: declare a subdomain or apex in blog metadata, verify DNS, pay `@banksia-io` monthly in HBD and track active/grace/degraded/suspended status. The blog stays read-only. |
| `/analytics` | Consent-gated creator analytics for an entitled account: page views, unique readers, top posts and products, and referrers from first-party events. No cookies, cross-site tracking or account name in the event. Direct-address until the analytics product is published. |
| `/settings/blog` | Claim or edit an account blog. Writes `banksia.io.blog` to posting metadata with the posting key: title, theme, reader mode, layouts, typography, sections, custom CSS, branding, portfolio, shop source/tags/featured products/layout/sort, paid membership offer, pinned posts, contributors, community and a generated social card. |
| `/subscribe`, `/subscriptions` | Join a blog membership with a direct HBD payment and manage recurring payments, payment history and device reader keys. No platform fee, no escrow and no Banksia-held funds. |
| `/settings/blog/vault` | Creator membership dashboard: subscribers, renewals, access updates, premium posts, revenue CSV, share links, relay status and passphrase-encrypted vault backup. Content is encrypted in the browser; the posting key signs public setup and access updates. |
| `/relays`, `/relays/:author/:permlink` | Vault relay directory: self-hosting guidance and managed provider listings published as Hive Open Market subscriptions, with relay status and capacity read from the relay account's public metadata. `/settings/relay-provider` publishes or updates a provider listing. |
| `/relays/operator` | Read-only relay operator console: health, capacity, served blogs, certificate and bundle warnings, matched HBD payments and a payment CSV export, joined from the relay account's on-chain status and provider history. |
| `/shorts`, `/shorts/:format`, `/shorts/:format/@:author/:permlink` | Snaps, Waves, Threads, D.Buzz and Moments: per-format readers, composer, reactions, replies, reblogs and sats zaps |
| `/compose` | Local-first creator workflow: autosaved drafts with history and archive, markdown/split preview, image uploads, media embeds, snippets and templates, community/tags, Hive Open Market product authoring and editing, cross-post attribution, beneficiaries, checklists, reminders, cross-tab sync and JSON backup |
| `/communities` (`/c`) | Public community browser: search all Hive communities by title, description, category or partial `hive-123` id with relevance ranking and paged matches; compare subscribers and active authors; sort by trending/subscribers/activity/newest; browse new, active and largest shelves; hide NSFW communities |
| `/c/:username` | Community feed with subscriber, activity, top-author, payout and moderation insights |
| `/@:username/communities` | Community directory for an account: one card per community with description, role and live stats, role/name filters, plus a merged expanded feed across the communities it belongs to |
| `/communities/create`, `/c/:name/manage` | Create a Hive community and manage its owner/admin/moderator team, settings and moderation from one console. |
| `/browse`, `/trending`, `/created`, `/hot`, `/payout`, `/payout_comments`, `/muted` | Post discovery with cards/list/table layouts and filters, including local ignored-tag filters; `/created` is the canonical new-posts surface and `/browse` redirects to it |

### Wallet, markets and Lightning

| Route | What it does |
| --- | --- |
| `/@:username/wallet`, `/@:username/transfers` | Portfolio, liquid/saved/staked balances, pending actions, history, Hive-Engine tokens, Magi balances/tokens, transfers, a tax-friendly CSV export, optional keepsats and a local sats-received summary |
| `/accounts` | Saved Hive identities on this device: switch accounts without signing out, with each tab able to hold a different account |
| `/@:username/wallet/:token`, `/token/:token` | Hive-Engine token detail: metadata, price, volume, balances, order book and buy/sell/cancel orders |
| `/@:username/pos` | Public Lightning point-of-sale keypad that creates a fresh invoice per sale and keeps local session totals; no login or keys required |
| `/@:username/tip` | Hive and Lightning tip page with Lightning address, QR code and receive dialog |
| `/market` | Hive internal market: order book, trades, open orders, balances, fees and limit orders |
| `/markets` | External charts, HBD peg/premium, savings APR, HIVE/HBD conversion calculator and a live sats quote |
| `/swap` | Cross-chain swap estimates for HIVE → BTC, ETH, USDT, SOL, LTC, DOGE and XMR, with partner quotes, fee/custody disclosure and referral links; HBD routes through the internal market. No custody or keys. |
| `/hbd`, `/hbdstabilizer` | HBD debt ratio, haircut conditions and the HBD Stabilizer monitor |
| `/lightning`, `/@:account/lightning` | Lightning addresses, receive invoices, payment links and Hive/HBD → Lightning payments bridged by v4v.app; the wallet adds the opt-in keepsats panel and zap buttons appear on posts |
| `/pay`, `/cart`, `/checkout`, `/orders`, `/seller` | Review a Hive Open Market product, derive the seller, amount and purchase memo from chain data, and queue a direct Hive transfer or subscription. `/cart` and `/checkout` handle multiple products with one re-fetched post and one queued operation per line; `/orders` reads purchases, sales, failed renewals and active subscriptions from public history, with receipts, CSV export, calendar reminders and cancellations; `/seller` lists the signed-in account's products and recent sales. |
| `/review` | Queue an opt-in purchase-bound review for a product the signed-in account bought. Reviews are normal Hive replies with a `banksia_review` metadata block; the blog host only reads them. |

### Governance, network and tools

| Route | What it does |
| --- | --- |
| `/witnesses`, `/witness`, `/witness/:username` | Witness directory, public witness pages, health warnings, vote concentration, feed freshness, version drift, missed-block trends, voting, proxies, vote-weight calculator and witness settings |
| `/proposals`, `/dao`, `/proposals/:id` | DHF proposals, funding status, votes, funding outlook, creator/receiver/topic mix and voter overlap |
| `/health`, `/nodes` | Network health and node latency/failover for Hive L1, Hive-Engine and Magi, including beacon reliability, feature coverage and Magi consensus/witness data |
| `/magi` | Read-only Magi contract viewer: metadata, timelocked updates, recent outputs, state keys and call simulation |
| `/join` | Verified Hive signup providers and the public-key-only claim-link flow |
| `/join/keys` | Generate a master password and owner/active/posting/memo keys locally, then copy a claim link for a sponsor |
| `/join/hivedex` | Paid instant signup: generate keys locally, pay Hivedex in crypto, and keep the private keys |
| `/create` | Existing-user account gifting: create with an account token or HIVE, with Keychain/SmartLock import |
| `/create/claim` | Sponsor path for a claim link: review public keys and create the account with a token or HIVE |
| `/create/batch` | Advanced Keychain batch signing: create several claimed accounts from public-key-only links in one transaction |

### Appearance and trust

| Route | What it does |
| --- | --- |
| `/appearance` | Ten site themes including Hive Dark (default) and Hive Light, system-follow, motion, high-contrast, profile-skin visibility, calm effects, status/extras visibility and adopted palettes |
| `/themes` | Theme wall with built-in themes and published profile skins from followed accounts, filters for mode/tag/credential and recent/featured views, remixing and local palette adoption |
| `/settings/skin` | Skin Studio: palette, light/dark variants, status line, Hive Circle, badges, atmosphere, visual language, latest/pinned post, theme codes and publishing with posting authority |
| `/settings`, `/settings/moderation` | Settings hub plus local-first moderation policy: Open/Balanced/Strict/Follow-only/Custom presets, per-surface rules, distinct mute/blacklist layers, ignored-tag feed filters, a curated list directory with explicit subscriptions and owner-only export references, overrides and versioned JSON export/import |
| `/recovery`, `/recovery/@:username`, `/recovery/request` | Account recovery and key safety audit: authority timeline, 30-day owner recovery window, trustee request links, offline owner-signing packets, recovery mode, SmartLock device review and local authority-change alerts |
| `/about`, `/privacy`, `/terms` | Product story, the Banksia name and mark, design principles, license and source links; plain-language privacy and terms pages, including the analytics consent choice |

### Keyboard and workflow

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

## Design principles

- **Local-first.** Dashboard layouts, drafts, appearance, saved searches and
  moderation policy persist in the browser. Explicit list subscriptions are
  normal posting-key follows; there is no hidden global ban list.
- **Keys stay yours.** SmartLock keeps encrypted keys in local storage, unlocks
  only the posting key in memory, auto-locks after idle and asks for the password
  before any active-key action. The active key is never kept in memory.
- **Explainable moderation.** Every decision names its source and offers an
  override where the app is allowed to. Reputation-gated features can be
  reviewed instead of silently hidden.
- **Scoped skins.** Profile skins never rearrange content, are bounded to the
  author's profile, communities, downvotes, blog and post pages, carry
  a visible “Skin by” badge, and can be hidden at any time.
- **Resilient by default.** Every network path has a timeout, a fallback and a
  stale/error state. A dead API node must not become a dead page.
- **Accessible.** One page-level `h1`, semantic controls, visible focus,
  reduced-motion support and no horizontal overflow at 390px.

## Stack

| Layer | Technology |
| --- | --- |
| UI | Vue 3 (Options API), Quasar 2 and Quasar CLI (Vite) |
| Editor | Tiptap 3 for the visual composer, a Markdown source mode with a shared toolbar, portable gallery blocks and typed Hive metadata |
| State and routing | Pinia and Vue Router, with a separate route table for blog hosts |
| Chain and signing | `hive-tx`, `@hiveio/keychain`, `@noble/hashes`, Web Crypto |
| Content | `@ecency/render-helper` and `dompurify` for sanitized post/community HTML |
| Local security | Web Crypto PBKDF2-SHA256 (600,000 rounds) + AES-256-GCM for SmartLock, with a legacy SJCL decrypt path; `bs58` for the stored envelope |
| On-device tools | Transformers.js/ONNX Runtime, Harper and the Pocket TTS engines; opt-in, hash-verified and never loaded until used |
| Interface language | A dependency-free 16-locale layer with `Intl` plural, number, date and relative-time formatting |
| Utilities | `dayjs`, `linkify-it`, `uqr`, `vue-json-pretty` and `fflate` for dates, links, QR codes, raw JSON and compressed metadata |
| Data | Hive JSON-RPC, Hive bridge/Hivemind, Hive-Engine RPC, Magi GraphQL/API, HiveSense, CoinGecko and v4v.app |
| Tests | Vitest for unit tests; Playwright + axe-core in Chromium for the fast functional loop and the full release gate; optional Obscura lane |

## Architecture

```mermaid
flowchart TB
  subgraph Browser["Browser (local-first)"]
    UI["Vue 3 + Quasar<br/>pages · components · layouts"]
    State["Pinia stores<br/>hive · appearance · moderation"]
    Data["Data layer<br/>api.js · cache.js · chainData.js"]
    Sign["Signing<br/>Keychain · HiveAuth · SmartLock"]
  end

  subgraph Origin["Origin services (nginx)"]
    Meta["Metadata + CSP<br/>deploy/origin"]
    Ent["Entitlements + analytics<br/>deploy/entitlements · deploy/analytics"]
    DomainEdge["Custom-domain edge<br/>HAProxy + Caddy"]
  end

  Chain["Hive L1<br/>JSON-RPC · bridge/Hivemind"]
  Engine["Hive-Engine<br/>RPC · history"]
  Magi["Magi<br/>GraphQL · token indexer"]
  Market["CoinGecko · TradingView"]
  Bridge["v4v.app<br/>Lightning bridge"]

  UI --> State
  State --> Data
  Data --> Chain
  Data --> Engine
  Data --> Magi
  Data --> Market
  Sign --> Chain
  UI --> Bridge
  UI -->|"HTML shell · /api/*"| Meta
  UI -->|"consent · gates"| Ent
  Meta --> DomainEdge
  Ent --> DomainEdge
```

<details>
<summary><strong>Source layout</strong></summary>

```
src/
  assets/        Small local SVGs used by empty and error states
  boot/          App startup: Hive nodes, store, SmartLock, i18n, safety floor,
                 image proxy, theme, prefetch, TTS cleanup and PWA
  components/    Feature components, including account, blog, shop, dashboard,
                 dictation, grammar, lightning, moderation, tts, wallet, witness
                 and ui/
  composables/   Reusable composition helpers such as the account widget loader
  config/        Blog, relay, analytics, entitlement and swap product constants
  css/           Global design tokens and card/typography patterns
  data/          Static curated data such as badge credential allowlists
  i18n/          Sixteen locale dictionaries and Intl formatting helpers
  layouts/       Main application and read-only blog layouts
  mixins/        Visibility-aware timers and moderation helpers
  pages/         Route-level pages, plus pages/blog/ for the blog-host surface
  router/        Explorer routes, blog routes, history-mode scroll and prefetch
  services/      Chain reads, caches, search, moderation, dashboard, Lightning,
                 short-form, publishing, Vault, entitlements, analytics,
                 shop and market/wallet helpers
  services/tts/       On-demand Pocket/system speech engines and model manager
  services/dictation/ Silero VAD + Moonshine worker and insertion helpers
  services/grammar/   Harper worker, Hive dictionary and suggestion bridge
  shims/         Browser compatibility shims
  stores/hive/   Pinia state, queue persistence, account/global-props actions and dashboard layout
  stores/        Appearance, blog, cart, moderation and vault stores
  themes/        Theme manifests, strict profile-skin schema, tokens and metadata helpers
  utils/         Time, metadata, markdown, gallery, safe HTML/URL and embed helpers
```

### Data layer

- `src/services/api.js` is the central JSON-RPC read client with timeout, retries,
  node failover and `AbortSignal` cancellation.
- `src/services/cache.js` provides a bounded TTL cache with
  stale-while-revalidate and in-flight de-duplication.
- `src/services/chainData.js` defines cached reads for global properties,
  accounts, witnesses, posts, follow counts, median price, ticker and open orders.
- `src/services/moderationPolicy.js` and `moderationContent.js` make moderation
  decisions locally; policy, dashboard layouts, drafts and appearance
  preferences persist in the browser, while explicit list subscriptions are
  normal posting-key follows. The default `@hiveio` warning list is a label, not
  a mute, and can be turned off.
- `src/services/shortForm.js` holds the five microblog format profiles and
  classifiers shared by the readers, composer, queue and tests.
- `src/services/lightning.js` and `v4vapp.js` own the bridge reads, quotes and
  payment paths; writes become normal queued active-key actions.
- `src/services/entitlements.js`, `usageAnalytics.js` and `analytics.js` read the
  shared entitlement plane and send only consented first-party events.
- `src/services/blog*.js`, `vault*.js`, `shop*.js` and `customDomains.js` keep
  blog, membership, shop and domain state derived from public chain data.
- `src/services/tts/`, `dictation/` and `grammar/` load their workers and models
  only after an explicit reader or writer action.
- `src/mixins/timers.js` and `src/services/polling.js` pause polling while the tab
  is hidden.
- Signing and broadcast actions use hive-tx, Keychain, SmartLock or HiveAuth.

</details>

## Signing and authority

| Method | Where the keys live | Best for |
| --- | --- | --- |
| **Hive Keychain** | Browser extension; approval per action | Desktop users who already use Keychain |
| **HiveAuth** | Mobile wallet (Keychain Mobile or HiveAuth Mobile); keys never enter this origin | Phone approval and QR/deep-link login |
| **SmartLock** | Encrypted in this browser with Web Crypto (PBKDF2-SHA256, 600,000 rounds, AES-256-GCM); older SJCL records upgrade after one legacy unlock | Users who want a built-in local signer |

- **Posting key**: votes, comments, follows, reblogs, notification markers and
  profile-skin publishing. It cannot move funds.
- **Active key**: transfers, savings, power up/down, market orders, witness
  votes, proposal votes and authority changes.
- HiveAuth shows a QR code or deep link and approves each action on the phone.
  The queue sends HiveAuth actions one at a time and waits for that approval.
- SmartLock keeps only the unlocked posting key in memory, auto-locks after an
  idle timeout, and asks for the password each time an active key is needed.
- Keychain and HiveAuth show each transaction in the wallet, so the queue may
  hand them posting and active actions automatically. SmartLock holds every
  queued action for an individual press because an unlocked posting key can sign
  without a separate prompt.
- Lightning payments are normal active-key transfers to `@v4vapp`. Receiving,
  tips and POS invoices need no key; paying is approved in the wallet, or
  reviewed individually under SmartLock.
- The signing queue stores operations, not private keys, and expires after 24
  hours.
- External links use `noopener noreferrer`; post and community HTML is sanitized.

See [`docs/SECURITY.md`](docs/SECURITY.md) for the full key model, CSP and header
policy, and [`SECURITY.md`](SECURITY.md) for the private reporting process.

## Requirements

- [Bun](https://bun.sh) 1.2 or newer (the repository ships `bun.lock`; the
  current lockfile is pinned to Bun 1.4.4)
- Node.js 24.15+ (LTS), Node 22.22.2+ or Node 26+ (required by the test and
  build toolchain; `.nvmrc` selects Node 24)
- Chromium for the Playwright suites (`bunx playwright install chromium`).
  Obscura is optional and only used by the non-mocked browser lane.

## Local setup

```bash
bun install
bun run dev
```

The dev server opens at <http://localhost:8080>.

### Deployment configuration

Copy [`.env.example`](.env.example) to `.env` and fill in the operator values.
`REMOTE` is the SSH host or alias that runs the production stack; the scripts
load the rest from the same file. Secrets (Cloudflare API token, custom-domain
admin token, optional posting WIF) belong in `.env` and never in the repository.
`.env` is gitignored, and `.env.example` documents every key. If the checkout is
on a shared or permission-stripping mount, keep secrets in a 600-mode file
elsewhere and point `BANKSIA_ENV_FILE` at it; the repo `.env` still supplies the
non-secret settings. An explicit environment variable wins over both files, so
one-off overrides still work:

```bash
REMOTE=staging ./scripts/deploy.sh
```

## Commands

| Command | Description |
| --- | --- |
| `bun run dev` | Start the Quasar dev server |
| `bun run build` | Build the SPA into `dist/spa`, apply the Cloudflare compatibility shim, stamp `sw.js`/`version.json`, write the changelog, feed, sitemap, post sitemap, home snapshot and LCP shell |
| `bun run lint` | Run ESLint plus the theme-token and ARIA-label scanners |
| `bun run lint:fix` | Run ESLint with fixes |
| `bun run test` | Run the full Vitest unit suite |
| `bun run test:fast` | Unit tests excluding `slow`-tagged coverage |
| `bun run test:affected` | Changed unit tests only, slow coverage excluded |
| `bun run test:watch` | Watch mode for unit tests |
| `bun run test:coverage` | Unit-test coverage report |
| `bun run test:e2e` | Fast functional Chromium E2E (local iteration) |
| `bun run test:e2e:full` | Full Chromium E2E: axe, PWA, performance and resilience |
| `bun run test:e2e:build` | Build, then run the full Chromium E2E suite |
| `bun run test:e2e:fast:build` | Build, then run the fast functional Chromium suite |
| `bun run test:e2e:obscura` | Optional Obscura lane for non-mocked browser checks |
| `bun run e2e:install` | Download the Obscura binary for the optional lane |
| `bun run perf` | Measure routes and refresh `docs/performance/` |
| `bun run perf:check` | Run the measured performance budgets |
| `bun run prerender` | Write metadata-only crawler snapshots into `dist/spa` |
| `bun run sitemap`, `bun run sitemap:posts` | Regenerate the static and post sitemaps |
| `bun run serve:dist` | Serve the built SPA with history fallback and compression |
| `bun run verify:deploy` | Verify the deployed site's routes, headers and metadata |
| `bun run verify:post-metadata` | Compare a published post's metadata across Hive nodes and PeakD (read-only) |
| `bun run seo:check` | Check canonical, robots, sitemap and social metadata surfaces |
| `bun run metadata:deploy` | Build and restart the origin metadata service |
| `bun run nginx:ips` | Refresh the trusted Cloudflare real-IP ranges |
| `bun run cf:blog-dns` | Create/update the proxied `*.banksia.io` blog record (DNS-edit token required) |
| `bun scripts/publish-custom-domain-product.mjs` | Print or broadcast the `@banksia-io` custom-domain HOM product (verify WIF first) |
| `./scripts/deploy-custom-domains.sh` | Build/deploy the custom-domain entitlement control plane |
| `bun run compare:entitlements` | Compare the domain and entitlement stores offline (read-only) |
| `bun run publish:entitlement` | Print or broadcast a new entitlement plan product |
| `bun run v4vapp:contract` | Run the read-only v4v.app bridge contract check |
| `bun run swap:contract` | Run the read-only cross-chain swap partner contract check |
| `bun run icons:subset` | Regenerate the subsetted Material Icons font |
| `bun run devlog` | Collect, screenshot, draft and validate a devlog or feature tour |

## Testing

Unit tests live in `tests/unit/`; the Playwright suite lives in `e2e/` and runs
against a built production bundle served by `scripts/serve-dist.mjs`. As of
2026-12-07 the suite contains **3,948 unit tests across 421 files** (all passing
in the current worktree), **288 fast functional Chromium tests in 36 files** and
**389 checks in the full Chromium release gate across 45 files**. Counts move
with each workstream; rerun the suite rather than trusting a stale number.

```bash
bun run test:affected   # changed files only, slow coverage excluded
bun run test:fast       # all unit tests except slow-tagged coverage
bun run test            # full unit suite
bunx playwright install chromium   # once per machine
bun run test:e2e        # fast functional Chromium suite (~3 minutes)
bun run test:e2e:full   # full Chromium release gate
bun run test:all        # pre-push: full unit + build + full Chromium E2E
```

Use `bunx vitest run tests/unit/<file>.spec.js` for a single unit file and
`bun run test:e2e -- e2e/<file>.spec.js` for a single E2E spec. Genuinely slow
unit coverage (PBKDF2/KDF and reconnect backoff) is tagged `slow`; it stays in
the full suite and is skipped by `test:fast`.

The **fast E2E suite** runs in Chromium with four parallel file workers against
the mocked functional specs: login simulation, queueing, the composer and
drafts, unified search, transfers, browse filters, infinite scroll, navigation,
keyboard shortcuts, share actions, governance and community surfaces,
moderation and downvotes, themes and skins, dashboard layouts, connections,
badges, keepsats, Lightning search and payments, POS and market sats quotes.
`scripts/e2e-run.mjs` starts the static build server once and keeps it alive for
the whole run.

The **full Chromium suite** remains the release gate: it runs the complete spec
set, adding axe WCAG A/AA at desktop and mobile widths, visual/layout assertions,
LCP/CLS performance, PWA install/offline/update flows, wallet CSV export,
Lightning state coverage, Vault flows and resilience/offline signing. A few
release checks still read live public Hive APIs, so the full gate retries
transient network failures. The optional Obscura lane remains available with
`bun run test:e2e:obscura` for non-mocked browser checks.

```bash
bunx playwright install chromium
```

Pull requests run the deterministic lint, unit and build job. After merges and
nightly, CI also runs `bun run test:e2e:full` and `bun run perf:check`. Two
separate daily workflows run the read-only v4v.app and cross-chain swap partner
contract checks outside the PR gate. See [`docs/e2e.md`](docs/e2e.md) for the
suite split and troubleshooting.

## Performance

The repeatable performance dashboard lives at
[`docs/performance/README.md`](docs/performance/README.md). It records Core Web
Vitals and encoded transfer sizes for home, browse, block, post, wallet, the
internal market, compose and search. `docs/performance/budgets.json` is enforced
in CI by `bun run perf:check`: bundle and app-transfer budgets block, while
LCP/CLS stay advisory because they depend on live nodes, images and CI CPU. The
dependency breakdown is in
[`docs/performance/bundle-analysis.md`](docs/performance/bundle-analysis.md).

The crawler prerender is metadata-only: static route HTML carries title,
description, canonical, Open Graph/Twitter and JSON-LD, but never a snapshot of
the live chain body. A hard reload therefore cannot flash stale data before Vue
mounts.

## Deployment

The production site is served by nginx from `/var/www/banksia.io` on a single
origin host, with history-mode fallback to `index.html`. Set `REMOTE` (the SSH
host or alias) and `REMOTE_DIR` in a gitignored `.env`; see
[`.env.example`](.env.example). The canonical virtual-host file is
[`deploy/nginx/banksia.io.conf`](deploy/nginx/banksia.io.conf); it owns the
security headers, the no-trailing-slash redirect, real 404 statuses, the
manifest content type and the SSI metadata shell for dynamic routes. The same
vhost also lists `www.banksia.io` and the legacy `hive.ausbit.dev`. www and the
legacy hostname are compatibility-only; `www` 301s to the apex, and the legacy
host's non-`@` paths also 301 while its literal `@` paths stay behind
Cloudflare's managed challenge. Canonical and Open Graph URLs always point at
`banksia.io`.
Install the vhost, then run
`certbot --nginx -d banksia.io -d www.banksia.io -d hive.ausbit.dev` once on the
host so the certificate covers all three names.

Cloudflare sits in front of the origin. Chain-aware link-preview metadata,
blog-host HTML/RSS/sitemap/robots and CSP reports are served by a small origin
service ([`deploy/origin/`](deploy/origin/)), proxied by nginx on
`127.0.0.1:8790` and cached for five minutes. It replaces the former Cloudflare
Worker, so there is no separate edge script to deploy or monitor. Build and
restart it with `bun run metadata:deploy` (or `./scripts/deploy-metadata.sh`);
the SPA deploy script does not touch it. Edge traffic-rule plans and the traffic
analysis behind them live in [`deploy/cloudflare/RULES.md`](deploy/cloudflare/RULES.md)
and [`docs/analytics-review.md`](docs/analytics-review.md).

Three more loopback services share the origin host:

- the entitlement control plane ([`deploy/entitlements/`](deploy/entitlements/))
  polls `@banksia-io` history and keeps one entitlement row per paid subject;
- the consent-gated analytics collector ([`deploy/analytics/`](deploy/analytics/))
  stores first-party events in SQLite and serves creator/operator summaries;
- the custom-domain control plane ([`deploy/custom-domains/`](deploy/custom-domains/))
  verifies DNS, writes `domains.json` and hands certificates to Caddy.

nginx exposes them only through the `/api/entitlements`, `/api/analytics` and
`/api/domains` locations. Follow
[`docs/integrations/entitlements-service.md`](docs/integrations/entitlements-service.md)
and the [cutover runbook](docs/integrations/entitlements-cutover-runbook.md)
before changing the money or consent model.

The `*.banksia.io` origin certificate is a Let's Encrypt DNS-01 wildcard renewed
by `~/bin/renew-wildcard-cert.sh`, installed from
[`scripts/renew-wildcard-cert.sh`](scripts/renew-wildcard-cert.sh). It reads the
Cloudflare credentials from `CLOUDFLARE_CREDENTIALS` (or from
`~/.config/banksia/certbot.env`, then `~/.config/banksia/cloudflare.ini`).

```bash
./scripts/deploy.sh
```

The deploy script lints, builds, prerenders metadata-only crawler snapshots,
creates a timestamped tarball backup, uploads the build to a staging directory and
activates it with rsync. Before activation it runs
[`scripts/check-nginx-host.sh`](scripts/check-nginx-host.sh), which aborts if the one
shared vhost stops serving `banksia.io` or stops accepting the legacy
`hive.ausbit.dev` name, if the docroot
moves, if the `/about`, `/domains`, `/analytics`, `/api/domains`,
`/api/entitlements` or `/api/analytics` locations are missing, if a second
enabled vhost claims either host, or if a docroot directory named like a
route (for example `join/`) would redirect `/join` to `/join/` and back. SPA
deploys never write nginx config, so sync the vhost whenever a prerendered route
or proxy location is added. The same script installs the vhost, the
metadata/custom-domain `conf.d` files and every API snippet, including the
entitlement and analytics proxies:

```bash
bash scripts/apply-nginx-vhost-remote.sh --apply
```

The post-deploy gate (`scripts/verify-deploy.mjs`) also requests every
prerendered route and fails on a redirect loop or a 404. The deploy script
prints the backup path and matching rollback command:

```bash
./scripts/rollback.sh ~/banksia-backups/banksia.io-<timestamp>.tar.gz
```

Rollback first snapshots the current deployment, so a rollback is reversible.
Override `REMOTE` and `REMOTE_DIR` for another host.

Activation deliberately keeps the previous builds' content-hashed `/assets/`
files for `KEEP_DAYS` days (default 45) and prunes only older files. A tab that
was opened before a deploy can therefore still load the lazy chunks its old
bundle asks for. In front of that, the vhost serves HTML shells `no-cache` and
`/assets/` as `immutable`, and `src/boot/chunkRecovery.js` turns any remaining
chunk-load failure into one automatic reload instead of a dead navigation. If
Cloudflare is caching HTML (a Cache Everything rule or a fixed Browser Cache
TTL), set it back to "Respect Existing Headers": a pinned shell defeats all of
the above.

The build stamps a unique id into `sw.js` and `version.json`
(`scripts/stamp-build.mjs`), which is what makes the existing "new version"
notice fire for normal deploys rather than only when `sw.js` is edited. The
notice is non-modal, appears once per waiting worker, and applies the update
automatically when the tab is backgrounded.

`scripts/changelog.mjs` writes `/changelog.json` with the newest `feat`, `fix`
and `perf` commits (docs, tests, chores, refactors and infrastructure-only areas
are filtered out). `/about#build` renders those entries as a condensed recent
changelog, with links to the commit and the full GitHub history.

The running commit is baked into the bundle at build time, and `/about#build`
plus the footer build stamp compare it with `/version.json` to show whether the
tab is current, when it loaded, and when the origin last deployed. The footer
stamp links straight to that panel.

### Host provisioning

The `banksia.io` cutover is complete; the steps below are only needed when
rebuilding a host from scratch.

1. Point `banksia.io` and `www.banksia.io` at Cloudflare and add the zone.
2. Install the vhost, enable it and disable any old symlink so only one server
   block owns the names:
   ```bash
   scp deploy/nginx/banksia.io.conf "$REMOTE:/tmp/"
   ssh "$REMOTE" 'sudo install -m 644 /tmp/banksia.io.conf /etc/nginx/sites-available/banksia.io'
   ssh "$REMOTE" 'sudo ln -sf /etc/nginx/sites-available/banksia.io /etc/nginx/sites-enabled/banksia.io'
   ssh "$REMOTE" 'sudo rm -f /etc/nginx/sites-enabled/hive.ausbit.dev'
   ssh "$REMOTE" 'sudo nginx -t && sudo systemctl reload nginx'
   ```
3. Issue or expand the certificate so the same vhost covers all three names:
   ```bash
   ssh "$REMOTE" 'sudo certbot --nginx -d banksia.io -d www.banksia.io -d hive.ausbit.dev'
   ```
   Keep the certbot-managed `ssl_certificate` lines it writes.
4. Deploy the SPA with `./scripts/deploy.sh`.
5. Deploy the origin metadata service with `./scripts/deploy-metadata.sh`, install
   the `deploy/nginx/` conf.d and snippet files, issue the `*.banksia.io`
   wildcard certificate, and remove any legacy Worker routes. The origin vhost
   now handles account/post metadata, blog hosts, RSS, sitemap, robots and CSP.
6. Confirm `https://banksia.io` returns the app. `https://www.banksia.io` must
   301 to the apex, and `https://hive.ausbit.dev/` must either 301 or keep its
   existing edge challenge; it is never advertised or canonical. Canonical,
   Open Graph and JSON-LD URLs must always be `banksia.io`.

The origin also trusts Cloudflare's `CF-Connecting-IP` header so access logs
record real visitor IPs instead of edge IPs. The trusted ranges live in
`deploy/nginx/cloudflare-realip.conf` and are refreshed from Cloudflare with
`bun run nginx:ips`; the real-IP include and JSON access log ship in
`banksia.io.conf`. See
[`docs/analytics-review.md`](docs/analytics-review.md) for the traffic analysis
that prompted it.

## Data sources

- Public Hive API nodes: accounts, blocks, transactions, global properties,
  witnesses, proposals, market ticker and account history.
- Hive bridge/Hivemind: ranked/account posts, profiles, discussions and
  notifications.
- HiveSense: optional semantic post and author search through the
  `/hivesense-api` endpoint of beacon-advertised nodes.
- Hive-Engine RPC and history APIs: token balances, markets, node status and
  history.
- Magi GraphQL: balances, ledger activity, node/witness state, resource credits
  and read-only contract inspection.
- Magi token indexer: standard `magi_token` balances and token metadata.
- CoinGecko: HIVE/HBD USD prices and 24h changes.
- v4v.app: optional Hive ↔ Bitcoin Lightning bridge for Lightning addresses,
  receive invoices, keepsats, point-of-sale invoices, fee quotes and BOLT11
  decoding.
- TradingView: external price charts.

The app caches chain reads locally and falls back across configured API nodes.
Prices and third-party charts can be delayed or temporarily unavailable.

## Documentation

**Start here**

- [`docs/ROADMAP.md`](docs/ROADMAP.md) — current state, open work and next priorities
- [`docs/workstreams/README.md`](docs/workstreams/README.md) — how workstream records work and the index of every implementation
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — setup, checks and review expectations
- [`docs/SECURITY.md`](docs/SECURITY.md) — response headers and the client-side key model
- [`SECURITY.md`](SECURITY.md) — private vulnerability reporting
- [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) — community standards

**Product and protocols**

- [`docs/HIVE_OPEN_MARKET.md`](docs/HIVE_OPEN_MARKET.md) — HOM protocol reference, limitations, non-goals and the shop roadmap
- [`docs/schemas/`](docs/schemas/) — JSON Schemas for HOM product/memo and Banksia shop extensions
- [`docs/BOUNTIES.md`](docs/BOUNTIES.md) — feasibility and phased design for a demand-side bounty board
- [`docs/integrations/v4vapp-lightning.md`](docs/integrations/v4vapp-lightning.md) — Lightning bridge research and integration contract
- [`docs/integrations/cross-chain-swaps.md`](docs/integrations/cross-chain-swaps.md) — swap partner study, revenue models and phased integration plan
- [`docs/integrations/vault-protocol.md`](docs/integrations/vault-protocol.md) — Banksia Vault wire protocol, keys, bulletins and relay contract
- [`docs/integrations/vault-relay.md`](docs/integrations/vault-relay.md) — optional self-hosted Vault relay; companion repository at <https://github.com/ausbitbank/banksia-vault-relay>
- [`docs/integrations/vault-relay-hosting.md`](docs/integrations/vault-relay-hosting.md) — managed relay design, pricing and tenant lifecycle
- [`docs/integrations/vault-device-authorization.md`](docs/integrations/vault-device-authorization.md) — reader device authorization and key handling
- [`docs/integrations/custom-domains.md`](docs/integrations/custom-domains.md) — paid custom-domain design and DNS/TLS rules
- [`docs/integrations/entitlements-service.md`](docs/integrations/entitlements-service.md) — shared billing/entitlement loop, domain shadow read and analytics
- [`docs/integrations/entitlements-cutover-runbook.md`](docs/integrations/entitlements-cutover-runbook.md) — operator sequence for the domain cutover and analytics launch

**Creator and local tools**

- [`docs/promotion/creator-runbook.md`](docs/promotion/creator-runbook.md) — creator onboarding, blog, shop and membership operations
- [`docs/promotion/vault-launch.md`](docs/promotion/vault-launch.md) — Vault announcement copy, FAQ, demo script and launch checklist
- [`docs/promotion/relay-provider-listing.md`](docs/promotion/relay-provider-listing.md) — publish a managed relay listing on Hive Open Market
- [`docs/TTS.md`](docs/TTS.md) — on-device speech engines, model sizes, licences, downloads, CSP and fallback behaviour
- [`docs/LOCAL_MODELS.md`](docs/LOCAL_MODELS.md) — local dictation and Harper grammar: pins, privacy, runtime and testing
- [`docs/DEVLOG.md`](docs/DEVLOG.md) — devlog and feature-tour pipeline, editorial rules and screenshot recipes

**Testing and performance**

- [`docs/e2e.md`](docs/e2e.md) — Chromium functional/release suite split, optional Obscura lane and troubleshooting
- [`docs/performance/`](docs/performance/) — performance dashboard, budgets and bundle analysis

**Deployment and operations**

- [`deploy/origin/README.md`](deploy/origin/README.md) — metadata/CSP service, container image and origin deployment
- [`deploy/entitlements/README.md`](deploy/entitlements/README.md) — entitlement control plane, plans and verification loop
- [`deploy/analytics/README.md`](deploy/analytics/README.md) — consent-gated analytics collector, API and entitlement gate
- [`deploy/custom-domains/README.md`](deploy/custom-domains/README.md) — HAProxy/Caddy custom-domain edge and control plane
- [`deploy/relay-portal/README.md`](deploy/relay-portal/README.md) — tokenised upload portal, worker, nginx and systemd setup for a managed relay
- [`deploy/cloudflare/`](deploy/cloudflare/) — edge WAF and traffic-rule plans
- [`deploy/nginx/banksia.io.conf`](deploy/nginx/banksia.io.conf) — canonical vhost, headers, blog hosts and proxy locations
- [`docs/analytics-review.md`](docs/analytics-review.md) — traffic analysis behind the real-IP logging and edge rules

**History**

- [`docs/MODERNIZATION.md`](docs/MODERNIZATION.md) — 2026 migration notes and pre-revamp audit

## History

The 2026 revamp modernized the abandoned Quasar 1 / Vue 2 / webpack codebase.
It was merged to `master` on 2026-11-17; the pre-revamp state is preserved as the
`archive/pre-revamp-2026-11-17` tag. The app was renamed from `hive.ausbit.dev`
to **Banksia** at `banksia.io` on 2026-11-26; the old subdomain remains a legacy
host that serves the same build.

## Contributing

Pull requests, feedback and issues are welcome. Please run `bun run lint`,
`bun run test` and `bun run build` before opening a PR, and read
[`CONTRIBUTING.md`](CONTRIBUTING.md) for the full checklist and commit style.

Security issues should go through the private process in [`SECURITY.md`](SECURITY.md),
not a public issue.

## License

Released into the public domain under the Unlicense. See [`LICENSE`](LICENSE).
