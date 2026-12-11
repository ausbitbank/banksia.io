import { describe, expect, it } from 'vitest'
import {
  assetSymbol,
  buildCancelOrder,
  buildLimitOrder,
  conversionQuote,
  formatAmount,
  formatConversionRate,
  formatPrice,
  formatSignedPercent,
  hbdPeg,
  marketStats,
  normalizeOpenOrder,
  normalizeOpenOrders,
  normalizeOrderBook,
  normalizeTrade,
  normalizeTrades,
  parseAssetAmount,
  resolveChartInterval,
  resolveTradingPair,
  roundAmount,
  sanitizeDecimal,
  savingsApr,
  savingsProjection,
  validateOrder
} from '../../src/services/market/market'

const orderBook = {
  asks: [
    { real_price: '0.03895047', hive: 29499, hbd: 1149, created: '2026-11-17T14:36:39' },
    { real_price: '0.03893850', hive: 27659, hbd: 1077, created: '2026-11-17T14:58:09' }
  ],
  bids: [
    { real_price: '0.03880000', hive: 100000, hbd: 3880, created: '2026-11-17T13:02:27' },
    { real_price: '0.03880407', hive: 22008, hbd: 854, created: '2026-11-17T14:51:54' }
  ]
}

describe('market helpers', () => {
  it('parses assets and formats market values', () => {
    expect(parseAssetAmount('27.659 HIVE')).toBe(27.659)
    expect(parseAssetAmount(null)).toBe(0)
    expect(assetSymbol('1.078 HBD')).toBe('HBD')
    expect(assetSymbol('')).toBe('')
    expect(roundAmount(1.23456)).toBe(1.235)
    expect(sanitizeDecimal('1.2.3')).toBe('1.23')
    expect(sanitizeDecimal('0.005abc')).toBe('0.005')
    expect(sanitizeDecimal('..')).toBe('.')
    expect(formatAmount(1234.5)).toBe('1,234.500')
    expect(formatAmount(null)).toBe('—')
    expect(formatPrice(0.038805)).toBe('0.038805')
    expect(formatPrice(0.5)).toBe('0.500000')
    expect(formatPrice(1234.5)).toBe('1,234.50')
    expect(formatSignedPercent(2.4427)).toBe('+2.44%')
    expect(formatSignedPercent(-2.4427)).toBe('-2.44%')
  })

  it('resolves supported pairs and intervals with safe defaults', () => {
    expect(resolveTradingPair('BINANCE:HIVEBTC')).toBe('BINANCE:HIVEBTC')
    expect(resolveTradingPair('NOPE')).toBe('BINANCE:HIVEUSDT')
    expect(resolveChartInterval('D')).toBe('D')
    expect(resolveChartInterval('999')).toBe('240')
  })

  it('normalises the order book and accumulates depth', () => {
    const book = normalizeOrderBook(orderBook)
    expect(book.asks).toHaveLength(2)
    expect(book.asks[0].price).toBeCloseTo(0.0389385, 7)
    expect(book.asks[0].hive).toBeCloseTo(27.659, 6)
    expect(book.asks[0].hbd).toBeCloseTo(1.077, 6)
    expect(book.asks[1].cumulativeHive).toBeCloseTo(57.158, 6)
    expect(book.asks[1].cumulativeHbd).toBeCloseTo(2.226, 6)

    // Bids are sorted best-first and skip malformed rows.
    expect(book.bids[0].price).toBeCloseTo(0.03880407, 8)
    expect(book.bids[1].price).toBeCloseTo(0.0388, 8)
    expect(book.bids[1].cumulativeHive).toBeCloseTo(122.008, 6)
  })

  it('computes stats, spread and 24 hour volume', () => {
    const book = normalizeOrderBook(orderBook)
    const stats = marketStats({
      latest: '0.03800000',
      lowest_ask: '0.03893850',
      highest_bid: '0.03880407',
      percent_change: '-2.44273256',
      hive_volume: '87944.524 HIVE',
      hbd_volume: '3424.020 HBD'
    }, book)

    expect(stats.latest).toBe(0.038)
    expect(stats.change).toBeCloseTo(-2.4427, 4)
    expect(stats.bestAsk).toBeCloseTo(0.0389385, 7)
    expect(stats.bestBid).toBeCloseTo(0.0388041, 7)
    expect(stats.mid).toBeCloseTo(0.0388713, 7)
    expect(stats.spread).toBeCloseTo(0.0001344, 7)
    expect(stats.spreadPercent).toBeGreaterThan(0)
    expect(stats.hiveVolume).toBe(87944.524)
    expect(stats.hbdVolume).toBe(3424.02)
  })

  it('normalises both sides of a trade relative to HIVE', () => {
    const sell = normalizeTrade({
      date: '2026-11-17T14:59:06',
      current_pays: '61.270 HIVE',
      open_pays: '2.377 HBD',
      taker: 'yeni82',
      maker: 'coquicoin'
    })
    expect(sell.side).toBe('sell')
    expect(sell.hive).toBe(61.27)
    expect(sell.hbd).toBe(2.377)
    expect(sell.price).toBeCloseTo(0.0387955, 7)

    const buy = normalizeTrade({
      date: '2026-11-17T14:49:12',
      current_pays: '1.078 HBD',
      open_pays: '27.659 HIVE',
      taker: 'buyer',
      maker: 'seller'
    })
    expect(buy.side).toBe('buy')
    expect(buy.price).toBeCloseTo(1.078 / 27.659, 8)

    expect(normalizeTrade({ current_pays: '1 HIVE', open_pays: '1 HIVE' })).toBeNull()
    expect(normalizeTrades([{
      current_pays: '1.000 HIVE',
      open_pays: '0.040 HBD',
      taker: 'a',
      maker: 'b',
      date: '2026-11-17T14:00:00'
    }])).toHaveLength(1)
  })

  it('normalises open orders in both directions', () => {
    const sell = normalizeOpenOrder({
      id: 1,
      orderid: 611116525,
      created: '2026-11-17T14:57:54',
      expiration: '2026-11-24T14:57:48',
      for_sale: 27659,
      sell_price: { base: '27.659 HIVE', quote: '1.078 HBD' }
    })
    expect(sell.side).toBe('sell')
    expect(sell.asset).toBe('HIVE')
    expect(sell.amount).toBe(27.659)
    expect(sell.price).toBeCloseTo(1.078 / 27.659, 8)
    expect(sell.totalHbd).toBe(1.078)
    expect(sell.hiveAmount).toBe(27.659)

    const buy = normalizeOpenOrder({
      id: 2,
      orderid: 3,
      created: '2026-11-17T14:00:00',
      sell_price: { base: '5.000 HBD', quote: '128.205 HIVE' }
    })
    expect(buy.side).toBe('buy')
    expect(buy.asset).toBe('HBD')
    expect(buy.amount).toBe(5)
    expect(buy.receive).toBe(128.205)
    expect(buy.price).toBeCloseTo(5 / 128.205, 8)
    expect(buy.totalHbd).toBe(5)
    expect(buy.hiveAmount).toBe(128.205)

    expect(normalizeOpenOrder(null)).toBeNull()
    expect(normalizeOpenOrders([
      {
        id: 2,
        orderid: 3,
        created: '2026-11-17T14:00:00',
        sell_price: { base: '5.000 HBD', quote: '128.205 HIVE' }
      },
      {
        id: 1,
        orderid: 611116525,
        created: '2026-11-17T14:57:54',
        sell_price: { base: '27.659 HIVE', quote: '1.078 HBD' }
      }
    ]).map(order => order.id)).toEqual([2, 1])
  })

  it('validates price, amount and available balances', () => {
    expect(validateOrder({
      side: 'buy',
      price: 0.04,
      amount: 100,
      total: 4,
      balanceHbd: 10,
      balanceHive: 0
    }).valid).toBe(true)

    const overBudget = validateOrder({
      side: 'buy',
      price: 0.04,
      amount: 100,
      total: 4,
      balanceHbd: 1
    })
    expect(overBudget.valid).toBe(false)
    expect(overBudget.errors).toContain('Not enough HBD for this buy order.')

    const noHive = validateOrder({
      side: 'sell',
      price: 0.04,
      amount: 100,
      total: 4,
      balanceHive: 10
    })
    expect(noHive.errors).toContain('Not enough HIVE for this sell order.')

    const loggedOut = validateOrder({ side: 'buy', price: 1, amount: 1, total: 1, loggedIn: false })
    expect(loggedOut.errors[0]).toBe('Log in to trade.')
    expect(validateOrder({ side: 'nope', price: 0, amount: 0, total: 0 }).valid).toBe(false)
  })

  it('builds active-authority limit order and cancel queue entries', () => {
    const now = Date.UTC(2026, 10, 18, 12, 0, 0)
    const buy = buildLimitOrder({
      owner: 'alice',
      side: 'buy',
      price: 0.04,
      amount: 100,
      total: 4,
      now
    })
    expect(buy[0]).toBe('alice')
    expect(buy[1]).toBe('active')
    expect(buy[2][0]).toBe('limit_order_create')
    expect(buy[2][1]).toMatchObject({
      owner: 'alice',
      amount_to_sell: '4.000 HBD',
      min_to_receive: '100.000 HIVE',
      fill_or_kill: false
    })
    expect(Number.isInteger(buy[2][1].orderid)).toBe(true)
    expect(buy[2][1].orderid).toBeGreaterThan(0)
    expect(buy[2][1].expiration).toBe('2026-12-15T12:00:00')

    const sell = buildLimitOrder({
      owner: 'alice',
      side: 'sell',
      price: 0.04,
      amount: 100,
      total: 4,
      fillOrKill: true,
      now
    })
    expect(sell[2][1]).toMatchObject({
      amount_to_sell: '100.000 HIVE',
      min_to_receive: '4.000 HBD',
      fill_or_kill: true
    })

    expect(buildCancelOrder('alice', 123)).toEqual([
      'alice',
      'active',
      ['limit_order_cancel', { owner: 'alice', orderid: 123 }]
    ])
  })

  it('gives same-second orders distinct ids and rounds amounts down', () => {
    const now = Date.UTC(2026, 10, 18, 12, 0, 0)
    const first = buildLimitOrder({ owner: 'alice', side: 'sell', price: 0.04, amount: 1.2349, total: 0.049396, now })
    const second = buildLimitOrder({ owner: 'alice', side: 'sell', price: 0.04, amount: 1.2349, total: 0.049396, now })
    expect(first[2][1].orderid).not.toBe(second[2][1].orderid)
    expect(first[2][1].amount_to_sell).toBe('1.234 HIVE')
    expect(first[2][1].min_to_receive).toBe('0.049 HBD')
  })

  it('reads savings APR and projects interest', () => {
    expect(savingsApr({ hbd_interest_rate: 1000 })).toBe(10)
    expect(savingsApr({ empty: true })).toBeNull()
    expect(savingsApr(null)).toBeNull()
    expect(savingsProjection({ apr: 10, balance: 1000 })).toEqual({ annual: 100, monthly: 100 / 12 })
    expect(savingsProjection({ apr: null, balance: 1000 })).toEqual({ annual: null, monthly: null })
  })

  it('computes the HBD peg from external, internal and median prices', () => {
    const peg = hbdPeg({
      hbdUsd: 1.01,
      hiveUsd: 0.5,
      internalHivePrice: 0.5,
      medianHivePrice: 0.49
    })
    expect(peg.external.price).toBe(1.01)
    expect(peg.external.premium).toBeCloseTo(1, 8)
    expect(peg.external.label).toBe('Small premium')
    expect(peg.internal.price).toBeCloseTo(1, 8)
    expect(peg.internal.label).toBe('At peg')
    expect(peg.median.premium).toBeCloseTo((1 / 0.98 - 1) * 100, 8)
    expect(peg.primary).toBe(peg.external)

    const discount = hbdPeg({ hbdUsd: 0.95 })
    expect(discount.primary.label).toBe('Discount')
    expect(discount.primary.color).toBe('red')

    expect(hbdPeg({}).primary).toBeNull()
  })

  it('quotes conversions in both directions', () => {
    const hiveToHbd = conversionQuote({ amount: 1000, direction: 'hive-to-hbd', price: 0.04 })
    expect(hiveToHbd.output).toBe(40)
    expect(hiveToHbd.valid).toBe(true)

    const hbdToHive = conversionQuote({ amount: 40, direction: 'hbd-to-hive', price: 0.04 })
    expect(hbdToHive.output).toBe(1000)
    expect(hbdToHive.inverse).toBe(25)

    expect(conversionQuote({ amount: 10, direction: 'hive-to-hbd', price: 0 }).valid).toBe(false)
    expect(formatConversionRate('hive-to-hbd', 0.04)).toBe('1 HIVE = 0.040000 HBD')
    expect(formatConversionRate('hbd-to-hive', 0.04)).toBe('1 HBD = 25.0000 HIVE')
    expect(formatConversionRate('hive-to-hbd', null)).toBe('—')
  })
})

