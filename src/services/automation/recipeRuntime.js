// Runtime for declarative local automation recipes.
//
// The runtime only collects events and hands them to runRecipes. It has no
// queue, signing, transfer or broadcast path and never throws unhandled
// network/storage errors.

import { browserStorage, readStoredJson } from '../../utils/storage'
import {
  RECIPES_STORAGE_KEY,
  RECIPE_INBOX_KEY,
  readRecipesState,
  runRecipes
} from './recipes'

export const RECIPE_EVENT_NAME = 'banksia:recipe-event'
export const RECIPE_RUNTIME_INTERVAL_MS = 60000

const PRICE_URL = 'https://api.coingecko.com/api/v3/simple/price?ids=hive,hive_dollar&vs_currencies=usd'

function finiteNow (value) {
  if (typeof value === 'function') {
    const result = Number(value())
    return Number.isFinite(result) && result >= 0 ? Math.floor(result) : Date.now()
  }
  const result = Number(value)
  return Number.isFinite(result) && result >= 0 ? Math.floor(result) : Date.now()
}

function positiveInterval (value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return RECIPE_RUNTIME_INTERVAL_MS
  return Math.max(1000, Math.floor(number))
}

function resolveStorage (storage) {
  if (storage === null) return null
  if (storage && (typeof storage.getItem === 'function' || typeof storage.get === 'function')) return storage
  return browserStorage('localStorage')
}

function resolveNowOption (now) {
  if (typeof now === 'function') return now
  if (typeof now === 'number' && Number.isFinite(now)) return () => now
  return Date.now
}

function isHiddenSource (visibility, doc) {
  const source = visibility && (typeof visibility === 'object' || typeof visibility === 'string')
    ? visibility
    : null
  if (typeof source === 'string') return source.toLowerCase() === 'hidden'
  if (source && typeof source.visibilityState === 'string') return source.visibilityState === 'hidden'
  if (source && typeof source.hidden === 'boolean') return source.hidden
  if (source && typeof source.isHidden === 'boolean') return source.isHidden
  if (doc && typeof doc.visibilityState === 'string') return doc.visibilityState === 'hidden'
  if (doc && typeof doc.hidden === 'boolean') return doc.hidden
  return false
}

function visibilityTarget (visibility, doc) {
  if (visibility && typeof visibility.addEventListener === 'function') return visibility
  if (doc && typeof doc.addEventListener === 'function') return doc
  return null
}

function normalizeAssetKey (value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : ''
}

function numericValue (value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  if (value && typeof value === 'object') {
    for (const key of ['usd', 'value', 'amount', 'price', 'balance']) {
      if (value[key] !== undefined && value[key] !== null) {
        const nested = numericValue(value[key])
        if (nested !== null) return nested
      }
    }
  }
  return null
}

async function fetchPriceSnapshot (fetchImpl) {
  if (typeof fetchImpl !== 'function') return null
  const response = await fetchImpl(PRICE_URL, {
    method: 'GET',
    headers: { accept: 'application/json' },
    credentials: 'omit'
  })
  if (!response) return null
  if (response.ok === false) return null
  let data = response
  if (typeof response.json === 'function') data = await response.json()
  else if (response.data !== undefined) data = response.data
  if (!data || typeof data !== 'object') return null
  const hive = numericValue(data.hive?.usd ?? data.hive?.price ?? data.hive)
  const hbd = numericValue(data.hive_dollar?.usd ?? data.hive_dollar?.price ?? data.hbd?.usd ?? data.hive_dollar)
  const prices = {}
  if (hive !== null && hive > 0) prices.HIVE = hive
  if (hbd !== null && hbd > 0) prices.HBD = hbd
  return Object.keys(prices).length ? { prices } : null
}

function requiredAssets (rules) {
  const assets = new Set()
  for (const rule of rules) {
    const type = rule?.trigger?.type
    if (type !== 'price' && type !== 'balance') continue
    const asset = normalizeAssetKey(rule.trigger.params?.asset)
    if (asset) assets.add(asset)
  }
  return assets
}

