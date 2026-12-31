import { hive } from './hive/hive'

const CACHE_TTL = 60 * 1000
let cache = null
let inflight = null

async function fromCoinGecko () {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=hive,hive_dollar&vs_currencies=usd,btc&include_24hr_change=true',
      { signal: controller.signal }
    )
    if (!res.ok) throw new Error('CoinGecko HTTP ' + res.status)
    const data = await res.json()
    if (!data?.hive?.usd) throw new Error('CoinGecko returned no HIVE price')
    return data
  } finally {
    clearTimeout(timeout)
  }
}

async function fromHiveMedian (medianSource) {
  // HBD is pegged to USD, so median price (HBD per HIVE) is a usable USD price.
  const median = medianSource
    ? await medianSource
    : await hive.api.getCurrentMedianHistoryPriceAsync()
  const price = parseFloat(median.base) / parseFloat(median.quote)
  return {
    hive: { usd: price, btc: null, usd_24h_change: null },
    hive_dollar: { usd: 1, btc: null, usd_24h_change: null }
  }
}

export async function getHivePrices ({ maxAge = CACHE_TTL } = {}) {
  const snapshot = await getHivePricesSnapshot({ maxAge })
  return snapshot.value
}

/**
 * The same read as `getHivePrices` plus the source. Callers that need to know
 * whether a quote is genuinely external (CoinGecko) or the median fallback use
 * this; `getHivePrices` keeps returning the plain value for existing callers.
 */
export async function getHivePricesSnapshot ({ maxAge = CACHE_TTL, median } = {}) {
  if (cache && Date.now() - cache.at < maxAge) return cache
  // Dashboard widgets mount together and each asks for prices. Share one
  // request instead of hitting CoinGecko (and its per-IP rate limit) N times.
  if (!inflight) {
    inflight = (async () => {
      let value
      let source
      try {
        value = await fromCoinGecko()
        source = 'coingecko'
      } catch {
        value = await fromHiveMedian(median)
        source = 'hive-median'
      }
      cache = { at: Date.now(), value, source }
      return cache
    })().finally(() => { inflight = null })
  }
  return inflight
}

/** Test helper: drop the memoised price cache. */
export function resetHivePricesCache () {
  cache = null
  inflight = null
}

const CHART_TTL = 10 * 60 * 1000
const CHART_DAYS = [7, 30, 90]
const chartCache = new Map()
const chartInflight = new Map()

/** Clamp a requested history window to a CoinGecko daily bucket. */
export function normaliseChartDays (days) {
  const number = Number(days)
  if (CHART_DAYS.includes(number)) return number
  return number > 30 ? 90 : number > 7 ? 30 : 7
}

/**
 * Normalise CoinGecko's `market_chart` response into `{ at, usd }` points.
 * Bad rows are dropped rather than interpolated; callers can decide whether
 * an empty series is still useful.
 */
export function normaliseMarketChart (payload) {
  const rows = Array.isArray(payload?.prices) ? payload.prices : []
  const points = []
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 2) continue
    const at = Number(row[0])
    const usd = Number(row[1])
    if (!Number.isFinite(at) || at <= 0 || !Number.isFinite(usd) || usd <= 0) continue
    points.push({ at, usd })
  }
  return points.sort((a, b) => a.at - b.at)
}

/**
 * Daily HIVE price history for the portfolio-trend widget. Cached per window
 * for ten minutes so switching dashboards does not re-hit CoinGecko. Throws on
 * failure; the caller keeps its local snapshots and shows a degraded state.
 */
export async function getHivePriceHistory ({ days = 30, force = false } = {}) {
  const windowDays = normaliseChartDays(days)
  const cached = chartCache.get(windowDays)
  if (!force && cached && Date.now() - cached.at < CHART_TTL) return cached.value
  if (chartInflight.has(windowDays)) return chartInflight.get(windowDays)

  const promise = (async () => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)
    try {
      const res = await fetch(
        'https://api.coingecko.com/api/v3/coins/hive/market_chart?vs_currency=usd&days=' +
          encodeURIComponent(windowDays),
        { signal: controller.signal }
      )
      if (!res.ok) throw new Error('CoinGecko HTTP ' + res.status)
      const points = normaliseMarketChart(await res.json())
      if (points.length < 2) throw new Error('CoinGecko returned no usable history')
      const value = { days: windowDays, points, source: 'coingecko' }
      chartCache.set(windowDays, { at: Date.now(), value })
      return value
    } finally {
      clearTimeout(timeout)
    }
  })().finally(() => { chartInflight.delete(windowDays) })

  chartInflight.set(windowDays, promise)
  return promise
}