// --- Trading ticket --------------------------------------------------------

import {
  alertCrossed,
  bothSidesPlan,
  depthQuote,
  depthQuoteForReceive,
  depthQuoteForSpend,
  expiryLabel,
  externalFairPrice,
  fillOutlook,
  inventorySummary,
  ladderPlan,
  marketPriceBounds,
  medianHivePrice,
  nowPrice,
  orderPlan,
  premiumPercent,
  queueAhead,
  tradeRange,
  validateTicket
} from '../../src/services/market/market'

const ticketBook = {
  asks: [
    { price: 0.3090, hive: 150 },
    { price: 0.3105, hive: 220 },
    { price: 0.3130, hive: 300 }
  ],
  bids: [
    { price: 0.3060, hive: 200 },
    { price: 0.3040, hive: 400 },
    { price: 0.3000, hive: 1000 }
  ]
}

const ticketStats = {
  bestBid: 0.3060,
  bestAsk: 0.3090,
  mid: 0.3075,
  latest: 0.3078
}

describe('depth walking', () => {
  it('walks asks for a HIVE target and reports average and worst price', () => {
    const quote = depthQuote(ticketBook, 'buy', 500)
    expect(quote.filled).toBeCloseTo(500, 8)
    expect(quote.hbd).toBeCloseTo(155.35, 6)
    expect(quote.avgPrice).toBeCloseTo(0.3107, 6)
    expect(quote.worstPrice).toBe(0.313)
    expect(quote.complete).toBe(true)
    expect(quote.levels).toHaveLength(3)
  })

  it('stops at the limit price and reports the remainder', () => {
    const quote = depthQuote(ticketBook, 'buy', 500, 0.3105)
    expect(quote.filled).toBeCloseTo(370, 8)
    expect(quote.remaining).toBeUndefined()
    expect(quote.complete).toBe(false)
    expect(quote.worstPrice).toBe(0.3105)
  })

  it('walks bids for a HIVE target', () => {
    const quote = depthQuote(ticketBook, 'sell', 300)
    expect(quote.filled).toBeCloseTo(300, 8)
    expect(quote.hbd).toBeCloseTo(91.6, 6)
    expect(quote.avgPrice).toBeCloseTo(0.305333, 6)
    expect(quote.worstPrice).toBe(0.304)
  })

  it('spends a fixed HBD budget on the ask side', () => {
    const quote = depthQuoteForSpend(ticketBook, 'buy', 100)
    expect(quote.hbd).toBeCloseTo(100, 8)
    expect(quote.filled).toBeCloseTo(150 + (100 - 46.35) / 0.3105, 6)
    expect(quote.complete).toBe(true)
  })

  it('collects a fixed HBD target on the bid side', () => {
    const quote = depthQuoteForReceive(ticketBook, 'sell', 40)
    expect(quote.hbd).toBeCloseTo(40, 8)
    expect(quote.filled).toBeCloseTo(40 / 0.306, 6)
    expect(quote.complete).toBe(true)
  })

  it('returns an empty quote for missing sizes and empty books', () => {
    expect(depthQuote(ticketBook, 'buy', 0).complete).toBe(false)
    expect(depthQuote({ asks: [], bids: [] }, 'buy', 10).filled).toBe(0)
  })
})

