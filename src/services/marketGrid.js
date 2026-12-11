// Grid and paper-trading simulation helpers.

import { numberOrNull, roundAmount } from './marketFormat'
import { tradeTime } from './marketCharts'

export function gridPlan ({
  mid,
  lower,
  upper,
  levels = 6,
  sizeHive = 100,
  spacing = 'arithmetic',
  skew = 0,
  sides = 'both'
} = {}) {
  const centre = numberOrNull(mid)
  const low = numberOrNull(lower)
  const high = numberOrNull(upper)
  const size = numberOrNull(sizeHive)
  const count = Math.max(2, Math.min(40, Math.round(Number(levels) || 2)))
  if (!(centre > 0) || !(low > 0) || !(high > low) || !(size > 0)) return null

  const skewValue = Math.max(-0.5, Math.min(0.5, numberOrNull(skew) || 0))
  const ratio = high / low
  const prices = Array.from({ length: count }, (_, index) => {
    const t = index / (count - 1)
    return spacing === 'geometric' ? low * ratio ** t : low + (high - low) * t
  })
  const levelsOut = prices.map(price => {
    const side = price < centre - 1e-9 ? 'buy' : price > centre + 1e-9 ? 'sell' : null
    const levelSize = side === 'sell' ? size * (1 - skewValue) : size * (1 + skewValue)
    return side
      ? {
          price: roundAmount(price, 6),
          side,
          hive: roundAmount(levelSize, 3),
          hbd: roundAmount(price * levelSize, 3)
        }
      : null
  }).filter(Boolean).filter(level => sides === 'both' || level.side === sides)

  const buys = levelsOut.filter(level => level.side === 'buy')
  const sells = levelsOut.filter(level => level.side === 'sell')
  const gap = spacing === 'geometric'
    ? centre * (ratio ** (1 / (count - 1)) - 1)
    : (high - low) / (count - 1)

  return {
    lower: low,
    upper: high,
    mid: centre,
    levels: levelsOut,
    buys,
    sells,
    sizeHive: size,
    requiredHbd: roundAmount(buys.reduce((sum, level) => sum + level.hbd, 0), 3),
    requiredHive: roundAmount(sells.reduce((sum, level) => sum + level.hive, 0), 3),
    totalHive: roundAmount(levelsOut.reduce((sum, level) => sum + level.hive, 0), 3),
    gap: roundAmount(gap, 6),
    profitPerCycle: roundAmount(gap * size, 3),
    profitPercent: roundAmount((gap / centre) * 100, 3)
  }
}

/**
 * A one-pass grid simulation over recent trades. It only sells inventory it has
 * already bought, so it never assumes shorting. The fill model is a price
 * crossing, not queue position.
 */
export function simulateGrid ({ plan, trades = [] } = {}) {
  if (!plan || !Array.isArray(plan.levels) || !plan.levels.length) return null
  const rows = (Array.isArray(trades) ? trades : [])
    .filter(trade => Number(trade.price) > 0)
    .map(trade => ({ ...trade, ts: tradeTime(trade) }))
    .filter(trade => Number.isFinite(trade.ts))
    .sort((a, b) => a.ts - b.ts)
  if (!rows.length) return null

  const levels = plan.levels.map(level => ({ ...level, filled: false }))
  let cash = 0
  let inventory = 0
  let buys = 0
  let sells = 0
  let cycles = 0
  let maxInventory = 0

  for (const trade of rows) {
    const price = Number(trade.price)
    for (const level of levels) {
      if (level.filled) continue
      if (level.side === 'buy' && price <= level.price) {
        level.filled = true
        cash -= level.price * level.hive
        inventory += level.hive
        buys += 1
        maxInventory = Math.max(maxInventory, inventory)
      } else if (level.side === 'sell' && price >= level.price && inventory >= level.hive) {
        level.filled = true
        cash += level.price * level.hive
        inventory -= level.hive
        sells += 1
        cycles += 1
      }
    }
  }

  const last = Number(rows[rows.length - 1].price)
  return {
    fills: buys + sells,
    buys,
    sells,
    cycles,
    cashHbd: roundAmount(cash, 3),
    inventoryHive: roundAmount(inventory, 3),
    inventoryValueHbd: roundAmount(inventory * last, 3),
    profitHbd: roundAmount(cash + inventory * last, 3),
    maxInventoryHive: roundAmount(maxInventory, 3),
    lastPrice: last
  }
}

// --- Depth alerts and paper trading ---------------------------------------

/** Cumulative bid/ask HIVE within a percentage band around the mid. */
export function depthWithin (book, mid, pct = 2) {
  const centre = numberOrNull(mid)
  if (!(centre > 0)) return { bidHive: 0, askHive: 0, imbalance: null }
  const low = centre * (1 - Math.max(0, pct) / 100)
  const high = centre * (1 + Math.max(0, pct) / 100)
  let bidHive = 0
  let askHive = 0
  for (const level of book?.bids || []) {
    if (Number(level.price) >= low) bidHive += Number(level.hive) || 0
  }
  for (const level of book?.asks || []) {
    if (Number(level.price) <= high) askHive += Number(level.hive) || 0
  }
  return {
    bidHive,
    askHive,
    imbalance: bidHive + askHive > 0 ? (bidHive - askHive) / (bidHive + askHive) : null
  }
}

