import { beforeEach, describe, expect, it, vi } from 'vitest'
import InternalMarket from '../../src/components/InternalMarket.vue'
import { getHivePrices } from '../../src/services/prices'

vi.mock('src/services/prices', () => ({ getHivePrices: vi.fn() }))

const ACCOUNT = {
  balance: '100.000 HIVE',
  hbd_balance: '100.000 HBD'
}

function makeContext ({
  username = 'alice',
  accounts = { alice: ACCOUNT },
  openOrders = [],
  openOrdersError = '',
  accountError = ''
} = {}) {
  const api = {
    getTickerAsync: vi.fn().mockResolvedValue({ latest: '0.3000' }),
    getOrderBookAsync: vi.fn().mockResolvedValue({ asks: [], bids: [] }),
    getRecentTradesAsync: vi.fn().mockResolvedValue([]),
    getCurrentMedianHistoryPriceAsync: vi.fn().mockResolvedValue({ base: '0.300 HBD', quote: '1.000 HIVE' }),
    getOpenOrdersAsync: vi.fn().mockResolvedValue([])
  }
  const store = {
    user: { username },
    accounts,
    getAccount: vi.fn().mockResolvedValue(ACCOUNT),
    addToQueue: vi.fn()
  }
  const notify = vi.fn()
  const ctx = {
    ticker: {},
    book: { asks: [], bids: [] },
    trades: [],
    prices: null,
    medianHistory: null,
    loading: true,
    refreshing: false,
    loadError: '',
    lastUpdated: null,
    openOrders,
    openOrdersError,
    accountError,
    cancellingId: null,
    cancellingAll: false,
    stackMode: false,
    refreshingAccount: false,
    fastConfirmUntil: 0,
    $hive: { api },
    $hiveStore: store,
    $q: { notify },
    $refs: {},
    get loggedInUser () { return this.$hiveStore.user.username },
    get account () { return this.loggedInUser ? this.$hiveStore.accounts[this.loggedInUser] : null }
  }
  ctx.loadOpenOrders = InternalMarket.methods.loadOpenOrders.bind(ctx)
  ctx.refreshAccount = InternalMarket.methods.refreshAccount.bind(ctx)
  ctx.loadMarketData = InternalMarket.methods.loadMarketData.bind(ctx)
  ctx.queueOrders = InternalMarket.methods.queueOrders.bind(ctx)
  return { ctx, api, store, notify }
}

beforeEach(() => {
  getHivePrices.mockReset()
  getHivePrices.mockResolvedValue({ hive: { usd: 0.3 }, hive_dollar: { usd: 1 } })
})

describe('internal market open orders', () => {
  it('keeps previously loaded orders and surfaces an error when a refresh fails', async () => {
    const prior = [{ orderid: 7, side: 'buy', totalHbd: 12, hiveAmount: 0 }]
    const { ctx, api } = makeContext({ openOrders: prior })
    api.getOpenOrdersAsync.mockRejectedValue(new Error('node unavailable'))

    await ctx.loadOpenOrders()

    expect(ctx.openOrders).toBe(prior)
    expect(ctx.openOrdersError).toContain('Open orders could not be loaded')
  })

  it('clears the error after a successful load', async () => {
    const { ctx, api } = makeContext({ openOrdersError: 'stale error' })
    api.getOpenOrdersAsync.mockResolvedValue([{
      orderid: 9,
      created: '2026-01-01T00:00:00',
      expiration: '2026-01-02T00:00:00',
      sell_price: { base: '1.000 HBD', quote: '3.000 HIVE' }
    }])

    await ctx.loadOpenOrders()

    expect(ctx.openOrdersError).toBe('')
    expect(ctx.openOrders).toHaveLength(1)
    expect(ctx.openOrders[0]).toMatchObject({ orderid: 9, side: 'buy' })
  })

  it('clears orders without an error when logged out', async () => {
    const { ctx, api } = makeContext({
      username: '',
      accounts: {},
      openOrders: [{ orderid: 1 }],
      openOrdersError: 'stale error'
    })

    await ctx.loadOpenOrders()

    expect(ctx.openOrders).toEqual([])
    expect(ctx.openOrdersError).toBe('')
    expect(api.getOpenOrdersAsync).not.toHaveBeenCalled()
  })

  it('blocks cancel/replace review when open orders failed and the cancel target is unknown', () => {
    const { ctx, store, notify } = makeContext({ openOrdersError: 'Open orders could not be loaded.' })

    ctx.queueOrders({
      orders: [{ side: 'buy', amountToSell: 5, minToReceive: 1 }],
      cancels: ['99']
    })

    expect(store.addToQueue).not.toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringContaining('Open orders could not be loaded')
    }))
  })

  it('surfaces an account refresh failure while still loading orders', async () => {
    const { ctx, store, api } = makeContext({ openOrdersError: 'stale error' })
    store.getAccount.mockRejectedValue(new Error('account unavailable'))

    await ctx.refreshAccount()

    expect(ctx.accountError).toContain('Account balances')
    expect(ctx.refreshingAccount).toBe(false)
    expect(api.getOpenOrdersAsync).toHaveBeenCalled()
    expect(ctx.openOrdersError).toBe('')
  })

  it('keeps market data usable when loading the account fails', async () => {
    const { ctx, store, api } = makeContext({ accounts: {} })
    store.getAccount.mockRejectedValue(new Error('account unavailable'))
    api.getTickerAsync.mockResolvedValue({ latest: '0.3000' })

    await ctx.loadMarketData()

    expect(ctx.accountError).toContain('Account balances')
    expect(ctx.loading).toBe(false)
    expect(ctx.refreshing).toBe(false)
    expect(ctx.loadError).toBe('')
    expect(ctx.ticker).toEqual({ latest: '0.3000' })
    expect(ctx.lastUpdated).not.toBeNull()
    expect(api.getOpenOrdersAsync).toHaveBeenCalled()
  })
})
