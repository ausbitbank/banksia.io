// Local price-alert center storage and evaluation.
//
// Alert rules live in localStorage so they survive reloads and sync across
// tabs. Evaluation is pure: callers pass a market snapshot and receive the
// rules that fired. `recordTriggeredAlerts` is the single write gate that
// removes fired rules, appends history and claims each trigger once so two
// tabs checking the same rule cannot both notify.

import {
  depthWithin,
  findWalls,
  formatAmount,
  formatPrice,
  numberOrNull,
  wallKey
} from './market'

export const ALERT_CENTER_KEY = 'hive.market.priceAlertCenter.v1'
export const LEGACY_ALERT_KEYS = [
  'hive.market.priceAlerts.v2',
  'hive.market.priceAlerts.v1'
]
export const ALERT_SYNC_CHANNEL = 'hive-market-price-alert-center'
export const ALERT_SYNC_EVENT = 'hive-market-alert-center-sync'
export const MAX_ALERT_HISTORY = 50

export const EXTERNAL_ALERT_KINDS = ['hive-usd', 'hbd-peg', 'he-token']
export const MARKET_ALERT_KINDS = ['market-price', 'imbalance', 'wall']
const ALERT_KINDS = [...EXTERNAL_ALERT_KINDS, ...MARKET_ALERT_KINDS]

const DEFAULT_DIRECTIONS = {
  'hive-usd': 'above',
  'hbd-peg': 'below',
  'he-token': 'above',
  'market-price': 'above',
  imbalance: 'bid',
  wall: 'appear'
}

const DIRECTIONS_BY_KIND = {
  'hive-usd': ['above', 'below'],
  'hbd-peg': ['above', 'below'],
  'he-token': ['above', 'below'],
  'market-price': ['above', 'below'],
  imbalance: ['bid', 'ask'],
  wall: ['appear', 'disappear']
}

export function formatAlertUsd (value) {
  const number = numberOrNull(value)
  if (number === null) return '—'
  const digits = Math.abs(number) >= 1 ? 4 : 6
  return 'US$' + number.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })
}

function resolveStorage (storage) {
  if (storage !== undefined) return storage
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
  } catch {}
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {}
  return null
}

function safeGet (storage, key) {
  try {
    return storage?.getItem(key)
  } catch {
    return null
  }
}