/** Large levels near the mid, used for wall alerts. */
export function findWalls (book, mid, { pct = 2, minHive = 10000 } = {}) {
  const centre = numberOrNull(mid)
  const minimum = numberOrNull(minHive)
  if (!(centre > 0) || !(minimum > 0)) return []
  const low = centre * (1 - Math.max(0, pct) / 100)
  const high = centre * (1 + Math.max(0, pct) / 100)
  const walls = []
  for (const level of book?.asks || []) {
    const price = numberOrNull(level.price)
    const hive = numberOrNull(level.hive)
    if (price > 0 && price <= high && hive >= minimum) {
      walls.push({ side: 'ask', price, hive })
    }
  }
  for (const level of book?.bids || []) {
    const price = numberOrNull(level.price)
    const hive = numberOrNull(level.hive)
    if (price > 0 && price >= low && hive >= minimum) {
      walls.push({ side: 'bid', price, hive })
    }
  }
  return walls
}

export function wallKey (wall) {
  return wall.side + '|' + Number(wall.price).toFixed(6)
}

/** Open a local, forward-only paper grid session. No chain calls. */
export function paperGridStart ({ plan, hbd = 1000, hive = 1000, mid = null, now = Date.now() } = {}) {
  if (!plan || !Array.isArray(plan.levels) || !plan.levels.length) return null
  const cash = Math.max(0, numberOrNull(hbd) ?? 0)
  const inventory = Math.max(0, numberOrNull(hive) ?? 0)
  const price = numberOrNull(mid) || numberOrNull(plan.mid) || 0
  return {
    plan,
    cashHbd: roundAmount(cash, 3),
    inventoryHive: roundAmount(inventory, 3),
    startHbd: roundAmount(cash, 3),
    startHive: roundAmount(inventory, 3),
    startEquity: roundAmount(cash + inventory * price, 3),
    startMid: price,
    orders: plan.levels.map(level => ({ ...level, filled: false })),
    fills: [],
    lastTradeTs: Number(now),
    startedAt: Number(now)
  }
}

/** Fill paper rungs once each as new trades print. It never shorts. */
export function paperGridStep (state, trades = []) {
  if (!state?.orders?.length) return state
  const rows = (Array.isArray(trades) ? trades : [])
    .map(trade => ({ ...trade, ts: tradeTime(trade) }))
    .filter(trade => Number.isFinite(trade.ts) && trade.ts > Number(state.lastTradeTs || 0))
    .sort((a, b) => a.ts - b.ts)
  if (!rows.length) return state

  let cash = Number(state.cashHbd) || 0
  let inventory = Number(state.inventoryHive) || 0
  const orders = state.orders.map(order => ({ ...order }))
  const fills = [...(state.fills || [])]
  let last = Number(state.lastTradeTs) || 0

  for (const trade of rows) {
    last = Math.max(last, trade.ts)
    const price = Number(trade.price)
    if (!(price > 0)) continue
    for (const order of orders) {
      if (order.filled) continue
      if (order.side === 'buy' && price <= order.price && cash >= order.price * order.hive - 1e-9) {
        order.filled = true
        cash -= order.price * order.hive
        inventory += order.hive
        fills.push({ time: trade.ts, side: 'buy', price: order.price, hive: order.hive, tradePrice: price })
      } else if (order.side === 'sell' && price >= order.price && inventory >= order.hive - 1e-9) {
        order.filled = true
        cash += order.price * order.hive
        inventory -= order.hive
        fills.push({ time: trade.ts, side: 'sell', price: order.price, hive: order.hive, tradePrice: price })
      }
    }
  }

  return {
    ...state,
    cashHbd: roundAmount(cash, 3),
    inventoryHive: roundAmount(inventory, 3),
    orders,
    fills: fills.slice(-80),
    lastTradeTs: last
  }
}

export function paperGridMetrics (state, mid = null) {
  if (!state) return null
  const price = numberOrNull(mid) || numberOrNull(state.plan?.mid) || 0
  const equity = (Number(state.cashHbd) || 0) + (Number(state.inventoryHive) || 0) * price
  const pnl = equity - (Number(state.startEquity) || 0)
  const fills = Array.isArray(state.fills) ? state.fills : []
  return {
    cashHbd: Number(state.cashHbd) || 0,
    inventoryHive: Number(state.inventoryHive) || 0,
    inventoryValue: (Number(state.inventoryHive) || 0) * price,
    equity,
    pnl,
    pnlPercent: state.startEquity > 0 ? (pnl / state.startEquity) * 100 : null,
    fills: fills.length,
    buys: fills.filter(fill => fill.side === 'buy').length,
    sells: fills.filter(fill => fill.side === 'sell').length,
    lastFill: fills.length ? fills[fills.length - 1] : null
  }
}
