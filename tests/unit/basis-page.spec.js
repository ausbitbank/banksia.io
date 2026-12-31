import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  apiGetAccountHistory: vi.fn(),
  apiGetAccountHistoryFiltered: vi.fn(),
  apiGetGlobalProps: vi.fn()
}))

const prices = vi.hoisted(() => ({
  getHiveHistoricalPrices: vi.fn(),
  findHistoricalPrice: vi.fn()
}))

vi.mock('src/services/api', () => api)
vi.mock('src/services/prices', () => prices)

import BasisPage from '../../src/pages/basis.vue'

function basisPageContext () {
  const ctx = {
    ...BasisPage.data(),
    $hiveStore: {
      user: { username: 'alice' },
      globalProps: {
        hbd_print_rate: 10000,
        hive_per_vest: '1000000000000',
        total_vesting_shares: '1000.000000 VESTS',
        total_vesting_fund_hive: '500.000 HIVE'
      }
    },
    $q: { notify: vi.fn() }
  }
  for (const [name, method] of Object.entries(BasisPage.methods)) {
    ctx[name] = method.bind(ctx)
  }
  Object.defineProperty(ctx, 'signedInAccount', {
    get: () => BasisPage.computed.signedInAccount.call(ctx)
  })
  Object.defineProperty(ctx, 'account', {
    get: () => BasisPage.computed.account.call(ctx)
  })
  return ctx
}

describe('Basis page history filters', () => {
  beforeEach(() => {
    localStorage.clear()
    api.apiGetAccountHistory.mockReset()
    api.apiGetAccountHistoryFiltered.mockReset()
    api.apiGetGlobalProps.mockReset()
    prices.getHiveHistoricalPrices.mockReset()
    prices.findHistoricalPrice.mockReset()
    api.apiGetAccountHistory.mockResolvedValue([])
    api.apiGetAccountHistoryFiltered.mockResolvedValue([])
    prices.getHiveHistoricalPrices.mockResolvedValue({
      series: { HIVE: [], HBD: [] },
      missing: []
    })
    prices.findHistoricalPrice.mockReturnValue(null)
  })

  it('passes uint64-safe decimal filter strings to account history unchanged', async () => {
    api.apiGetAccountHistoryFiltered.mockResolvedValue([])
    const ctx = basisPageContext()

    await ctx.loadHiveHistory()

    expect(api.apiGetGlobalProps).not.toHaveBeenCalled()
    expect(api.apiGetAccountHistoryFiltered).toHaveBeenCalledWith('alice', {
      from: -1,
      limit: 1000,
      low: '14690462188840157564',
      high: '3801088',
      force: true,
      retries: 3
    })
    expect(api.apiGetAccountHistoryFiltered).toHaveBeenCalledWith('alice', {
      from: -1,
      limit: 1,
      low: '0',
      high: '1',
      force: true,
      retries: 3
    })
    expect(api.apiGetAccountHistory).not.toHaveBeenCalled()
  })

  it('loads a year of witness rewards and fills historical USD prices', async () => {
    const nowIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 19)
    const oldIso = '2020-01-01T00:00:00'
    const producerRow = (index, timestamp) => [index, {
      timestamp,
      trx_id: 'txp' + index,
      op: ['producer_reward', { producer: 'alice', vesting_shares: '10.000000 VESTS' }]
    }]
    api.apiGetAccountHistoryFiltered.mockImplementation(async (_name, options) => {
      if (options.high === '1') {
        if (options.from === -1) return [producerRow(100, nowIso)]
        if (options.limit === 1) {
          const index = Math.min(options.from, 100)
          return [producerRow(index, index >= 80 ? nowIso : oldIso)]
        }
        return []
      }
      if (options.high === '3801088') {
        return [[99, {
          timestamp: nowIso,
          trx_id: 'tx1',
          op: ['transfer', { from: 'bob', to: 'alice', amount: '10.000 HIVE', memo: '' }]
        }]]
      }
      return []
    })
    api.apiGetAccountHistory.mockResolvedValue([
      producerRow(80, nowIso),
      producerRow(81, nowIso),
      producerRow(100, nowIso)
    ])
    prices.findHistoricalPrice.mockImplementation((_history, asset) =>
      asset === 'HIVE' || asset === 'HP' ? 0.5 : null
    )
    const ctx = basisPageContext()

    await ctx.loadHiveHistory()

    expect(api.apiGetAccountHistory).toHaveBeenCalledWith('alice', 100, 101, { force: true, retries: 3 })
    const transfer = ctx.events.find(event => event.txId === 'tx1')
    expect(transfer.priceUsd).toBe(0.5)
    const witness = ctx.events.find(event => event.asset === 'HP' && event.type === 'income')
    expect(witness.quantity).toBeCloseTo(15, 8)
    expect(witness.priceUsd).toBe(0.5)
    expect(witness.memo).toContain('3 ops')
    expect(ctx.hiveNotice).toContain('3 witness reward row(s)')
    expect(ctx.hiveNotice).toContain('filled 2 historical USD price(s)')
  })
})
