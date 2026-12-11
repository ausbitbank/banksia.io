// Dashboard layouts and presets built from the widget registry.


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
  { type: 'market', width: 'half', settings: { compact: true } },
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
    label: 'Reader',
    description: 'A calm reading list: trending posts and Hive news, with none of the wallet or network chrome.',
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
    label: 'Everyday',
    description: 'Prices, HBD, network health, governance and community in one view.',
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
    label: 'Creator',
    description: 'Your account vitals, rewards, wallet actions and notifications.',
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
    label: 'Witness',
    description: 'Witness rank and health, governance, blocks and network participation.',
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
    label: 'Trader',
    description: 'Markets, HBD peg and yield, wallet actions and chain activity.',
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
    label: 'Community',
    description: 'Community stats, your creator numbers, the community feed and notifications.',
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
    label: 'Governance',
    description: 'DHF funding, proposal watch, witness standing and network health.',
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
    label: 'Developer',
    description: 'Network stats, blocks, HBD, governance and witness data for builders.',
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
