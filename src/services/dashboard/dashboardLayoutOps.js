// Dashboard layout operations: normalise, add/remove, resize, optimise, move.

import { LEGACY_NEWS_DIGEST_ACCOUNTS, NEWS_DIGEST_DEFAULT_ACCOUNTS } from './dashboardNewsSources'
import { GRID_COLUMNS, MAX_WIDGETS, WIDGET_REGISTRY, WIDGET_WIDTHS } from './dashboardRegistry'
import { DEFAULT_LAYOUT } from './dashboardPresets'

function registryEntry (type) {
  return WIDGET_REGISTRY.find(entry => entry.type === type) || null
}

export function widgetMeta (type) {
  return registryEntry(type)
}

export function isKnownWidgetType (type) {
  return Boolean(registryEntry(type))
}

function widthColumns (value) {
  const match = WIDGET_WIDTHS.find(entry => entry.value === value)
  return match ? match.columns : GRID_COLUMNS
}

function closestWidth (columns, minWidth) {
  const floor = Math.max(widthColumns(minWidth), Math.min(GRID_COLUMNS, Number(columns) || GRID_COLUMNS))
  let best = WIDGET_WIDTHS[0]
  for (const entry of WIDGET_WIDTHS) {
    if (entry.columns <= floor) best = entry
  }
  return best.value
}

/** Copy of a registry widget's default settings (arrays included). */
export function defaultSettingsFor (type) {
  const entry = registryEntry(type)
  if (!entry) return {}
  return JSON.parse(JSON.stringify(entry.defaultSettings || {}))
}

/**
 * Stable-but-unique instance id. Widgets are identified by instance so two of
 * the same type keep independent settings and never swap on reorder.
 */
let instanceCounter = 0
export function createWidgetId (type = 'widget', now = Date.now()) {
  instanceCounter = (instanceCounter + 1) % 100000
  const random = Math.random().toString(36).slice(2, 6)
  return type + '_' + now.toString(36).slice(-6) + instanceCounter.toString(36) + random
}

/**
 * Normalise one stored instance into a renderable widget, or null when it
 * cannot be salvaged. Unknown types are dropped rather than crashing the page.
 */
export function normaliseWidget (input) {
  if (!input || typeof input !== 'object') return null
  // Older dashboards stored the account feed as a separate widget. Fold it into
  // the general content browser without losing its account and feed type.
  const rawType = String(input.type || '')
  const alias = rawType === 'accountPosts' ? 'posts' : rawType
  const meta = registryEntry(alias)
  if (!meta) return null
  const settings = input.settings && typeof input.settings === 'object' ? { ...input.settings } : {}
  if (rawType === 'accountPosts') {
    if (!settings.feedSort && settings.sort) settings.feedSort = settings.sort
    delete settings.sort
  }
  // Replace the exact old digest default (including the de-listed leofinance
  // entry). A custom list that merely contains one of those names is untouched.
  if (
    meta.type === 'newsDigest' &&
    Array.isArray(settings.accounts) &&
    settings.accounts.length === LEGACY_NEWS_DIGEST_ACCOUNTS.length &&
    settings.accounts.every((value, index) => (
      String(value || '').toLowerCase() === LEGACY_NEWS_DIGEST_ACCOUNTS[index]
    ))
  ) {
    settings.accounts = [...NEWS_DIGEST_DEFAULT_ACCOUNTS]
  }
  return {
    id: typeof input.id === 'string' && input.id ? input.id : createWidgetId(meta.type),
    type: meta.type,
    width: closestWidth(widthColumns(input.width), meta.minWidth),
    settings: { ...defaultSettingsFor(meta.type), ...settings }
  }
}

/** Bound a widget to its registry minimum width. */
export function clampWidth (type, width) {
  const meta = registryEntry(type)
  return closestWidth(widthColumns(width), meta?.minWidth || 'quarter')
}

