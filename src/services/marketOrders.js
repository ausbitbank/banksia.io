// Market payload normalisation and order construction.
//
// Converts Hive order-book/trade payload strings into the shapes the market UI
// uses, then builds the limit/cancel operations.

import { MARKET_ASSET, MARKET_QUOTE, ORDER_EXPIRY_DAYS, assetSymbol, floorAmount, nextOrderId, numberOrNull, parseAssetAmount } from './marketFormat'

function withDepth (orders) {
  let hive = 0
  let hbd = 0
  return orders.map(order => {
    hive += order.hive
    hbd += order.hbd
    return { ...order, cumulativeHive: hive, cumulativeHbd: hbd }
  })
}

/** Normalise get_order_book into HBD-per-HIVE rows with cumulative depth. */
export function normalizeOrderBook (book) {
  const asks = (Array.isArray(book?.asks) ? book.asks : [])
    .map(raw => ({
      price: numberOrNull(raw?.real_price),
      hive: (numberOrNull(raw?.hive) || 0) / 1000,
      hbd: (numberOrNull(raw?.hbd) || 0) / 1000,
      created: raw?.created || ''
    }))
    .filter(order => order.price !== null && order.price > 0)
    .sort((a, b) => a.price - b.price)

  const bids = (Array.isArray(book?.bids) ? book.bids : [])
    .map(raw => ({
      price: numberOrNull(raw?.real_price),
      hive: (numberOrNull(raw?.hive) || 0) / 1000,
      hbd: (numberOrNull(raw?.hbd) || 0) / 1000,
      created: raw?.created || ''
    }))
    .filter(order => order.price !== null && order.price > 0)
    .sort((a, b) => b.price - a.price)

  return { asks: withDepth(asks), bids: withDepth(bids) }
}

/** Best bid/ask, spread, change and volume from the ticker and order book. */
export function marketStats (ticker = {}, book = { asks: [], bids: [] }) {
  const latest = numberOrNull(ticker.latest)
  const bestAsk = book?.asks?.[0]?.price ?? numberOrNull(ticker.lowest_ask)
  const bestBid = book?.bids?.[0]?.price ?? numberOrNull(ticker.highest_bid)
  const mid = bestAsk !== null && bestBid !== null ? (bestAsk + bestBid) / 2 : latest
  const spread = bestAsk !== null && bestBid !== null ? bestAsk - bestBid : null
  const spreadPercent = spread !== null && mid ? (spread / mid) * 100 : null

  return {
    latest,
    change: numberOrNull(ticker.percent_change),
    bestAsk,
    bestBid,
    mid,
    spread: spread !== null ? Math.max(0, spread) : null,
    spreadPercent: spreadPercent !== null ? Math.max(0, spreadPercent) : null,
    hiveVolume: parseAssetAmount(ticker.hive_volume),
    hbdVolume: parseAssetAmount(ticker.hbd_volume)
  }
}

/**
 * Normalise a recent-trade row. `current_pays` is what the taker paid, so it
 * identifies the taker's side; price is always HBD per HIVE.
 */
export function normalizeTrade (trade) {
  if (!trade) return null
  const current = parseAssetAmount(trade.current_pays)
  const open = parseAssetAmount(trade.open_pays)
  const currentSymbol = assetSymbol(trade.current_pays)
  const openSymbol = assetSymbol(trade.open_pays)

  let hive
  let hbd
  let side
  if (currentSymbol === MARKET_ASSET && openSymbol === MARKET_QUOTE) {
    hive = current
    hbd = open
    side = 'sell'
  } else if (currentSymbol === MARKET_QUOTE && openSymbol === MARKET_ASSET) {
    hive = open
    hbd = current
    side = 'buy'
  } else {
    return null
  }

  return {
    date: trade.date || '',
    taker: trade.taker || '',
    maker: trade.maker || '',
    side,
    hive,
    hbd,
    price: hive > 0 ? hbd / hive : 0
  }
}

export function normalizeTrades (trades) {
  return (Array.isArray(trades) ? trades : [])
    .map(normalizeTrade)
    .filter(Boolean)
}