function safeSet (storage, key, value) {
  try {
    if (!storage) return false
    storage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function safeRemove (storage, key) {
  try {
    storage?.removeItem(key)
  } catch {}
}

export function emptyAlertCenterState () {
  return {
    version: 1,
    rules: [],
    history: [],
    notificationsEnabled: false,
    revision: 0,
    updatedAt: 0
  }
}

export function normalizeAlertRule (raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (!id) return null
  const kind = ALERT_KINDS.includes(raw.kind) ? raw.kind : null
  if (!kind) return null
  const target = numberOrNull(raw.target)
  if (!(target > 0)) return null
  if (kind === 'imbalance' && target > 100) return null
  const allowed = DIRECTIONS_BY_KIND[kind]
  const direction = allowed.includes(raw.direction) ? raw.direction : DEFAULT_DIRECTIONS[kind]
  let symbol = ''
  if (kind === 'he-token') {
    symbol = String(raw.symbol || '').trim().toUpperCase()
    if (!/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(symbol)) return null
  }
  const createdAt = numberOrNull(raw.createdAt)
  return {
    id,
    kind,
    direction,
    target,
    ...(symbol ? { symbol } : {}),
    createdAt: createdAt !== null && createdAt >= 0 ? createdAt : 0
  }
}

function normalizeHistoryEntry (raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  const ruleId = typeof raw.ruleId === 'string' ? raw.ruleId.trim() : ''
  if (!id || !ruleId) return null
  const kind = ALERT_KINDS.includes(raw.kind) ? raw.kind : null
  if (!kind) return null
  const target = numberOrNull(raw.target)
  if (!(target > 0)) return null
  const triggeredAt = numberOrNull(raw.triggeredAt)
  const message = typeof raw.message === 'string' ? raw.message : ''
  if (!message) return null
  const symbol = kind === 'he-token'
    ? String(raw.symbol || '').trim().toUpperCase()
    : ''
  const value = numberOrNull(raw.value)
  const allowed = DIRECTIONS_BY_KIND[kind]
  const direction = allowed.includes(raw.direction) ? raw.direction : DEFAULT_DIRECTIONS[kind]
  return {
    id,
    ruleId,
    kind,
    direction,
    target,
    ...(symbol ? { symbol } : {}),
    message,
    triggeredAt: triggeredAt !== null && triggeredAt >= 0 ? triggeredAt : 0,
    value
  }
}

export function normalizeAlertCenterState (raw) {
  const empty = emptyAlertCenterState()
  if (!raw || typeof raw !== 'object') return empty
  const seenRuleIds = new Set()
  const rules = []
  for (const item of Array.isArray(raw.rules) ? raw.rules : []) {
    const rule = normalizeAlertRule(item)
    if (!rule || seenRuleIds.has(rule.id)) continue
    seenRuleIds.add(rule.id)
    rules.push(rule)
  }
  const seenHistoryIds = new Set()
  const history = []
  for (const item of Array.isArray(raw.history) ? raw.history : []) {
    const entry = normalizeHistoryEntry(item)
    if (!entry || seenHistoryIds.has(entry.id)) continue
    seenHistoryIds.add(entry.id)
    history.push(entry)
    if (history.length >= MAX_ALERT_HISTORY) break
  }
  const revision = numberOrNull(raw.revision)
  const updatedAt = numberOrNull(raw.updatedAt)
  return {
    version: 1,
    rules,
    history,
    notificationsEnabled: raw.notificationsEnabled === true,
    revision: revision !== null && revision >= 0 ? Math.floor(revision) : 0,
    updatedAt: updatedAt !== null && updatedAt >= 0 ? updatedAt : 0
  }
}

function mapLegacyRule (raw) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null
  const type = raw.type || 'price'
  if (type === 'imbalance') {
    return normalizeAlertRule({
      id: String(raw.id),
      kind: 'imbalance',
      direction: raw.direction,
      target: raw.threshold,
      createdAt: raw.createdAt
    })
  }
  if (type === 'wall') {
    return normalizeAlertRule({
      id: String(raw.id),
      kind: 'wall',
      direction: raw.direction,
      target: raw.size,
      createdAt: raw.createdAt
    })
  }
  return normalizeAlertRule({
    id: String(raw.id),
    kind: 'market-price',
    direction: raw.direction,
    target: raw.price,
    createdAt: raw.createdAt
  })
}

function parseJson (raw) {
  if (typeof raw !== 'string' || raw === '') return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function legacyAlertCenterState (storage) {
  const resolved = resolveStorage(storage)
  for (const key of LEGACY_ALERT_KEYS) {
    const parsed = parseJson(safeGet(resolved, key))
    if (!Array.isArray(parsed)) continue
    const state = emptyAlertCenterState()
    const seen = new Set()
    for (const item of parsed) {
      const rule = mapLegacyRule(item)
      if (!rule || seen.has(rule.id)) continue
      seen.add(rule.id)
      state.rules.push(rule)
    }
    return state
  }
  return emptyAlertCenterState()
}

/** Read the center state without writing. Falls back to legacy v2/v1 rules. */
export function readAlertCenter (storage, { legacy = true } = {}) {
  const resolved = resolveStorage(storage)
  const raw = safeGet(resolved, ALERT_CENTER_KEY)
  if (raw !== null && raw !== undefined && raw !== '') {
    const parsed = parseJson(raw)
    return parsed ? normalizeAlertCenterState(parsed) : emptyAlertCenterState()
  }
  return legacy ? legacyAlertCenterState(resolved) : emptyAlertCenterState()
}

export function publishAlertCenterSync () {
  let published = false
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof Event !== 'undefined') {
      window.dispatchEvent(new Event(ALERT_SYNC_EVENT))
      published = true
    }
  } catch {}
  if (typeof BroadcastChannel === 'undefined') return published
  try {
    const channel = new BroadcastChannel(ALERT_SYNC_CHANNEL)
    channel.postMessage({ type: 'alert-center-sync' })
    channel.close()
    published = true
  } catch {}
  return published
}

/** Persist normalized state. Storage and BroadcastChannel failures are guarded. */
export function writeAlertCenter (storage, state, { now = Date.now(), broadcast = true } = {}) {
  const resolved = resolveStorage(storage)
  const normalized = normalizeAlertCenterState({
    ...(state || {}),
    updatedAt: numberOrNull(state?.updatedAt) ?? now
  })
  const saved = safeSet(resolved, ALERT_CENTER_KEY, JSON.stringify(normalized))
  if (saved && broadcast) publishAlertCenterSync()
  return normalized
}

