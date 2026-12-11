// Trade candles and indicator helpers.

import { numberOrNull } from './marketFormat'

export function chooseCandleBucket (rangeMs) {
  if (rangeMs <= 60 * 60 * 1000) return 60 * 1000
  if (rangeMs <= 6 * 60 * 60 * 1000) return 5 * 60 * 1000
  if (rangeMs <= 24 * 60 * 60 * 1000) return 15 * 60 * 1000
  if (rangeMs <= 72 * 60 * 60 * 1000) return 60 * 60 * 1000
  return 4 * 60 * 60 * 1000
}

export function tradeTime (trade) {
  const raw = String(trade?.date || '')
  if (!raw) return NaN
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(raw) ? raw : raw + 'Z')
}

/** Aggregate recent trades into OHLC candles with volume. */
export function tradeCandles (trades = [], { rangeMs = 24 * 60 * 60 * 1000, bucketMs = null, now = Date.now() } = {}) {
  const rows = (Array.isArray(trades) ? trades : [])
    .map(trade => ({ ...trade, ts: tradeTime(trade) }))
    .filter(trade => Number.isFinite(trade.ts) && Number(trade.price) > 0)
    .sort((a, b) => a.ts - b.ts)
  if (!rows.length) return []

  const span = rangeMs === 'all' ? rows[rows.length - 1].ts - rows[0].ts + 1 : Number(rangeMs)
  const start = rangeMs === 'all' ? rows[0].ts : Number(now) - span
  const filtered = rows.filter(trade => trade.ts >= start && trade.ts <= Number(now) + 1)
  const bucket = bucketMs || chooseCandleBucket(span)
  const candles = new Map()

  for (const trade of filtered) {
    const time = Math.floor(trade.ts / bucket) * bucket
    let candle = candles.get(time)
    if (!candle) {
      candle = {
        time,
        open: Number(trade.price),
        high: Number(trade.price),
        low: Number(trade.price),
        close: Number(trade.price),
        hive: 0,
        hbd: 0,
        trades: 0
      }
      candles.set(time, candle)
    }
    const price = Number(trade.price)
    candle.high = Math.max(candle.high, price)
    candle.low = Math.min(candle.low, price)
    candle.close = price
    candle.hive += Number(trade.hive) || 0
    candle.hbd += Number(trade.hbd) || 0
    candle.trades += 1
  }

  return [...candles.values()].sort((a, b) => a.time - b.time)
}

/** Exponential moving average aligned to the input closes. */
export function emaSeries (values = [], period = 20) {
  const rows = (Array.isArray(values) ? values : []).map(Number).filter(Number.isFinite)
  if (!rows.length) return []
  const k = 2 / (Math.max(1, period) + 1)
  let ema = rows[0]
  return rows.map((value, index) => {
    if (index === 0) return ema
    ema = value * k + ema * (1 - k)
    return ema
  })
}

/** Wilder's RSI from a close series. */
export function rsiSeries (values = [], period = 14) {
  const rows = (Array.isArray(values) ? values : []).map(Number).filter(Number.isFinite)
  if (rows.length < 2) return []
  const result = [null]
  let gain = 0
  let loss = 0
  for (let index = 1; index < rows.length; index += 1) {
    const diff = rows[index] - rows[index - 1]
    const up = Math.max(0, diff)
    const down = Math.max(0, -diff)
    if (index <= period) {
      gain += up
      loss += down
      result.push(index === period ? 100 - 100 / (1 + gain / (loss || 1e-9)) : null)
    } else {
      gain = (gain * (period - 1) + up) / period
      loss = (loss * (period - 1) + down) / period
      result.push(100 - 100 / (1 + gain / (loss || 1e-9)))
    }
  }
  return result
}

/** Heuristic market pulse. Not advice; it only describes recent flow. */
export function marketPulse ({ trades = [], book = { asks: [], bids: [] }, stats = {} } = {}) {
  const rows = (Array.isArray(trades) ? trades : [])
    .filter(trade => Number(trade.price) > 0)
    .map(trade => ({ ...trade, ts: tradeTime(trade) }))
    .filter(trade => Number.isFinite(trade.ts))
    .sort((a, b) => a.ts - b.ts)
  const cutoff = rows.length ? Math.max(rows[rows.length - 1].ts - 24 * 60 * 60 * 1000, rows[0].ts) : 0
  const recent = rows.filter(trade => trade.ts >= cutoff)
  const hive = recent.reduce((sum, trade) => sum + (Number(trade.hive) || 0), 0)
  const hbd = recent.reduce((sum, trade) => sum + (Number(trade.hbd) || 0), 0)
  const buyHive = recent.filter(trade => trade.side === 'buy').reduce((sum, trade) => sum + (Number(trade.hive) || 0), 0)
  const sellHive = recent.filter(trade => trade.side === 'sell').reduce((sum, trade) => sum + (Number(trade.hive) || 0), 0)
  const flow = hive > 0 ? (buyHive - sellHive) / hive : null
  const vwap = hive > 0 ? hbd / hive : null
  const mid = numberOrNull(stats.mid)
  const spreadPct = numberOrNull(stats.spreadPercent)

  let bidDepth = 0
  let askDepth = 0
  if (mid) {
    for (const level of book?.bids || []) {
      if (Number(level.price) >= mid * 0.98) bidDepth += Number(level.hive) || 0
    }
    for (const level of book?.asks || []) {
      if (Number(level.price) <= mid * 1.02) askDepth += Number(level.hive) || 0
    }
  }
  const imbalance = bidDepth + askDepth > 0 ? (bidDepth - askDepth) / (bidDepth + askDepth) : null

  const candles = tradeCandles(recent, { rangeMs: 'all' })
  const closes = candles.map(candle => candle.close)
  const ema = emaSeries(closes, 20)
  const rsi = rsiSeries(closes, 14)
  const emaNow = ema.length ? ema[ema.length - 1] : null
  const rsiNow = rsi.length ? rsi[rsi.length - 1] : null
  const returns = closes.slice(1).map((close, index) => (close - closes[index]) / closes[index])
  const mean = returns.length ? returns.reduce((sum, value) => sum + value, 0) / returns.length : 0
  const variance = returns.length ? returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / returns.length : 0
  const volatility = Math.sqrt(variance) * 100

  let score = 0
  if (flow !== null) score += flow * 2
  if (imbalance !== null) score += imbalance
  if (emaNow && mid) score += (mid >= emaNow ? 0.5 : -0.5)
  if (rsiNow !== null) score += rsiNow >= 60 ? 0.5 : rsiNow <= 40 ? -0.5 : 0
  const bias = score > 0.6 ? 'bullish' : score < -0.6 ? 'bearish' : 'neutral'

  return {
    vwap,
    low: recent.length ? Math.min(...recent.map(trade => Number(trade.price))) : null,
    high: recent.length ? Math.max(...recent.map(trade => Number(trade.price))) : null,
    tradeCount: recent.length,
    buyHive,
    sellHive,
    flow,
    imbalance,
    spreadPct,
    volatility,
    ema: emaNow,
    rsi: rsiNow,
    score,
    bias
  }
}

/**
 * A symmetric grid around the mid. Sizes are per level; the plan reports the
 * HBD and HIVE needed and the profit from one buy→sell step.
 */
