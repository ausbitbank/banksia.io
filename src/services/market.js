// Pure helpers for the market pages and the Hive internal market.
//
// The internal market always quotes HIVE in HBD: `real_price` and the ticker
// values are HBD per 1 HIVE. Order-book and open-order payloads are converted
// into one shape here so components never have to parse chain strings.

export const MARKET_ASSET = 'HIVE'
export const MARKET_QUOTE = 'HBD'
export const MARKET_FEE_PERCENT = 0
export const ORDER_EXPIRY_DAYS = 27

export const TRADING_PAIRS = [
  { value: 'BINANCE:HIVEUSDT', label: 'HIVE / USDT', venue: 'Binance' },
  { value: 'BINANCE:HIVEBTC', label: 'HIVE / BTC', venue: 'Binance' },
  { value: 'UPBIT:HIVEBTC', label: 'HIVE / BTC', venue: 'Upbit' },
  { value: 'BITHUMB:HIVEKRW', label: 'HIVE / KRW', venue: 'Bithumb' }
]

export const CHART_INTERVALS = [
  { value: '60', label: '1H' },
  { value: '240', label: '4H' },
  { value: 'D', label: '1D' },
  { value: 'W', label: '1W' }
]

export const DEFAULT_TRADING_PAIR = TRADING_PAIRS[0].value
export const DEFAULT_CHART_INTERVAL = '240'

export const CONVERSION_DIRECTIONS = [
  { value: 'hive-to-hbd', label: 'HIVE → HBD' },
  { value: 'hbd-to-hive', label: 'HBD → HIVE' }
]

export const CONVERSION_SOURCES = [
  { value: 'market', label: 'Internal market price' },
  { value: 'median', label: 'Blockchain median price' }
]

export function numberOrNull (value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

export function parseAssetAmount (value) {
  const amount = parseFloat(String(value ?? ''))
  return Number.isFinite(amount) ? amount : 0
}

export function assetSymbol (value) {
  const parts = String(value ?? '').trim().split(/\s+/)
  return (parts[parts.length - 1] || '').toUpperCase()
}

/** Keep a decimal field to digits and a single dot while typing. */
export function sanitizeDecimal (value) {
  const text = String(value ?? '').replace(/[^0-9.]/g, '')
  const parts = text.split('.')
  return parts.length > 1 ? parts[0] + '.' + parts.slice(1).join('') : parts[0]
}

export function roundAmount (value, digits = 3) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Number(number.toFixed(digits))
}

/** Round down for on-chain amounts so a max value cannot exceed a balance. */
function floorAmount (value, digits = 3) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  const factor = 10 ** digits
  return Math.floor(number * factor + 1e-9) / factor
}

/** Round up for minimum-receive values so a price limit is never relaxed. */
function ceilAmount (value, digits = 3) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  const factor = 10 ** digits
  return Math.ceil(number * factor - 1e-9) / factor
}

let orderIdCounter = 0

function nextOrderId (now = Date.now()) {
  orderIdCounter = (orderIdCounter + 1) % 1000
  const base = Math.floor(Number(now) / 1000) % 1_000_000
  return base * 1000 + orderIdCounter || 1
}

export function formatAmount (value, digits = 3) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  return number.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })
}

export function formatPrice (value) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const abs = Math.abs(number)
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : 6
  return number.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })
}

export function formatSignedPercent (value, digits = 2) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const sign = number > 0 ? '+' : ''
  return sign + number.toFixed(digits) + '%'
}

export function formatVolume (value) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  return number.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

export function resolveTradingPair (value) {
  const match = TRADING_PAIRS.find(pair => pair.value === value)
  return match ? match.value : DEFAULT_TRADING_PAIR
}

export function resolveChartInterval (value) {
  const match = CHART_INTERVALS.find(interval => interval.value === String(value))
  return match ? match.value : DEFAULT_CHART_INTERVAL
}

export function tradingPair (value) {
  const resolved = resolveTradingPair(value)
  return TRADING_PAIRS.find(pair => pair.value === resolved)
}

export function tradingViewChartUrl (symbol) {
  return 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(symbol || DEFAULT_TRADING_PAIR)
}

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