describe('price guidance', () => {
  it('derives the recent trade range and VWAP', () => {
    const range = tradeRange([
      { price: 0.306, hive: 100, hbd: 30.6 },
      { price: 0.31, hive: 200, hbd: 62 }
    ])
    expect(range.low).toBe(0.306)
    expect(range.high).toBe(0.31)
    expect(range.vwap).toBeCloseTo(92.6 / 300, 8)
    expect(range.count).toBe(2)
    expect(tradeRange([])).toBeNull()
  })

  it('reads the chain median as HBD per HIVE', () => {
    expect(medianHivePrice({ current_median_history: { base: '0.034000 HBD', quote: '1.000 HIVE' } })).toBeCloseTo(0.034, 8)
    expect(medianHivePrice({ base: '0.5 HBD', quote: '20.000 HIVE' })).toBeCloseTo(0.025, 8)
    expect(medianHivePrice(null)).toBe(0)
    expect(medianHivePrice({ base: '1 HBD', quote: '0 HIVE' })).toBe(0)
  })

  it('derives fair value and premium from external quotes', () => {
    expect(externalFairPrice({ hiveUsd: 0.306, hbdUsd: 1.02 })).toBeCloseTo(0.3, 8)
    expect(externalFairPrice({ hiveUsd: 0 })).toBeNull()
    expect(premiumPercent(0.309, 0.3)).toBeCloseTo(3, 8)
    expect(premiumPercent(null, 0.3)).toBeNull()
  })

  it('builds padded bounds that contain every marker', () => {
    const bounds = marketPriceBounds({ stats: ticketStats, range: { low: 0.3, high: 0.314 }, fair: 0.3 })
    expect(bounds.min).toBeCloseTo(0.2972, 8)
    expect(bounds.max).toBeCloseTo(0.3168, 8)
    expect(marketPriceBounds({})).toEqual({ min: 0, max: 1 })
  })

  it('measures the queue ahead at equal-or-better prices', () => {
    expect(queueAhead(ticketBook, 'buy', 0.306)).toBe(200)
    expect(queueAhead(ticketBook, 'buy', 0.305)).toBe(200)
    expect(queueAhead(ticketBook, 'buy', 0.304)).toBe(600)
    expect(queueAhead(ticketBook, 'sell', 0.309)).toBe(150)
  })

  it('labels whether a price is marketable, inside or outside the range', () => {
    expect(fillOutlook({ side: 'buy', price: 0.309, stats: ticketStats, book: ticketBook }).key).toBe('now')
    expect(fillOutlook({ side: 'buy', price: 0.3075, stats: ticketStats, book: ticketBook }).key).toBe('inside')
    expect(fillOutlook({
      side: 'buy',
      price: 0.299,
      stats: ticketStats,
      book: ticketBook,
      range: { low: 0.3, high: 0.314 }
    }).key).toBe('outside')
    expect(fillOutlook({ side: 'buy', price: 0.306, stats: ticketStats, book: ticketBook }).key).toBe('queued')
    expect(fillOutlook({ side: 'buy', price: 0.3, stats: {}, book: { asks: [], bids: [] } }).key).toBe('best')
    expect(fillOutlook({ side: 'buy', price: 0, stats: ticketStats, book: ticketBook }).key).toBe('none')
  })

  it('resolves the now price from the walked book', () => {
    expect(nowPrice({ side: 'buy', intent: 'receive', amount: 500, book: ticketBook }).price).toBe(0.313)
    expect(nowPrice({ side: 'sell', intent: 'spend', amount: 300, book: ticketBook }).price).toBe(0.304)
    expect(nowPrice({ side: 'buy', intent: 'spend', amount: 0, book: ticketBook })).toBeNull()
  })
})

