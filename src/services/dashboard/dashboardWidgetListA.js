// Dashboard widget catalogue, first half (order matters).
import { t } from '../../i18n'
import { NEWS_DIGEST_DEFAULT_ACCOUNTS } from './dashboardNewsSources'

export const WIDGET_LIST_A = [
  {
    type: 'block',
    component: 'HomeBlockCard',
    get label () { return t('homeBlockCard.liveBlock') },
    get description () { return t('dashboardWidgetListA.block.description') },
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
    get label () { return t('homeMarketCard.coinPrices') },
    get description () { return t('dashboardWidgetListA.market.description') },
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
    get label () { return t('homeWitnessCard.title') },
    get description () { return t('dashboardWidgetListA.witnesses.description') },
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
    get label () { return t('dashboardWidgetListA.posts.label') },
    get description () { return t('dashboardWidgetListA.posts.description') },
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
    get label () { return t('palette.personal.wallet.label') },
    get description () { return t('dashboardWidgetListA.wallet.description') },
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
    get label () { return t('dashboardWidgetListA.myWitness.label') },
    get description () { return t('dashboardWidgetListA.myWitness.description') },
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
    get label () { return t('dashboardWidgetListA.witnessHealth.label') },
    get description () { return t('dashboardWidgetListA.witnessHealth.description') },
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
    get label () { return t('dashboardWidgetListA.pulse.label') },
    get description () { return t('dashboardWidgetListA.pulse.description') },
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
    get label () { return t('widgetNetworkStats.title') },
    get description () { return t('dashboardWidgetListA.network.description') },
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
    get label () { return t('notifications.title') },
    get description () { return t('dashboardWidgetListA.notifications.description') },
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
    get label () { return t('widgetOperations.eyebrow') },
    get description () { return t('dashboardWidgetListA.operations.description') },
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
    get label () { return t('widgetAccountVitals.title') },
    get description () { return t('dashboardWidgetListA.vitals.description') },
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
    get label () { return t('widgetGettingStarted.title') },
    get description () { return t('dashboardWidgetListA.gettingStarted.description') },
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
    get label () { return t('widgetNeedsAttention.title') },
    get description () { return t('dashboardWidgetListA.needsAttention.description') },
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
    get label () { return t('dashboardWidgetListA.newsDigest.label') },
    get description () { return t('dashboardWidgetListA.newsDigest.description') },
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
    get label () { return t('widgetKeRatio.title') },
    get description () { return t('dashboardWidgetListA.keRatio.description') },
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
    get label () { return t('widgetAccountSafety.title') },
    get description () { return t('dashboardWidgetListA.accountSafety.description') },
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
