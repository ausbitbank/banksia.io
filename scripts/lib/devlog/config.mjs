import { BRAND } from '../../../src/config/brand.js'

export const REPO = 'ausbitbank/banksia.io'
export const BRANCH = 'master'
export const OWNER = 'ausbitbank'
// Images are served from the asset host, whose docroot mirrors the repository,
// so a URL is the repository path with a different origin. The host is fed by
// `devlog sync`; it does not wait for a commit to be pushed.
export const IMAGE_BASE = 'https://files.banksia.io'
export const BLOB_BASE = `https://github.com/${REPO}/blob/${BRANCH}`
export const HIVE_MAX_BODY_BYTES = 65535
export const HIVE_WARN_BODY_BYTES = 58000
export const DESCRIPTION_MAX = 120
export const WORK_DIR = '.devlog'
export const SHOT_ROOT = 'docs/screenshots/devlog'
export const BLOG_DIR = 'docs/blog'
export const PUBLISHED_POSTS = 'docs/devlog-posts.json'

// Every post in the build series is drafted and edited with AI help. Declare
// that twice: `json_metadata.ai_tools` drives the in-app badge, and a visible
// line in the body reaches readers on other Hive front ends.
// Keys match src/services/drafts.js AI_TOOL_KEYS.
export const AI_TOOL_KEYS = ['media_generation', 'translation', 'post_draft', 'writing_edit', 'research', 'other']
export const AI_USAGE_TOOLS = ['post_draft', 'writing_edit', 'research']
export const AI_USAGE_LINE = '**AI usage:** This post was drafted and edited with AI assistance, including research across the changelog and workstream docs. Screenshots are captures of the running app, not generated images.'

// Every devlog finishes with an on-chain Hive Open Polls question. The draft
// carries the prompt in the body; `.devlog/<slug>/poll.json` carries the
// definition the publisher merges into `json_metadata`. Cadence is driven by
// shipped work, not a calendar, so the heading does not say "this week".
export const POLL_SECTION_TITLE = 'What should we build next?'
export const POLL_SECTION_LEGACY_TITLES = ["This week's poll"]
export const POLL_SECTION_HINT = 'Vote below — one account, one vote.'
export const POLL_QUESTION = 'Which of these changes will you use first?'
export const POLL_QUESTION_MAX = 280
export const POLL_CHOICE_MAX = 120
export const POLL_MIN_CHOICES = 2
export const POLL_MAX_CHOICES = 20
export const POLL_SUGGESTED_CHOICES = 6

// Every devlog closes by pointing readers at the community. The invite lives in
// the brand config so the app, docs and published posts cannot drift.
export const DISCORD_URL = BRAND.discordUrl
export const DISCORD_LINE = `Questions, bug reports and feature arguments happen in the [Banksia Discord](${DISCORD_URL}). Come say hi.`

// Thanks sections credit people, never automation. The collect step already
// filters these logins out of contributors; this catches a hand-written thanks.
export const BOT_PRAISE_RE = /github-advanced-security|dependabot|renovate|github-actions|codecov|sonarcloud|\[bot\]/i
export const POLL_PROTOCOL_DEFAULTS = {
  content_type: 'poll',
  version: 1.1,
  preferred_interpretation: 'number_of_votes',
  max_choices_voted: 1,
  allow_vote_changes: true,
  ui_hide_res_until_voted: false
}

// Short option labels. Section titles are headlines, not poll choices.
export const SECTION_POLL_LABELS = {
  wrapped: 'Hive Wrapped',
  theme: 'Themes and seasonal scenes',
  home: 'Home dashboard',
  front: 'Local feeds',
  writing: 'Writing and replies',
  blog: 'Blogs and domains',
  shop: 'The shop',
  vault: 'Banksia Vault',
  discovery: 'Search and communities',
  account: 'Wallet and account',
  join: 'Joining Hive',
  moderation: 'Moderation',
  governance: 'Governance',
  markets: 'Markets',
  lightning: 'Lightning',
  explorer: 'The explorer',
  platform: 'Speed and reliability'
}

export const DEFAULTS = {
  account: 'ausbitbank',
  post: '@worldmappin/travel-digest-3105',
  block: '111823900',
  search: 'Steem Hostile Takeover',
  baseUrl: 'http://127.0.0.1:4173'
}

// Editorial budgets. A post can be larger, but the draft is deliberately
// smaller than the chain limit: the limit is a safety rail, not a target.
export const EDITORIAL = {
  devlog: {
    minWords: 900,
    maxWords: 2600,
    targetWords: 1800,
    maxSections: 5,
    maxH2: 9,
    maxImages: 8,
    maxSectionImages: 2,
    maxUnderTheHoodLinks: 2
  },
  tour: {
    minWords: 650,
    maxWords: 1900,
    targetWords: 1300,
    maxSections: 9,
    maxH2: 10,
    maxImages: 10,
    maxSectionImages: 3,
    maxUnderTheHoodLinks: 3
  }
}

export const POST_TYPES = ['devlog', 'tour']