describe('order plans', () => {
  it('spends a fixed HBD budget and never relaxes the price cap', () => {
    const plan = orderPlan({
      side: 'buy',
      intent: 'spend',
      amount: 155,
      limitPrice: 0.313,
      book: ticketBook,
      slippageBps: 0
    })
    expect(plan.amountToSell).toBe(155)
    expect(plan.limitPrice).toBe(0.313)
    expect(plan.minToReceive).toBeCloseTo(Math.ceil((155 / 0.313) * 1000) / 1000, 8)
    expect(plan.amountToSell / plan.minToReceive).toBeLessThanOrEqual(0.313 + 1e-9)
    expect(plan.expectedReceive).toBeCloseTo(498.88, 1)
    expect(plan.complete).toBe(true)
    expect(plan.spendAsset).toBe('HBD')
    expect(plan.receiveAsset).toBe('HIVE')
  })

  it('receives a fixed HIVE target and bounds the spend', () => {
    const plan = orderPlan({
      side: 'buy',
      intent: 'receive',
      amount: 500,
      limitPrice: 0.313,
      book: ticketBook,
      slippageBps: 0
    })
    expect(plan.minToReceive).toBe(500)
    expect(plan.amountToSell).toBe(156.5)
    expect(plan.amountToSell / plan.minToReceive).toBeLessThanOrEqual(0.313 + 1e-9)
    expect(plan.expectedSpend).toBeCloseTo(155.35, 6)
    expect(plan.complete).toBe(true)
  })

  it('plans sells by spend and receive as well', () => {
    const spend = orderPlan({
      side: 'sell',
      intent: 'spend',
      amount: 300,
      limitPrice: 0.304,
      book: ticketBook,
      slippageBps: 0
    })
    expect(spend.amountToSell).toBe(300)
    expect(spend.minToReceive).toBe(91.2)
    expect(spend.expectedReceive).toBeCloseTo(91.6, 6)

    const receive = orderPlan({
      side: 'sell',
      intent: 'receive',
      amount: 90,
      limitPrice: 0.304,
      book: ticketBook,
      slippageBps: 0
    })
    expect(receive.minToReceive).toBe(90)
    expect(receive.amountToSell).toBeCloseTo(296.052, 3)
    expect(receive.expectedSpend).toBeCloseTo(294.736, 2)
    expect(receive.expectedReceive).toBeCloseTo(90, 6)
  })

  it('adds the slippage buffer in the protective direction', () => {
    const buy = orderPlan({ side: 'buy', intent: 'receive', amount: 100, limitPrice: 0.31, book: ticketBook, slippageBps: 100 })
    expect(buy.limitPrice).toBeCloseTo(0.3131, 8)
    const sell = orderPlan({ side: 'sell', intent: 'spend', amount: 100, limitPrice: 0.31, book: ticketBook, slippageBps: 100 })
    expect(sell.limitPrice).toBeCloseTo(0.3069, 8)
  })

  it('returns null for missing values', () => {
    expect(orderPlan({ side: 'buy', intent: 'spend', amount: 0, limitPrice: 0.3, book: ticketBook })).toBeNull()
    expect(orderPlan({ side: 'buy', intent: 'spend', amount: 10, limitPrice: 0, book: ticketBook })).toBeNull()
  })
})