/**
 * Read the center, migrating legacy MarketPriceAlert rules on first use and
 * persisting the migrated state so later tabs read the single center key.
 */
export function loadAlertCenter (storage, { now = Date.now(), migrate = true } = {}) {
  const resolved = resolveStorage(storage)
  const raw = safeGet(resolved, ALERT_CENTER_KEY)
  if (raw !== null && raw !== undefined && raw !== '') {
    return readAlertCenter(resolved, { legacy: false })
  }
  if (!migrate) return emptyAlertCenterState()
  const migrated = legacyAlertCenterState(resolved)
  if (!migrated.rules.length) return migrated
  const saved = writeAlertCenter(resolved, {
    ...migrated,
    revision: 1,
    updatedAt: now
  }, { now, broadcast: false })
  LEGACY_ALERT_KEYS.forEach(key => safeRemove(resolved, key))
  return saved
}

/** Subscribe to cross-tab sync through guarded storage and BroadcastChannel. */
export function subscribeAlertCenter (onChange, { storage } = {}) {
  const resolved = resolveStorage(storage)
  let active = true
  let channel = null
  const emit = () => {
    if (active && typeof onChange === 'function') onChange(readAlertCenter(resolved))
  }
  const onStorage = event => {
    if (!event || event.key === ALERT_CENTER_KEY || event.key === null) emit()
  }
  const onLocalSync = () => emit()
  const hasWindow = typeof window !== 'undefined' && typeof window.addEventListener === 'function'
  if (hasWindow) {
    window.addEventListener('storage', onStorage)
    window.addEventListener(ALERT_SYNC_EVENT, onLocalSync)
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(ALERT_SYNC_CHANNEL)
      channel.onmessage = event => {
        if (event?.data?.type === 'alert-center-sync') emit()
      }
    }
  } catch {
    channel = null
  }
  return () => {
    active = false
    if (hasWindow) {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(ALERT_SYNC_EVENT, onLocalSync)
    }
    try {
      channel?.close()
    } catch {}
    channel = null
  }
}

function randomSuffix () {
  return Math.random().toString(36).slice(2, 8)
}

export function createAlertRule (input = {}, { now = Date.now(), id = null } = {}) {
  const candidate = {
    ...input,
    id: input.id || id || 'alert-' + now.toString(36) + '-' + randomSuffix(),
    createdAt: input.createdAt ?? now
  }
  return normalizeAlertRule(candidate)
}

export function addAlertRule (storage, input, { now = Date.now() } = {}) {
  const resolved = resolveStorage(storage)
  const state = loadAlertCenter(resolved, { now })
  const rule = createAlertRule(input, { now })
  if (!rule) return state
  if (state.rules.some(existing => existing.id === rule.id)) return state
  return writeAlertCenter(resolved, {
    ...state,
    rules: [...state.rules, rule],
    revision: state.revision + 1
  }, { now })
}

export function removeAlertRule (storage, id, { now = Date.now() } = {}) {
  const resolved = resolveStorage(storage)
  const state = loadAlertCenter(resolved, { now })
  if (!state.rules.some(rule => rule.id === id)) return state
  return writeAlertCenter(resolved, {
    ...state,
    rules: state.rules.filter(rule => rule.id !== id),
    revision: state.revision + 1
  }, { now })
}

export function clearAlertHistory (storage, { now = Date.now() } = {}) {
  const resolved = resolveStorage(storage)
  const state = loadAlertCenter(resolved, { now })
  if (!state.history.length) return state
  return writeAlertCenter(resolved, {
    ...state,
    history: [],
    revision: state.revision + 1
  }, { now })
}

export function setAlertNotificationsEnabled (storage, enabled, { now = Date.now() } = {}) {
  const resolved = resolveStorage(storage)
  const state = loadAlertCenter(resolved, { now })
  const next = enabled === true
  if (state.notificationsEnabled === next) return state
  return writeAlertCenter(resolved, {
    ...state,
    notificationsEnabled: next,
    revision: state.revision + 1
  }, { now })
}

function positiveOrNull (value) {
  const number = numberOrNull(value)
  return number !== null && number > 0 ? number : null
}