export const SURFACES = [
  {
    key: 'wrapped',
    label: 'Hive Wrapped',
    patterns: ['src/pages/wrapped.vue', 'src/pages/wrappedIndex.vue', 'src/components/wrapped/', 'src/components/share/', 'src/services/wrapped.js', 'src/services/wrappedCard.js'],
    routes: ['/wrapped', '/@{{account}}/wrapped/2026'],
    docs: [],
    shots: ['wrapped-cover', 'wrapped-share']
  },
  {
    key: 'theme',
    label: 'Themes and profile skins',
    patterns: ['src/pages/appearance.vue', 'src/pages/themeWall.vue', 'src/pages/skinStudio.vue', 'src/components/theme/', 'src/stores/appearance.js', 'src/services/badges.js', 'src/services/themePack.js', 'src/themes/registry.js', 'src/themes/backdrops.js', 'src/themes/schema.js'],
    routes: ['/customise/appearance', '/customise/library', '/customise/profile'],
    docs: ['W63', 'W66', 'W67', 'W67b', 'W214'],
    shots: ['appearance-seasonal', 'theme-wall', 'theme-wall-demos', 'skin-studio', 'skin-pack-import', 'skin-blog-site', 'skin-badges', 'profile-skin']
  },
  {
    key: 'home',
    label: 'Home dashboard',
    patterns: ['src/pages/index.vue', 'src/components/dashboard/', 'src/components/Home'],
    routes: ['/'],
    docs: ['W33', 'W37', 'W38', 'W39', 'W40', 'W65', 'W69'],
    shots: ['home', 'home-content-browser', 'widget-library']
  },
  {
    key: 'front',
    label: 'Front page and local follows',
    patterns: ['src/pages/front.vue', 'src/components/front/', 'src/components/feed/LocalFollowButton.vue', 'src/services/localSubscriptions.js', 'src/services/mergedFeed.js', 'src/services/opml.js', 'src/services/feed/feedUrls.js', 'src/services/feed/feedXml.js', 'deploy/origin/metadata-core.mjs'],
    routes: ['/front', '/front?tab=mine', '/trending/photography'],
    docs: ['W213', 'W215'],
    shots: ['front', 'front-empty', 'front-follow-manager', 'front-topics', 'front-tag-follow']
  },
  {
    key: 'post',
    label: 'Posts, comments and quick look',
    patterns: ['src/pages/post.vue', 'src/components/post', 'src/components/comment', 'src/components/Comment', 'src/components/render', 'src/components/PostPeek.vue', 'src/services/post/postPeek.js', 'src/services/feed/feedState.js'],
    routes: ['/{{post}}', '/created?peek=@worldmappin/travel-digest-3105'],
    docs: ['W80', 'W27', 'W30', 'W44', 'W45', 'W129', 'W130', 'W187', 'W188'],
    shots: ['post-reading', 'quick-look', 'reader-listen']
  },
  {
    key: 'compose',
    label: 'Composer and drafts',
    patterns: ['src/pages/compose.vue', 'src/components/Markdown', 'src/services/drafts.js', 'src/services/publish.js', 'src/services/productDraft.js'],
    routes: ['/compose'],
    docs: ['W46', 'W47', 'W48', 'W49', 'W50', 'W51', 'W59', 'W60', 'W61', 'W70', 'W113', 'W119', 'W26', 'W196'],
    shots: ['composer', 'composer-visual']
  },
  {
    key: 'search',
    label: 'Search and HiveSense',
    patterns: ['src/pages/search.vue', 'src/services/unifiedSearch.js', 'src/services/search/searchReads.js', 'src/services/hive/hiveSense.js'],
    routes: ['/search?q={{search}}'],
    docs: ['W28', 'W32', 'W41'],
    shots: ['search']
  },
  {
    key: 'communities',
    label: 'Communities',
    patterns: ['src/pages/communities.vue', 'src/pages/communityIndex.vue', 'src/components/community', 'src/services/community/community.js'],
    routes: ['/@{{account}}/communities', '/communities', '/c/hive-139531'],
    docs: ['W29', 'W34', 'W38', 'W62', 'W64'],
    shots: ['community-directory']
  },
  {
    key: 'account',
    label: 'Account overview and profile',
    patterns: ['src/pages/account.vue', 'src/components/account', 'src/components/PropsEditor.vue', 'src/services/account/accountMetadata.js', 'src/services/authority.js'],
    routes: ['/@{{account}}', '/@{{account}}/upvotes', '/@{{account}}/downvotes'],
    docs: ['W25', 'W34', 'W35', 'W83', 'W112', 'W116', 'W117', 'W122', 'W127'],
    shots: ['account']
  },
  {
    key: 'join',
    label: 'Joining Hive and account creation',
    patterns: ['src/pages/join.vue', 'src/pages/joinKeys.vue', 'src/pages/hivedexSignup.vue', 'src/pages/create.vue', 'src/pages/claimAccount.vue', 'src/pages/batchCreate.vue', 'src/services/account/accountClaim.js', 'src/services/hive/hivedex.js', 'src/services/keychainAccounts.js', 'src/services/account/accountOnboarding.js', 'src/services/account/accountDelegation.js'],
    routes: ['/join', '/join/keys', '/join/hivedex', '/create', '/create/claim', '/create/batch'],
    docs: ['W82', 'W83', 'W104', 'W107', 'W118', 'W124'],
    shots: ['join', 'join-keys', 'create-claim', 'create-batch']
  },
  {
    key: 'moderation',
    label: 'Moderation and downvote transparency',
    patterns: ['src/pages/moderation.vue', 'src/pages/votes.vue', 'src/components/moderation', 'src/services/moderation', 'src/services/safetyFloor.js', 'src/services/blockedLinks.js', 'src/services/account/accountDownvotes.js', 'src/services/downvote'],
    routes: ['/settings/moderation', '/@{{account}}/downvotes'],
    docs: ['W73', 'W77', 'W78', 'W76', 'W75', 'W71', 'W125', 'W127'],
    shots: ['moderation', 'downvotes', 'community-moderation']
  },
  {
    key: 'blog',
    label: 'Banksia blogs',
    patterns: ['src/pages/blog/', 'src/pages/blogSettings.vue', 'src/pages/blogs.vue', 'src/components/blog/', 'src/layouts/BlogLayout.vue', 'src/router/blogRoutes.js', 'src/services/blog'],
    routes: ['/customise/blog', '/blogs', '/domains'],
    docs: ['W84', 'W85', 'W86', 'W138', 'W135', 'W136', 'W134', 'W131', 'W114', 'W129', 'W128', 'W106', 'W99'],
    shots: ['blog-settings', 'blogs-directory', 'domains', 'domains-preview', 'blog-host-home', 'blog-host-post']
  },
  {
    key: 'shop',
    label: 'Blog shop and orders',
    patterns: ['src/pages/cart.vue', 'src/pages/checkout.vue', 'src/pages/orders.vue', 'src/pages/pay.vue', 'src/pages/blog/BlogShop.vue', 'src/pages/blog/BlogProduct.vue', 'src/pages/blog/BlogPortfolio.vue', 'src/components/ProductFields.vue', 'src/services/shop', 'src/services/hive/hiveMarket.js', 'src/services/productDraft.js'],
    routes: ['/cart', '/checkout', '/orders', '/pay'],
    docs: ['W88', 'W87', 'W91', 'W92', 'W114', 'W99'],
    shots: ['shop-product', 'cart', 'orders']
  },
  {
    key: 'vault',
    label: 'Banksia Vault',
    patterns: ['src/pages/subscribe.vue', 'src/pages/subscriptions.vue', 'src/pages/blogVault.vue', 'src/pages/relays.vue', 'src/pages/relayProvider.vue', 'src/pages/relayProviderSettings.vue', 'src/services/vault', 'src/services/relayCapacity.js'],
    routes: ['/subscribe', '/subscriptions', '/settings/blog/vault', '/relays'],
    docs: ['W89', 'W91', 'W93', 'W94', 'W126', 'W130', 'W132', 'W133', 'W197', 'W198', 'W200'],
    shots: ['vault-dashboard', 'vault-access', 'vault-paywall-card', 'vault-paywall-page', 'vault-subscriptions', 'relay-directory']
  },
  {
    key: 'relay-operator',
    label: 'Vault relay operator console',
    patterns: ['src/pages/relayOperator.vue', 'src/services/relayOperator.js'],
    routes: ['/relays/operator', '/relays/ausbitbank/relay-service'],
    docs: ['W199', 'W130', 'W157'],
    shots: ['relay-operator', 'relay-listing']
  },
  {
    key: 'domains',
    label: 'Custom domains',
    patterns: ['src/pages/domains.vue', 'src/services/customDomains.js', 'deploy/custom-domains/', 'deploy/nginx/custom-domains.conf', 'deploy/nginx/default-custom-domain-80.conf', 'deploy/nginx/snippets/banksia-custom-domain'],
    routes: ['/domains'],
    docs: ['W137'],
    shots: ['domains']
  },
  {
    key: 'wallet',
    label: 'Wallet',
    patterns: ['src/pages/wallet.vue', 'src/components/wallet', 'src/services/wallet/wallet.js'],
    routes: ['/@{{account}}/wallet'],
    docs: ['W16', 'W35', 'W37'],
    shots: ['wallet', 'wallet-lightning-magi']
  },
  {
    key: 'connections',
    label: 'Followers and following',
    patterns: ['src/pages/connections.vue', 'src/components/userCard', 'src/components/connections'],
    routes: ['/@{{account}}/followers'],
    docs: ['W34', 'W35'],
    shots: ['connections']
  },
  {
    key: 'delegations',
    label: 'Delegations',
    patterns: ['src/pages/delegations.vue', 'src/services/delegations.js'],
    routes: ['/@{{account}}/delegations'],
    docs: ['W25'],
    shots: []
  },
  {
    key: 'witnesses',
    label: 'Witnesses and governance',
    patterns: ['src/pages/witness', 'src/components/witness', 'src/services/witness', 'src/services/governance/governance.js'],
    routes: ['/witnesses', '/witness', '/witness/{{account}}'],
    docs: ['W17', 'W25', 'W34', 'W182'],
    shots: ['witnesses', 'witness-analytics', 'witness-public']
  },
  {
    key: 'proposals',
    label: 'Proposals and DHF',
    patterns: ['src/pages/proposal', 'src/components/proposal'],
    routes: ['/proposals'],
    docs: ['W25'],
    shots: ['proposals', 'proposal-analytics']
  },
  {
    key: 'nodes',
    label: 'Nodes and network health',
    patterns: ['src/pages/nodes.vue', 'src/pages/health.vue', 'src/components/nodes', 'src/services/hive/hiveNodes.js', 'src/services/beacon.js'],
    routes: ['/nodes', '/health'],
    docs: ['W17', 'W23', 'W31', 'W36'],
    shots: ['nodes-magi']
  },
  {
    key: 'magi',
    label: 'Magi',
    patterns: ['src/pages/magi.vue', 'src/services/magi.js'],
    routes: ['/magi'],
    docs: ['W36', 'W37'],
    shots: ['magi-contract']
  },
  {
    key: 'markets',
    label: 'Markets and HBD',
    patterns: ['src/pages/market', 'src/pages/markets.vue', 'src/components/internalMarket', 'src/components/TradingView', 'src/services/market/market'],
    routes: ['/markets', '/market', '/hbd', '/hbdstabilizer'],
    docs: ['W18', 'W20'],
    shots: ['markets', 'internal-market', 'hbd']
  },
  {
    key: 'lightning',
    label: 'Lightning',
    patterns: ['src/pages/lightning.vue', 'src/pages/pos.vue', 'src/components/lightning', 'src/services/lightning.js', 'src/services/v4vapp.js', 'src/services/bolt11.js'],
    routes: ['/lightning', '/@{{account}}/lightning', '/@{{account}}/pos'],
    docs: ['W36', 'W52', 'W53', 'W54', 'W55', 'W57', 'W58'],
    shots: ['lightning', 'pos']
  },
  {
    key: 'blocks',
    label: 'Blocks and transactions',
    patterns: ['src/pages/block', 'src/pages/blocks.vue', 'src/pages/tx.vue', 'src/components/tx'],
    routes: ['/blocks', '/b/{{block}}'],
    docs: ['W21', 'W22', 'W34'],
    shots: ['block']
  },
  {
    key: 'platform',
    label: 'Performance, SEO and reliability',
    patterns: ['src/services/api.js', 'src/services/cache.js', 'src/services/telemetry.js', 'src/services/chain/chainData.js', 'src/boot/', 'src/components/ui/', 'scripts/', 'public/'],
    routes: [],
    docs: ['W95', 'W96', 'W97', 'W98', 'W129', 'W123', 'W121', 'W120', 'W116', 'W113', 'W110', 'W108', 'W105', 'W103', 'W102', 'W101', 'W34', 'W27b', 'W24', 'W23', 'W22', 'W21', 'W20'],
    shots: ['mobile-home']
  }
]