describe('advanced order builders', () => {
  it('builds a stepped ladder with a remainder on the last level', () => {
    const ladder = ladderPlan({ side: 'buy', levels: 3, totalHive: 300, startPrice: 0.306, stepPercent: 1 })
    expect(ladder).toHaveLength(3)
    expect(ladder[0]).toMatchObject({ side: 'buy', price: 0.306, hive: 100 })
    expect(ladder[1].price).toBeCloseTo(0.30294, 6)
    expect(ladder[2].price).toBeCloseTo(0.29988, 6)
    expect(ladder.reduce((sum, row) => sum + row.hive, 0)).toBeCloseTo(300, 6)
    expect(ladderPlan({ side: 'buy', levels: 3, totalHive: 0, startPrice: 0.3 })).toEqual([])
  })

  it('quotes both sides and reports the spread capture', () => {
    const plan = bothSidesPlan({ mid: 0.3075, spreadPercent: 1, sizeHive: 500 })
    expect(plan.bid.price).toBeCloseTo(0.305962, 6)
    expect(plan.ask.price).toBeCloseTo(0.309037, 6)
    expect(plan.capture).toBeCloseTo(1.537, 3)
    expect(plan.capturePercent).toBeCloseTo(1, 6)
    expect(bothSidesPlan({ mid: 0, sizeHive: 10 })).toBeNull()
  })

  it('summarises liquid inventory and open order commitments', () => {
    const summary = inventorySummary({
      account: { balance: '100.000 HIVE', hbd_balance: '50.000 HBD', savings_hbd_balance: '1000.000 HBD' },
      openOrders: [
        { side: 'buy', hiveAmount: 500, totalHbd: 150 },
        { side: 'sell', hiveAmount: 200, totalHbd: 60 }
      ],
      stats: { mid: 0.31 }
    })
    expect(summary.liquidHive).toBe(100)
    expect(summary.buyingHive).toBe(500)
    expect(summary.sellingHive).toBe(200)
    expect(summary.heldHive).toBe(300)
    expect(summary.settledHive).toBe(600)
    expect(summary.openBuyAvg).toBeCloseTo(0.3, 8)
    expect(summary.openSellAvg).toBeCloseTo(0.3, 8)
    expect(summary.valueHbd).toBeCloseTo(186, 8)
  })
})

