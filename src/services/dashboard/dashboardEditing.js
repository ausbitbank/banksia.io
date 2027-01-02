// Pure helpers for the customise bar and the add-widget drawer.
//
// Kept out of the components so the catalogue grouping, availability rules and
// draft/save semantics can be unit tested without mounting Quasar.

import {
  MAX_WIDGETS,
  WIDGET_CATEGORIES,
  WIDGET_REGISTRY,
  canAddWidget,
  defaultSettingsFor,
  insertWidget,
  moveWidget,
  removeWidget,
  setWidgetWidth,
  updateWidgetSettings,
  widgetMeta,
} from './dashboardLayout'
import { HOME_MARKET_CURRENCIES, MAX_HOME_MARKET_COINS } from '../home/homeMarket'
import { SAFETY_SOURCES } from '../account/accountSafety'
import { OPERATION_FILTER_CHOICES } from '../operationsFeed'
import { ACCOUNT_FEED_SORTS, FEED_REFERENCE_PLACEHOLDER } from '../feed/feedReference'
import { t } from '../../i18n'

/**
 * Catalogue for the drawer: one group per category, in the registry's declared
 * category order, with each entry annotated for the current layout.
 *
 * `requiresAccount` widgets stay addable for guests — the registry keeps them
 * in the layout and the widget shows a log-in prompt (`note`) instead of data.
 *
 * Returns `[{ id, label, widgets: [{ type, label, description, icon, added,
 * limitReached, disabled, reason, note }] }]`.
 */
export function widgetCatalogue (layout = [], { signedIn = true } = {}) {
  const widgets = Array.isArray(layout) ? layout : []
  const groups = WIDGET_CATEGORIES.map(category => ({ id: category.id, label: category.label, widgets: [] }))
  const byId = new Map(groups.map(group => [group.id, group]))

  for (const entry of WIDGET_REGISTRY) {
    const group = byId.get(entry.category)
    if (!group) continue
    const check = canAddWidget(widgets, entry.type)
    const needsAccount = Boolean(entry.requiresAccount) && !signedIn
    group.widgets.push({
      type: entry.type,
      label: entry.label,
      description: entry.description,
      icon: entry.icon,
      added: widgets.some(widget => widget.type === entry.type),
      singleton: Boolean(entry.singleton),
      limitReached: widgets.length >= MAX_WIDGETS,
      disabled: !check.ok,
      reason: check.ok ? '' : check.reason,
      note: needsAccount ? t('dashboardEditing.loginNote') : ''
    })
  }

  return groups.filter(group => group.widgets.length)
}

/**
 * The widgets a drawer action can add right now, for a count badge ("Add
 * widget" shows "3 widgets available") and to disable an empty add button.
 */
export function availableWidgetCount (layout = [], options = {}) {
  return widgetCatalogue(layout, options)
    .reduce((total, group) => total + group.widgets.filter(entry => !entry.disabled).length, 0)
}

/** Insert a widget type after `afterId`, merging it with the instance settings. */
export function addWidgetToLayout (layout, type, { afterId = null, settings = {}, now = Date.now() } = {}) {
  if (!widgetMeta(type)) return layout
  const merged = { ...defaultSettingsFor(type), ...settings }
  return insertWidget(layout, type, { afterId, settings: merged, now })
}

/**
 * Draft semantics for the bar: edit mode works on a copy of the layout so the
 * user can cancel. These helpers keep the copy honest.
 */
export function draftWidgets (layout) {
  // Shallow copies: widget settings objects are replaced, never mutated, by
  // the layout helpers, so a shared settings object is safe to keep.
  return (Array.isArray(layout) ? layout : []).map(widget => ({ ...widget, settings: { ...widget.settings } }))
}

/** Stable comparison key for a widget; shared by dirty and change tracking. */
function widgetKey (widget) {
  return JSON.stringify({
    id: widget.id,
    type: widget.type,
    width: widget.width,
    settings: widget.settings
  })
}

/** Settings-only key, for change counts that ignore position and size. */
function settingsKey (settings) {
  return JSON.stringify(settings ?? {})
}