function priceDirectionWord (direction) {
  return direction === 'above' ? 'rose above' : 'fell below'
}

/**
 * Evaluate alert rules against a normalized market snapshot. First seen wall
 * rules are seeded without firing, matching the original market-page widget.
 */
export function evaluateAlertRules (rules, snapshot = {}, { wallSeen = {} } = {}) {
  const normalized = (Array.isArray(rules) ? rules : [])
    .map(normalizeAlertRule)
    .filter(Boolean)
  const hiveUsd = positiveOrNull(snapshot.hiveUsd)
  const hbdUsd = positiveOrNull(snapshot.hbdUsd)
  const tokenPrices = snapshot.tokens && typeof snapshot.tokens === 'object' ? snapshot.tokens : {}
  const latest = positiveOrNull(snapshot.latest)
  const mid = positiveOrNull(snapshot.stats?.mid)
  const book = snapshot.book || { asks: [], bids: [] }
  const depth = depthWithin(book, mid, 2)
  const triggered = []
  const hitIds = new Set()
  const nextSeen = {}

  const pushPriceTrigger = (rule, price, label, formatter) => {
    if (price === null) return
    const hit = rule.direction === 'above' ? price >= rule.target : price <= rule.target
    if (!hit) return
    triggered.push({
      rule,
      value: price,
      dedupeKey: rule.id,
      message: label + ' ' + priceDirectionWord(rule.direction) + ' ' + formatter(rule.target) + ' (now ' + formatter(price) + ').'
    })
    hitIds.add(rule.id)
  }

  for (const rule of normalized) {
    if (rule.kind === 'hive-usd') {
      pushPriceTrigger(rule, hiveUsd, 'HIVE/USD', formatAlertUsd)
    } else if (rule.kind === 'hbd-peg') {
      pushPriceTrigger(rule, hbdUsd, 'HBD peg', formatAlertUsd)
    } else if (rule.kind === 'he-token') {
      const tokenPrice = positiveOrNull(tokenPrices[rule.symbol] ?? tokenPrices[rule.symbol.toUpperCase()])
      pushPriceTrigger(rule, tokenPrice, rule.symbol + '/USD', formatAlertUsd)
    } else if (rule.kind === 'market-price') {
      pushPriceTrigger(rule, latest, 'HIVE/HBD price', formatPrice)
    } else if (rule.kind === 'imbalance') {
      if (depth.imbalance === null) continue
      const value = depth.imbalance * 100
      const hit = rule.direction === 'bid' ? value >= rule.target : value <= -rule.target
      if (!hit) continue
      triggered.push({
        rule,
        value,
        dedupeKey: rule.id,
        message: (rule.direction === 'bid' ? 'Bid' : 'Ask') + ' pressure reached ' + Math.abs(value).toFixed(1) + '% (threshold ' + rule.target + '%).'
      })
      hitIds.add(rule.id)
    } else if (rule.kind === 'wall') {
      const current = new Map()
      for (const wall of findWalls(book, mid, { pct: 2, minHive: rule.target })) {
        current.set(wallKey(wall), wall)
      }
      const previous = wallSeen && typeof wallSeen[rule.id]?.has === 'function' ? wallSeen[rule.id] : null
      if (!previous) {
        nextSeen[rule.id] = current
        continue
      }
      const appeared = [...current.entries()].filter(([key]) => !previous.has(key)).map(([, wall]) => wall)
      const disappeared = [...previous.entries()].filter(([key]) => !current.has(key)).map(([, wall]) => wall)
      const hit = rule.direction === 'appear' ? appeared[0] : disappeared[0]
      if (hit) {
        triggered.push({
          rule,
          value: hit.hive,
          dedupeKey: rule.id,
          message: (hit.side === 'ask' ? 'Ask' : 'Bid') + ' wall of ' + formatAmount(hit.hive, 0) + ' HIVE ' + (rule.direction === 'appear' ? 'appeared' : 'disappeared') + ' near ' + formatPrice(hit.price) + '.'
        })
        hitIds.add(rule.id)
      } else {
        nextSeen[rule.id] = current
      }
    }
  }

  return {
    triggered,
    rules: normalized.filter(rule => !hitIds.has(rule.id)),
    wallSeen: nextSeen
  }
}