export const SECTIONS = [
  {
    key: 'wrapped',
    title: 'Your year on Hive, in six chapters',
    surfaces: ['wrapped'],
    promise: 'Lead with Hive Wrapped: the six-chapter recap, archetype, writing rhythm, community, rewards, moments, share cards, keyboard/swipe presentation and the public-read privacy model. Explain what is computed in the browser and what is not uploaded.'
  },
  {
    key: 'theme',
    title: 'A Hive that looks like you',
    surfaces: ['theme'],
    promise: 'Lead with the new theme system and profile skins: built-in palettes, a skin studio, badge shelf, atmosphere and viewer controls. Explain what is safe to share and what stays local.'
  },
  {
    key: 'home',
    title: 'The home page is now your home page',
    surfaces: ['home'],
    promise: 'Lead with the feeling: the front page now shows what this reader cares about. Explain the widget catalogue, saved layouts and the default HiveDevs feed.'
  },
  {
    key: 'front',
    title: 'A front page you control',
    surfaces: ['front'],
    promise: 'Lead with the reader outcome: one content-first front page, local tag and community follows without an account, and public RSS/JSON feeds that survive the platform. Explain what stays in the browser and what is read from Hive.'
  },
  {
    key: 'writing',
    title: 'Reading, writing and owning your words',
    surfaces: ['post', 'compose'],
    promise: 'Cover the reading view, editing and deleting, cross-post attribution, embedded media and the local-first composer.'
  },
  {
    key: 'blog',
    title: 'A blog that is yours, on your domain',
    surfaces: ['blog', 'domains'],
    promise: 'Lead with the creator outcome: a real blog on a Banksia subdomain or a domain you own. Explain themes, layouts, sections, custom CSS, the owner controls and what stays read-only on the apex.'
  },
  {
    key: 'shop',
    title: 'A shop that settles on Hive',
    surfaces: ['shop'],
    promise: 'Explain the buyer and seller journeys in plain English: product posts, the storefront, cart and checkout, orders, and why every payment is reviewed in the wallet rather than signed by the blog.'
  },
  {
    key: 'vault',
    title: 'Members-only writing with Banksia Vault',
    surfaces: ['vault'],
    promise: 'Explain the creator and reader journey, the self-sovereign key model and the limits. Be precise about what is public, what is encrypted and what the relay can and cannot see.'
  },
  {
    key: 'discovery',
    title: 'Search that understands the question, not just the words',
    surfaces: ['search', 'communities'],
    promise: 'Explain semantic search in plain English, then the communities directory, feed sources and the canonical browse changes.'
  },
  {
    key: 'account',
    title: 'Your account, your wallet, your people',
    surfaces: ['account', 'wallet', 'connections', 'delegations'],
    promise: 'This is the money section. Explain the portfolio, pending actions, Hive-Engine, Magi, connections, profile metadata and authority risk without drowning the reader in protocol detail.'
  },
  {
    key: 'join',
    title: 'A way in that does not ask for your keys',
    surfaces: ['join'],
    promise: 'Explain the three honest ways to join, what a claim link contains, who becomes the recovery account and how the browser key generation protects the private keys.'
  },
  {
    key: 'moderation',
    title: 'A feed you can explain',
    surfaces: ['moderation'],
    promise: 'Explain local policy, the safety floor, labels versus hiding, downvote evidence and the deliberate limits. Never imply a site-wide ban list or a global downvoter leaderboard.'
  },
  {
    key: 'governance',
    title: 'Witnesses, proposals and the network behind them',
    surfaces: ['witnesses', 'proposals', 'nodes', 'magi'],
    promise: 'Explain what the new analytics actually answer: who controls the chain, where the DHF goes, which nodes are healthy and what Magi is.'
  },
  {
    key: 'markets',
    title: 'Markets, HBD and the internal exchange',
    surfaces: ['markets'],
    promise: 'Cover the chart, peg, savings APR and conversion tools, plus the order book and trading panel.'
  },
  {
    key: 'lightning',
    title: 'Lightning, without the scary parts',
    surfaces: ['lightning'],
    promise: 'Explain the user journey and the safety model: address, receive, pay, fees, no custody, queued active-key review.'
  },
  {
    key: 'explorer',
    title: 'The explorer itself',
    surfaces: ['blocks'],
    promise: 'A short section on block and transaction pages, grouped operations, raw JSON and noindex for missing records.'
  },
  {
    key: 'platform',
    title: 'Faster, sturdier, more shareable',
    surfaces: ['platform'],
    promise: 'Use the performance numbers, then explain reliability, SEO, accessibility, signing safety and testing in plain language.'
  }
]