/** Savings APR is stored in basis points on the chain (1000 = 10%). */
export function savingsApr (globalProps) {
  const rate = numberOrNull(globalProps?.hbd_interest_rate)
  if (rate === null) return null
  return rate / 100
}

export function savingsProjection ({ apr, balance } = {}) {
  const rate = numberOrNull(apr)
  const principal = numberOrNull(balance) || 0
  if (rate === null) return { annual: null, monthly: null }
  const annual = principal * (rate / 100)
  return { annual, monthly: annual / 12 }
}

function pegState (price) {
  const value = numberOrNull(price)
  if (value === null || value <= 0) return null
  const premium = (value - 1) * 100
  const abs = Math.abs(premium)
  if (abs < 0.25) return { price: value, premium, label: 'At peg', color: 'green' }
  if (abs < 2) return { price: value, premium, label: premium > 0 ? 'Small premium' : 'Small discount', color: 'orange' }
  return { price: value, premium, label: premium > 0 ? 'Premium' : 'Discount', color: 'red' }
}

/**
 * HBD peg information from three angles: the external HBD quote, the implied
 * HBD price on the internal market and the implied price at the chain median.
 */
export function hbdPeg ({ hbdUsd, hiveUsd, internalHivePrice, medianHivePrice } = {}) {
  const hive = numberOrNull(hiveUsd)
  const internal = numberOrNull(internalHivePrice)
  const median = numberOrNull(medianHivePrice)
  const external = pegState(hbdUsd)
  const internalPeg = hive && internal ? pegState(hive / internal) : null
  const medianPeg = hive && median ? pegState(hive / median) : null

  return {
    external,
    internal: internalPeg,
    median: medianPeg,
    primary: external || internalPeg || medianPeg
  }
}

/** Estimate a HIVE/HBD conversion at the selected price source. */
export function conversionQuote ({ amount, direction, price } = {}) {
  const input = Math.max(0, numberOrNull(amount) || 0)
  const rate = numberOrNull(price)
  if (rate === null || rate <= 0) {
    return { input, output: 0, rate: 0, inverse: 0, valid: false }
  }

  const output = direction === 'hbd-to-hive' ? input / rate : input * rate
  return {
    input,
    output,
    rate,
    inverse: 1 / rate,
    valid: input > 0
  }
}

export function formatConversionRate (direction, rate) {
  const value = numberOrNull(rate)
  if (value === null || value <= 0) return '—'
  if (direction === 'hbd-to-hive') {
    return '1 HBD = ' + formatPrice(1 / value) + ' HIVE'
  }
  return '1 HIVE = ' + formatPrice(value) + ' HBD'
}

// --- Trading ticket --------------------------------------------------------
//
// Hive has no market-order operation. Every trade is a limit order, so the
// ticket expresses intent as two bounds the chain understands: how much of the
// spend asset leaves the account, and the least it may receive back. "Get it
// now" walks the book for those bounds; "get a good price" leaves an order
// resting at a chosen price.

export const MIN_ORDER_HIVE = 0.001
export const DEFAULT_SLIPPAGE_BPS = 20
export const MAX_LADDER_LEVELS = 8

export const EXPIRY_PRESETS = [
  { value: 60 * 60, label: '1 hour', short: '1h' },
  { value: 60 * 60 * 24, label: '1 day', short: '1d' },
  { value: 60 * 60 * 24 * 7, label: '7 days', short: '7d' },
  { value: 60 * 60 * 24 * ORDER_EXPIRY_DAYS, label: '27 days', short: '27d' }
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

export function chooseCandleBucket (rangeMs) {
  if (rangeMs <= 60 * 60 * 1000) return 60 * 1000
  if (rangeMs <= 6 * 60 * 60 * 1000) return 5 * 60 * 1000
  if (rangeMs <= 24 * 60 * 60 * 1000) return 15 * 60 * 1000
  if (rangeMs <= 72 * 60 * 60 * 1000) return 60 * 60 * 1000
  return 4 * 60 * 60 * 1000
}

function tradeTime (trade) {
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
export function paperGridStep (state, trades = [], mid = null) {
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