export function isDirtyDraft (draft, original) {
  const a = (Array.isArray(draft) ? draft : []).map(widgetKey)
  const b = (Array.isArray(original) ? original : []).map(widgetKey)
  return a.length !== b.length || a.some((entry, index) => entry !== b[index])
}

/**
 * Whether saving the draft means "customised" or "back to the built-in
 * default". Resetting to the default is not a customisation, so the page can
 * keep showing the setup prompt and use the original shell.
 */

/**
 * Count of changes for the bar's summary line:
 * `{ added, removed, moved, resized, configured }`.
 */
export function draftChanges (draft, original) {
  const before = Array.isArray(original) ? original : []
  const after = Array.isArray(draft) ? draft : []
  const beforeById = new Map(before.map(widget => [widget.id, widget]))
  const afterIds = new Set(after.map(widget => widget.id))

  let added = 0
  let removed = 0
  let moved = 0
  let resized = 0
  let configured = 0

  for (const widget of after) {
    const previous = beforeById.get(widget.id)
    if (!previous) {
      added += 1
      continue
    }
    if (previous.width !== widget.width) resized += 1
    if (settingsKey(previous.settings) !== settingsKey(widget.settings)) configured += 1
  }
  for (const widget of before) {
    if (!afterIds.has(widget.id)) removed += 1
  }
  const shared = after.filter(widget => beforeById.has(widget.id)).map(widget => widget.id)
  const beforeOrder = before.filter(widget => afterIds.has(widget.id)).map(widget => widget.id)
  if (shared.join('|') !== beforeOrder.join('|')) moved += 1

  return { added, removed, moved, resized, configured, total: added + removed + moved + resized + configured }
}

/* --- widget settings ------------------------------------------------------ */

export const POST_SOURCE_OPTIONS = [
  { value: 'trending', get label () { return t('contentBrowserSettings.trending') } },
  { value: 'created', get label () { return t('queryStudio.sortNew') } },
  { value: 'hot', get label () { return t('queryStudio.sortHot') } },
  { value: 'myCommunities', get label () { return t('contentBrowserSettings.myCommunities') } }
]

/** The guided source modes used by the content-browser settings panel. */
export const POST_SOURCE_MODE_OPTIONS = [
  { value: 'network', get label () { return t('contentBrowserSettings.networkFeed') } },
  { value: 'myCommunities', get label () { return t('contentBrowserSettings.myCommunities') } },
  { value: 'account', get label () { return t('dashboardEditing.sourceMode.account') } },
  { value: 'tag', get label () { return t('contentBrowserSettings.communityOrTag') } },
  { value: 'reference', get label () { return t('contentBrowserSettings.pasteHivePath') } }
]

const ACCOUNT_FIELD = {
  key: 'account',
  kind: 'text',
  get label () { return t('walletPage.accountButton') },
  get hint () { return t('dashboardEditing.account.hint') },
  placeholder: 'ausbitbank',
  stripAt: true,
  lowercase: true
}

const LIMIT_FIELD = (max, labelKey = 'dashboardEditing.itemsToShow') => ({
  key: 'limit',
  kind: 'number',
  label: t(labelKey),
  min: 1,
  max
})

const referenceField = hintKey => ({
  key: 'reference',
  kind: 'text',
  label: t('contentBrowserSettings.feedReference'),
  placeholder: FEED_REFERENCE_PLACEHOLDER,
  hint: t(hintKey)
})

/**
 * The settings a widget instance exposes in the Configure dialog. The order is
 * the visual order. An empty list means the widget has nothing to configure
 * (network stats), which also hides its Configure item.
 */
