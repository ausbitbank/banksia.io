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
  <a href="https://discord.gg/wBVFKaGEuk"><img alt="Discord" src="https://img.shields.io/badge/chat-Discord-5865F2?style=flat-square"></a>
  <a href="https://github.com/ausbitbank/banksia.io/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/ausbitbank/banksia.io/actions/workflows/ci.yml/badge.svg?branch=master"></a>
  <a href="LICENSE"><img alt="License: Unlicense" src="https://img.shields.io/badge/license-Unlicense-blue?style=flat-square"></a>
  <a href="https://hive.io"><img alt="Hive" src="https://img.shields.io/badge/chain-Hive-E31349?style=flat-square"></a>
  <a href="https://vuejs.org"><img alt="Vue 3" src="https://img.shields.io/badge/Vue-3-42B883?style=flat-square"></a>
  <a href="https://quasar.dev"><img alt="Quasar 2" src="https://img.shields.io/badge/Quasar-2-1976D2?style=flat-square"></a>
</p>

<p align="center">
  <img alt="Local-first" src="https://img.shields.io/badge/local--first-browser%20state-6f42c1?style=flat-square">
  <img alt="Keys never server-side" src="https://img.shields.io/badge/keys-never%20server--side-2ea44f?style=flat-square">
  <a href="docs/ROUTES.md"><img alt="Route atlas" src="https://img.shields.io/badge/docs-route%20atlas-0b7285?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://banksia.io"><img src="docs/screenshots/readme/home.webp" alt="banksia.io home dashboard showing a live block, prices, witnesses and community posts" width="1200"></a>
</p>