/**
 * Atomically claim triggered rules for a tab: re-reads storage, skips rules a
 * different tab already removed or recorded, appends history, and returns only
 * the triggers this tab claimed (the ones that should notify).
 */
export function recordTriggeredAlerts (storage, events, { now = Date.now() } = {}) {
  const resolved = resolveStorage(storage)
  const state = loadAlertCenter(resolved, { now })
  const input = Array.isArray(events) ? events : []
  if (!input.length) return { state, claimed: [] }
  const rulesById = new Map(state.rules.map(rule => [rule.id, rule]))
  const seenHistoryRuleIds = new Set(state.history.map(entry => entry.ruleId))
  const claimedRuleIds = new Set()
  const claimed = []
  for (const event of input) {
    const ruleId = event?.rule?.id
    if (!ruleId) continue
    if (claimedRuleIds.has(ruleId) || seenHistoryRuleIds.has(ruleId)) continue
    const currentRule = rulesById.get(ruleId)
    if (!currentRule) continue
    if (typeof event.message !== 'string' || !event.message) continue
    claimedRuleIds.add(ruleId)
    claimed.push({ event, rule: currentRule })
  }
  if (!claimed.length) return { state, claimed: [] }
  const historyEntries = claimed.map(({ event, rule }, index) => ({
    id: 'history-' + rule.id + '-' + now + '-' + index,
    ruleId: rule.id,
    kind: rule.kind,
    ...(rule.symbol ? { symbol: rule.symbol } : {}),
    direction: rule.direction,
    target: rule.target,
    message: event.message,
    triggeredAt: now,
    value: numberOrNull(event.value)
  }))
  const next = normalizeAlertCenterState({
    ...state,
    rules: state.rules.filter(rule => !claimedRuleIds.has(rule.id)),
    history: [...historyEntries, ...state.history].slice(0, MAX_ALERT_HISTORY),
    revision: state.revision + 1,
    updatedAt: now
  })
  const saved = writeAlertCenter(resolved, next, { now })
  return {
    state: saved,
    claimed: claimed.map(({ event, rule }, index) => ({
      ...event,
      rule,
      eventId: historyEntries[index].id
    }))
  }
}

export function alertRuleLabel (rule) {
  if (!rule) return ''
  if (rule.kind === 'imbalance') {
    return (rule.direction === 'bid' ? 'Bids' : 'Asks') + ' ≥ ' + rule.target + '%'
  }
  if (rule.kind === 'wall') {
    return 'Wall ≥ ' + formatAmount(rule.target, 0) + ' HIVE ' + rule.direction + 's'
  }
  const prefix = rule.kind === 'hive-usd'
    ? 'HIVE/USD'
    : rule.kind === 'hbd-peg'
      ? 'HBD peg'
      : rule.kind === 'he-token'
        ? rule.symbol + '/USD'
        : 'HIVE/HBD'
  const formatter = rule.kind === 'market-price' ? formatPrice : formatAlertUsd
  return prefix + ' ' + (rule.direction === 'above' ? '≥' : '≤') + ' ' + formatter(rule.target)
}

export function alertHistoryLabel (entry) {
  if (!entry) return ''
  const prefix = entry.kind === 'hive-usd'
    ? 'HIVE/USD'
    : entry.kind === 'hbd-peg'
      ? 'HBD peg'
      : entry.kind === 'he-token'
        ? entry.symbol + '/USD'
        : entry.kind === 'imbalance'
          ? (entry.direction === 'bid' ? 'Bid depth' : 'Ask depth')
          : entry.kind === 'wall'
            ? 'Wall'
            : 'HIVE/HBD'
  if (entry.kind === 'imbalance' || entry.kind === 'wall') return prefix
  const formatter = entry.kind === 'market-price' ? formatPrice : formatAlertUsd
  return prefix + ' ' + (entry.direction === 'above' ? 'above' : 'below') + ' ' + formatter(entry.target)
}

/** Optional browser notification, only from the tab that claimed the trigger. */
export function notifyBrowserAlert (message, { title = 'Banksia price alert', tag = '', NotificationImpl } = {}) {
  const Impl = NotificationImpl || (typeof Notification !== 'undefined' ? Notification : null)
  if (!Impl || Impl.permission !== 'granted') return false
  try {
    new Impl(title, { body: String(message || ''), tag: String(tag || '') })
    return true
  } catch {
    return false
  }
}