describe('ticket validation and expiry', () => {
  it('labels expiry presets and falls back safely', () => {
    expect(expiryLabel(3600)).toBe('1 hour')
    expect(expiryLabel(86400)).toBe('1 day')
    expect(expiryLabel(123)).toBe('27 days')
  })

  it('blocks overspending and warns about savings, fat fingers and duplicates', () => {
    const result = validateTicket({
      side: 'buy',
      price: 0.35,
      amountToSell: 100,
      minToReceive: 300,
      balanceHbd: 10,
      balanceSavingsHbd: 200,
      referencePrice: 0.31,
      openOrders: [{ side: 'buy', price: 0.35 }]
    })
    expect(result.valid).toBe(false)
    expect(result.errors[0]).toBe('Not enough HBD for this buy order.')
    expect(result.warnings.join(' ')).toMatch(/savings/i)
    expect(result.warnings.join(' ')).toMatch(/away from the current mid/i)
    expect(result.warnings.join(' ')).toMatch(/already have/i)
  })

  it('accepts a valid ticket and rejects sub-minimum sizes', () => {
    expect(validateTicket({
      side: 'sell',
      price: 0.3,
      amountToSell: 100,
      minToReceive: 30,
      balanceHive: 100
    }).valid).toBe(true)

    const dusty = validateTicket({
      side: 'sell',
      price: 0.3,
      amountToSell: 0.0004,
      minToReceive: 0.0001,
      balanceHive: 100
    })
    expect(dusty.errors.join(' ')).toMatch(/0\.001/)
  })

  it('builds explicit amounts and honours a short expiry', () => {
    const now = Date.UTC(2026, 11, 3, 12, 0, 0)
    const op = buildLimitOrder({
      owner: 'alice',
      side: 'buy',
      amountToSell: 155,
      minToReceive: 495.208,
      fillOrKill: true,
      expirySeconds: 3600,
      now
    })
    expect(op[2][1]).toMatchObject({
      amount_to_sell: '155.000 HBD',
      min_to_receive: '495.208 HIVE',
      fill_or_kill: true,
      expiration: '2026-12-03T13:00:00'
    })
  })

  it('detects a crossed price alert once', () => {
    expect(alertCrossed({ direction: 'above', price: 0.31 }, 0.311)).toBe(true)
    expect(alertCrossed({ direction: 'above', price: 0.31 }, 0.309)).toBe(false)
    expect(alertCrossed({ direction: 'below', price: 0.31 }, 0.309)).toBe(true)
    expect(alertCrossed({ direction: 'below', price: 0.31 }, 0.311)).toBe(false)
    expect(alertCrossed(null, 0.31)).toBe(false)
  })
})

// --- Charting and strategy -------------------------------------------------

import {
  emaSeries,
  gridPlan,
  marketPulse,
  rsiSeries,
  simulateGrid,
  tradeCandles
} from '../../src/services/market/market'