function eventsFromSnapshot (snapshot, rules) {
  if (!snapshot) return []
  if (typeof snapshot === 'string') {
    try { snapshot = JSON.parse(snapshot) } catch { return [] }
  }
  const events = []
  const seenKeys = new Set()
  const push = event => {
    if (!event || typeof event !== 'object' || typeof event.type !== 'string' || !event.type.trim()) return
    const key = event.key || event.eventKey || event.id
    if (key !== undefined && key !== null) {
      if (seenKeys.has(String(key))) return
      seenKeys.add(String(key))
    }
    events.push(event)
  }
  if (Array.isArray(snapshot)) {
    for (const event of snapshot) push(event)
    return events
  }
  if (!snapshot || typeof snapshot !== 'object') return events
  if (Array.isArray(snapshot.events)) {
    for (const event of snapshot.events) push(event)
  }
  if (typeof snapshot.now === 'number' && Number.isFinite(snapshot.now)) {
    // The snapshot's timestamp is used by callers; individual events should
    // carry their own key/time when supplied.
  }

  const assets = requiredAssets(rules)
  const account = typeof snapshot.account === 'string' ? snapshot.account : undefined
  const priceSource = snapshot.prices && typeof snapshot.prices === 'object'
    ? snapshot.prices
    : (snapshot.price && typeof snapshot.price === 'object' ? snapshot.price : null)
  if (priceSource) {
    const changeSource = snapshot.changePercent && typeof snapshot.changePercent === 'object'
      ? snapshot.changePercent
      : (snapshot.changes && typeof snapshot.changes === 'object' ? snapshot.changes : null)
    for (const rawAsset of Object.keys(priceSource)) {
      const asset = normalizeAssetKey(rawAsset)
      if (!asset || !assets.has(asset)) continue
      const value = numericValue(priceSource[rawAsset])
      if (value === null || value <= 0) continue
      const event = { type: 'price', asset, value, price: value }
      if (changeSource) {
        const change = numericValue(changeSource[rawAsset] ?? changeSource[asset])
        if (change !== null) event.changePercent = change
      }
      push(event)
    }
  }

  const balanceSource = snapshot.balances && typeof snapshot.balances === 'object'
    ? snapshot.balances
    : (snapshot.balance && typeof snapshot.balance === 'object' ? snapshot.balance : null)
  if (balanceSource) {
    for (const rawAsset of Object.keys(balanceSource)) {
      const asset = normalizeAssetKey(rawAsset)
      if (!asset || !assets.has(asset)) continue
      const amount = numericValue(balanceSource[rawAsset])
      if (amount === null || amount < 0) continue
      const event = { type: 'balance', asset, amount, value: amount }
      if (account) event.account = account
      push(event)
    }
  }
  return events
}

function safeStorageGetSnapshot (resolvedStorage) {
  try {
    if (!resolvedStorage) return null
    return readStoredJson(resolvedStorage, 'banksia.recipeSnapshot.v1', null)
  } catch {
    return null
  }
}

function emptyPollResult (reason, extra = {}) {
  return {
    ok: true,
    reason,
    matched: 0,
    fired: [],
    actions: [],
    skipped: [],
    ...extra
  }
}

