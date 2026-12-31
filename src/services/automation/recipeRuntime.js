// Runtime for declarative local automation recipes.
//
// The runtime only collects events and hands them to runRecipes. It has no
// queue, signing, transfer or broadcast path and never throws unhandled
// network/storage errors.

import { browserStorage, readStoredJson, storageSetJson } from '../../utils/storage'
import { DEFAULT_HIVE_ENGINE_NODE } from '../hive/hiveNodes'
import {
  RECIPES_STORAGE_KEY,
  RECIPE_INBOX_KEY,
  readRecipesState,
  runRecipes
} from './recipes'

export const RECIPE_EVENT_NAME = 'banksia:recipe-event'
export const RECIPE_RUNTIME_INTERVAL_MS = 60000
export const RECIPE_RUNTIME_STATE_KEY = 'banksia.recipeRuntime.v1'
const MAX_RUNTIME_OBSERVATIONS = 200

const PRICE_URL = 'https://api.coingecko.com/api/v3/simple/price?ids=hive,hive_dollar&vs_currencies=usd'
const HIVE_ENGINE_CONTRACTS_URL = DEFAULT_HIVE_ENGINE_NODE.replace(/\/+$/, '') + '/contracts'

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

function heSymbolsFromRules (rules) {
  const symbols = new Set()
  for (const rule of Array.isArray(rules) ? rules : []) {
    if (rule?.trigger?.type !== 'price') continue
    const asset = normalizeAssetKey(rule.trigger.params?.asset)
    if (!asset.startsWith('HE:')) continue
    const symbol = asset.slice(3)
    if (symbol) symbols.add(symbol)
  }
  return [...symbols]
}

async function fetchCoinGeckoSnapshot (fetchImpl) {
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

async function fetchHiveEngineMetrics (fetchImpl, symbols) {
  if (!symbols.length) return []
  const response = await fetchImpl(HIVE_ENGINE_CONTRACTS_URL, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    credentials: 'omit',
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'find',
      params: {
        contract: 'market',
        table: 'metrics',
        query: { symbol: { $in: symbols } },
        limit: 1000,
        offset: 0,
        indexes: []
      }
    })
  })
  if (!response) return []
  if (response.ok === false) return []
  let data = response
  if (typeof response.json === 'function') data = await response.json()
  else if (response.data !== undefined) data = response.data
  if (Array.isArray(data)) return data
  return Array.isArray(data?.result) ? data.result : []
}

function hePriceInUsd (metric, symbol, hiveUsd, hbdUsd) {
  if (symbol === 'SWAP.HIVE') return hiveUsd
  const last = numericValue(metric?.lastPrice)
  if (last === null || last <= 0) return null
  const quote = String(metric?.quote || 'SWAP.HIVE').toUpperCase()
  if (quote.includes('HBD')) {
    const hbd = hbdUsd !== null && hbdUsd > 0 ? hbdUsd : 1
    return last * hbd
  }
  return hiveUsd !== null && hiveUsd > 0 ? last * hiveUsd : null
}

function heChangePercent (metric) {
  const direct = numericValue(metric?.priceChangePercent ?? metric?.change24h)
  if (direct !== null) return direct
  const last = numericValue(metric?.lastPrice)
  const previous = numericValue(metric?.lastDayPrice)
  if (last === null || previous === null || previous <= 0) return null
  return ((last - previous) / previous) * 100
}

async function fetchPriceSnapshot (fetchImpl, heSymbols = []) {
  if (typeof fetchImpl !== 'function') return null
  const symbols = Array.isArray(heSymbols) ? heSymbols : []
  if (!symbols.length) return fetchCoinGeckoSnapshot(fetchImpl)
  const [coinResult, engineResult] = await Promise.allSettled([
    fetchCoinGeckoSnapshot(fetchImpl),
    fetchHiveEngineMetrics(fetchImpl, symbols)
  ])
  if (coinResult.status === 'rejected') throw coinResult.reason
  const base = coinResult.value
  if (!base) return null
  if (engineResult.status !== 'fulfilled') return base
  const prices = { ...base.prices }
  const changePercent = {}
  const hiveUsd = base.prices.HIVE ?? null
  const hbdUsd = base.prices.HBD ?? null
  const bySymbol = new Map()
  for (const row of engineResult.value) {
    const symbol = String(row?.symbol || '').trim().toUpperCase()
    if (symbol) bySymbol.set(symbol, row)
  }
  for (const symbol of symbols) {
    const metric = bySymbol.get(symbol)
    const usd = hePriceInUsd(metric, symbol, hiveUsd, hbdUsd)
    if (usd === null || usd <= 0) continue
    const asset = 'HE:' + symbol
    prices[asset] = usd
    const change = heChangePercent(metric)
    if (change !== null) changePercent[asset] = change
  }
  return Object.keys(changePercent).length ? { prices, changePercent } : { prices }
}

