// Market price analysis and ticket planning.
//
// Builds on the depth quotes in marketDepth; pure helpers only.

import { ceilAmount, floorAmount, formatAmount, numberOrNull, parseAssetAmount, roundAmount } from './marketFormat'
import { DEFAULT_SLIPPAGE_BPS, MAX_LADDER_LEVELS, MIN_ORDER_HIVE, depthQuote, depthQuoteForReceive, depthQuoteForSpend } from './marketDepth'

export function medianHivePrice (history) {
  const price = history?.current_median_history || history || null
  const base = parseAssetAmount(price?.base)
  const quote = parseAssetAmount(price?.quote)
  return quote > 0 ? base / quote : 0
}

/** Low, high and volume-weighted average across the recent trade sample. */
export function tradeRange (trades = []) {
  const rows = (Array.isArray(trades) ? trades : []).filter(trade => numberOrNull(trade?.price) > 0)
  if (rows.length === 0) return null
  let low = Infinity
  let high = 0
  let hive = 0
  let hbd = 0
  for (const trade of rows) {
    const price = Number(trade.price)
    const size = numberOrNull(trade.hive) || 0
    low = Math.min(low, price)
    high = Math.max(high, price)
    hive += size
    hbd += numberOrNull(trade.hbd) ?? price * size
  }
  return {
    low,
    high,
    vwap: hive > 0 ? hbd / hive : null,
    count: rows.length
  }
}

/** HBD per HIVE implied by the external HIVE and HBD dollar quotes. */
export function externalFairPrice ({ hiveUsd, hbdUsd } = {}) {
  const hive = numberOrNull(hiveUsd)
  const hbd = numberOrNull(hbdUsd) ?? 1
  if (!(hive > 0) || !(hbd > 0)) return null
  return hive / hbd
}

/** Percent difference from a reference price; positive means above it. */
export function premiumPercent (price, reference) {
  const value = numberOrNull(price)
  const base = numberOrNull(reference)
  if (!(value > 0) || !(base > 0)) return null
  return (value / base - 1) * 100
}

/** A padded price axis that always contains the live market markers. */
export function marketPriceBounds ({ stats = {}, range = null, fair = null } = {}) {
  const values = [stats.bestBid, stats.bestAsk, stats.mid, stats.latest, range?.low, range?.high, fair]
    .map(numberOrNull)
    .filter(value => value !== null && value > 0)
  if (values.length === 0) return { min: 0, max: 1 }
  const low = Math.min(...values)
  const high = Math.max(...values)
  const pad = Math.max((high - low) * 0.2, high * 0.005)
  return { min: Math.max(0, low - pad), max: high + pad }
}

/** Resting HIVE at equal-or-better prices; a new order joins behind it. */
export function queueAhead (book, side, price) {
  const value = numberOrNull(price)
  if (!(value > 0)) return 0
  const rows = side === 'buy' ? (book?.bids || []) : (book?.asks || [])
  return rows.reduce((total, level) => {
    const levelPrice = numberOrNull(level?.price)
    const size = numberOrNull(level?.hive) || 0
    if (levelPrice === null) return total
    const ahead = side === 'buy' ? levelPrice >= value - 1e-12 : levelPrice <= value + 1e-12
    return ahead ? total + size : total
  }, 0)
}

/**
 * A deliberately coarse fill signal. It uses only the live book and the recent
 * trade sample, so it says "likely" or "outside the range" rather than inventing
 * a precise probability.
 */
export function fillOutlook ({ side, price, stats = {}, book, range = null } = {}) {
  const value = numberOrNull(price)
  if (!(value > 0)) {
    return { key: 'none', label: 'Set a price', detail: 'Enter a price or pick a level.', tone: 'neutral' }
  }
  const bestAsk = numberOrNull(stats.bestAsk)
  const bestBid = numberOrNull(stats.bestBid)
  const marketable = side === 'buy'
    ? bestAsk !== null && value >= bestAsk - 1e-12
    : bestBid !== null && value <= bestBid + 1e-12
  if (marketable) {
    return {
      key: 'now',
      label: 'Fills immediately',
      detail: 'Crosses the spread against resting orders.',
      tone: 'positive'
    }
  }
  const outsideRange = range && (side === 'buy' ? value < range.low : value > range.high)
  if (outsideRange) {
    return {
      key: 'outside',
      label: 'Outside the recent range',
      detail: 'May sit unfilled until the market moves to you.',
      tone: 'negative'
    }
  }
  const insideSpread = bestBid !== null && bestAsk !== null && value > bestBid && value < bestAsk
  if (insideSpread) {
    return {
      key: 'inside',
      label: 'Inside the spread',
      detail: 'Best chance of filling soon without crossing.',
      tone: 'positive'
    }
  }
  const ahead = queueAhead(book, side, value)
  if (ahead > 0) {
    return {
      key: 'queued',
      label: 'Queued on the book',
      detail: formatAmount(ahead) + ' HIVE is ahead of you at this price.',
      tone: 'warning'
    }
  }
  return {
    key: 'best',
    label: 'Best price on your side',
    detail: 'You would lead the queue at this price.',
    tone: 'positive'
  }
}

