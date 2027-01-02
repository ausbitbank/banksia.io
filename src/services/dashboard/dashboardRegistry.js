// Dashboard widget registry: widths, defaults and the widget catalogue.

import { t } from '../../i18n'

export const GRID_COLUMNS = 12

/** Width tokens and how many columns each occupies. */
export const WIDGET_WIDTHS = [
  { value: 'quarter', get label () { return t('dashboardRegistry.widthQuarter') }, columns: 3 },
  { value: 'third', get label () { return t('dashboardRegistry.widthThird') }, columns: 4 },
  { value: 'half', get label () { return t('dashboardRegistry.widthHalf') }, columns: 6 },
  { value: 'twoThirds', get label () { return t('dashboardRegistry.widthTwoThirds') }, columns: 8 },
  { value: 'full', get label () { return t('dashboardWidgetShell.fullWidth') }, columns: 12 }
]

export const DEFAULT_WIDGET_WIDTH = 'full'
export const MAX_WIDGETS = 20

/**
 * Widget catalogue. `component` is the Vue component name registered by the
 * dashboard grid; `defaultSettings` is spread into each new instance so that
 * adding a widget never needs its own dialog before it renders.
 *
 * `singleton: true` widgets may only appear once per dashboard (a second live
 * block card has no extra value); others can be added several times with
 * different settings (coin prices in AUD and USD, two community feeds, ...).
 *
 * `requiresAccount` widgets need a signed-in user. Guests can still add them,
 * but the shell renders a "log in to see this" state instead of empty data.
 *
 * `live` widgets keep their own polling timer, so the grid only mounts them
 * while they are on screen.
 *
 * `defer` widgets are expensive to fetch (history, L2 balances, probes); the
 * grid shows a skeleton and only mounts their body when the card is near the
 * viewport.
 */
export * from './dashboardNewsSources'
export { WIDGET_LIST_A } from './dashboardWidgetListA'
export { WIDGET_LIST_B } from './dashboardWidgetListB'

import { WIDGET_LIST_A } from './dashboardWidgetListA'
import { WIDGET_LIST_B } from './dashboardWidgetListB'

export const WIDGET_REGISTRY = [...WIDGET_LIST_A, ...WIDGET_LIST_B]

export const WIDGET_CATEGORIES = [
  { id: 'network', get label () { return t('settings.network.title') } },
  { id: 'markets', get label () { return t('home.links.markets') } },
  { id: 'governance', get label () { return t('homeWitnessCard.eyebrow') } },
  { id: 'community', get label () { return t('moderationPage.surface.community') } },
  { id: 'account', get label () { return t('settingsIndex.accountSection') } }
]
