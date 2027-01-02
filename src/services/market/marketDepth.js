// Market depth, ticket planning and price analysis helpers.

import { t } from '../../i18n'
import { ORDER_EXPIRY_DAYS, numberOrNull } from './marketFormat'

export const MIN_ORDER_HIVE = 0.001
export const DEFAULT_SLIPPAGE_BPS = 20
export const MAX_LADDER_LEVELS = 8

export const EXPIRY_PRESETS = [
  { value: 60 * 60, get label () { return t('marketDepth.oneHour') }, get short () { return t('marketDepth.shortOneHour') } },
  { value: 60 * 60 * 24, get label () { return t('marketDepth.oneDay') }, get short () { return t('marketDepth.shortOneDay') } },
  { value: 60 * 60 * 24 * 7, get label () { return t('marketDepth.sevenDays') }, get short () { return t('marketDepth.shortSevenDays') } },
  { value: 60 * 60 * 24 * ORDER_EXPIRY_DAYS, get label () { return t('marketDepth.twentySevenDays') }, get short () { return t('marketDepth.shortTwentySevenDays') } }
]

export function expiryLabel (seconds) {
  const match = EXPIRY_PRESETS.find(preset => Number(preset.value) === Number(seconds))
  return match ? match.label : EXPIRY_PRESETS[EXPIRY_PRESETS.length - 1].label
}

function sortedLevels (book, side) {
  const rows = side === 'buy' ? book?.asks : book?.bids
  return (Array.isArray(rows) ? rows : [])
    .filter(level => numberOrNull(level?.price) > 0 && numberOrNull(level?.hive) > 0)
    .map(level => ({ price: Number(level.price), hive: Number(level.hive) }))
    .sort((a, b) => side === 'buy' ? a.price - b.price : b.price - a.price)
}

function acceptsPrice (side, price, limitPrice) {
  const cap = numberOrNull(limitPrice)
  if (cap === null) return true
  return side === 'buy' ? price <= cap + 1e-12 : price >= cap - 1e-12
}

function emptyQuote (side, requested) {
  return {
    side,
    requested,
    filled: 0,
    hbd: 0,
    avgPrice: null,
    worstPrice: null,
    levels: [],
    complete: false
  }
}

/**
 * Walk one side of the book for a target amount of HIVE. `limitPrice` stops the
 * walk at the worst price the order is allowed to accept.
 */
export function depthQuote (book, side, sizeHive, limitPrice = null) {
  const wanted = Math.max(0, numberOrNull(sizeHive) || 0)
  if (!(wanted > 0)) return emptyQuote(side, wanted)
  let remaining = wanted
  let filled = 0
  let hbd = 0
  let worstPrice = null
  const used = []

  for (const level of sortedLevels(book, side)) {
    if (remaining <= 1e-9) break
    if (!acceptsPrice(side, level.price, limitPrice)) continue
    const take = Math.min(level.hive, remaining)
    if (!(take > 0)) continue
    filled += take
    hbd += take * level.price
    remaining -= take
    worstPrice = level.price
    used.push({ price: level.price, hive: take, hbd: take * level.price })
  }

  return {
    side,
    requested: wanted,
    filled,
    hbd,
    avgPrice: filled > 0 ? hbd / filled : null,
    worstPrice,
    levels: used,
    complete: wanted > 0 && remaining <= 1e-9
  }
}

/**
 * Walk the asks for a fixed HBD budget. A buy order on Hive sells HBD, so the
 * spend amount is the natural bound for "use all of this".
 */
export function depthQuoteForSpend (book, side, budget, limitPrice = null) {
  if (side === 'sell') return depthQuote(book, side, budget, limitPrice)
  const wanted = Math.max(0, numberOrNull(budget) || 0)
  if (!(wanted > 0)) return emptyQuote(side, wanted)
  let remaining = wanted
  let filled = 0
  let hbd = 0
  let worstPrice = null
  const used = []

  for (const level of sortedLevels(book, 'buy')) {
    if (remaining <= 1e-9) break
    if (!acceptsPrice('buy', level.price, limitPrice)) continue
    const levelCost = level.hive * level.price
    const spend = Math.min(levelCost, remaining)
    const take = spend / level.price
    if (!(take > 0)) continue
    filled += take
    hbd += spend
    remaining -= spend
    worstPrice = level.price
    used.push({ price: level.price, hive: take, hbd: spend })
  }

  return {
    side,
    requested: wanted,
    filled,
    hbd,
    avgPrice: filled > 0 ? hbd / filled : null,
    worstPrice,
    levels: used,
    complete: wanted > 0 && remaining <= 1e-9
  }
}

/** Walk the bids for a fixed HBD target: "I need this much HBD" on a sell. */
export function depthQuoteForReceive (book, side, target, limitPrice = null) {
  if (side === 'buy') return depthQuote(book, side, target, limitPrice)
  const wanted = Math.max(0, numberOrNull(target) || 0)
  if (!(wanted > 0)) return emptyQuote(side, wanted)
  let remaining = wanted
  let filled = 0
  let hbd = 0
  let worstPrice = null
  const used = []

  for (const level of sortedLevels(book, 'sell')) {
    if (remaining <= 1e-9) break
    if (!acceptsPrice('sell', level.price, limitPrice)) continue
    const levelCost = level.hive * level.price
    const receive = Math.min(levelCost, remaining)
    const take = receive / level.price
    if (!(take > 0)) continue
    filled += take
    hbd += receive
    remaining -= receive
    worstPrice = level.price
    used.push({ price: level.price, hive: take, hbd: receive })
  }

  return {
    side,
    requested: wanted,
    filled,
    hbd,
    avgPrice: filled > 0 ? hbd / filled : null,
    worstPrice,
    levels: used,
    complete: wanted > 0 && remaining <= 1e-9
  }
}

/** HBD per HIVE from the chain median history price. */
