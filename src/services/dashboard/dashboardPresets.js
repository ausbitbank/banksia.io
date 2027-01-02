// Dashboard layouts and presets built from the widget registry.

import { t } from '../../i18n'

/**
 * The public built-in default. Every logged-out visitor starts here until they
 * save a customisation of their own:
 *
 *   ┌───────────────────────────────────────┐
 *   │ network stats (block · HBD · health)  │
 *   ├──────────────────┬────────────────────┤
 *   │ live block       │ coin prices        │
 *   ├──────────────────┼────────────────────┤
 *   │ trending posts   │ Hive news digest   │
 *   ├──────────────────┼────────────────────┤
 *   │ community spot.  │ HBD peg & yield    │
 *   ├──────────────────┴────────────────────┤
 *   │ top witnesses                          │
 *   └────────────────────────────────────────┘
 *
 * The first row is deliberately short and balanced. The long witness list is
 * below the fold and capped at five rows so it cannot dictate the first screen
 * or bury the feed on a phone.
 */

export const DEFAULT_LAYOUT = [
  { type: 'network', width: 'full', settings: {} },
  { type: 'block', width: 'half', settings: { compact: true } },
  { type: 'market', width: 'half', settings: {} },
  {
    type: 'posts',
    width: 'half',
    settings: { source: 'trending', limit: 4, view: 'list', showBody: false }
  },
  { type: 'newsDigest', width: 'half', settings: { limit: 4 } },
  { type: 'communitySpotlight', width: 'half', settings: {} },
  { type: 'hbd', width: 'half', settings: { showProjection: false } },
  { type: 'witnesses', width: 'full', settings: { limit: 5 } }
]

/**
 * Public default alias. Kept explicit so callers can distinguish the
 * logged-out surface from the signed-in starter without changing the historical
 * `DEFAULT_LAYOUT` export.
 */
export const PUBLIC_DEFAULT_LAYOUT = DEFAULT_LAYOUT

/**
 * Neutral signed-in starter offered once when an account has no saved layout.
 * It no longer assumes the account runs a witness.
 */
export const LOGGED_IN_STARTER_LAYOUT = [
  { type: 'pulse', width: 'full', settings: {} },
  { type: 'vitals', width: 'half', settings: {} },
  { type: 'wallet', width: 'half', settings: {} },
  {
    type: 'posts',
    width: 'half',
    settings: { source: 'trending', limit: 5, view: 'list', showBody: false }
  },
  { type: 'newsDigest', width: 'half', settings: { limit: 4 } },
  { type: 'notifications', width: 'half', settings: {} },
  { type: 'communitySpotlight', width: 'half', settings: {} }
]

/** Explicit signed-in alias for new callers. */
export const ACCOUNT_STARTER_LAYOUT = LOGGED_IN_STARTER_LAYOUT

/**
 * Ready-made dashboards offered from the editor's Layouts menu. Each preset is
 * a normal layout preset (`{ type, width, settings }`), so it can be previewed
 * in the draft, saved as a named layout and shared like any other layout.
 */