function readRuntimeObservations (storage) {
  const raw = readStoredJson(storage, RECIPE_RUNTIME_STATE_KEY, null)
  const source = raw && typeof raw === 'object' && raw.observations && typeof raw.observations === 'object'
    ? raw.observations
    : null
  const out = {}
  if (!source) return out
  for (const [id, value] of Object.entries(source)) {
    if (!id || id.length > 120 || !value || typeof value !== 'object') continue
    if (typeof value.inside !== 'boolean') continue
    const cycle = Number(value.cycle)
    const updatedAt = Number(value.updatedAt)
    out[id] = {
      inside: value.inside,
      cycle: Number.isFinite(cycle) && cycle >= 0 ? Math.floor(cycle) : 0,
      signature: typeof value.signature === 'string' ? value.signature.slice(0, 240) : '',
      updatedAt: Number.isFinite(updatedAt) && updatedAt >= 0 ? updatedAt : 0
    }
  }
  return out
}

function writeRuntimeObservations (storage, observations, now) {
  if (!storage) return false
  const entries = Object.entries(observations)
    .sort((left, right) => (right[1]?.updatedAt || 0) - (left[1]?.updatedAt || 0))
    .slice(0, MAX_RUNTIME_OBSERVATIONS)
  return storageSetJson(storage, RECIPE_RUNTIME_STATE_KEY, {
    version: 1,
    updatedAt: now,
    observations: Object.fromEntries(entries)
  })
}

function eventsFromSnapshot (snapshot, rules, { observations = {}, now = Date.now() } = {}) {
  if (!snapshot) return { events: [], observations, changed: false }
  if (typeof snapshot === 'string') {
    try { snapshot = JSON.parse(snapshot) } catch { return { events: [], observations, changed: false } }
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
    return { events, observations, changed: false }
  }
  if (!snapshot || typeof snapshot !== 'object') return { events, observations, changed: false }
  if (Array.isArray(snapshot.events)) {
    for (const event of snapshot.events) push(event)
  }

  let changed = false
  const priceSource = snapshot.prices && typeof snapshot.prices === 'object'
    ? snapshot.prices
    : (snapshot.price && typeof snapshot.price === 'object' ? snapshot.price : null)
  if (priceSource) {
    const changeSource = snapshot.changePercent && typeof snapshot.changePercent === 'object'
      ? snapshot.changePercent
      : (snapshot.changes && typeof snapshot.changes === 'object' ? snapshot.changes : null)
    const prices = new Map()
    const changePercents = new Map()
    for (const rawAsset of Object.keys(priceSource)) {
      const asset = normalizeAssetKey(rawAsset)
      if (!asset) continue
      const value = numericValue(priceSource[rawAsset])
      if (value === null || value <= 0) continue
      prices.set(asset, value)
      if (changeSource) {
        const change = numericValue(changeSource[rawAsset] ?? changeSource[asset])
        if (change !== null) changePercents.set(asset, change)
      }
    }
    for (const rule of Array.isArray(rules) ? rules : []) {
      if (rule?.trigger?.type !== 'price' || typeof rule.id !== 'string' || !rule.id) continue
      const params = rule.trigger.params || {}
      const asset = normalizeAssetKey(params.asset)
      const threshold = numericValue(params.threshold)
      if (!asset || threshold === null || !prices.has(asset)) continue
      const value = prices.get(asset)
      const cross = params.direction === 'above' ? value >= threshold : value <= threshold
      const signature = asset + '|' + String(params.direction || '') + '|' + threshold
      const previous = observations[rule.id]
      const sameConfig = Boolean(previous && previous.signature === signature)
      const wasInside = sameConfig ? previous.inside === true : false
      let inside = wasInside
      let cycle = sameConfig ? previous.cycle || 0 : (previous?.cycle || 0)
      let touched = false
      if (!sameConfig) touched = true
      if (cross !== wasInside) {
        inside = cross
        if (cross) cycle += 1
        touched = true
      }
      if (touched) {
        observations[rule.id] = {
          inside,
          cycle,
          signature,
          updatedAt: now
        }
        changed = true
      }
      if (cross && !wasInside) {
        const event = {
          key: 'price:' + rule.id + ':' + now.toString(36) + ':' + cycle.toString(36) + ':' + Math.round(value * 1e8).toString(36),
          at: now,
          type: 'price',
          asset,
          value,
          price: value,
          recipeId: rule.id
        }
        const change = changePercents.get(asset)
        if (change !== undefined) event.changePercent = change
        push(event)
      }
    }
  }
  return { events, observations, changed }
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
      if (needsPrice) return fetchPriceSnapshot(fetchImpl, heSymbolsFromRules(enabledRules))
    }
    return null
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
      const observations = readRuntimeObservations(resolved)
      const crossing = eventsFromSnapshot(snapshot, enabledRules, { observations, now: at })
      if (crossing.changed) writeRuntimeObservations(resolved, crossing.observations, at)
      const events = crossing.events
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

export function bindRecipeRuntimeLifecycle (runtime, win = typeof window !== 'undefined' ? window : null) {
  if (!runtime || !win || typeof win.addEventListener !== 'function') return () => {}
  const onPageHide = event => {
    if (event?.persisted) return
    runtime.stop()
  }
  const onPageShow = event => {
    if (!runtime) return
    if (event?.persisted || !runtime.isRunning()) runtime.start()
  }
  win.addEventListener('pagehide', onPageHide)
  win.addEventListener('pageshow', onPageShow)
  return () => {
    if (typeof win.removeEventListener !== 'function') return
    win.removeEventListener('pagehide', onPageHide)
    win.removeEventListener('pageshow', onPageShow)
  }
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