/**
 * Translate an intent into the two amounts the chain needs. `limitPrice` is the
 * reference price before the slippage buffer; buys cap above it and sells floor
 * below it. The receive bound is rounded up so rounding can never relax the
 * price limit.
 */
export function orderPlan ({
  side = 'buy',
  intent = 'spend',
  amount,
  limitPrice,
  book,
  slippageBps = DEFAULT_SLIPPAGE_BPS
} = {}) {
  const buy = side === 'buy'
  const value = numberOrNull(amount)
  const base = numberOrNull(limitPrice)
  if (!(value > 0) || !(base > 0)) return null
  const bps = Math.max(0, numberOrNull(slippageBps) || 0)
  const limit = buy ? base * (1 + bps / 10000) : base * (1 - bps / 10000)
  if (!(limit > 0)) return null

  let amountToSell
  let minToReceive
  if (intent === 'receive') {
    minToReceive = floorAmount(value, 3)
    amountToSell = floorAmount(buy ? minToReceive * limit : minToReceive / limit, 3)
  } else {
    amountToSell = floorAmount(value, 3)
    minToReceive = ceilAmount(buy ? amountToSell / limit : amountToSell * limit, 3)
  }
  if (!(amountToSell > 0) || !(minToReceive > 0)) return null

  let quote
  if (intent === 'receive') {
    quote = buy
      ? depthQuote(book, 'buy', minToReceive, limit)
      : depthQuoteForReceive(book, 'sell', minToReceive, limit)
  } else {
    quote = buy
      ? depthQuoteForSpend(book, 'buy', amountToSell, limit)
      : depthQuote(book, 'sell', amountToSell, limit)
  }

  const expectedSpend = buy ? quote.hbd : quote.filled
  const expectedReceive = buy ? quote.filled : quote.hbd
  const hiveAmount = buy ? minToReceive : amountToSell
  const totalHbd = buy ? amountToSell : minToReceive

  return {
    side,
    intent,
    buy,
    limitPrice: limit,
    amountToSell,
    minToReceive,
    spendAsset: buy ? 'HBD' : 'HIVE',
    receiveAsset: buy ? 'HIVE' : 'HBD',
    hiveAmount,
    totalHbd,
    expectedSpend,
    expectedReceive,
    expectedAvg: quote.avgPrice,
    immediateHive: quote.filled,
    complete: quote.complete,
    levels: quote.levels.length,
    quote
  }
}

/** Resolve the reference price for "get it now" from the current book. */
export function nowPrice ({ side, intent, amount, book } = {}) {
  const value = numberOrNull(amount)
  if (!(value > 0)) return null
  let quote
  if (side === 'buy') {
    quote = intent === 'receive'
      ? depthQuote(book, 'buy', value)
      : depthQuoteForSpend(book, 'buy', value)
  } else {
    quote = intent === 'receive'
      ? depthQuoteForReceive(book, 'sell', value)
      : depthQuote(book, 'sell', value)
  }
  return quote && quote.worstPrice ? { price: quote.worstPrice, quote } : null
}

/** Pre-submit checks. Errors block; warnings need a second look. */
export function validateTicket ({
  side,
  price,
  amountToSell,
  minToReceive,
  balanceHive = 0,
  balanceHbd = 0,
  balanceSavingsHbd = 0,
  loggedIn = true,
  referencePrice = null,
  fatFingerPercent = 5,
  openOrders = []
} = {}) {
  const errors = []
  const warnings = []
  const limit = numberOrNull(price)
  const spend = numberOrNull(amountToSell)
  const receive = numberOrNull(minToReceive)

  if (!loggedIn) errors.push('Log in to trade.')
  if (!(limit > 0)) errors.push('Enter a price above zero.')
  if (!(spend > 0)) errors.push('Enter an amount above zero.')
  if (!(receive > 0)) errors.push('The order must receive something above zero.')

  const available = side === 'buy' ? Number(balanceHbd) : Number(balanceHive)
  if (spend > available + 1e-9) {
    errors.push(side === 'buy' ? 'Not enough HBD for this buy order.' : 'Not enough HIVE for this sell order.')
    if (side === 'buy' && Number(balanceSavingsHbd) >= spend - available) {
      warnings.push('HBD savings could cover the difference. Withdraw from savings first.')
    }
  }
  if (spend > 0 && spend < MIN_ORDER_HIVE) {
    errors.push('The amount is below the chain minimum of 0.001.')
  }
  if (referencePrice && limit > 0) {
    const drift = Math.abs((limit / referencePrice - 1) * 100)
    if (drift > fatFingerPercent) {
      warnings.push('This price is ' + drift.toFixed(1) + '% away from the current mid price.')
    }
  }
  const duplicate = (openOrders || []).find(order =>
    order?.side === side && Math.abs(Number(order.price) - limit) < 1e-9
  )
  if (duplicate) {
    warnings.push('You already have a ' + side + ' order at this price.')
  }

  return { valid: errors.length === 0, errors, warnings }
}

