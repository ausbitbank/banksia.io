// Dashboard widget catalogue, first half (order matters).
import { NEWS_DIGEST_DEFAULT_ACCOUNTS } from './dashboardNewsSources'

export const WIDGET_LIST_A = [
  {
    type: 'block',
    component: 'HomeBlockCard',
    label: 'Live block',
    description: 'Latest block, transactions, operations and top operation mix.',
    category: 'network',
    icon: 'view_agenda',
    defaultWidth: 'half',
    minWidth: 'quarter',
    defaultSettings: {},
    singleton: true,
    live: true
  },
  {
    type: 'market',
    component: 'HomeMarketCard',
    label: 'Coin prices',
    description: 'Price, 24h change and sparkline for the coins you choose.',
    category: 'markets',
    icon: 'show_chart',
    defaultWidth: 'half',
    minWidth: 'third',
    defaultSettings: {},
    singleton: false
  },
  {
    type: 'witnesses',
    component: 'HomeWitnessCard',
    label: 'Top witnesses',
    description: 'Witness approval ranking, optionally pinned to your own witness.',
    category: 'governance',
    icon: 'how_to_vote',
    defaultWidth: 'full',
    minWidth: 'third',
    defaultSettings: { limit: 6, pinMine: false, showHealth: true },
    singleton: false
  },
  {
    type: 'posts',
    component: 'HomeTrendingPosts',
    label: 'Content browser',
    description: 'Browse any Hive feed — trending, a tag, a community, an account — with list, compact or card views.',
    category: 'community',
    icon: 'article',
    defaultWidth: 'full',
    minWidth: 'half',
    defaultSettings: {
      sourceMode: '',
      source: 'trending',
      tag: '',
      reference: '',
      account: '',
      feedSort: 'blog',
      limit: 6,
      showSortToggle: true,
      view: 'list',
      showBody: false,
      pollSeconds: 0
    },
    singleton: false
  },
  {
    type: 'wallet',
    component: 'WidgetWallet',
    label: 'My wallet',
    description: 'Portfolio value, balance breakdown and claimable rewards.',
    category: 'account',
    icon: 'account_balance_wallet',
    defaultWidth: 'half',
    minWidth: 'third',
    defaultSettings: { account: '', currency: 'usd', includeHiveEngine: true, includeMagi: true },
    requiresAccount: true
  },
  {
    type: 'myWitness',
    component: 'WidgetMyWitness',
    label: 'My witness',
    description: 'Your witness rank, votes, gap to the top 20 and health.',
    category: 'governance',
    icon: 'verified',
    defaultWidth: 'half',
    minWidth: 'third',
    defaultSettings: { account: '' },
    requiresAccount: true
  },
  {
    type: 'witnessHealth',
    component: 'WidgetWitnessHealth',
    label: 'Witness health',
    description: 'Health of the witnesses you vote for and your vote weight.',
    category: 'governance',
    icon: 'health_and_safety',
    defaultWidth: 'half',
    minWidth: 'third',
    defaultSettings: {},
    requiresAccount: true
  },
  {
    type: 'pulse',
    component: 'WidgetPulse',
    label: 'Pulse bar',
    description: 'One-line chain and account vitals: prices, block, participation, voting power and RC.',
    category: 'network',
    icon: 'monitor_heart',
    defaultWidth: 'full',
    minWidth: 'full',
    defaultSettings: {},
    singleton: true,
    // Kept eager so the first screen has no layout shift. The component still
    // polls through `pollWhileVisible`, which pauses while the tab is hidden.
    live: false,
    // No per-instance settings; the shell hides its Configure item.
    configurable: false
  },
  {
    type: 'network',
    component: 'WidgetNetworkStats',
    label: 'Network stats',
    description: 'Head block, HP supply, participation and HBD debt ratio.',
    category: 'network',
    icon: 'insights',
    defaultWidth: 'full',
    minWidth: 'half',
    defaultSettings: {},
    singleton: true,
    // Manual refresh and the shared props cache are enough; keeping the card
    // eager avoids a skeleton on the public first screen.
    live: false,
    // No per-instance settings; the shell hides its Configure item.
    configurable: false
  },
  {
    type: 'notifications',
    component: 'WidgetNotifications',
    label: 'Notifications',
    description: 'Recent replies, votes and mentions with unread count.',
    category: 'account',
    icon: 'notifications',
    defaultWidth: 'third',
    minWidth: 'third',
    defaultSettings: { limit: 5 },
    requiresAccount: true
  },
  {
    type: 'operations',
    component: 'WidgetOperations',
    label: 'Live operations',
    description: 'A live, filtered view of one account\'s operations or transactions.',
    category: 'account',
    icon: 'receipt_long',
    defaultWidth: 'half',
    minWidth: 'third',
    defaultSettings: { account: '', filters: ['all'], jsonIds: '', limit: 8, pollSeconds: 30, includeMagi: false },
    singleton: false,
    live: true
  },
  {
    type: 'vitals',
    component: 'WidgetAccountVitals',
    label: 'Account vitals',
    description: 'Voting power, resource credits, vote value and effective HP.',
    category: 'account',
    icon: 'monitor_heart',
    defaultWidth: 'half',
    minWidth: 'third',
    defaultSettings: { account: '', refreshSeconds: 60, showVoteValue: true },
    singleton: true,
    requiresAccount: true,
    live: true
  },
  {
    type: 'gettingStarted',
    component: 'WidgetGettingStarted',
    label: 'Getting started',
    description: 'Profile, first post and follow steps for a new account.',
    category: 'account',
    icon: 'school',
    defaultWidth: 'half',
    minWidth: 'third',
    defaultSettings: {},
    singleton: true,
    requiresAccount: true,
    defer: true,
    configurable: false
  },
  {
    type: 'needsAttention',
    component: 'WidgetNeedsAttention',
    label: 'Needs attention',
    description: 'Pending rewards, wallet actions, unread notifications and drafts that want you.',
    category: 'account',
    icon: 'priority_high',
    defaultWidth: 'half',
    minWidth: 'third',
    defaultSettings: {},
    singleton: true,
    requiresAccount: true,
    defer: true,
    configurable: false
  },
  {
    type: 'newsDigest',
    component: 'WidgetNewsDigest',
    label: 'Hive news digest',
    description: 'Newest posts from a curated set of ecosystem accounts.',
    category: 'community',
    icon: 'newspaper',
    defaultWidth: 'half',
    minWidth: 'third',
    defaultSettings: {
      accounts: NEWS_DIGEST_DEFAULT_ACCOUNTS,
      limit: 6,
      showPayout: true
    },
    singleton: true,
    defer: true
  },
  {
    type: 'keRatio',
    component: 'WidgetKeRatio',
    label: 'Accountability view',
    description: 'Contextual reward-retention ratio with sources and limits — never a score.',
    category: 'account',
    icon: 'balance',
    defaultWidth: 'half',
    minWidth: 'third',
    defaultSettings: { account: '', windowDays: 90, showBreakdown: true },
    singleton: true,
    requiresAccount: true,
    defer: true
  },
  {
    type: 'accountSafety',
    component: 'WidgetAccountSafety',
    label: 'Account safety',
    description: 'Warning-only check against curated public phishing and abuse lists.',
    category: 'account',
    icon: 'gpp_maybe',
    defaultWidth: 'third',
    minWidth: 'third',
    defaultSettings: {
      account: '',
      sources: ['hiveio-blacklist', 'hive-blog-phishing', 'plentyofphish', 'spaminator-blacklist'],
      showCaution: true
    },
    singleton: true,
    requiresAccount: true,
    defer: true
  },
]