export function settingsFieldsFor (type) {
  switch (type) {
    case 'block':
      return [
        { key: 'compact', kind: 'toggle', label: t('dashboardEditing.block.compact.label'), hint: t('dashboardEditing.block.compact.hint') }
      ]
    case 'market':
      return [
        { key: 'coinIds', kind: 'coins', label: t('homeMarketCard.coins'), hint: t('dashboardEditing.market.coins.hint') },
        { key: 'currency', kind: 'currency', label: t('homeMarketCard.quoteCurrency') },
        { key: 'compact', kind: 'toggle', label: t('dashboardEditing.block.compact.label'), hint: t('dashboardEditing.market.compact.hint') }
      ]
    case 'witnesses':
      return [
        { key: 'limit', kind: 'number', label: t('dashboardEditing.witnessesToShow'), min: 1, max: 20 },
        { key: 'pinMine', kind: 'toggle', label: t('dashboardEditing.witnesses.pinMine.label'), hint: t('dashboardEditing.witnesses.pinMine.hint') },
        { key: 'highlight', kind: 'text', label: t('dashboardEditing.field.highlightAccount'), placeholder: 'ausbitbank', stripAt: true, lowercase: true },
        { key: 'showHealth', kind: 'toggle', label: t('dashboardEditing.witnesses.showHealth') }
      ]
    case 'posts':
      return [
        { key: 'sourceMode', kind: 'select', label: t('contentBrowserSettings.postsSource'), options: POST_SOURCE_MODE_OPTIONS },
        referenceField('dashboardEditing.field.referenceOverrideHint'),
        { key: 'account', kind: 'text', label: t('contentBrowserSettings.accountFeed'), placeholder: 'ausbitbank', hint: t('dashboardEditing.posts.accountFeedHint'), stripAt: true, lowercase: true },
        { key: 'feedSort', kind: 'select', label: t('contentBrowserSettings.accountFeedType'), options: ACCOUNT_FEED_SORTS },
        { key: 'source', kind: 'select', label: t('contentBrowserSettings.networkFeed'), options: POST_SOURCE_OPTIONS },
        { key: 'tag', kind: 'text', label: t('contentBrowserSettings.communityOrTag'), placeholder: 'hive-dev', stripHash: true },
        { key: 'limit', kind: 'number', label: t('contentBrowserSettings.postsToShow'), min: 1, max: 20 },
        {
          key: 'view',
          kind: 'select',
          label: t('contentBrowserSettings.viewStyle'),
          options: [
            { value: 'list', label: t('contentBrowserSettings.viewListRanked') },
            { value: 'compact', label: t('contentBrowserSettings.viewCompact') },
            { value: 'cards', label: t('contentBrowserSettings.viewCards') }
          ]
        },
        { key: 'showBody', kind: 'toggle', label: t('contentBrowserSettings.showPostText'), hint: t('dashboardEditing.posts.showBodyHint') },
        { key: 'showSortToggle', kind: 'toggle', label: t('contentBrowserSettings.showSortToggle') },
        {
          key: 'pollSeconds',
          kind: 'select',
          label: t('contentBrowserSettings.autoRefresh'),
          options: [
            { value: 0, label: t('contentBrowserSettings.refreshOff') },
            { value: 30, label: t('contentBrowserSettings.refresh30s') },
            { value: 60, label: t('contentBrowserSettings.refresh1m') },
            { value: 300, label: t('contentBrowserSettings.refresh5m') }
          ]
        }
      ]
    case 'wallet':
      return [
        ACCOUNT_FIELD,
        {
          key: 'currency',
          kind: 'select',
          label: t('dashboardEditing.wallet.currency.label'),
          options: [
            { value: 'usd', label: t('dashboardEditing.wallet.currency.usd') },
            { value: 'aud', label: t('dashboardEditing.wallet.currency.aud') },
            { value: 'eur', label: t('dashboardEditing.wallet.currency.eur') },
            { value: 'gbp', label: t('dashboardEditing.wallet.currency.gbp') }
          ]
        },
        {
          key: 'includeHiveEngine',
          kind: 'toggle',
          label: t('dashboardEditing.wallet.includeHiveEngine.label'),
          hint: t('dashboardEditing.wallet.includeHiveEngine.hint')
        },
        {
          key: 'includeMagi',
          kind: 'toggle',
          label: t('dashboardEditing.wallet.includeMagi.label'),
          hint: t('dashboardEditing.wallet.includeMagi.hint')
        }
      ]
    case 'myWitness':
    case 'witnessHealth':
      return [ACCOUNT_FIELD]
    case 'vitals':
      return [
        ACCOUNT_FIELD,
        {
          key: 'refreshSeconds',
          kind: 'select',
          label: t('dashboardEditing.vitals.refresh.label'),
          options: [
            { value: 30, label: t('contentBrowserSettings.refresh30s') },
            { value: 60, label: t('contentBrowserSettings.refresh1m') },
            { value: 300, label: t('contentBrowserSettings.refresh5m') },
            { value: 0, label: t('dashboardEditing.vitals.refresh.manual') }
          ]
        },
        { key: 'showVoteValue', kind: 'toggle', label: t('dashboardEditing.vitals.showVoteValue.label'), hint: t('dashboardEditing.vitals.showVoteValue.hint') }
      ]
    case 'portfolioTrend':
      return [
        ACCOUNT_FIELD,
        {
          key: 'windowDays',
          kind: 'window',
          label: t('dashboardEditing.portfolioTrend.window.label'),
          options: [
            { value: 7, label: t('votesPage.range7') },
            { value: 30, label: t('votesPage.range30') }
          ]
        },
        { key: 'showPrice', kind: 'toggle', label: t('dashboardEditing.portfolioTrend.showPrice.label'), hint: t('dashboardEditing.portfolioTrend.showPrice.hint') }
      ]
    case 'walletActions':
      return [
        ACCOUNT_FIELD,
        { key: 'showPowerDown', kind: 'toggle', label: t('dashboardEditing.walletActions.showPowerDown') },
        { key: 'showSavings', kind: 'toggle', label: t('dashboardEditing.walletActions.showSavings') },
        { key: 'showConversions', kind: 'toggle', label: t('dashboardEditing.walletActions.showConversions') },
        { key: 'showOrders', kind: 'toggle', label: t('dashboardEditing.walletActions.showOrders') },
        { key: 'showRewards', kind: 'toggle', label: t('dashboardEditing.walletActions.showRewards') },
        {
          key: 'enableActions',
          kind: 'toggle',
          label: t('dashboardEditing.walletActions.enableActions.label'),
          hint: t('dashboardEditing.walletActions.enableActions.hint')
        }
      ]
    case 'creatorStats':
      return [
        ACCOUNT_FIELD,
        {
          key: 'windowDays',
          kind: 'window',
          label: t('dashboardEditing.creatorStats.window.label'),
          options: [
            { value: 7, label: t('votesPage.range7') },
            { value: 30, label: t('votesPage.range30') },
            { value: 90, label: t('votesPage.range90') }
          ]
        },
        { key: 'showCurationApr', kind: 'toggle', label: t('dashboardEditing.creatorStats.showCurationApr.label'), hint: t('dashboardEditing.creatorStats.showCurationApr.hint') },
        { key: 'showTopPost', kind: 'toggle', label: t('dashboardEditing.creatorStats.showTopPost') }
      ]
    case 'governance':
      return [
        LIMIT_FIELD(8, 'dashboardEditing.proposalsToShow'),
        {
          key: 'watchlist',
          kind: 'list',
          label: t('dashboardEditing.governance.watchlist.label'),
          hint: t('dashboardEditing.governance.watchlist.hint'),
          maxItems: 8,
          numeric: true
        },
        { key: 'showBudget', kind: 'toggle', label: t('dashboardEditing.governance.showBudget') },
        { key: 'showVoteExpiry', kind: 'toggle', label: t('dashboardEditing.governance.showVoteExpiry') }
      ]
    case 'hbd':
      return [
        { key: 'amount', kind: 'amount', label: t('dashboardEditing.hbd.amount'), min: 1, max: 10000000 },
        { key: 'showProjection', kind: 'toggle', label: t('dashboardEditing.hbd.showProjection') }
      ]
    case 'communityPulse':
      return [
        { key: 'community', kind: 'text', label: t('moderationPage.surface.community'), placeholder: 'hive-139531', stripHash: true, hint: t('dashboardEditing.communityPulse.communityHint') },
        {
          key: 'mode',
          kind: 'select',
          label: t('moderationPage.display.show'),
          options: [
            { value: 'single', label: t('dashboardEditing.communityPulse.mode.one') },
            { value: 'mine', label: t('contentBrowserSettings.myCommunities') }
          ]
        },
        { key: 'showTopPost', kind: 'toggle', label: t('dashboardEditing.communityPulse.showTopPost') }
      ]
    case 'communityGrowth':
      return [
        { key: 'community', kind: 'text', label: t('moderationPage.surface.community'), placeholder: 'hive-139531', stripHash: true, hint: t('dashboardEditing.communityGrowth.communityHint') },
        { key: 'showAuthors', kind: 'toggle', label: t('dashboardEditing.communityGrowth.showAuthors') },
        { key: 'showPending', kind: 'toggle', label: t('dashboardEditing.communityGrowth.showPending') }
      ]
    case 'newsDigest':
      return [
        {
          key: 'accounts',
          kind: 'accounts',
          label: t('dashboardEditing.newsDigest.accounts.label'),
          hint: t('dashboardEditing.newsDigest.accounts.hint'),
          maxItems: 6
        },
        LIMIT_FIELD(12, 'contentBrowserSettings.postsToShow'),
        { key: 'showPayout', kind: 'toggle', label: t('dashboardEditing.showPayouts') }
      ]
    case 'keRatio':
      return [
        ACCOUNT_FIELD,
        {
          key: 'windowDays',
          kind: 'window',
          label: t('dashboardEditing.keRatio.window.label'),
          options: [
            { value: 30, label: t('votesPage.range30') },
            { value: 90, label: t('votesPage.range90') },
            { value: 365, label: t('dashboardEditing.keRatio.window.year') }
          ]
        },
        { key: 'showBreakdown', kind: 'toggle', label: t('dashboardEditing.keRatio.showBreakdown.label'), hint: t('dashboardEditing.keRatio.showBreakdown.hint') }
      ]
    case 'accountSafety':
      return [
        ACCOUNT_FIELD,
        {
          key: 'sources',
          kind: 'multi',
          label: t('dashboardEditing.accountSafety.sources.label'),
          options: SAFETY_SOURCES.map(source => ({
            value: source.id,
            label: source.title
          }))
        },
        {
          key: 'showCaution',
          kind: 'toggle',
          label: t('dashboardEditing.accountSafety.showCaution.label'),
          hint: t('dashboardEditing.accountSafety.showCaution.hint')
        }
      ]
    case 'delegations':
      return [
        ACCOUNT_FIELD,
        { key: 'showIncoming', kind: 'toggle', label: t('dashboardEditing.delegations.showIncoming.label'), hint: t('dashboardEditing.delegations.showIncoming.hint') },
        { key: 'showOutgoing', kind: 'toggle', label: t('dashboardEditing.delegations.showOutgoing') },
        LIMIT_FIELD(10, 'dashboardEditing.delegatorsToShow')
      ]
    case 'witnessRound':
      return [
        { key: 'account', kind: 'text', label: t('dashboardEditing.field.highlightAccount'), placeholder: 'ausbitbank', stripAt: true, lowercase: true, hint: t('dashboardEditing.witnessRound.accountHint') },
        LIMIT_FIELD(8, 'dashboardEditing.producersToShow')
      ]
    case 'nodeHealth':
      return [
        { key: 'showL2', kind: 'toggle', label: t('dashboardEditing.nodeHealth.showL2.label'), hint: t('dashboardEditing.nodeHealth.showL2.hint') }
      ]
    case 'hiveEngine':
      return [
        ACCOUNT_FIELD,
        {
          key: 'symbols',
          kind: 'list',
          label: t('dashboardEditing.hiveEngine.symbols.label'),
          hint: t('dashboardEditing.hiveEngine.symbols.hint'),
          maxItems: 8,
          uppercase: true,
          pattern: /^[a-z0-9][a-z0-9._-]*$/i
        },
        { key: 'showBalances', kind: 'toggle', label: t('dashboardEditing.hiveEngine.showBalances') },
        LIMIT_FIELD(8, 'dashboardEditing.tokensToShow')
      ]
    case 'trendingTags':
      return [
        LIMIT_FIELD(12, 'dashboardEditing.tagsToShow'),
        { key: 'showRewards', kind: 'toggle', label: t('dashboardEditing.showPayouts') }
      ]
    case 'draftsQueue':
      return [
        { key: 'showDrafts', kind: 'toggle', label: t('dashboardEditing.draftsQueue.showDrafts') },
        { key: 'showQueue', kind: 'toggle', label: t('dashboardEditing.draftsQueue.showQueue') }
      ]
    case 'magiNetwork':
      return [
        { key: 'showContracts', kind: 'toggle', label: t('dashboardEditing.magiNetwork.showContracts') },
        { key: 'showTokens', kind: 'toggle', label: t('dashboardEditing.magiNetwork.showTokens') },
        LIMIT_FIELD(8)
      ]
    case 'accountWatchlist':
      return [
        {
          key: 'accounts',
          kind: 'accounts',
          label: t('nav.links.accounts.title'),
          hint: t('dashboardEditing.accountWatchlist.accounts.hint'),
          maxItems: 10
        },
        { key: 'showBalances', kind: 'toggle', label: t('dashboardEditing.accountWatchlist.showBalances') }
      ]
    case 'priceAlert':
      return [
        { key: 'target', kind: 'amount', label: t('dashboardEditing.priceAlert.target'), min: 0, max: 1000000, step: 0.0001 },
        {
          key: 'direction',
          kind: 'select',
          label: t('dashboardEditing.priceAlert.direction.label'),
          options: [
            { value: 'above', label: t('dashboardEditing.priceAlert.direction.above') },
            { value: 'below', label: t('dashboardEditing.priceAlert.direction.below') }
          ]
        }
      ]
    case 'followerGrowth':
      return [
        ACCOUNT_FIELD,
        { key: 'showFollowing', kind: 'toggle', label: t('dashboardEditing.followerGrowth.showFollowing') }
      ]
    case 'notifications':
      return [LIMIT_FIELD(10, 'dashboardEditing.notificationsToShow'), ACCOUNT_FIELD]
    case 'operations':
      return [
        ACCOUNT_FIELD,
        { key: 'filters', kind: 'multi', label: t('dashboardEditing.operations.filters'), options: OPERATION_FILTER_CHOICES },
        { key: 'jsonIds', kind: 'text', label: t('dashboardEditing.operations.jsonIds.label'), placeholder: 'follow, vote, reblog', hint: t('dashboardEditing.operations.jsonIds.hint') },
        LIMIT_FIELD(20, 'dashboardEditing.operationsToShow'),
        {
          key: 'includeMagi',
          kind: 'toggle',
          label: t('dashboardEditing.operations.includeMagi.label'),
          hint: t('dashboardEditing.operations.includeMagi.hint')
        },
        {
          key: 'pollSeconds',
          kind: 'select',
          label: t('dashboardEditing.operations.refresh.label'),
          options: [
            { value: 0, label: t('dashboardEditing.vitals.refresh.manual') },
            { value: 10, label: t('dashboardEditing.operations.refresh.10s') },
            { value: 15, label: t('dashboardEditing.operations.refresh.15s') },
            { value: 30, label: t('contentBrowserSettings.refresh30s') },
            { value: 60, label: t('contentBrowserSettings.refresh1m') },
            { value: 120, label: t('dashboardEditing.operations.refresh.2m') }
          ]
        }
      ]
    default:
      return []
  }
}