export function createRecipeRuntime (options = {}) {
  const opts = options && typeof options === 'object' ? options : {}
  const intervalMs = positiveInterval(opts.intervalMs ?? RECIPE_RUNTIME_INTERVAL_MS)
  const fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : null
  const provider = typeof opts.provider === 'function'
    ? opts.provider
    : (typeof opts.snapshotProvider === 'function'
        ? opts.snapshotProvider
        : (typeof opts.getSnapshot === 'function' ? opts.getSnapshot : null))
  const storage = opts.storage
  const explicitVisibility = opts.visibility !== undefined ? opts.visibility : null
  const explicitWin = opts.win || opts.window || null
  const explicitDoc = opts.doc || opts.document || null
  const nowFn = resolveNowOption(opts.now)
  const immediate = opts.immediate === true
  const onResult = typeof opts.onResult === 'function' ? opts.onResult : null
  const onError = typeof opts.onError === 'function' ? opts.onError : null
  const onStorageChange = typeof opts.onStorageChange === 'function' ? opts.onStorageChange : null
  const onRecipeEvent = typeof opts.onRecipeEvent === 'function' ? opts.onRecipeEvent : null

  let running = false
  let startGeneration = 0
  let intervalHandle = null
  let pollInFlight = false
  let lastResult = null
  let manualSequence = 0

  const getWin = () => explicitWin || (typeof window !== 'undefined' ? window : null)
  const getDoc = () => explicitDoc || (typeof document !== 'undefined' ? document : null)
  const resolvedStorage = () => resolveStorage(storage)

  function hidden () {
    return isHiddenSource(explicitVisibility !== null ? explicitVisibility : null, getDoc())
  }

  function tick () {
    if (!running) return
    poll('interval').catch(() => {})
  }

  function clearTimer () {
    if (intervalHandle !== null && intervalHandle !== undefined) {
      try { clearInterval(intervalHandle) } catch {}
      intervalHandle = null
    }
  }

  function schedule () {
    clearTimer()
    if (!running || hidden()) return
    intervalHandle = setInterval(tick, intervalMs)
  }

  async function getSnapshot (enabledRules, at) {
    if (provider) {
      const result = await provider({
        rules: enabledRules,
        fetchImpl,
        storage: resolvedStorage(),
        now: at
      })
      if (result !== undefined && result !== null) return result
    }
    if (fetchImpl) {
      const needsPrice = enabledRules.some(rule => rule.trigger?.type === 'price')
      if (needsPrice) return fetchPriceSnapshot(fetchImpl)
    }
    const cached = safeStorageGetSnapshot(resolvedStorage())
    return cached || null
  }

  async function poll (source = 'manual') {
    if (hidden()) return emptyPollResult('hidden', { source })
    if (pollInFlight) return emptyPollResult('inflight', { source })
    pollInFlight = true
    const session = running ? startGeneration : null
    const at = finiteNow(nowFn)
    try {
      const resolved = resolvedStorage()
      const state = resolved ? readRecipesState(resolved, { now: at }) : { rules: [] }
      const enabledRules = (state.rules || []).filter(rule => rule.enabled !== false)
      if (!enabledRules.length) {
        const result = emptyPollResult('no-rules', { source })
        lastResult = result
        return result
      }
      const snapshot = await getSnapshot(enabledRules, at)
      if (!running && session !== null) return emptyPollResult('stopped', { source })
      if (!snapshot) {
        const result = emptyPollResult('no-source', { source })
        lastResult = result
        return result
      }
      const events = eventsFromSnapshot(snapshot, enabledRules)
      if (!events.length) {
        const result = emptyPollResult('no-events', { source })
        lastResult = result
        return result
      }
      const aggregate = {
        ok: true,
        reason: null,
        source,
        events: events.length,
        matched: 0,
        fired: [],
        actions: [],
        skipped: []
      }
      for (const event of events) {
        if (!running && session !== null) return emptyPollResult('stopped', { source })
        const result = runRecipes({
          rules: enabledRules,
          event,
          now: finiteNow(nowFn),
          storage: resolvedStorage(),
          NotificationImpl: opts.NotificationImpl
        })
        if (!result || result.ok === false) {
          aggregate.ok = false
          aggregate.error = result?.error || 'recipe-run-failed'
          continue
        }
        aggregate.matched += result.matched || 0
        if (Array.isArray(result.fired)) aggregate.fired.push(...result.fired)
        if (Array.isArray(result.actions)) aggregate.actions.push(...result.actions)
        if (Array.isArray(result.skipped)) aggregate.skipped.push(...result.skipped)
      }
      lastResult = aggregate
      if (onResult) {
        try { onResult(aggregate) } catch {}
      }
      return aggregate
    } catch (error) {
      const message = error && error.message ? error.message : String(error)
      const result = {
        ok: false,
        reason: 'error',
        source,
        error: message,
        matched: 0,
        fired: [],
        actions: [],
        skipped: []
      }
      lastResult = result
      if (onError) {
        try { onError(error) } catch {}
      }
      return result
    } finally {
      pollInFlight = false
    }
  }

  function handleEvent (event) {
    const at = finiteNow(nowFn)
    try {
      const result = runRecipes({
        event,
        now: at,
        storage: resolvedStorage(),
        NotificationImpl: opts.NotificationImpl
      })
      lastResult = result
      if (onRecipeEvent) {
        try { onRecipeEvent(event, result) } catch {}
      }
      return result
    } catch (error) {
      const message = error && error.message ? error.message : String(error)
      const result = { ok: false, error: message, matched: 0, fired: [], actions: [], skipped: [] }
      lastResult = result
      if (onError) {
        try { onError(error) } catch {}
      }
      return result
    }
  }

  let suppressOwnEvent = false

  function dispatchRecipeEvent (event, win) {
    if (!win || typeof win.dispatchEvent !== 'function') return false
    try {
      if (typeof CustomEvent === 'function') {
        win.dispatchEvent(new CustomEvent(RECIPE_EVENT_NAME, { detail: event }))
        return true
      }
      if (typeof Event === 'function') {
        const created = new Event(RECIPE_EVENT_NAME)
        created.detail = event
        win.dispatchEvent(created)
        return true
      }
    } catch {}
    return false
  }

  function emitRecipeEvent (event) {
    if (!event || typeof event !== 'object') {
      return { ok: false, error: 'invalid-event', matched: 0, fired: [], actions: [], skipped: [] }
    }
    const win = getWin()
    if (win) {
      suppressOwnEvent = true
      try {
        dispatchRecipeEvent(event, win)
      } finally {
        suppressOwnEvent = false
      }
    }
    return handleEvent(event)
  }

  function triggerManual (recipeId) {
    const id = typeof recipeId === 'string' ? recipeId.trim() : ''
    if (!id) {
      return { ok: false, error: 'invalid-recipe-id', matched: 0, fired: [], actions: [], skipped: [] }
    }
    const at = finiteNow(nowFn)
    manualSequence += 1
    return emitRecipeEvent({
      type: 'manual',
      recipeId: id,
      key: 'manual:' + id + ':' + at.toString(36) + ':' + manualSequence.toString(36),
      at
    })
  }

  const onStorage = event => {
    if (!running) return
    if (event && event.key && event.key !== RECIPES_STORAGE_KEY && event.key !== RECIPE_INBOX_KEY) return
    if (onStorageChange) {
      try {
        const resolved = resolvedStorage()
        const state = resolved ? readRecipesState(resolved, { now: finiteNow(nowFn) }) : { rules: [] }
        onStorageChange(state, event)
      } catch {}
    }
    if ((!event || !event.key || event.key === RECIPES_STORAGE_KEY) && !hidden()) {
      poll('storage').catch(() => {})
    }
  }

  const onCustomRecipeEvent = event => {
    if (!running || suppressOwnEvent) return
    const detail = event && event.detail !== undefined ? event.detail : event
    handleEvent(detail)
  }

  function onVisibilityChange () {
    if (!running) return
    if (hidden()) {
      clearTimer()
      return
    }
    schedule()
    poll('visibility').catch(() => {})
  }

  function attachListeners () {
    const win = getWin()
    if (win && typeof win.addEventListener === 'function') {
      win.addEventListener('storage', onStorage)
      win.addEventListener(RECIPE_EVENT_NAME, onCustomRecipeEvent)
    }
    const target = visibilityTarget(explicitVisibility, getDoc())
    if (target) target.addEventListener('visibilitychange', onVisibilityChange)
    return { win, target }
  }

  function detachListeners (listeners) {
    const win = listeners?.win || getWin()
    if (win && typeof win.removeEventListener === 'function') {
      win.removeEventListener('storage', onStorage)
      win.removeEventListener(RECIPE_EVENT_NAME, onCustomRecipeEvent)
    }
    const target = listeners?.target || visibilityTarget(explicitVisibility, getDoc())
    if (target && typeof target.removeEventListener === 'function') {
      target.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }

  let listeners = null

  function start () {
    if (running) return api
    running = true
    startGeneration += 1
    listeners = attachListeners()
    schedule()
    if (immediate && !hidden()) {
      poll('start').catch(() => {})
    }
    return api
  }

  function stop () {
    if (!running) return api
    running = false
    startGeneration += 1
    clearTimer()
    detachListeners(listeners)
    listeners = null
    return api
  }

  const api = {
    start,
    stop,
    poll,
    emitRecipeEvent,
    triggerManual,
    isRunning: () => running,
    isHidden: hidden,
    getLastResult: () => lastResult,
    intervalMs
  }
  return api
}

export function emitRecipeEvent (event, { target, win } = {}) {
  const host = target || win || null
  if (!host || typeof host.dispatchEvent !== 'function') return false
  try {
    if (typeof CustomEvent === 'function') {
      host.dispatchEvent(new CustomEvent(RECIPE_EVENT_NAME, { detail: event }))
      return true
    }
    if (typeof Event === 'function') {
      const created = new Event(RECIPE_EVENT_NAME)
      created.detail = event
      host.dispatchEvent(created)
      return true
    }
  } catch {}
  return false
}