export const TAG_DEFAULTS = ['banksia', 'hive', 'dev']

const HOME_BODY = `## What changed

This update covers the last few days of dashboard, wallet, search and network work.

- A dashboard you can arrange
- Semantic search with HiveSense
- Lightning receive and pay

| Area | Change |
| --- | --- |
| Home | Widgets and named layouts |
| Wallet | Magi balances |
| Nodes | Hive, Hive-Engine, Magi |`

const GALLERY_BODY = `## A day at the market

![The early stalls](https://files.banksia.io/docs/screenshots/devlog/2026-12-05/01-home.png)

![The flower stall](https://files.banksia.io/docs/screenshots/devlog/2026-12-05/02-composer-visual.png)

![The long way home](https://files.banksia.io/docs/screenshots/devlog/2026-12-05-part-two/01-reader-listen.png)`

export const SHOT_RECIPES = {
  'wrapped-cover': {
    route: '/@{{account}}/wrapped/2026',
    waitForText: 'Your 2026 archetype',
    timeout: 45000,
    waitMs: 1500,
    viewport: { width: 1440, height: 1200 },
    crop: '1280x1040+80+50',
    alt: 'The Hive Wrapped 2026 cover for @ausbitbank with its archetype, trait bars and year-at-a-glance stats',
    caption: 'Hive Wrapped opens on your archetype, the traits that shaped it and a year at a glance; the recap is computed in your browser from public chain history.'
  },
  'wrapped-share': {
    route: '/@{{account}}/wrapped/2026?chapter=share',
    waitForText: 'Share your year',
    timeout: 45000,
    waitMs: 1500,
    viewport: { width: 1440, height: 1250 },
    crop: '1280x1080+80+50',
    alt: 'The Hive Wrapped share chapter with a 1200×630 recap card, share text and download actions',
    caption: 'The share chapter renders a 1200×630 card and a 9:16 story PNG from the same recap, with copy and download actions.'
  },
  'appearance-seasonal': {
    route: '/customise/appearance',
    waitMs: 7000,
    actions: [
      { scrollToText: 'Evergreen Noel', offset: 180 },
      { waitMs: 800 }
    ],
    viewport: { width: 1440, height: 1250 },
    crop: '1280x1080+80+80',
    alt: 'The Appearance page showing the seasonal year-end themes with Seasonal and Scene badges and preview swatches',
    caption: 'Five seasonal themes ship with app-owned backdrop scenes; appearance previews the scene and marks it Seasonal and Scene.'
  },
  appearance: {
    route: '/customise/appearance',
    waitMs: 6000,
    viewport: { width: 1440, height: 1300 },
    crop: '1280x1200+80+50',
    alt: 'The appearance page with site theme cards, mode controls and a profile skin panel',
    caption: 'Site theme, mode and profile skin are separate: change how the site looks without changing your profile.'
  },
  'theme-wall': {
    route: '/customise/library',
    waitMs: 7000,
    viewport: { width: 1440, height: 1200 },
    crop: '1280x1050+80+50',
    alt: 'The theme wall showing built-in palettes with swatches, modes and moods',
    caption: 'The theme wall browses built-in palettes and, when signed in, skins from people you follow.'
  },
  'theme-wall-demos': {
    route: '/customise/library',
    waitMs: 7000,
    actions: [
      { clickText: 'Demo skins', exact: true },
      { waitMs: 1400 }
    ],
    viewport: { width: 1440, height: 1350 },
    crop: '1280x1200+80+90',
    alt: 'The Demo skins tab with complete profile and blog design studies hosted on files.banksia.io',
    caption: 'Each demo is a complete design study: a profile manifest, a generated blog stylesheet, settings and a preview gallery.'
  },
  'skin-studio': {
    route: '/customise/profile',
    sessionStorage: { loggedInUser: 'ausbitbank' },
    waitMs: 12000,
    viewport: { width: 1440, height: 1450 },
    crop: '1360x1250+40+80',
    alt: 'The Skin Studio with identity, palette, effects controls and a live profile preview',
    caption: 'Every control updates the live preview; nothing is published until the posting-key operation is approved.'
  },
  'skin-pack-import': {
    route: '/customise/profile',
    sessionStorage: { loggedInUser: 'ausbitbank' },
    waitMs: 12000,
    actions: [
      { clickRole: 'button', name: 'Import code', index: 0 },
      { waitMs: 1000 },
      { fill: '.studio-import input', value: 'https://files.banksia.io/demos/ausbitbank/ausbitbank.pack.json' },
      { clickRole: 'button', name: 'Check code', index: 0 },
      { waitMs: 3500 }
    ],
    element: '.studio-import',
    alt: 'The import dialog previewing a theme pack with palette swatches, mode and pack size',
    caption: 'A pack can carry a profile theme, blog settings and CSS; the preview runs before anything is applied.'
  },
  'skin-blog-site': {
    route: '/customise/profile',
    sessionStorage: { loggedInUser: 'ausbitbank' },
    waitMs: 12000,
    actions: [{ scrollToText: 'Blog site', offset: 100 }],
    viewport: { width: 1440, height: 1200 },
    crop: '1360x900+40+80',
    alt: 'The Blog site section of Skin Studio with width, hero and generated CSS controls',
    caption: 'The same skin generates a matching blog stylesheet, so the profile header and the blog do not drift apart.'
  },
  'skin-badges': {
    route: '/customise/profile',
    sessionStorage: { loggedInUser: 'ausbitbank' },
    waitMs: 14000,
    actions: [{ scrollToText: 'Badges', offset: 100 }],
    viewport: { width: 1440, height: 1200 },
    crop: '1360x900+40+80',
    alt: 'The unified badge picker with PeakD and HiveBuzz sections, counts, search and refresh',
    caption: 'One picker covers both issuers; selected badges sort first, and a count or level comes from the issuer.'
  },
  'profile-skin': {
    route: '/@ausbitbank',
    waitMs: 24000,
    actions: [{ scrollToText: 'Remix this skin', offset: 220 }],
    viewport: { width: 1440, height: 1100 },
    crop: '1280x900+80+90',
    alt: 'A published profile skin with the Skin by badge, designer credit and Remix this skin action',
    caption: 'A published skin is public metadata; the badge names the author, designer and version, and remixing seeds a new draft.'
  },
  home: {
    route: '/',
    waitMs: 26000,
    waitForText: 'Produced by',
    viewport: { width: 1440, height: 1100 },
    crop: '1280x820+80+50',
    alt: 'The banksia.io dashboard, with live block, coin prices, top witnesses and community feeds',
    caption: 'The new home dashboard: live chain data and community feeds in one arranged view.'
  },
  'home-content-browser': {
    route: '/',
    waitMs: 26000,
    viewport: { width: 1440, height: 1500 },
    scrollY: 860,
    crop: '1280x1350+80+50',
    alt: 'The content browser showing trending, account and community post cards',
    caption: 'The content browser is one widget with feed references and card, compact and list views.'
  },
  front: {
    route: '/front',
    waitForText: "What's moving on Hive",
    waitMs: 20000,
    viewport: { width: 1440, height: 1350 },
    crop: '1280x1160+80+90',
    alt: 'The Banksia front page with the Front, My topics, New and Top tabs and a ranked post feed',
    caption: 'The front page reads every public Hive post; the tabs change the ranking, not the data source.'
  },
  'front-empty': {
    route: '/front?tab=mine',
    waitForText: 'Build your front page',
    waitMs: 18000,
    viewport: { width: 1440, height: 1200 },
    crop: '1280x980+80+90',
    alt: 'The empty My topics view with suggested tags and the follow manager action',
    caption: 'A guest can start a reading list without an account, a key or a chain write.'
  },
  'front-follow-manager': {
    route: '/front',
    waitForText: "What's moving on Hive",
    waitMs: 18000,
    localStorage: {
      localSubscriptions: JSON.stringify({
        version: 1,
        tags: ['photography', 'writing', 'hive'],
        communities: ['hive-167922'],
        updatedAt: 1765100000000
      })
    },
    actions: [
      { clickRole: 'button', name: 'Manage follows', index: 0 },
      { waitMs: 1200 }
    ],
    element: '.follow-manager',
    alt: 'The local follow manager with tag and community chips, JSON import/export and OPML import/export',
    caption: 'The follow manager exports JSON and OPML and imports an OPML reading list from another feed reader.'
  },
  'front-topics': {
    route: '/front?tab=mine',
    waitForText: 'Following',
    waitMs: 22000,
    localStorage: {
      localSubscriptions: JSON.stringify({
        version: 1,
        tags: ['photography', 'writing', 'hive', 'art'],
        communities: ['hive-167922'],
        updatedAt: 1765100000000
      })
    },
    viewport: { width: 1440, height: 1350 },
    crop: '1280x1180+80+90',
    alt: 'The My topics view merging followed tags and a community into one feed with a follow count',
    caption: 'My topics merges the tags and communities followed in this browser, plus the communities the account follows on Hive.'
  },
  'front-tag-follow': {
    route: '/trending/photography',
    waitForText: '#photography',
    waitMs: 22000,
    viewport: { width: 1440, height: 1100 },
    crop: '1280x820+80+90',
    alt: 'A tag feed with the local follow control, the RSS action and the first tagged posts',
    caption: 'Tag and community headers carry the local follow control and a link to the public feed.'
  },
  'dashboard-editor': {
    route: '/',
    waitMs: 24000,
    viewport: { width: 1440, height: 1100 },
    actions: [
      { clickRole: 'button', name: 'Customise', index: 0 },
      { waitMs: 1000 },
      { clickRole: 'button', name: 'Add widget', index: 0 }
    ],
    crop: '1360x1050+80+50',
    alt: 'Dashboard edit mode with the widget catalogue open',
    caption: 'Edit mode works on a draft: add, move, resize and configure widgets before saving.'
  },
  'widget-library': {
    route: '/',
    waitMs: 24000,
    viewport: { width: 1440, height: 1100 },
    actions: [
      { clickRole: 'button', name: 'Customise', index: 0 },
      { waitMs: 1000 },
      { clickRole: 'button', name: 'Add widget', index: 0 },
      { waitMs: 1000 },
      { wheelSelector: '.dw-drawer__body', deltaY: 1200 }
    ],
    crop: '880x1050+560+50',
    alt: 'The widget library showing wallet, notifications and live operations widgets',
    caption: 'The widget library includes the wallet, notifications, live operations and content browser.'
  },
  'post-reading': {
    route: '/{{post}}',
    waitMs: 22000,
    crop: '1280x1040+80+55',
    alt: 'A post page with the article, author card, post details and tip panel',
    caption: 'The post page keeps the article first and the author, tip and activity details in the sidebar.'
  },
  'reader-listen': {
    route: '/{{post}}',
    waitMs: 22000,
    viewport: { width: 1440, height: 1300 },
    actions: [
      { clickRole: 'button', name: 'Reading settings and listen', index: 0 },
      { waitMs: 1500 }
    ],
    element: '.reader-menu',
    alt: 'The reader menu with Listen, Follow along, text size and local voice choices',
    caption: 'Listen uses the system voice or a downloaded local voice; Follow along highlights the spoken word.'
  },
  composer: {
    route: '/compose',
    waitMs: 5000,
    actions: [
      { fill: 'input[placeholder="A clear, specific title"]', value: 'Three days of building on Hive' },
      { fill: 'textarea.compose-textarea', value: HOME_BODY },
      { waitMs: 1800 }
    ],
    crop: '1280x1040+80+55',
    alt: 'The composer with live draft state, markdown tools and a publish checklist',
    caption: 'The composer autosaves locally, previews the rendered post and queues a normal posting-key comment.'
  },
  'composer-visual': {
    route: '/compose',
    waitMs: 5000,
    viewport: { width: 1440, height: 1300 },
    actions: [
      { fill: 'input[placeholder="A clear, specific title"]', value: 'What changed on Banksia this week' },
      { fill: 'textarea.compose-textarea', value: HOME_BODY },
      { waitMs: 800 },
      { clickRole: 'button', name: 'Visual', index: 0 },
      { waitMs: 3500 }
    ],
    crop: '1280x1100+80+55',
    alt: 'The composer in Visual mode with a rich text toolbar, a heading, a bullet list and a Markdown table shown as a table',
    caption: 'Visual mode edits the same Markdown body through a rich text surface; Markdown stays canonical for publishing.'
  },
  'composer-gallery': {
    route: '/compose',
    waitMs: 5000,
    actions: [
      { fill: 'input[placeholder="A clear, specific title"]', value: 'A day at the market' },
      { fill: 'textarea.compose-textarea', value: GALLERY_BODY },
      { waitMs: 1200 },
      { clickRole: 'button', name: 'Insert gallery', index: 0 },
      { waitMs: 900 },
      { clickSelector: '.gallery-dialog__tile', index: 0 },
      { clickSelector: '.gallery-dialog__tile', index: 1 },
      { waitMs: 600 }
    ],
    element: '.gallery-dialog',
    alt: 'The Insert gallery dialog with body images, selection order and the insert action',
    caption: 'The gallery dialog orders body images and inserts ordinary Markdown; other Hive front ends still render the images.'
  },
  search: {
    route: '/search?q={{search}}',
    waitMs: 16000,
    actions: [{ scrollToText: 'Posts', offset: 90 }],
    crop: '1280x1040+80+55',
    alt: 'Search results showing semantic matches, facets and the Smart search panel',
    caption: 'HiveSense puts posts that are about the query first; keyword-only results are labelled separately.'
  },
  communities: {
    route: '/@{{account}}/communities',
    waitMs: 50000,
    actions: [{ scrollToText: 'Communities @{{account}} belongs to', offset: 60 }],
    crop: '1280x1000+80+50',
    alt: 'The communities directory with roles, subscriber counts and per-community links',
    caption: 'The communities directory shows role, size, activity, rewards and quick feed links.'
  },
  'community-directory': {
    route: '/communities',
    waitMs: 16000,
    viewport: { width: 1440, height: 1250 },
    crop: '1280x1100+80+50',
    alt: 'The public community directory with category filters, stats and community cards',
    caption: 'The public community directory works before you sign in: categories, size, activity and a feed link.'
  },
  account: {
    route: '/@{{account}}',
    waitMs: 22000,
    actions: [{ scrollToText: 'ACCOUNT OVERVIEW', offset: 60 }],
    crop: '1280x1000+80+50',
    alt: 'The account overview with voting power, resource credits, rewards and authority information',
    caption: 'The account overview pulls the numbers that usually need a calculator into one view.'
  },
  wallet: {
    route: '/@{{account}}/wallet',
    waitMs: 24000,
    actions: [{ scrollToText: 'WALLET PORTFOLIO', offset: 60 }],
    crop: '1280x1000+80+50',
    alt: 'The wallet portfolio with five asset cards and recent activity',
    caption: 'One portfolio total, five asset cards and a paginated activity history.'
  },
  'wallet-lightning-magi': {
    route: '/@{{account}}/wallet',
    waitMs: 24000,
    actions: [{ scrollToText: 'Lightning', last: true, offset: 120 }],
    crop: '1280x960+80+50',
    alt: 'The wallet Lightning and Magi sections',
    caption: 'The wallet also carries the Lightning address and the Magi balances and ledger activity.'
  },
  connections: {
    route: '/@{{account}}/followers',
    waitMs: 24000,
    actions: [{ scrollToSelector: 'h1.page-title', offset: 110 }],
    crop: '1280x1000+80+50',
    alt: 'The followers page with search, sorting, profile filters and compact cards',
    caption: 'Followers and following got a searchable, sortable and progressively loaded connection surface.'
  },
  witnesses: {
    route: '/witnesses',
    waitMs: 24000,
    crop: '1280x900+80+50',
    alt: 'The witness directory with health warnings, vote controls and a vote-weight calculator',
    caption: 'The witness directory shows health warnings, vote slots, proxy controls and a projection calculator.'
  },
  'witness-analytics': {
    route: '/witnesses',
    waitMs: 24000,
    element: 'section.gov-analytics',
    alt: 'Witness concentration, feed freshness, version drift and missed-block analytics',
    caption: 'The analytics answer who controls the chain, which feeds are stale and where missed blocks cluster.'
  },
  'witness-public': {
    route: '/witness/{{account}}',
    waitMs: 16000,
    viewport: { width: 1440, height: 1400 },
    crop: '1280x1200+80+50',
    alt: 'The public witness page with rank, approval, feed, missed blocks and signing key',
    caption: 'The public witness page is read-only; the owner console at /witness controls alerts and signing.'
  },
  proposals: {
    route: '/proposals',
    waitMs: 26000,
    crop: '1280x800+80+50',
    alt: 'The DHF proposals page with funding status and daily pay',
    caption: 'The DHF page shows what is funded today, what is committed and what the fund can afford next.'
  },
  'proposal-analytics': {
    route: '/proposals',
    waitMs: 26000,
    element: 'section.prop-analytics',
    alt: 'Proposal funding outlook, monthly commitment and creator, receiver and topic mix',
    caption: 'Funding outlook, monthly commitments and where the money goes by creator, receiver and topic.'
  },
  'proposal-insights': {
    route: '/proposals?view=insights',
    waitMs: 26000,
    viewport: { width: 1440, height: 1450 },
    element: 'section.dhf-insights',
    alt: 'DHF Insights with actual payouts, funded proposals, top recipients and annual spend',
    caption: 'Insights reads the committed payout ledger, so a proposal shows what it was actually paid, not a projection.'
  },
  swap: {
    route: '/swap',
    waitMs: 18000,
    viewport: { width: 1440, height: 1350 },
    crop: '1280x1150+80+50',
    alt: 'The cross-chain swap page with a HIVE to BTC quote, partner cards and the custody note',
    caption: 'Banksia quotes the swap and links out; the partner holds the funds and completes the exchange.'
  },
  markets: {
    route: '/markets',
    waitMs: 18000,
    actions: [
      { clickRole: 'button', name: 'Load chart', index: 0 },
      { waitMs: 7000 }
    ],
    crop: '1280x1040+80+50',
    alt: 'The markets page with a responsive TradingView chart and HBD peg tools',
    caption: 'The chart, HBD peg and conversion tools are one page, with pair and interval state in the URL.'
  },
  'internal-market': {
    route: '/market',
    waitMs: 18000,
    crop: '1280x830+80+50',
    alt: 'The internal market with cumulative order-book depth, recent trades and a limit-order panel',
    caption: 'The internal market shows real depth, recent trades and a balance-aware limit-order panel.'
  },
  hbd: {
    route: '/hbd',
    waitMs: 18000,
    crop: '1280x720+80+50',
    alt: 'The HBD monitor with debt ratio, haircut conditions and savings APR',
    caption: 'The HBD monitor explains the peg, the debt ratio and the conditions that would trigger a haircut.'
  },
  'nodes-magi': {
    route: '/nodes',
    waitMs: 26000,
    actions: [
      { clickRole: 'button', name: 'Magi', index: 0 },
      { waitMs: 16000 }
    ],
    crop: '1280x1040+80+50',
    alt: 'The Magi node tab with processed head, consensus version and registered witnesses',
    caption: 'The node tool now covers Hive L1, Hive-Engine and Magi, with independent selection and failover.'
  },
  'magi-contract': {
    route: '/magi',
    waitMs: 18000,
    actions: [
      { clickSelector: 'a[href*="vsc1"]', index: 0 },
      { waitMs: 10000 }
    ],
    crop: '1280x900+80+50',
    alt: 'The Magi contract viewer with contract metadata, a state reader and call simulation',
    caption: 'The Magi contract viewer reads metadata, recent outputs, state keys and read-only simulations.'
  },
  lightning: {
    route: '/@{{account}}/lightning',
    waitMs: 18000,
    crop: '1280x1040+80+50',
    alt: 'A Hive account Lightning page with address, QR code, receive card and fee explanation',
    caption: 'The Lightning page gives every account an address, QR code, receive flow and clear fee disclosure.'
  },
  pos: {
    route: '/@{{account}}/pos',
    waitMs: 7000,
    viewport: { width: 1440, height: 1150 },
    crop: '1280x1020+80+50',
    alt: 'The Lightning point of sale with an amount keypad, memo field and invoice panel',
    caption: 'The point of sale turns an account page into a till: amount, memo, a fresh invoice and a paid state.'
  },
  block: {
    route: '/b/{{block}}',
    waitMs: 18000,
    crop: '1280x930+80+50',
    alt: 'A block page with grouped transactions, friendly operation labels and raw JSON tabs',
    caption: 'Blocks group transactions and virtual operations and keep the raw JSON one click away.'
  },
  about: {
    route: '/about',
    waitMs: 5000,
    viewport: { width: 1440, height: 1500 },
    crop: '1280x1300+80+50',
    alt: 'The Banksia About page with the brand story, the flower-spike mark and the principles behind the app',
    caption: 'The About page explains the name, the mark and what Banksia is for.'
  },
  'about-mark': {
    route: '/about',
    waitMs: 5000,
    viewport: { width: 1440, height: 1500 },
    actions: [{ scrollToText: 'The name and the mark', offset: 90 }],
    crop: '1280x1050+80+50',
    alt: 'The Banksia name and mark cards, including the flower-spike illustration and the app icon',
    caption: 'A banksia flower spike built from honeycomb cells: the plant, the hive and the chain in one mark.'
  },
  join: {
    route: '/join',
    waitMs: 12000,
    viewport: { width: 1440, height: 1600 },
    crop: '1280x1400+80+50',
    alt: 'The Join Hive page with key generation, sponsor and verified provider paths',
    caption: 'There are now three honest ways in: make keys and a claim link, ask a sponsor, or buy from a verified provider.'
  },
  'join-keys': {
    route: '/join/keys',
    waitMs: 5000,
    viewport: { width: 1440, height: 1500 },
    crop: '1280x1300+80+50',
    alt: 'The create-your-keys page with the username field, local key generation and claim-link explanation',
    caption: 'Keys are generated in the browser; the claim link carries only the username and public keys.'
  },
  moderation: {
    route: '/settings/moderation',
    waitMs: 14000,
    viewport: { width: 1440, height: 1500 },
    crop: '1280x1300+80+50',
    alt: 'The moderation settings page with presets, the phishing safety floor and per-surface rules',
    caption: 'Moderation is local, visible and reversible: presets, a per-surface matrix, list subscriptions and a named safety floor.'
  },
  downvotes: {
    route: '/@{{account}}/downvotes',
    waitMs: 20000,
    viewport: { width: 1440, height: 1400 },
    crop: '1280x1200+80+50',
    alt: 'The downvotes page with summary cards, relationship filters and an explicit no-pattern verdict',
    caption: 'Downvote transparency shows the public votes, the relationships and the evidence behind a pattern hint; a missing pattern is stated plainly.'
  },
  'community-moderation': {
    route: '/c/hive-167922',
    waitMs: 22000,
    viewport: { width: 1440, height: 1500 },
    actions: [{ scrollToText: 'Community moderation context', offset: 90 }],
    crop: '1280x1200+80+50',
    alt: 'The community moderation context card with muted-reason counts, recent muted posts and team roles',
    caption: 'A community page now explains what the community muted, which bridge reason applied, and what it does not know.'
  },
  'create-claim': {
    route: '/create/claim',
    waitMs: 5000,
    viewport: { width: 1440, height: 1300 },
    crop: '1280x1120+80+50',
    alt: 'The claim-account page with a decoded public-key claim link, fingerprint and sponsor checks',
    caption: 'A sponsor sees the username, public keys and fingerprint before choosing to create the account.'
  },
  'create-batch': {
    route: '/create/batch',
    waitMs: 5000,
    viewport: { width: 1440, height: 1300 },
    crop: '1280x1120+80+50',
    alt: 'The batch account creation page with a pasted claim-link list and one review step',
    caption: 'Batch creation accepts up to ten claim links and signs them in one approval.'
  },
  'blog-settings': {
    route: '/customise/blog',
    sessionStorage: { loggedInUser: 'ausbitbank' },
    waitMs: 9000,
    viewport: { width: 1440, height: 1500 },
    crop: '1280x1300+80+50',
    alt: 'The blog settings page with hostname, theme, layout, navigation and owner controls',
    caption: 'Blog settings keep the subdomain, theme, layout and sections in one owner-facing page.'
  },
  'blog-settings-preview': {
    route: '/customise/blog?account={{account}}',
    sessionStorage: { loggedInUser: 'ausbitbank' },
    waitMs: 9000,
    viewport: { width: 1440, height: 1500 },
    crop: '1280x1300+80+50',
    alt: 'The blog settings preview with theme cards, layout, sections, visibility and custom CSS controls',
    caption: 'The same page is the editor once the blog is claimed; the save bar keeps the state visible.'
  },
  'blogs-directory': {
    route: '/blogs',
    waitMs: 14000,
    viewport: { width: 1440, height: 1300 },
    crop: '1280x1120+80+50',
    alt: 'The Banksia blog landing page with the claim steps and the theme cards',
    caption: 'The landing page explains the claim flow and shows the available themes.'
  },
  domains: {
    route: '/domains',
    waitMs: 12000,
    viewport: { width: 1440, height: 1500 },
    crop: '1280x1300+80+50',
    alt: 'The custom domains page with a domain search, annual plan and DNS instructions',
    caption: 'A custom domain keeps the blog content on Hive while serving it from an address you own.'
  },
  'domains-preview': {
    route: '/domains?account={{account}}',
    sessionStorage: { loggedInUser: 'ausbitbank' },
    waitMs: 12000,
    viewport: { width: 1440, height: 1500 },
    crop: '1280x1300+80+50',
    alt: 'The custom domains page with the hosting terms and a sign-in prompt',
    caption: 'A custom domain is declared with the blog owner\'s posting key, then verified with DNS plus a TXT proof before it is billed.'
  },
  'blog-host-home': {
    baseUrl: 'https://ausbitbank.banksia.io',
    route: '/',
    waitMs: 12000,
    viewport: { width: 1440, height: 1300 },
    crop: '1280x1200+80+50',
    alt: 'A claimed Banksia blog home with a hero, navigation and the latest post cards',
    caption: 'A claimed blog is a reading surface, not the explorer: no wallet, dashboard or governance chrome.'
  },
  'blog-host-post': {
    baseUrl: 'https://ausbitbank.banksia.io',
    route: '/looks-words-and-sats-20261123t114607z',
    waitMs: 12000,
    viewport: { width: 1440, height: 1400 },
    crop: '1280x1250+80+50',
    alt: 'A post on a claimed Banksia blog with the article, author context and share action',
    caption: 'Posts, comments, tips and votes deep-link to the apex, where signing stays on the origin the reader trusts.'
  },
  'shop-product': {
    baseUrl: 'https://ausbitbank.banksia.io',
    route: '/shop/relay-service',
    waitMs: 12000,
    viewport: { width: 1440, height: 1400 },
    crop: '860x620+0+50',
    alt: 'A live blog shop product page with the price, seller context, description and a buy action',
    caption: 'The managed Vault relay is a real product listing: price, seller context and the same cart/checkout path.'
  },
  cart: {
    route: '/cart',
    waitMs: 5000,
    viewport: { width: 1440, height: 1200 },
    crop: '1280x1000+80+50',
    alt: 'The shop cart with product rows, quantities and a single checkout action',
    caption: 'The cart stays local until checkout; the payment is queued for wallet review on the apex.'
  },
  orders: {
    route: '/orders',
    waitMs: 12000,
    viewport: { width: 1440, height: 1300 },
    crop: '1280x1120+80+50',
    alt: 'The orders page with purchases, sales and membership subscriptions',
    caption: 'Orders are read from chain history, with purchases, sales and memberships kept separate.'
  },
  'vault-dashboard': {
    route: '/settings/blog/vault',
    sessionStorage: { loggedInUser: 'ausbit.vsc' },
    waitMs: 9000,
    viewport: { width: 1440, height: 1500 },
    crop: '1280x1300+80+50',
    alt: 'The Vault creator dashboard with membership settings, members, access updates and revenue',
    caption: 'The creator dashboard keeps membership settings, payments, access updates and keys in one owner-facing page.'
  },
  'vault-access': {
    route: '/settings/blog/vault',
    sessionStorage: { loggedInUser: 'ausbit.vsc' },
    waitMs: 10000,
    viewport: { width: 1440, height: 1400 },
    actions: [{ scrollToText: 'Give access automatically', offset: 90 }],
    crop: '1280x760+80+50',
    alt: 'The Vault access automation panel with the on/off choice and polling interval',
    caption: 'Access updates can be issued manually or while the dashboard tab is open; the relay is the third option.'
  },
  'vault-paywall-card': {
    baseUrl: 'https://ausbit--vsc.banksia.io',
    route: '/buy-now-to-see-it-all-20261127t143632z',
    waitMs: 12000,
    element: 'section.banksia-locked',
    alt: 'The Vault paywall card with the price, benefits, subscribe and restore actions',
    caption: 'The public body is the teaser; the locked part decrypts only after a verified membership grant.'
  },
  'vault-paywall-page': {
    baseUrl: 'https://ausbit--vsc.banksia.io',
    route: '/buy-now-to-see-it-all-20261127t143632z',
    waitMs: 12000,
    viewport: { width: 1440, height: 1500 },
    crop: '1280x1300+80+50',
    alt: 'The live proof-of-concept Vault post with a deliberately silly teaser image and the paywall card',
    caption: 'The @ausbit.vsc test plan is a 0.001 HBD proof of concept; the locked content is a joke, but the payment and unlock path are real.'
  },
  'vault-subscriptions': {
    route: '/subscriptions',
    sessionStorage: { loggedInUser: 'ausbitclank' },
    waitMs: 12000,
    viewport: { width: 1440, height: 1300 },
    crop: '1280x1120+80+50',
    alt: 'The Vault subscriptions page with an active membership, access end date, last payment and device actions',
    caption: 'A membership shows the access state, end date and last payment; the device actions restore the reader key on this browser.'
  },
  'relay-directory': {
    route: '/relays',
    waitMs: 14000,
    viewport: { width: 1440, height: 1300 },
    crop: '1280x1120+80+50',
    alt: 'The Vault relay directory with self-hosted and managed relay providers',
    caption: 'The relay directory separates self-hosted relays from managed hosting and explains the trade-off.'
  },
  'relay-operator': {
    route: '/relays/operator?provider=ausbitbank/relay-service',
    sessionStorage: { loggedInUser: 'ausbitbank' },
    waitMs: 18000,
    viewport: { width: 1440, height: 1500 },
    actions: [{ clickRole: 'button', name: 'Essential only', index: 0 }, { waitMs: 500 }],
    crop: '1280x1400+80+50',
    alt: 'The relay operator console with relay health, tenant capacity, HBD payments and a tenant table',
    caption: "The console joins the relay's public status with the provider's Hive payment history; the portal remains the billing authority."
  },
  'relay-listing': {
    route: '/relays/ausbitbank/relay-service',
    waitMs: 14000,
    viewport: { width: 1440, height: 1300 },
    actions: [{ clickRole: 'button', name: 'Essential only', index: 0 }, { waitMs: 500 }],
    crop: '1280x1100+80+50',
    alt: 'The managed Vault relay listing with price, relay account and a connect action',
    caption: 'Creators find the listing, pay the provider, then connect the relay account and send the encrypted bundle.'
  },
  'poll-post': {
    route: '/@hirohurl/the-hottest-beer-in-japan-a-873',
    localStorage: { 'banksia.analyticsConsent.v1': 'denied' },
    waitMs: 20000,
    viewport: { width: 1440, height: 1300 },
    element: '.poll-card',
    alt: 'A Hive Open Poll under a post with the question, ended state, voter count and result bars',
    caption: 'A poll is a normal Hive post: the question and choices travel in json_metadata, so other Hive frontends can show and vote on it too.'
  },
  'poll-composer': {
    route: '/compose',
    sessionStorage: { loggedInUser: 'ausbitbank' },
    localStorage: { 'banksia.analyticsConsent.v1': 'denied' },
    waitMs: 6000,
    actions: [
      { waitForText: 'Hive Open Polls' },
      { clickText: 'Add a poll to this post' },
      { waitMs: 400 },
      { fill: 'input[aria-label="Poll question"]', value: 'Which feature should ship next?' },
      { fill: 'input[aria-label="Choice 1"]', value: 'Polls' },
      { fill: 'input[aria-label="Choice 2"]', value: 'GIF search' }
    ],
    viewport: { width: 1440, height: 1500 },
    deviceScaleFactor: 2,
    element: '.poll-fields',
    alt: 'The composer poll panel with a question, two choices, one-account-one-vote settings and a poll preview',
    caption: 'The poll panel turns the same editor into a poll; the post stays a normal article with a poll attached.'
  },
  'gif-picker': {
    route: '/compose',
    sessionStorage: { loggedInUser: 'ausbitbank' },
    localStorage: { 'banksia.analyticsConsent.v1': 'denied' },
    waitMs: 6000,
    actions: [
      { clickRole: 'button', name: 'Search and insert a GIF' },
      { waitForText: 'Insert a GIF' },
      { fill: 'input[aria-label="Search GIFs"]', value: 'hive' },
      { waitMs: 4500 }
    ],
    viewport: { width: 1440, height: 1300 },
    element: '.gif-picker',
    alt: 'The GIPHY search dialog with a grid of GIF results for “hive” and a GIPHY attribution',
    caption: 'GIF search sits beside the image tools in the composer and in comments; the picker attributes GIPHY and caches results.'
  },
  'customise-hub': {
    route: '/customise/appearance',
    localStorage: { 'banksia.analyticsConsent.v1': 'denied' },
    waitMs: 7000,
    viewport: { width: 1440, height: 1300 },
    crop: '1280x1050+80+50',
    alt: 'The customisation hub with tabs for site appearance, profile skin, blog look and settings, and design library',
    caption: 'One hub now holds the four places a look can change, and says which are private to this device and which are public designs.'
  },
  'blog-look-preview': {
    route: '/customise/blog',
    sessionStorage: { loggedInUser: 'ausbitbank' },
    localStorage: { 'banksia.analyticsConsent.v1': 'denied' },
    waitMs: 15000,
    actions: [
      { waitForText: 'Open blog' },
      { scrollToSelector: '.blog-settings__look-preview', offset: 60 },
      { waitMs: 1200 }
    ],
    viewport: { width: 1440, height: 1200 },
    crop: '1280x860+80+40',
    alt: 'A live preview of a Banksia blog inside blog settings, with the header, hero, latest post cards and body typography',
    caption: 'The preview is rendered from the same theme tokens the blog uses, so an unsaved change shows before it is saved.'
  },
  'quick-look': {
    route: '/created?peek=@worldmappin/travel-digest-3105',
    waitMs: 24000,
    viewport: { width: 1280, height: 1150 },
    crop: '1280x1150+0+0',
    alt: 'The quick-look sheet open over a feed, with the post title, body, vote control and a link to the full post',
    caption: 'Quick look opens a reading sheet from the feed, so a vote or a closer read does not cost your place.'
  },
  'mobile-home': {
    route: '/',
    waitMs: 26000,
    viewport: { width: 390, height: 844, isMobile: true, hasTouch: true },
    alt: 'The dashboard on a 390px phone with the same widgets in a single column',
    caption: 'The dashboard collapses to a single column on a phone without losing the widgets.'
  }
}

export const RECIPE_KEYS = Object.keys(SHOT_RECIPES)

export function surfaceByKey (key) {
  return SURFACES.find(surface => surface.key === key)
}

export function recipesForSurfaces (keys) {
  const out = []
  for (const key of keys) {
    const surface = surfaceByKey(key)
    if (!surface) continue
    for (const recipe of surface.shots) if (!out.includes(recipe)) out.push(recipe)
  }
  return out
}