describe('chart aggregation', () => {
  it('aggregates trades into OHLC candles with volume', () => {
    const trades = [
      { date: '2026-12-03T10:00:10', price: 0.30, hive: 100, hbd: 30, side: 'buy' },
      { date: '2026-12-03T10:01:20', price: 0.31, hive: 50, hbd: 15.5, side: 'buy' },
      { date: '2026-12-03T10:02:30', price: 0.29, hive: 20, hbd: 5.8, side: 'sell' }
    ]
    const candles = tradeCandles(trades, { rangeMs: 60 * 60 * 1000, bucketMs: 60 * 1000, now: Date.parse('2026-12-03T10:10:00Z') })
    expect(candles).toHaveLength(3)
    expect(candles[0]).toMatchObject({ open: 0.30, high: 0.30, low: 0.30, close: 0.30, hive: 100 })
    expect(candles[1]).toMatchObject({ open: 0.31, high: 0.31, low: 0.31, close: 0.31 })
    expect(candles[2]).toMatchObject({ open: 0.29, high: 0.29, low: 0.29, close: 0.29 })
    expect(candles.reduce((sum, candle) => sum + candle.hive, 0)).toBe(170)
  })

  it('merges trades in the same bucket and ignores malformed rows', () => {
    const trades = [
      { date: '2026-12-03T10:00:10', price: 0.30, hive: 10, hbd: 3 },
      { date: '2026-12-03T10:00:40', price: 0.32, hive: 10, hbd: 3.2 },
      { date: '2026-12-03T10:01:10', price: 0.28, hive: 10, hbd: 2.8 },
      { date: 'bad', price: 1, hive: 1, hbd: 1 }
    ]
    const candles = tradeCandles(trades, { rangeMs: 60 * 60 * 1000, bucketMs: 60 * 1000, now: Date.parse('2026-12-03T10:10:00Z') })
    expect(candles).toHaveLength(2)
    expect(candles[0]).toMatchObject({ open: 0.30, high: 0.32, low: 0.30, close: 0.32 })
    expect(candles[1].close).toBe(0.28)
  })

  it('computes EMA and RSI series', () => {
    expect(emaSeries([1, 2, 3], 3)).toHaveLength(3)
    expect(emaSeries([1, 2, 3], 3)[2]).toBeGreaterThan(2)
    const rsi = rsiSeries([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], 14)
    expect(rsi[0]).toBeNull()
    expect(rsi[rsi.length - 1]).toBeGreaterThan(90)
  })

  it('describes buy/sell flow and book imbalance', () => {
    const pulse = marketPulse({
      trades: [
        { date: '2026-12-03T10:00:00', price: 0.30, hive: 100, hbd: 30, side: 'buy' },
        { date: '2026-12-03T10:05:00', price: 0.305, hive: 50, hbd: 15.25, side: 'buy' },
        { date: '2026-12-03T10:10:00', price: 0.295, hive: 50, hbd: 14.75, side: 'sell' }
      ],
      book: {
        bids: [{ price: 0.298, hive: 300 }, { price: 0.29, hive: 100 }],
        asks: [{ price: 0.302, hive: 100 }]
      },
      stats: { mid: 0.3, spreadPercent: 0.5 }
    })
    expect(pulse.vwap).toBeCloseTo(60 / 200, 8)
    expect(pulse.flow).toBeCloseTo(0.5, 8)
    expect(pulse.imbalance).toBeCloseTo(0.5, 8)
    expect(['bullish', 'neutral', 'bearish']).toContain(pulse.bias)
  })
})