/** Enforce unique ids and singleton rules, and drop unknown widget types. */
export function normaliseLayout (widgets) {
  if (!Array.isArray(widgets)) return []
  const seenIds = new Set()
  const seenSingletons = new Set()
  const result = []
  for (const raw of widgets) {
    const widget = normaliseWidget(raw)
    if (!widget) continue
    if (seenIds.has(widget.id)) widget.id = createWidgetId(widget.type)
    const meta = registryEntry(widget.type)
    if (meta?.singleton) {
      if (seenSingletons.has(widget.type)) continue
      seenSingletons.add(widget.type)
    }
    seenIds.add(widget.id)
    result.push(widget)
    if (result.length >= MAX_WIDGETS) break
  }
  return result
}

/** Turn a layout preset into fresh widget instances. */
export function buildLayout (preset = DEFAULT_LAYOUT, { now = Date.now() } = {}) {
  return normaliseLayout(
    preset.map((entry, index) => ({
      id: createWidgetId(entry.type, now + index),
      type: entry.type,
      width: entry.width,
      settings: entry.settings
    }))
  )
}

/** Can `type` be added given the current layout? */
export function canAddWidget (layout, type) {
  const meta = registryEntry(type)
  if (!meta) return { ok: false, reason: 'Unknown widget.' }
  if (layout.length >= MAX_WIDGETS) return { ok: false, reason: 'This dashboard is full.' }
  if (meta.singleton && layout.some(widget => widget.type === type)) {
    return { ok: false, reason: meta.label + ' is already on this dashboard.' }
  }
  return { ok: true }
}

/** Append a new widget instance; returns a new array. */
export function addWidget (layout, type, { settings = {}, width = '', now = Date.now() } = {}) {
  const check = canAddWidget(layout, type)
  if (!check.ok) return layout
  const meta = registryEntry(type)
  const widget = normaliseWidget({
    id: createWidgetId(type, now),
    type,
    width: width || meta.defaultWidth,
    settings
  })
  return layout.concat([widget])
}

/**
 * Insert a widget before/after another instance. Used by the add drawer so a
 * new widget lands next to the one the user pressed "+" on.
 */
export function insertWidget (layout, type, { afterId = null, settings = {}, now = Date.now() } = {}) {
  const check = canAddWidget(layout, type)
  if (!check.ok) return layout
  const meta = registryEntry(type)
  const widget = normaliseWidget({
    id: createWidgetId(type, now),
    type,
    width: meta.defaultWidth,
    settings
  })
  if (!afterId) return layout.concat([widget])
  const index = layout.findIndex(entry => entry.id === afterId)
  if (index === -1) return layout.concat([widget])
  return layout.slice(0, index + 1).concat([widget], layout.slice(index + 1))
}

export function removeWidget (layout, id) {
  return layout.filter(widget => widget.id !== id)
}

export function updateWidgetSettings (layout, id, settings, { replace = false } = {}) {
  return layout.map(widget => {
    if (widget.id !== id) return widget
    const merged = replace ? { ...settings } : { ...widget.settings, ...settings }
    const normalised = normaliseWidget({ ...widget, settings: merged })
    return normalised || widget
  })
}

export function setWidgetWidth (layout, id, width) {
  return layout.map(widget => (
    widget.id === id ? { ...widget, width: clampWidth(widget.type, width) } : widget
  ))
}

/** Width tokens a widget may use, narrowest first. */export function widthChoicesFor (type) {
  const meta = registryEntry(type)
  if (!meta) return []
  const minimum = widthColumns(meta.minWidth || 'quarter')
  return WIDGET_WIDTHS.filter(entry => entry.columns >= minimum).map(entry => entry.value)
}

/**
 * Move a widget one width token narrower (`-1`) or wider (`+1`). Stops at the
 * widget's minimum and at full width, so a disabled +/- button and the helper
 * agree on the bounds.
 */
export function stepWidgetWidth (layout, id, direction) {
  return (Array.isArray(layout) ? layout : []).map(widget => {
    if (widget.id !== id) return widget
    const choices = widthChoicesFor(widget.type)
    const current = choices.indexOf(widget.width)
    const step = direction < 0 ? -1 : 1
    const next = choices[Math.max(0, Math.min(choices.length - 1, (current === -1 ? 0 : current) + step))]
    return next ? { ...widget, width: next } : widget
  })
}

function widthForColumns (columns) {
  const match = WIDGET_WIDTHS.find(entry => entry.columns === columns)
  return match ? match.value : closestWidth(columns, 'quarter')
}