/** Normalise an open limit order. `side` is relative to HIVE. */
export function normalizeOpenOrder (order) {
  if (!order || !order.sell_price) return null
  const base = parseAssetAmount(order.sell_price.base)
  const quote = parseAssetAmount(order.sell_price.quote)
  const baseSymbol = assetSymbol(order.sell_price.base)
  const quoteSymbol = assetSymbol(order.sell_price.quote)
  if (base <= 0 || quote <= 0) return null

  const sellingHive = baseSymbol === MARKET_ASSET
  const price = sellingHive ? quote / base : base / quote

  return {
    id: order.id ?? order.orderid,
    orderid: order.orderid,
    created: order.created || '',
    expiration: order.expiration || '',
    side: sellingHive ? 'sell' : 'buy',
    amount: base,
    asset: baseSymbol,
    receive: quote,
    receiveAsset: quoteSymbol,
    price,
    hiveAmount: sellingHive ? base : quote,
    totalHbd: sellingHive ? quote : base
  }
}

export function normalizeOpenOrders (orders) {
  return (Array.isArray(orders) ? orders : [])
    .map(normalizeOpenOrder)
    .filter(Boolean)
    .sort((a, b) => String(a.created).localeCompare(String(b.created)))
}

/** Validate a limit order before it is queued. */
export function validateOrder ({
  side,
  price,
  amount,
  total,
  balanceHive = 0,
  balanceHbd = 0,
  loggedIn = true
} = {}) {
  const errors = []
  const priceValue = Number(price)
  const amountValue = Number(amount)
  const totalValue = Number(total)

  if (!loggedIn) errors.push('Log in to trade.')
  if (!Number.isFinite(priceValue) || priceValue <= 0) errors.push('Enter a price above zero.')
  if (!Number.isFinite(amountValue) || amountValue <= 0) errors.push('Enter an HIVE amount above zero.')
  if (!Number.isFinite(totalValue) || totalValue <= 0) errors.push('Enter a total above zero.')

  if (side === 'buy') {
    if (Number.isFinite(totalValue) && totalValue > Number(balanceHbd) + 1e-9) {
      errors.push('Not enough HBD for this buy order.')
    }
  } else if (side === 'sell') {
    if (Number.isFinite(amountValue) && amountValue > Number(balanceHive) + 1e-9) {
      errors.push('Not enough HIVE for this sell order.')
    }
  } else {
    errors.push('Choose buy or sell.')
  }

  return { valid: errors.length === 0, errors }
}

/**
 * Build the active-authority queue entry for a limit order. Buy orders sell
 * HBD for HIVE; sell orders sell HIVE for HBD.
 */
export function buildLimitOrder ({
  owner,
  side,
  price,
  amount,
  total,
  amountToSell,
  minToReceive,
  fillOrKill = false,
  orderid,
  now = Date.now(),
  expiryDays = ORDER_EXPIRY_DAYS,
  expirySeconds
} = {}) {
  // Round amounts down so a "max" sell cannot exceed the balance through
  // rounding, and give each order a unique id even when two are built in the
  // same second. Explicit amounts let the ticket express the spend/receive
  // bounds the order book produced instead of re-deriving them from a rounded
  // price.
  const amountValue = floorAmount(amount, 3)
  const totalValue = floorAmount(total ?? Number(price) * Number(amount), 3)
  const sellValue = amountToSell !== undefined && amountToSell !== null
    ? floorAmount(amountToSell, 3)
    : (side === 'buy' ? totalValue : amountValue)
  const receiveValue = minToReceive !== undefined && minToReceive !== null
    ? floorAmount(minToReceive, 3)
    : (side === 'buy' ? amountValue : totalValue)
  const id = orderid ?? nextOrderId(now)
  const seconds = expirySeconds !== undefined && expirySeconds !== null
    ? Math.max(60, Number(expirySeconds))
    : 60 * 60 * 24 * expiryDays
  const expiration = new Date(
    Math.floor(now / 1000 + seconds) * 1000
  ).toISOString().replace(/\.\d{3}Z$/, '')

  const payload = side === 'buy'
    ? { owner, orderid: id, amount_to_sell: sellValue.toFixed(3) + ' HBD', min_to_receive: receiveValue.toFixed(3) + ' HIVE' }
    : { owner, orderid: id, amount_to_sell: sellValue.toFixed(3) + ' HIVE', min_to_receive: receiveValue.toFixed(3) + ' HBD' }

  return [
    owner,
    'active',
    ['limit_order_create', { ...payload, fill_or_kill: Boolean(fillOrKill), expiration }]
  ]
}

export function buildCancelOrder (owner, orderid) {
  return [owner, 'active', ['limit_order_cancel', { owner, orderid }]]
}
