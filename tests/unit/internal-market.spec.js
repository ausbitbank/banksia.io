import { beforeEach, describe, expect, it, vi } from 'vitest'
import InternalMarket from '../../src/components/InternalMarket.vue'
import { getHivePricesSnapshot } from '../../src/services/prices'

vi.mock('src/services/prices', () => ({ getHivePricesSnapshot: vi.fn() }))

const ACCOUNT = {
  balance: '100.000 HIVE',
  hbd_balance: '100.000 HBD'
}

function deferred () {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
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
    medianFetchedAt: 0,
    ordersLoading: false,
    accountLoading: false,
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
  for (const name of [
    'loadOpenOrders',
    'refreshAccount',
    'refreshBalances',
    'refreshOrders',
    'confirmBalances',
    'fetchAccount',
    'loadMarketData',
    'performMarketLoad',
    'refreshMedianHistory',
    'refreshPrices',
    'queueOrders'
  ]) {
    ctx[name] = InternalMarket.methods[name].bind(ctx)
  }
  for (const name of ['stats', 'fair', 'fairSourceLabel', 'fairPremiumLabel']) {
    Object.defineProperty(ctx, name, { get: () => InternalMarket.computed[name].call(ctx) })
  }
  return { ctx, api, store, notify }
}

beforeEach(() => {
  getHivePricesSnapshot.mockReset()
  getHivePricesSnapshot.mockResolvedValue({
    value: { hive: { usd: 0.3 }, hive_dollar: { usd: 1 } },
    source: 'coingecko'
  })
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

  it('renders core market data before the external quote resolves', async () => {
    const pendingPrices = deferred()
    getHivePricesSnapshot.mockReturnValue(pendingPrices.promise)
    const { ctx, api } = makeContext()
    const loading = ctx.loadMarketData()

    await new Promise(resolve => setTimeout(resolve, 0))

    expect(api.getTickerAsync).toHaveBeenCalled()
    expect(ctx.ticker).toEqual({ latest: '0.3000' })
    expect(ctx.loading).toBe(false)
    expect(ctx.lastUpdated).not.toBeNull()
    expect(ctx.prices).toBeNull()

    pendingPrices.resolve({
      value: { hive: { usd: 0.3 }, hive_dollar: { usd: 1 } },
      source: 'hive-median'
    })
    await loading

    expect(ctx.prices.source).toBe('hive-median')
    expect(ctx.fair.source).toBe('hive-median')
    expect(InternalMarket.computed.fairSourceLabel.call(ctx)).toBe('On-chain median')
    expect(InternalMarket.computed.fairPremiumLabel.call(ctx)).toContain('vs median')
  })

  it('starts the account and open-order requests together', async () => {
    const pendingAccount = deferred()
    const { ctx, store, api } = makeContext({ accounts: {} })
    store.getAccount.mockReturnValue(pendingAccount.promise)

    const refresh = ctx.refreshAccount()
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(api.getOpenOrdersAsync).toHaveBeenCalledWith('alice')
    expect(store.getAccount).toHaveBeenCalledWith('alice', { force: true, throwOnError: true })

    pendingAccount.resolve(ACCOUNT)
    await refresh
    expect(ctx.accountError).toBe('')
    expect(ctx.refreshingAccount).toBe(false)
  })

  it('coalesces overlapping market loads', async () => {
    const pendingTicker = deferred()
    const { ctx, api } = makeContext()
    api.getTickerAsync.mockReturnValue(pendingTicker.promise)

    const first = ctx.loadMarketData()
    const second = ctx.loadMarketData()
    pendingTicker.resolve({ latest: '0.3500' })
    await Promise.all([first, second])

    expect(api.getTickerAsync).toHaveBeenCalledTimes(1)
    expect(ctx.ticker).toEqual({ latest: '0.3500' })
  })

  it('does not refetch account or open orders on a quiet market poll', async () => {
    const { ctx, api, store } = makeContext()

    await ctx.loadMarketData({ quiet: true })

    expect(api.getTickerAsync).toHaveBeenCalled()
    expect(api.getOrderBookAsync).toHaveBeenCalled()
    expect(api.getRecentTradesAsync).toHaveBeenCalled()
    expect(api.getOpenOrdersAsync).not.toHaveBeenCalled()
    expect(store.getAccount).not.toHaveBeenCalled()
    expect(ctx.refreshing).toBe(false)
  })

  it('fetches median history once and shares it with the price fallback', async () => {
    const { ctx, api } = makeContext()

    await ctx.loadMarketData()

    expect(api.getCurrentMedianHistoryPriceAsync).toHaveBeenCalledTimes(1)
    const options = getHivePricesSnapshot.mock.calls[0][0]
    expect(options).toBeTruthy()
    await expect(options.median).resolves.toMatchObject({ base: '0.300 HBD' })
    expect(ctx.medianHistory).toMatchObject({ base: '0.300 HBD' })
  })

  it('ignores an older open-order response after the account changes', async () => {
    const firstOrders = deferred()
    const secondOrders = deferred()
    const { ctx, api, store } = makeContext()
    api.getOpenOrdersAsync
      .mockReturnValueOnce(firstOrders.promise)
      .mockReturnValueOnce(secondOrders.promise)

    const first = ctx.loadOpenOrders()
    store.user.username = 'bob'
    const second = ctx.loadOpenOrders()

    secondOrders.resolve([{
      orderid: 9,
      created: '2026-01-01T00:00:00',
      expiration: '2026-01-02T00:00:00',
      sell_price: { base: '1.000 HBD', quote: '3.000 HIVE' }
    }])
    await second
    firstOrders.resolve([{
      orderid: 7,
      created: '2026-01-01T00:00:00',
      expiration: '2026-01-02T00:00:00',
      sell_price: { base: '1.000 HBD', quote: '3.000 HIVE' }
    }])
    await first

    expect(ctx.openOrders.map(order => order.orderid)).toEqual([9])
    expect(ctx.ordersLoading).toBe(false)
  })
})