/** Equal-size stepped orders for working the book. */
export function ladderPlan ({ side = 'buy', levels = 3, totalHive = 0, startPrice = 0, stepPercent = 0.5 } = {}) {
  const count = Math.max(1, Math.min(MAX_LADDER_LEVELS, Math.round(Number(levels) || 1)))
  const total = numberOrNull(totalHive)
  const start = numberOrNull(startPrice)
  const step = Math.max(0, numberOrNull(stepPercent) || 0) / 100
  if (!(total > 0) || !(start > 0)) return []
  const size = total / count
  return Array.from({ length: count }, (_, index) => {
    const price = side === 'buy'
      ? start * (1 - step * index)
      : start * (1 + step * index)
    const hive = floorAmount(index === count - 1 ? total - size * index : size, 3)
    return {
      side,
      price: roundAmount(price, 6),
      hive,
      hbd: roundAmount(price * hive, 3)
    }
  }).filter(row => row.price > 0 && row.hive > 0)
}

/** One bid and one ask around the mid, with a simple inventory skew. */
export function bothSidesPlan ({ mid, spreadPercent = 1, sizeHive = 0, skewPercent = 0 } = {}) {
  const centre = numberOrNull(mid)
  const size = numberOrNull(sizeHive)
  const spread = Math.max(0, numberOrNull(spreadPercent) || 0) / 100
  const skew = Math.max(-50, Math.min(50, numberOrNull(skewPercent) || 0)) / 100
  if (!(centre > 0) || !(size > 0)) return null
  const bidPrice = centre * (1 - spread / 2) * (1 - skew / 2)
  const askPrice = centre * (1 + spread / 2) * (1 - skew / 2)
  const matched = size
  const capture = (askPrice - bidPrice) * matched
  return {
    mid: centre,
    bid: { price: roundAmount(bidPrice, 6), hive: roundAmount(size, 3) },
    ask: { price: roundAmount(askPrice, 6), hive: roundAmount(size, 3) },
    capture: roundAmount(capture, 3),
    capturePercent: roundAmount((capture / (centre * size)) * 100, 3),
    skew
  }
}

/** Liquid inventory plus what open orders still owe or will deliver. */
export function inventorySummary ({ account = {}, openOrders = [], stats = {} } = {}) {
  const liquidHive = parseAssetAmount(account.balance)
  const liquidHbd = parseAssetAmount(account.hbd_balance)
  const savingsHbd = parseAssetAmount(account.savings_hbd_balance)
  let buyingHive = 0
  let sellingHive = 0
  let buyingHbd = 0
  let sellingHbd = 0
  for (const order of Array.isArray(openOrders) ? openOrders : []) {
    if (order.side === 'buy') {
      buyingHive += numberOrNull(order.hiveAmount) || 0
      buyingHbd += numberOrNull(order.totalHbd) || 0
    } else {
      sellingHive += numberOrNull(order.hiveAmount) || 0
      sellingHbd += numberOrNull(order.totalHbd) || 0
    }
  }
  const mid = numberOrNull(stats.mid) || numberOrNull(stats.latest) || 0
  // Open orders already left the liquid balance: a sell holds its HIVE in the
  // ask, a buy holds its HBD in the bid. "Held" is what the user still controls
  // today; "settled" is what they hold if every resting order fills.
  const heldHive = liquidHive + sellingHive
  const settledHive = liquidHive + buyingHive
  const openBuyAvg = buyingHive > 0 ? buyingHbd / buyingHive : null
  const openSellAvg = sellingHive > 0 ? sellingHbd / sellingHive : null
  return {
    liquidHive,
    liquidHbd,
    savingsHbd,
    buyingHive,
    sellingHive,
    buyingHbd,
    sellingHbd,
    heldHive,
    settledHive,
    openBuyAvg,
    openSellAvg,
    valueHbd: settledHive * mid,
    mid
  }
}

export function alertCrossed (alert, latest) {
  const value = numberOrNull(latest)
  const target = numberOrNull(alert?.price)
  if (value === null || target === null) return false
  return alert.direction === 'above' ? value >= target : value <= target
}

// --- Charting and strategy ------------------------------------------------