export function isConfigurableWidget (type) {
  return settingsFieldsFor(type).length > 0
}

const CURRENCY_IDS = HOME_MARKET_CURRENCIES.map(entry => entry.id)
const COIN_ID = /^[a-z0-9][a-z0-9-]*$/
const ACCOUNT_NAME = /^[a-z0-9][a-z0-9.-]{1,15}$/

function settingList (raw, field = {}) {
  const values = (Array.isArray(raw) ? raw : [raw])
    .flatMap(value => String(value ?? '').split(','))
  const maxItems = Math.max(1, Math.min(50, Number(field.maxItems) || 20))
  const result = []
  for (const value of values) {
    let text = String(value ?? '').trim()
    if (field.stripAt) text = text.replace(/^@/, '')
    if (field.stripHash) text = text.replace(/^#/, '')
    if (field.uppercase) text = text.toUpperCase()
    text = text.trim()
    if (!text) continue
    if (field.numeric && !/^\d+$/.test(text)) continue
    if (field.pattern && !field.pattern.test(text)) continue
    if (!result.includes(text)) result.push(text)
    if (result.length >= maxItems) break
  }
  return result
}

function accountList (raw, field = {}) {
  const result = []
  for (const value of settingList(raw, { ...field, stripAt: true })) {
    const name = value.toLowerCase()
    if (!ACCOUNT_NAME.test(name)) continue
    if (!result.includes(name)) result.push(name)
    if (result.length >= Math.max(1, Math.min(50, Number(field.maxItems) || 10))) break
  }
  return result
}

/**
 * Validate a draft from the Configure dialog without hiding what will be
 * dropped. Returns the sanitised values alongside per-field messages keyed by
 * field key (`{ message, blocking }`) so the dialog can explain limits before
 * the user applies them.
 */
export function validateWidgetSettings (type, settings = {}) {
  const input = settings && typeof settings === 'object' ? settings : {}
  const sanitised = sanitiseWidgetSettings(type, input)
  const issues = {}
  let blocking = false
  const record = (field, message, isBlocking = false) => {
    issues[field.key] = { message, blocking: isBlocking }
    if (isBlocking) blocking = true
  }

  for (const field of settingsFieldsFor(type)) {
    if (!(field.key in input)) continue
    const raw = input[field.key]
    const value = sanitised[field.key]

    if (field.kind === 'number' || field.kind === 'amount') {
      const number = Number(raw)
      if (!Number.isFinite(number)) {
        record(field, t('dashboardEditing.validation.number'), true)
        continue
      }
      if (value !== raw) {
        record(field, t('dashboardEditing.validation.range', { min: field.min, max: field.max, value }))
      }
      continue
    }

    if (field.kind === 'window') {
      if (!(field.key in sanitised)) {
        record(field, t('dashboardEditing.validation.chooseListed'), true)
      }
      continue
    }

    if (field.kind === 'select') {
      if (!(field.key in sanitised)) {
        record(field, t('dashboardEditing.validation.chooseListed'), true)
      }
      continue
    }

    if (field.kind === 'currency') {
      if (!(field.key in sanitised)) {
        record(field, t('dashboardEditing.validation.supportedCurrency'), true)
      }
      continue
    }

    if (field.kind === 'multi') {
      const allowed = new Set((field.options || []).map(option => option.value))
      const rejected = (Array.isArray(raw) ? raw : [raw]).filter(item => !allowed.has(item))
      if (rejected.length) {
        record(field, t('dashboardEditing.validation.ignoredChoices', { choices: rejected.map(String).join(', ') }))
      }
      continue
    }

    if (field.kind === 'list' || field.kind === 'accounts') {
      const entries = (Array.isArray(raw) ? raw : [raw])
        .flatMap(entry => String(entry ?? '').split(','))
        .map(entry => {
          const original = String(entry ?? '').trim()
          let text = original
          if (field.stripAt) text = text.replace(/^@/, '')
          if (field.stripHash) text = text.replace(/^#/, '')
          if (field.kind === 'accounts') text = text.toLowerCase()
          if (field.uppercase) text = text.toUpperCase()
          return { label: original, value: text.trim() }
        })
        .filter(entry => entry.value)
      const accepted = new Set(Array.isArray(value) ? value : [])
      const seen = new Set()
      const rejected = []
      for (const entry of entries) {
        if (accepted.has(entry.value) || seen.has(entry.value)) continue
        seen.add(entry.value)
        rejected.push(entry.label || entry.value)
      }
      if (rejected.length) {
        record(
          field,
          t('dashboardEditing.validation.notSavedEntries', {
            max: Math.max(1, Math.min(50, Number(field.maxItems) || 20)),
            items: rejected.slice(0, 4).join(', '),
            more: rejected.length > 4
              ? t('dashboardEditing.validation.andMore', { count: rejected.length - 4 })
              : ''
          })
        )
      }
      continue
    }

    if (field.kind === 'coins') {
      const entries = (Array.isArray(raw) ? raw : [raw])
        .flatMap(entry => String(entry ?? '').split(','))
        .map(entry => entry.trim().toLowerCase())
        .filter(Boolean)
      if (!entries.length) {
        record(field, t('dashboardEditing.validation.pickCoin'), true)
        continue
      }
      const accepted = new Set(Array.isArray(value) ? value : [])
      const rejected = [...new Set(entries)].filter(entry => !accepted.has(entry))
      if (rejected.length) {
        record(
          field,
          t('dashboardEditing.validation.notSavedCoins', {
            max: MAX_HOME_MARKET_COINS,
            items: rejected.slice(0, 4).join(', '),
            more: rejected.length > 4
              ? t('dashboardEditing.validation.andMore', { count: rejected.length - 4 })
              : ''
          })
        )
      }
      continue
    }

    if (field.kind === 'text') {
      let text = String(raw ?? '').trim()
      if (field.stripAt) text = text.replace(/^@/, '')
      if (field.stripHash) text = text.replace(/^#/, '')
      if (text.length > 80) record(field, t('dashboardEditing.validation.textLimit'))
    }
  }

  return { settings: sanitised, issues, blocking }
}

/**
 * Clamp and cast values coming from the Configure dialog. Only keys the widget
 * declares are kept, so a stale setting from an older layout cannot leak into
 * a card that no longer accepts it.
 */
export function sanitiseWidgetSettings (type, settings = {}) {
  const input = settings && typeof settings === 'object' ? settings : {}
  const result = {}
  for (const field of settingsFieldsFor(type)) {
    if (!(field.key in input)) continue
    const raw = input[field.key]
    switch (field.kind) {
      case 'toggle':
        result[field.key] = Boolean(raw)
        break
      case 'number': {
        const number = Number(raw)
        if (!Number.isFinite(number)) break
        result[field.key] = Math.min(field.max, Math.max(field.min, Math.round(number)))
        break
      }
      case 'window': {
        const allowed = new Set((field.options || []).map(option => Number(option.value)))
        const number = Math.round(Number(raw))
        if (allowed.has(number)) result[field.key] = number
        break
      }
      case 'amount': {
        const number = Number(raw)
        if (!Number.isFinite(number)) break
        const min = Number.isFinite(Number(field.min)) ? Number(field.min) : 0
        const max = Number.isFinite(Number(field.max)) ? Number(field.max) : 1000000000
        result[field.key] = Math.min(max, Math.max(min, number))
        break
      }
      case 'select':
        if (field.options.some(option => option.value === raw)) result[field.key] = raw
        break
      case 'multi': {
        const allowed = new Set(field.options.map(option => option.value))
        const values = (Array.isArray(raw) ? raw : [raw])
          .filter(value => allowed.has(value))
        result[field.key] = [...new Set(values)]
        break
      }
      case 'list':
        result[field.key] = settingList(raw, field)
        break
      case 'accounts':
        result[field.key] = accountList(raw, field)
        break
      case 'currency': {
        const currency = String(raw ?? '').trim().toLowerCase()
        if (CURRENCY_IDS.includes(currency)) result[field.key] = currency
        break
      }
      case 'coins': {
        const list = (Array.isArray(raw) ? raw : [raw])
          .flatMap(value => String(value ?? '').split(','))
          .map(value => value.trim().toLowerCase())
          .filter(value => COIN_ID.test(value))
        result[field.key] = [...new Set(list)].slice(0, MAX_HOME_MARKET_COINS)
        break
      }
      case 'text': {
        let value = String(raw ?? '').trim()
        if (field.stripAt) value = value.replace(/^@/, '')
        if (field.stripHash) value = value.replace(/^#/, '')
        if (field.lowercase) value = value.toLowerCase()
        result[field.key] = value.slice(0, 80)
        break
      }
      default:
        break
    }
  }
  return result
}

/* Re-exported so the bar/drawer can do layout edits without importing the
 * layout module directly (keeps their imports small and obvious). */
export {
  MAX_WIDGETS,
  moveWidget,
  removeWidget,
  setWidgetWidth,
  updateWidgetSettings
}