const ROW_SCORE = (a, b) => {
  if (!a) return false
  if (!b) return true
  if (a.penalty !== b.penalty) return a.penalty < b.penalty
  if (a.count !== b.count) return a.count > b.count
  return a.order < b.order
}

/**
 * Find the best subset of remaining widgets for one 12-column row. The row
 * score is: use as many columns as possible, then change widths as little as
 * possible, then fit more widgets, then keep the original order. Widths are
 * limited to the tokens each widget already allows, so a widget never drops
 * below its registry minimum.
 */
function bestRow (items, columns = GRID_COLUMNS) {
  let dp = new Array(columns + 1).fill(null)
  dp[0] = { penalty: 0, count: 0, order: 0, picks: [] }

  for (const item of items) {
    const next = dp.slice()
    for (let sum = 0; sum <= columns; sum++) {
      const entry = dp[sum]
      if (!entry) continue
      for (const width of item.choices) {
        if (sum + width > columns) continue
        const candidate = {
          penalty: entry.penalty + Math.abs(width - item.current),
          count: entry.count + 1,
          order: entry.order + item.index,
          picks: entry.picks.concat([{ item, columns: width }])
        }
        if (ROW_SCORE(candidate, next[sum + width])) next[sum + width] = candidate
      }
    }
    dp = next
  }

  for (let sum = columns; sum > 0; sum--) {
    if (dp[sum] && dp[sum].picks.length) return dp[sum]
  }
  return { picks: [] }
}

/**
 * Reorder and resize a layout to fill 12-column rows with as little leftover
 * space as possible. Used by the editor's auto-optimize action; the result is
 * still a normal layout that can be previewed and cancelled.
 */
export function optimiseLayout (layout) {
  const items = (Array.isArray(layout) ? layout : []).map((widget, index) => {
    const current = widthColumns(widget.width)
    const choices = [...new Set(widthChoicesFor(widget.type).map(widthColumns))]
      .filter(width => width <= GRID_COLUMNS)
    return {
      widget,
      index,
      current,
      choices: choices.length ? choices : [current]
    }
  })

  const remaining = items.slice()
  const result = []
  while (remaining.length) {
    const row = bestRow(remaining)
    const picks = row.picks.length ? row.picks : [{ item: remaining[0], columns: remaining[0].current }]
    picks.sort((a, b) => a.item.index - b.item.index)
    for (const pick of picks) {
      result.push({ ...pick.item.widget, width: widthForColumns(pick.columns) })
    }
    const used = new Set(picks.map(pick => pick.item))
    for (let index = remaining.length - 1; index >= 0; index--) {
      if (used.has(remaining[index])) remaining.splice(index, 1)
    }
  }
  return result
}

/** Move a widget to a new index, keeping the others' relative order. */
export function moveWidget (layout, id, toIndex) {
  const from = layout.findIndex(widget => widget.id === id)
  if (from === -1) return layout
  const target = Math.max(0, Math.min(layout.length - 1, Math.round(Number(toIndex) || 0)))
  if (target === from) return layout
  const next = layout.slice()
  const [widget] = next.splice(from, 1)
  next.splice(target, 0, widget)
  return next
}

/** Swap a widget one position earlier (`-1`) or later (`+1`). */
export function nudgeWidget (layout, id, direction) {
  const from = layout.findIndex(widget => widget.id === id)
  if (from === -1) return layout
  return moveWidget(layout, id, from + (direction < 0 ? -1 : 1))
}

/**
 * Fill 12-column rows left-to-right. Returns arrays of widgets per row; a
 * widget wider than the remaining space starts a new row. Widgets are never
 * split, so the rendered page has no gaps caused by row breaking.
 */
export function packRows (widgets, columns = GRID_COLUMNS) {
  const rows = []
  let current = []
  let used = 0
  for (const widget of Array.isArray(widgets) ? widgets : []) {
    const span = Math.min(columns, widthColumns(widget.width))
    if (used + span > columns && current.length) {
      rows.push(current)
      current = []
      used = 0
    }
    current.push({ widget, columns: span })
    used += span
    if (used >= columns) {
      rows.push(current)
      current = []
      used = 0
    }
  }
  if (current.length) rows.push(current)
  return rows
}