describe('grid strategy', () => {
  it('builds an arithmetic grid around the mid and reports capital', () => {
    const plan = gridPlan({
      mid: 0.30,
      lower: 0.28,
      upper: 0.32,
      levels: 5,
      sizeHive: 100
    })
    expect(plan.buys.map(level => level.price)).toEqual([0.28, 0.29])
    expect(plan.sells.map(level => level.price)).toEqual([0.31, 0.32])
    expect(plan.requiredHbd).toBe(57)
    expect(plan.requiredHive).toBe(200)
    expect(plan.gap).toBeCloseTo(0.01, 8)
    expect(plan.profitPerCycle).toBeCloseTo(1, 8)
    expect(plan.profitPercent).toBeCloseTo(3.333, 2)
  })

  it('can build one-sided grids', () => {
    const buysOnly = gridPlan({ mid: 0.30, lower: 0.28, upper: 0.32, levels: 5, sizeHive: 100, sides: 'buy' })
    expect(buysOnly.buys).toHaveLength(2)
    expect(buysOnly.sells).toHaveLength(0)
    expect(buysOnly.requiredHive).toBe(0)
    const sellsOnly = gridPlan({ mid: 0.30, lower: 0.28, upper: 0.32, levels: 5, sizeHive: 100, sides: 'sell' })
    expect(sellsOnly.buys).toHaveLength(0)
    expect(sellsOnly.sells).toHaveLength(2)
    expect(sellsOnly.requiredHbd).toBe(0)
  })

  it('supports geometric spacing and skew', () => {
    const plan = gridPlan({
      mid: 0.30,
      lower: 0.28,
      upper: 0.32,
      levels: 5,
      sizeHive: 100,
      spacing: 'geometric',
      skew: 0.1
    })
    expect(plan.levels).toHaveLength(5)
    expect(plan.gap).toBeGreaterThan(0)
    expect(plan.buys[0].hive).toBe(110)
    expect(plan.sells[0].hive).toBe(90)
    expect(gridPlan({ mid: 0, lower: 1, upper: 2, sizeHive: 1 })).toBeNull()
  })

  it('simulates crossings without shorting', () => {
    const plan = gridPlan({ mid: 0.30, lower: 0.28, upper: 0.32, levels: 5, sizeHive: 100 })
    const simulation = simulateGrid({
      plan,
      trades: [
        { date: '2026-12-03T10:00:00', price: 0.30, hive: 10, hbd: 3 },
        { date: '2026-12-03T10:01:00', price: 0.29, hive: 10, hbd: 2.9 },
        { date: '2026-12-03T10:02:00', price: 0.31, hive: 10, hbd: 3.1 }
      ]
    })
    expect(simulation.buys).toBe(1)
    expect(simulation.sells).toBe(1)
    expect(simulation.cycles).toBe(1)
    expect(simulation.cashHbd).toBe(2)
    expect(simulation.inventoryHive).toBe(0)
  })
})

// --- Depth alerts and paper trading ---------------------------------------

import {
  depthWithin,
  findWalls,
  paperGridMetrics,
  paperGridStart,
  paperGridStep,
  wallKey
} from '../../src/services/market/market'

describe('depth alerts', () => {
  const alertBook = {
    bids: [{ price: 0.298, hive: 300 }, { price: 0.295, hive: 100 }, { price: 0.27, hive: 9000 }],
    asks: [{ price: 0.302, hive: 100 }, { price: 0.31, hive: 2000 }]
  }

  it('measures depth imbalance inside a percentage band', () => {
    const depth = depthWithin(alertBook, 0.3, 2)
    expect(depth.bidHive).toBe(400)
    expect(depth.askHive).toBe(100)
    expect(depth.imbalance).toBeCloseTo(0.6, 8)
    expect(depthWithin(alertBook, 0, 2).imbalance).toBeNull()
  })

  it('finds walls near the mid and ignores far levels', () => {
    const walls = findWalls(alertBook, 0.3, { pct: 4, minHive: 1000 })
    expect(walls).toHaveLength(1)
    expect(walls[0]).toMatchObject({ side: 'ask', price: 0.31, hive: 2000 })
    expect(wallKey(walls[0])).toBe('ask|0.310000')
    expect(findWalls(alertBook, 0.3, { pct: 2, minHive: 5000 })).toEqual([])
  })
})

describe('paper grid', () => {
  it('fills rungs forward, never shorts, and marks to market', () => {
    const plan = gridPlan({ mid: 0.30, lower: 0.29, upper: 0.31, levels: 3, sizeHive: 100 })
    const state = paperGridStart({ plan, hbd: 1000, hive: 0, mid: 0.30, now: 0 })
    const stepped = paperGridStep(state, [
      { date: '2026-12-03T10:00:00', price: 0.30, hive: 10, hbd: 3 },
      { date: '2026-12-03T10:01:00', price: 0.29, hive: 10, hbd: 2.9 },
      { date: '2026-12-03T10:02:00', price: 0.31, hive: 10, hbd: 3.1 }
    ], 0.31)
    expect(stepped.orders.filter(order => order.filled)).toHaveLength(2)
    expect(stepped.cashHbd).toBe(1002)
    expect(stepped.inventoryHive).toBe(0)
    const metrics = paperGridMetrics(stepped, 0.31)
    expect(metrics.equity).toBe(1002)
    expect(metrics.pnl).toBe(2)
    expect(metrics.fills).toBe(2)
  })

  it('does not sell inventory it does not have', () => {
    const plan = gridPlan({ mid: 0.30, lower: 0.29, upper: 0.31, levels: 3, sizeHive: 100 })
    const state = paperGridStart({ plan, hbd: 1000, hive: 0, mid: 0.30, now: 0 })
    const stepped = paperGridStep(state, [
      { date: '2026-12-03T10:00:00', price: 0.31, hive: 10, hbd: 3.1 },
      { date: '2026-12-03T10:01:00', price: 0.29, hive: 10, hbd: 2.9 }
    ], 0.30)
    expect(stepped.orders.filter(order => order.filled).map(order => order.side)).toEqual(['buy'])
    expect(stepped.inventoryHive).toBe(100)
  })
})