**Banksia** is an open-source block explorer, wallet and creator toolkit for the
[Hive](https://hive.io) blockchain. It reads from public Hive APIs, so most of
the app works without an account. When you do sign in, keys stay under your
control through Hive Keychain, HiveAuth on a mobile wallet, or the built-in
encrypted SmartLock.

Every Hive account also gets a clean reading page at `username.banksia.io`: a
fast, themeable blog with no explorer chrome, no account required to read, and a
free claim flow. There is no site-wide ban list, no site-controlled feed ranking
and no account required to explore. Your dashboard, drafts, theme, moderation
choices and saved searches live in your browser.

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#project-status">Status</a> ·
  <a href="#feature-highlights">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#tour">Tour</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#development">Development</a> ·
  <a href="#deployment">Deployment</a> ·
  <a href="#community">Community</a> ·
  <a href="#documentation">Docs</a>
</p>

## Quick start

> [!TIP]
> You can explore, read, search, watch blocks and inspect accounts without an
> account. Sign in only when you want to vote, publish, transfer or manage a
> blog.

**Requirements:** [Bun](https://bun.sh) 1.2 or newer (the lockfile is pinned to
1.4.4), Node.js 24.15+ / 22.22.2+ / 26+ (`.nvmrc` selects Node 24), and
Chromium for the Playwright suites.

```bash
git clone https://github.com/ausbitbank/banksia.io.git
cd banksia.io
bun install
bun run dev
```

The dev server opens at <http://localhost:8080>. The production build registers
an offline shell, installable manifest and RSS feed. Before opening a pull
request:

```bash
bun run lint
bun run test:affected
bun run build
```

See [Development](#development) for the full command and test matrix.

## At a glance

| | | | |
| --- | --- | --- | --- |
| **15** site themes | **16** interface locales | **3** signing methods | **0** server-held keys |
| **5** short-form formats | **5** blog themes | **9** search categories | **5** loopback services |

## Project status

This README tracks the current `master` branch. Production runs the last
deployed build, so a surface described here can land in `master` before its next
deploy. [`docs/ROADMAP.md`](docs/ROADMAP.md) is the source of truth for what is
live, what is still open and what is deliberately deferred.

| Surface | Current state |
| --- | --- |
| **Apex app** | Live at <https://banksia.io>. The legacy `hive.ausbit.dev` host permanently redirects to `banksia.io`. |
| **Account blogs** | Live on `*.banksia.io`. Paid custom domains use the separate HAProxy + Caddy control plane. |
| **Banksia Vault** | Members-only posts, membership levels and tiered sections, including per-tier relay bundles, are deployed. The relay is optional and self-hostable. |
| **Creator analytics** | Deployed at `/analytics` behind the 1 HBD / 30-day analytics plan; direct-address until the product is published. |
| **Origin services** | nginx, the metadata/CSP service, the entitlement plane, the analytics collector, the embeds sidecar (`127.0.0.1:8793`) and the custom-domain control plane run on the origin host. |
| **Latest work** | See the [roadmap](docs/ROADMAP.md) and the [workstream index](docs/workstreams/README.md) for the current delivery log and deployment status. |

> [!NOTE]
> The [route atlas](docs/ROUTES.md) lists every route in the deployed app. The
> [roadmap](docs/ROADMAP.md) records the current production build and any commits
> that are ahead of it.

## Why Banksia

| Principle | What it means |
| --- | --- |
| **Local-first** | Dashboard layouts, drafts, appearance, saved posts and moderation policy persist in your browser. There is no hidden global ban list or site-controlled feed ranking. |
| **Keys stay yours** | Keychain and HiveAuth never send keys to this origin. SmartLock keeps an encrypted local envelope, unlocks only the posting key in memory and asks again for active-key actions. |
| **Read without an account** | The explorer, blogs, markets, governance pages, search and most tools work signed out. |
| **Explainable moderation** | Every decision names its source and offers an override where the app is allowed to. Reputation-gated features can be reviewed instead of silently hidden. |
| **Resilient by default** | Every network path has a timeout, a fallback and a stale/error state. A dead API node must not become a dead page. |
| **Scoped skins** | Profile skins never rearrange content, are bounded to the author's pages, carry a visible “Skin by” badge and can be hidden at any time. Portable theme packs can carry the same look to a blog. |
| **Accessible** | One page-level `h1`, semantic controls, visible focus, reduced-motion support and no horizontal overflow at 390px. |
| **Creator-owned** | Blogs, shop listings, memberships and custom domains are configured with the posting key and stored on chain. Banksia operates no content database and holds no funds. |

## Feature highlights

| | |
| --- | --- |
| **Explore the chain**<br>Blocks, transactions, accounts, authorities, delegations, followers, upvote/downvote history and a unified search across nine chain categories plus Lightning invoice/address jumps. | **Own your wallet**<br>HIVE, HBD, Hive Power, savings, Hive-Engine tokens, Magi balances, transfers and a tax-friendly CSV export. |
| **Create and publish**<br>A local-first markdown composer with drafts, history, media uploads, embeds, snippets, templates, checklists and cross-posting. | **Find your people**<br>Public community discovery, per-account community feeds, short-form readers and Lightning tips. |
| **Trade and earn**<br>The internal Hive market, external charts, HBD peg tools, witness and proposal governance, and sats quotes. | **Sign your way**<br>Keychain, HiveAuth or SmartLock. Posting and active actions stay separated, reviewed and queued. |
| **Make it yours**<br>Fifteen built-in themes, including seasonal year-end palettes with app-owned background scenes, plus draggable dashboard layouts, profile skins, one-click theme packs, generated blog skins, badges and a theme wall. | **Moderate locally**<br>Open, Balanced, Strict, Follow-only or custom moderation policy with explainable decisions, overrides, ignored-tag feed filters and portable JSON. |
| **Publish your own site**<br>Free account blogs, paid custom domains, creator analytics and member-only posts, with a creator claim/showcase/import path. | **Use it your way**<br>Sixteen interface locales, plus optional on-device dictation, Harper grammar and Pocket text-to-speech that download only when you ask. |

## Screenshots

| Wallet | Markets |
| --- | --- |
| ![Wallet portfolio showing HIVE, Hive Power, HBD and savings](docs/screenshots/readme/wallet.webp) | ![Hive markets with TradingView chart, HBD peg and sats quote](docs/screenshots/readme/markets.webp) |

| Composer | Communities |
| --- | --- |
| ![Post composer with markdown editor and publish checklist](docs/screenshots/readme/composer.webp) | ![Public Hive community directory with search and shelves](docs/screenshots/readme/communities.webp) |

<details>
<summary><strong>More screenshots: Lightning, DHF, witnesses and account</strong></summary>

| Lightning | DHF proposals |
| --- | --- |
| ![Lightning page with a v4v.app address and QR code](docs/screenshots/readme/lightning.webp) | ![Decentralized Hive Fund proposal browser](docs/screenshots/readme/proposals.webp) |

| Witnesses | Account |
| --- | --- |
| ![Witness directory with health warnings and vote controls](docs/screenshots/readme/witnesses.webp) | ![Account overview with balances, activity and profile links](docs/screenshots/readme/account.webp) |

</details>

## Tour

<p align="center">
  <a href="https://files.banksia.io/docs/media/banksia-tour.mp4">
    <img src="docs/media/banksia-tour-poster.webp" alt="Banksia tour: unified search across accounts, posts, tags, communities, blocks, transactions and proposals" width="1200">
  </a>
</p>

<p align="center">
  <a href="https://files.banksia.io/docs/media/banksia-tour.mp4"><strong>Watch the 37-second tour</strong></a>
  — blocks, accounts, search, wallet, markets, Lightning, publishing,
  communities, blogs, governance, themes and signing.
</p>

The full route-by-route atlas, keyboard map and blog-host routes live in
[`docs/ROUTES.md`](docs/ROUTES.md). These are the signature surfaces:

| Surface | What you get |
| --- | --- |
| `/` | A draggable dashboard with named layouts, presets, rows/masonry tiling and import/export. The public default mixes network status, a live block, prices, trending posts, Hive news, community spotlight, HBD and witnesses. |
| `/front` | A content-first front page with all-Hive, New, Top and My topics views. Guest follows for tags and communities stay in the browser, and public RSS and JSON feeds cover the front page, tags, communities and accounts. |
| `/blocks`, `/b/:blockNum`, `/tx/:txId` | Live blocks, grouped block operations, transaction detail and raw JSON. |
| `/@:username` | Account overview, activity filters, authorities, delegation and vote history, followers, Hive Wrapped and profile vibes. |
| `/compose` | Local-first drafts, history, media, embeds, snippets, templates, reminders, beneficiaries and publishing checks. |
| `username.banksia.io` | A read-only account blog with five themes, sections, custom CSS, portfolio, shop, memberships and its own RSS/sitemap/OG cards. |
| `/communities`, `/c/:username` | Public community discovery, live stats and per-community feeds. |
| `/@:username/wallet`, `/market`, `/markets` | Balances, transfers, Hive-Engine tokens, the internal market, external charts and HBD tools. |
| `/lightning`, `/@:username/tip`, `/@:username/pos` | Lightning addresses, invoices, tips, keepsats and a keyless point-of-sale keypad. |
| `/witnesses`, `/proposals`, `/health`, `/nodes`, `/magi` | Witness and DHF governance, network health, node failover and Magi contract inspection. |
| `/search` | Unified search with facets, topic analytics, saved searches and optional HiveSense semantic post search. |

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
    Embeds["Embeds sidecar<br/>deploy/embeds · :8793"]
    DomainEdge["Custom-domain edge<br/>HAProxy + Caddy"]
  end

  Chain["Hive L1<br/>JSON-RPC · bridge/Hivemind"]
  Engine["Hive-Engine<br/>RPC · history"]
  Magi["Magi<br/>GraphQL · token indexer"]
  Market["CoinGecko · TradingView"]
  Bridge["v4v.app<br/>Lightning bridge"]

  UI --> State
  UI --> Data
  State --> Data
  Data --> Chain
  Data --> Engine
  Data --> Magi
  Data --> Market
  Sign --> Chain
  UI --> Bridge
  UI -->|"HTML shell · /api/*"| Meta
  UI -->|"consent · gates"| Ent
  UI --> Embeds
  Meta --> DomainEdge
  Ent --> DomainEdge
```

Pages and components call the data layer directly for route-local reads; Pinia
stores hold shared state (account, queue, appearance, moderation) and the
persisted queue. The origin services only supply
crawler metadata, blog-host HTML, CSP reports, entitlements, consent-gated
analytics, embeds proxying and custom-domain routing. They never receive a
private key or hold a user balance.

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
  services/      Shared chain reads, caches and cross-domain helpers; domain
                 packages hold account, blog, community, dashboard, downvote,
                 hive, market, moderation, recovery, shop, vault and witness code
  services/hiveauth/  HiveAuth client and session storage
  services/tts/       On-demand Pocket/system speech engines and model manager
  services/dictation/ Silero VAD + Moonshine worker and insertion helpers
  services/grammar/   Harper worker, Hive dictionary and suggestion bridge
  shims/         Browser compatibility shims
  stores/hive/   Pinia state, queue persistence, account/global-props actions and dashboard layout
  stores/        Appearance, blog, cart, moderation and vault stores
  themes/        Theme manifests, strict profile-skin schema, tokens and metadata helpers
  utils/         Time, metadata, markdown, gallery, safe HTML/URL and embed helpers
```

</details>

### Data layer

- `src/services/api.js` is the central JSON-RPC read client with timeout, retries,
  node failover and `AbortSignal` cancellation.
- `src/services/cache.js` provides a bounded TTL cache with
  stale-while-revalidate and in-flight de-duplication.
- `src/services/chain/chainData.js` defines cached reads for global properties,
  accounts, witnesses, posts, follow counts, median price, ticker and open orders.
- `src/services/moderation/moderationPolicy.js` and `moderationContent.js` make
  moderation decisions locally; the default `@hiveio` warning list is a label,
  not a mute, and can be turned off.
- `src/services/blog/`, `vault/`, `shop/` and `customDomains.js` keep blog,
  membership, shop and domain state derived from public chain data.
- `src/services/tts/`, `dictation/` and `grammar/` load their workers and models
  only after an explicit reader or writer action.
- `src/mixins/timers.js` and `src/services/polling.js` pause polling while the tab
  is hidden.
- Signing and broadcast actions use hive-tx, Keychain, SmartLock or HiveAuth.

## Where your data lives

| Data | Lives in |
| --- | --- |
| Drafts, dashboard layouts, theme, moderation policy, saved posts and reader keys | This browser (`localStorage` / IndexedDB) |
| Posts, votes, follows, transfers, blog settings, shop listings and memberships | The public Hive chain |
| Link previews, blog-host HTML/RSS/sitemap and custom-domain shells | Origin metadata cache, built from public chain data |
| Creator analytics | First-party, consent-gated events and anonymised aggregate counts; no cookies, account names or cross-site tracking |
| Hive private keys | Keychain, HiveAuth on your phone, or a SmartLock-encrypted local envelope; never a Banksia server |

## Signing and authority

| Method | Where the keys live | Best for |
| --- | --- | --- |
| **Hive Keychain** | Browser extension; approval per action | Desktop users who already use Keychain |
| **HiveAuth** | Mobile wallet (Keychain Mobile or HiveAuth Mobile); keys never enter this origin | Phone approval and QR/deep-link login |
| **SmartLock** | Encrypted in this browser with Web Crypto (PBKDF2-SHA256, 600,000 rounds, AES-256-GCM); older SJCL records upgrade after one legacy unlock | Users who want a built-in local signer |

- **Posting key**: votes, comments, follows, reblogs, notification markers, blog
  settings and profile-skin publishing. It cannot move funds.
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
| Interface language | A dependency-free 16-locale layer with `Intl` plural, number, date and relative-time formatting; see the [translation guide](docs/TRANSLATIONS.md) |
| Utilities | `dayjs`, `linkify-it`, `uqr`, `vue-json-pretty` and `fflate` for dates, links, QR codes, raw JSON and compressed metadata |
| Data | Hive JSON-RPC, Hive bridge/Hivemind, Hive-Engine RPC, Magi GraphQL/API, HiveSense, CoinGecko and v4v.app |
| Tests | Vitest for unit tests; Playwright + axe-core in Chromium for the fast functional loop and the full release gate; optional Obscura lane |

## Current limits

| Area | Limit |
| --- | --- |
| **Custody** | Banksia never holds funds, keys or escrow. Every transfer, order and subscription is a normal Hive operation you approve. |
| **Shop** | Hive Open Market has no escrow, shipping calculation or fiat checkout. Reviews are opt-in and purchase-bound; seller context is contextual, not buyer protection. |
| **Vault** | v1 is text-only; media URLs are not encrypted. Membership levels, tiered sections and per-tier relay bundles are deployed. |
| **Analytics** | `/analytics` is direct-address until the 1 HBD / 30-day product is published on chain. |
| **Moderation** | There is no global ban list. The default `@hiveio` list is a local, opt-out label. |
| **HiveAuth** | The client resume/queue flow is implemented and mocked; the repeatable physical-device matrix is still open. |
| **Deployment** | Some recent `master` work is implemented and locally verified before it is deployed. The [route atlas](docs/ROUTES.md) marks those surfaces. |

## Development

### Commands

Everyday development:

| Command | Description |
| --- | --- |
| `bun run dev` | Start the Quasar dev server on port 8080 |
| `bun run build` | Copy the TTS runtime, build the SPA into `dist/spa`, run the Cloudflare compatibility check, stamp the service worker, and write the changelog, feed, sitemaps, home snapshot and LCP shell |
| `bun run lint` | Run ESLint plus the theme-token, ARIA-label, security-sink and docs scanners |
| `bun run lint:security` | Run the security-sink scanner alone |
| `bun run docs:check` | Check doc links, commands and stale deployment markers |
| `bun run lint:fix` | Run ESLint with fixes |
| `bun run serve:dist` | Serve the built SPA with history fallback and compression |

Verification:

| Command | Description |
| --- | --- |
| `bun run test` | Full Vitest unit suite |
| `bun run test:fast` | Unit tests excluding `slow`-tagged coverage |
| `bun run test:affected` | Changed unit tests only, slow coverage excluded |
| `bun run test:watch` | Watch mode for unit tests |
| `bun run test:coverage` | Unit-test coverage report |
| `bun run test:e2e` | Fast functional Chromium E2E |
| `bun run test:e2e:full` | Full Chromium E2E: axe, PWA, performance, Vault and resilience |
| `bun run test:e2e:build` | Build, then run the full Chromium E2E suite |
| `bun run test:e2e:fast:build` | Build, then run the fast functional Chromium suite |
| `bun run test:e2e:obscura` | Optional Obscura lane for non-mocked browser checks |
| `bun run e2e:install` | Download the Obscura binary for the optional lane |
| `bun run test:all` | Pre-push: full unit + build + full Chromium E2E |
| `bun run perf` | Measure routes and refresh `docs/performance/` |
| `bun run perf:check` | Run the measured performance budgets |

Operations:

| Command | Description |
| --- | --- |
| `bun run prerender` | Write metadata-only crawler snapshots into `dist/spa` |
| `bun run sitemap`, `bun run sitemap:posts` | Regenerate the static and post sitemaps |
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

### Testing

Unit tests live in `tests/unit/`; the Playwright suite lives in `e2e/` and runs
against a built production bundle served by `scripts/serve-dist.mjs`. The fast
functional Chromium suite is a subset of the full release gate. Counts move with
each workstream; run the suites or check the latest verification snapshot in
[`docs/ROADMAP.md`](docs/ROADMAP.md) rather than trusting a hardcoded number.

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

Pull requests run the deterministic lint, unit and build job, followed by the
fast E2E suite, so rendered UI text, routes and queueing are asserted before
merge. After merges and nightly, CI adds the full `bun run test:e2e:full` gate
and `bun run perf:check`. Two separate daily workflows run the read-only v4v.app
and cross-chain swap partner contract checks outside the PR gate. See
[`docs/e2e.md`](docs/e2e.md) for the suite split and troubleshooting.

### Performance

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

Production runs nginx from `/var/www/banksia.io` on a single origin host, with
Cloudflare in front and loopback services for metadata/CSP, entitlements,
analytics, custom domains and the embeds sidecar on `127.0.0.1:8793`. Deploy the
SPA with:

```bash
./scripts/deploy.sh
```

Roll back to the printed backup with:

```bash
./scripts/rollback.sh ~/banksia-backups/banksia.io-<timestamp>.tar.gz
```

The full operator reference — vhost layout, `.env`, metadata service,
entitlements/analytics/custom domains, embeds, query gateway, certificates, host
provisioning, caching and real-IP logging — is in
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

| Service | Path |
| --- | --- |
| SPA + nginx vhost | [`deploy/nginx/banksia.io.conf`](deploy/nginx/banksia.io.conf) |
| Metadata + CSP | [`deploy/origin/README.md`](deploy/origin/README.md) |
| Entitlements | [`deploy/entitlements/README.md`](deploy/entitlements/README.md) |
| Analytics | [`deploy/analytics/README.md`](deploy/analytics/README.md) |
| Custom domains | [`deploy/custom-domains/README.md`](deploy/custom-domains/README.md) |
| Embeds sidecar | [`deploy/embeds/README.md`](deploy/embeds/README.md) |
| Optional Query Gateway | [`deploy/query-gateway/README.md`](deploy/query-gateway/README.md) |
| Optional Vault relay | [`deploy/relay-portal/README.md`](deploy/relay-portal/README.md) |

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
- [`docs/ROUTES.md`](docs/ROUTES.md) — complete route atlas, status markers and keyboard map
- [`docs/workstreams/README.md`](docs/workstreams/README.md) — how workstream records work and the index of every implementation
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — origin, services, certificates and host provisioning
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — setup, checks and review expectations
- [`docs/SECURITY.md`](docs/SECURITY.md) — response headers and the client-side key model
- [`docs/security-audit-2026-12-08.md`](docs/security-audit-2026-12-08.md) — full security audit record (December 2026)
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
to **Banksia** at `banksia.io` on 2026-11-26; the old subdomain permanently
redirects to `banksia.io`.

## Community

The official **Banksia Discord** is the place for questions, setup help, feature
ideas and day-to-day Hive chat: **<https://discord.gg/wBVFKaGEuk>**.

Use GitHub issues for reproducible bugs and scoped feature requests, and keep
security reports in the private process described in [`SECURITY.md`](SECURITY.md).
Everyone in the Discord is expected to follow the
[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).

## Contributing

Pull requests, feedback and issues are welcome. Run `bun run lint`,
`bun run test` and `bun run build` before opening a PR, and read
[`CONTRIBUTING.md`](CONTRIBUTING.md) for the full checklist, test rules and
commit style.

Security issues should go through the private process in [`SECURITY.md`](SECURITY.md),
not a public issue.

## Support

Banksia is funded by its users rather than by a token sale or a company.
Sponsorship pays for dependency and supply-chain review, test coverage,
accessibility, and the security review a wallet needs — see
[`SPONSORS.md`](SPONSORS.md) for the tiers and where the money goes, or sponsor
directly at <https://github.com/sponsors/ausbitbank>. There is no roadmap
control and no exclusive access: everything funded is released into the public
domain like the rest of the project.

## License

Released into the public domain under the Unlicense. See [`LICENSE`](LICENSE).