export const DASHBOARD_PRESETS = [
  {
    id: 'reader',
    get label () { return t('dashboardPresets.reader.label') },
    get description () { return t('dashboardPresets.reader.description') },
    icon: 'menu_book',
    tiling: 'masonry',
    widgets: [
      {
        type: 'posts',
        width: 'full',
        settings: { source: 'trending', limit: 8, view: 'list', showBody: true }
      },
      { type: 'newsDigest', width: 'half', settings: { limit: 4 } },
      { type: 'communitySpotlight', width: 'half', settings: {} }
    ]
  },
  {
    id: 'everyday',
    get label () { return t('dashboardPresets.everyday.label') },
    get description () { return t('dashboardPresets.everyday.description') },
    icon: 'today',
    tiling: 'masonry',
    widgets: [
      { type: 'hbd', width: 'third', settings: {} },
      { type: 'network', width: 'third', settings: {} },
      { type: 'witnesses', width: 'third', settings: { limit: 10 } },
      { type: 'posts', width: 'half', settings: { source: 'trending', limit: 6, view: 'cards', showBody: true } },
      { type: 'communityPulse', width: 'half', settings: {} },
      { type: 'governance', width: 'full', settings: {} },
      { type: 'newsDigest', width: 'half', settings: {} },
      { type: 'trendingTags', width: 'third', settings: {} },
      { type: 'communitySpotlight', width: 'third', settings: {} }
    ]
  },
  {
    id: 'creator',
    get label () { return t('subscriptionsPage.colCreator') },
    get description () { return t('dashboardPresets.creator.description') },
    icon: 'edit_note',
    tiling: 'masonry',
    widgets: [
      { type: 'vitals', width: 'half', settings: {} },
      { type: 'creatorStats', width: 'half', settings: {} },
      { type: 'walletActions', width: 'half', settings: {} },
      { type: 'posts', width: 'half', settings: { source: 'trending', limit: 4, view: 'list' } },
      { type: 'notifications', width: 'third', settings: {} },
      { type: 'network', width: 'third', settings: {} },
      { type: 'hbd', width: 'third', settings: {} },
      { type: 'portfolioTrend', width: 'half', settings: {} },
      { type: 'draftsQueue', width: 'third', settings: {} },
      { type: 'followerGrowth', width: 'third', settings: {} }
    ]
  },
  {
    id: 'witness',
    get label () { return t('userLogin.witness') },
    get description () { return t('dashboardPresets.witness.description') },
    icon: 'how_to_vote',
    tiling: 'masonry',
    widgets: [
      { type: 'myWitness', width: 'half', settings: {} },
      { type: 'witnessHealth', width: 'half', settings: {} },
      { type: 'governance', width: 'full', settings: {} },
      { type: 'network', width: 'half', settings: {} },
      { type: 'block', width: 'half', settings: {} },
      { type: 'witnesses', width: 'half', settings: { limit: 10 } },
      { type: 'market', width: 'half', settings: {} },
      { type: 'witnessRound', width: 'half', settings: {} }
    ]
  },
  {
    id: 'trader',
    get label () { return t('dashboardPresets.trader.label') },
    get description () { return t('dashboardPresets.trader.description') },
    icon: 'show_chart',
    tiling: 'masonry',
    widgets: [
      { type: 'market', width: 'half', settings: {} },
      { type: 'hbd', width: 'half', settings: {} },
      { type: 'walletActions', width: 'half', settings: {} },
      { type: 'network', width: 'half', settings: {} },
      { type: 'block', width: 'half', settings: {} },
      { type: 'witnesses', width: 'half', settings: { limit: 8 } },
      { type: 'hiveEngine', width: 'half', settings: {} },
      { type: 'portfolioTrend', width: 'half', settings: {} },
      { type: 'priceAlert', width: 'half', settings: {} }
    ]
  },
  {
    id: 'community',
    get label () { return t('moderationPage.surface.community') },
    get description () { return t('dashboardPresets.community.description') },
    icon: 'groups',
    tiling: 'masonry',
    widgets: [
      { type: 'communityPulse', width: 'half', settings: {} },
      { type: 'posts', width: 'half', settings: { reference: '/c/hive-139531', limit: 6, view: 'cards', showBody: true } },
      { type: 'creatorStats', width: 'half', settings: {} },
      { type: 'notifications', width: 'half', settings: {} },
      { type: 'governance', width: 'half', settings: {} },
      { type: 'network', width: 'half', settings: {} },
      { type: 'communityGrowth', width: 'third', settings: {} },
      { type: 'communitySpotlight', width: 'third', settings: {} },
      { type: 'trendingTags', width: 'third', settings: {} }
    ]
  },
  {
    id: 'governance',
    get label () { return t('homeWitnessCard.eyebrow') },
    get description () { return t('dashboardPresets.governance.description') },
    icon: 'account_balance',
    tiling: 'masonry',
    widgets: [
      { type: 'governance', width: 'full', settings: { limit: 6 } },
      { type: 'witnesses', width: 'half', settings: { limit: 10 } },
      { type: 'network', width: 'half', settings: {} },
      { type: 'hbd', width: 'third', settings: {} },
      { type: 'block', width: 'third', settings: {} },
      { type: 'market', width: 'third', settings: {} },
      { type: 'witnessRound', width: 'half', settings: {} }
    ]
  },
  {
    id: 'developer',
    get label () { return t('perfPanel.eyebrow') },
    get description () { return t('dashboardPresets.developer.description') },
    icon: 'code',
    tiling: 'masonry',
    widgets: [
      { type: 'block', width: 'half', settings: {} },
      { type: 'network', width: 'half', settings: {} },
      { type: 'governance', width: 'half', settings: {} },
      { type: 'hbd', width: 'half', settings: {} },
      { type: 'market', width: 'half', settings: {} },
      { type: 'witnesses', width: 'half', settings: { limit: 10 } },
      { type: 'nodeHealth', width: 'half', settings: {} },
      { type: 'hiveEngine', width: 'half', settings: {} },
      { type: 'magiNetwork', width: 'half', settings: {} }
    ]
  }
]

export function presetById (id) {
  return DASHBOARD_PRESETS.find(preset => preset.id === id) || null
}