const HISTORICAL_TTL = 10 * 60 * 1000
const HISTORICAL_MAX_DAYS = 365
const HISTORICAL_MAX_GAP_MS = 36 * 60 * 60 * 1000
const historicalCache = new Map()
const historicalInflight = new Map()

/** Clamp a historical request to CoinGecko's free one-year daily window. */
export function normaliseHistoricalDays (days) {
  const number = Number(days)
  if (!Number.isFinite(number) || number <= 0) return HISTORICAL_MAX_DAYS
  return Math.max(1, Math.min(HISTORICAL_MAX_DAYS, Math.round(number)))
}

async function fetchMarketChartSeries (coinId, days) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12000)
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/coins/' + encodeURIComponent(coinId) +
        '/market_chart?vs_currency=usd&days=' + encodeURIComponent(days),
      { signal: controller.signal }
    )
    if (!res.ok) throw new Error('CoinGecko HTTP ' + res.status)
    const points = normaliseMarketChart(await res.json())
    if (points.length < 2) throw new Error('CoinGecko returned no usable history for ' + coinId)
    return points
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * Daily USD history for HIVE and HBD, used to value ledger events at their
 * transaction date. Partial success is returned so a failed HBD series does
 * not discard usable HIVE prices; `missing` names unavailable assets.
 */
export async function getHiveHistoricalPrices ({ days = HISTORICAL_MAX_DAYS, force = false } = {}) {
  const windowDays = normaliseHistoricalDays(days)
  const cached = historicalCache.get(windowDays)
  if (!force && cached && Date.now() - cached.at < HISTORICAL_TTL) return cached.value
  if (historicalInflight.has(windowDays)) return historicalInflight.get(windowDays)

  const promise = (async () => {
    const [hiveResult, hbdResult] = await Promise.allSettled([
      fetchMarketChartSeries('hive', windowDays),
      fetchMarketChartSeries('hive_dollar', windowDays)
    ])
    const series = {}
    const missing = []
    if (hiveResult.status === 'fulfilled') series.HIVE = hiveResult.value
    else missing.push('HIVE')
    if (hbdResult.status === 'fulfilled') series.HBD = hbdResult.value
    else missing.push('HBD')
    if (!series.HIVE && !series.HBD) {
      const firstError = [hiveResult, hbdResult]
        .map(result => result.status === 'rejected' ? result.reason?.message : '')
        .find(Boolean)
      throw new Error(firstError || 'CoinGecko returned no usable historical prices')
    }
    const value = {
      days: windowDays,
      series,
      missing,
      source: 'coingecko',
      fetchedAt: Date.now()
    }
    historicalCache.set(windowDays, { at: Date.now(), value })
    return value
  })().finally(() => { historicalInflight.delete(windowDays) })

  historicalInflight.set(windowDays, promise)
  return promise
}

/**
 * Nearest daily USD price for an event asset. HP is valued as HIVE because HP
 * is staked HIVE; unsupported assets stay unpriced. Quotes more than 36 hours
 * away are rejected rather than silently using a stale HIVE price. HBD is a
 * USD pegged stablecoin, so when CoinGecko has no nearby market point (its
 * HBD series is thin) it falls back to the $1 peg, matching the spot quote
 * fallback in `fromHiveMedian`.
 */
export function findHistoricalPrice (history, asset, timestamp, { maxGapMs = HISTORICAL_MAX_GAP_MS } = {}) {
  const code = String(asset || '').trim().toUpperCase()
  const seriesName = code === 'HP' ? 'HIVE' : code
  if (seriesName !== 'HIVE' && seriesName !== 'HBD') return null
  const points = history && history.series && Array.isArray(history.series[seriesName])
    ? history.series[seriesName]
    : null
  const at = Number(timestamp)
  if (!points || !points.length || !Number.isFinite(at) || at <= 0) return null

  let lo = 0
  let hi = points.length - 1
  let before = -1
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (points[mid].at <= at) {
      before = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  if (before >= 0 && at - points[before].at <= maxGapMs) return points[before].usd
  const after = before + 1
  if (after < points.length && points[after].at - at <= maxGapMs) return points[after].usd
  if (seriesName === 'HBD') return 1
  return null
}

/** Test helper: drop the memoised chart cache. */
export function resetPriceHistoryCache () {
  chartCache.clear()
  chartInflight.clear()
  historicalCache.clear()
  historicalInflight.clear()
}
