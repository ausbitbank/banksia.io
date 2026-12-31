import { describe, it, expect } from 'vitest'
import {
  COST_BASIS_CSV_HEADER,
  COST_BASIS_EVENT_TYPES,
  COST_BASIS_TAX_COLUMNS,
  MAX_COST_BASIS_EVENTS,
  attachMissingPrices,
  clearCostBasisEvents,
  computeCostBasis,
  eventsToCostBasisCsv,
  loadCostBasisEvents,
  mergeHiveHistoryEvents,
  normalizeHiveHistoryOps,
  parseCostBasisCsv,
  resultToTaxCsv,
  saveCostBasisEvents,
  toTaxCsv
} from 'src/services/wallet/costBasis'

const DAY = 24 * 60 * 60 * 1000
const BASE = Date.UTC(2025, 0, 1, 0, 0, 0)

function makeEvent (id, overrides = {}) {
  return {
    id,
    timestamp: BASE,
    type: 'buy',
    asset: 'HIVE',
    quantity: 1,
    priceUsd: 1,
    feeUsd: 0,
    ...overrides
  }
}

function closeTo (value, expected, digits = 8) {
  expect(value).not.toBeNull()
  expect(Number(value)).toBeCloseTo(expected, digits)
}

function memoryStorage () {
  const map = new Map()
  return {
    getItem (key) {
      return map.has(key) ? map.get(key) : null
    },
    setItem (key, value) {
      map.set(key, String(value))
    },
    removeItem (key) {
      map.delete(key)
    }
  }
}

describe('cost basis ledger methods', () => {
  const multiLot = [
    makeEvent('buy-1', { timestamp: BASE, quantity: 1, priceUsd: 10 }),
    makeEvent('buy-2', { timestamp: BASE + DAY, quantity: 1, priceUsd: 30 }),
    makeEvent('buy-3', { timestamp: BASE + 2 * DAY, quantity: 1, priceUsd: 20 }),
    makeEvent('sell-1', { timestamp: BASE + 3 * DAY, type: 'sell', quantity: 1, priceUsd: 25 })
  ]

  it('uses FIFO, LIFO, HIFO and average cost deterministically across multiple lots', () => {
    const fifo = computeCostBasis({ events: multiLot, method: 'fifo' })
    expect(fifo.method).toBe('fifo')
    expect(fifo.disposals).toHaveLength(1)
    closeTo(fifo.disposals[0].costBasisUsd, 10)
    closeTo(fifo.disposals[0].realizedGainUsd, 15)
    expect(fifo.disposals[0].holdingDays).toBe(3)
    expect(fifo.disposals[0].matchedLots[0].eventId).toBe('buy-1')
    closeTo(fifo.summaryByAsset.HIVE.remainingQuantity, 2)
    closeTo(fifo.summaryByAsset.HIVE.remainingCostBasisUsd, 50)
    closeTo(fifo.totals.realizedGainUsd, 15)

    const lifo = computeCostBasis({ events: multiLot, method: 'lifo' })
    expect(lifo.method).toBe('lifo')
    closeTo(lifo.disposals[0].costBasisUsd, 20)
    closeTo(lifo.disposals[0].realizedGainUsd, 5)
    expect(lifo.disposals[0].holdingDays).toBe(1)
    expect(lifo.disposals[0].matchedLots[0].eventId).toBe('buy-3')

    const hifo = computeCostBasis({ events: multiLot, method: 'hifo' })
    expect(hifo.method).toBe('hifo')
    closeTo(hifo.disposals[0].costBasisUsd, 30)
    closeTo(hifo.disposals[0].realizedGainUsd, -5)
    expect(hifo.disposals[0].holdingDays).toBe(2)
    expect(hifo.disposals[0].matchedLots[0].eventId).toBe('buy-2')

    const average = computeCostBasis({ events: multiLot, method: 'average' })
    expect(average.method).toBe('average')
    closeTo(average.disposals[0].costBasisUsd, 20)
    closeTo(average.disposals[0].realizedGainUsd, 5)
    expect(average.lots).toHaveLength(1)
    expect(average.lots[0].pooled).toBe(true)
    closeTo(average.lots[0].remainingQuantity, 2)
    closeTo(average.lots[0].unitCost, 20)
    closeTo(average.summaryByAsset.HIVE.remainingCostBasisUsd, 40)
  })

  it('accepts the average method alias and ignores order of input events', () => {
    const reversed = computeCostBasis({ events: [...multiLot].reverse(), method: 'avg' })
    expect(reversed.method).toBe('average')
    closeTo(reversed.disposals[0].realizedGainUsd, 5)
    expect(reversed.disposals[0].eventId).toBe('sell-1')
  })
})

describe('fee handling and transfer movement', () => {
  it('adds buy fees to cost basis and deducts sell fees from proceeds', () => {
    const events = [
      makeEvent('buy-fee', { timestamp: BASE, quantity: 2, priceUsd: 10, feeUsd: 2 }),
      makeEvent('sell-fee', {
        timestamp: BASE + DAY,
        type: 'sell',
        quantity: 1,
        priceUsd: 30,
        feeUsd: 1.5
      }),
      makeEvent('sell-override', {
        timestamp: BASE + 2 * DAY,
        type: 'sell',
        quantity: 1,
        priceUsd: 999,
        proceedsUsd: 25
      })
    ]
    const result = computeCostBasis({ events, method: 'fifo' })
    expect(result.disposals).toHaveLength(2)

    closeTo(result.disposals[0].proceedsUsd, 28.5)
    closeTo(result.disposals[0].costBasisUsd, 11)
    closeTo(result.disposals[0].realizedGainUsd, 17.5)

    closeTo(result.disposals[1].proceedsUsd, 25)
    closeTo(result.disposals[1].costBasisUsd, 11)
    closeTo(result.disposals[1].realizedGainUsd, 14)

    closeTo(result.totals.proceedsUsd, 53.5)
    closeTo(result.totals.feesUsd, 3.5)
    closeTo(result.totals.realizedGainUsd, 31.5)
    closeTo(result.totals.costBasisUsd, 22)
    closeTo(result.totals.remainingCostBasisUsd, 0)
    expect(result.totals.complete).toBe(true)
  })

  it('treats transfer_out as non-taxable lot movement and transfer_in as a new lot', () => {
    const events = [
      makeEvent('open', { timestamp: BASE, type: 'opening', quantity: 2, priceUsd: 10 }),
      makeEvent('move-out', { timestamp: BASE + DAY, type: 'transfer_out', quantity: 1, priceUsd: 50 }),
      makeEvent('sell', { timestamp: BASE + 2 * DAY, type: 'sell', quantity: 1, priceUsd: 12 }),
      makeEvent('move-in', { timestamp: BASE + 3 * DAY, type: 'transfer_in', asset: 'HBD', quantity: 5, priceUsd: 0.9 })
    ]
    const result = computeCostBasis({ events, method: 'fifo' })
    const transferDisposal = result.disposals.find(item => item.eventId === 'move-out')
    expect(transferDisposal.taxable).toBe(false)
    closeTo(transferDisposal.proceedsUsd, 0)
    closeTo(transferDisposal.costBasisUsd, 10)
    closeTo(transferDisposal.realizedGainUsd, 0)
    expect(transferDisposal.holdingDays).toBe(1)
    expect(transferDisposal.matchedLots).toHaveLength(1)

    const saleDisposal = result.disposals.find(item => item.eventId === 'sell')
    expect(saleDisposal.taxable).toBe(true)
    closeTo(saleDisposal.realizedGainUsd, 2)
    closeTo(result.totals.realizedGainUsd, 2)
    closeTo(result.summaryByAsset.HIVE.remainingQuantity, 0)
    closeTo(result.summaryByAsset.HBD.remainingQuantity, 5)
    closeTo(result.summaryByAsset.HBD.remainingCostBasisUsd, 4.5)
  })

  it('records standalone fee events without creating lots', () => {
    const events = [
      makeEvent('fee-1', { timestamp: BASE, type: 'fee', asset: 'HBD', quantity: 2, priceUsd: 0.5 }),
      makeEvent('fee-2', { timestamp: BASE + DAY, type: 'fee', asset: 'HIVE', quantity: 1, priceUsd: null }),
      makeEvent('fee-3', {
        timestamp: BASE + 2 * DAY,
        type: 'fee',
        asset: 'HIVE',
        quantity: 1,
        priceUsd: null,
        feeUsd: 0.25
      })
    ]
    const result = computeCostBasis({ events })
    expect(result.lots).toHaveLength(0)
    closeTo(result.feesUsd, 1.25)
    closeTo(result.totals.feesUsd, 1.25)
    closeTo(result.summaryByAsset.HBD.feesUsd, 1)
    expect(result.coverage.unpricedEvents.some(item => item.eventId === 'fee-2')).toBe(true)
    expect(result.coverage.unpricedEvents.some(item => item.eventId === 'fee-3')).toBe(false)
  })
})

describe('income, opening balances and missing prices', () => {
  it('creates lots for opening and income events and values income separately', () => {
    const events = [
      makeEvent('open-1', { timestamp: BASE, type: 'opening', quantity: 3, priceUsd: 2 }),
      makeEvent('income-1', { timestamp: BASE + DAY, type: 'income', quantity: 1, priceUsd: 0.5, feeUsd: 0.1 }),
      makeEvent('sell-all', { timestamp: BASE + 2 * DAY, type: 'sell', quantity: 4, priceUsd: 1 })
    ]
    const result = computeCostBasis({ events, method: 'fifo' })
    closeTo(result.incomeUsd, 0.5)
    closeTo(result.totals.incomeUsd, 0.5)
    closeTo(result.totals.feesUsd, 0.1)
    expect(result.disposals).toHaveLength(1)
    closeTo(result.disposals[0].costBasisUsd, 6.6)
    closeTo(result.disposals[0].proceedsUsd, 4)
    closeTo(result.disposals[0].realizedGainUsd, -2.6)
    expect(result.disposals[0].matchedLots).toHaveLength(2)
    closeTo(result.summaryByAsset.HIVE.incomeUsd, 0.5)
    closeTo(result.summaryByAsset.HIVE.remainingQuantity, 0)
    expect(result.coverage.matchedEvents).toBe(1)
    expect(result.coverage.unmatchedEvents).toBe(0)
  })

  it('reports unmatched sell quantity instead of dropping it', () => {
    const events = [
      makeEvent('buy-1', { timestamp: BASE, quantity: 1, priceUsd: 10 }),
      makeEvent('sell-too-many', {
        timestamp: BASE + DAY,
        type: 'sell',
        quantity: 2,
        priceUsd: 15,
        feeUsd: 3
      })
    ]
    const result = computeCostBasis({ events })
    expect(result.disposals).toHaveLength(1)
    const disposal = result.disposals[0]
    closeTo(disposal.quantity, 2)
    closeTo(disposal.matchedQuantity, 1)
    closeTo(disposal.unmatchedQuantity, 1)
    closeTo(disposal.proceedsUsd, 13.5)
    closeTo(disposal.costBasisUsd, 10)
    closeTo(disposal.realizedGainUsd, 3.5)
    expect(result.coverage.unmatchedEvents).toBe(1)
    expect(result.coverage.matchedEvents).toBe(0)
    expect(result.coverage.unmatchedSells).toHaveLength(1)
    expect(result.coverage.unmatchedSells[0].eventId).toBe('sell-too-many')
    closeTo(result.coverage.unmatchedSells[0].quantity, 1)
    closeTo(result.totals.unmatchedQuantity, 1)
    expect(result.totals.complete).toBe(false)
    expect(result.warnings.some(line => /Unmatched sell quantity/.test(line))).toBe(true)
  })

  it('marks totals incomplete when invalid events are skipped', () => {
    const events = [
      makeEvent('buy-1', { timestamp: BASE, quantity: 1, priceUsd: 10 }),
      { id: 'broken-event', timestamp: BASE + DAY, type: 'not-a-type', asset: 'HIVE', quantity: 1 }
    ]
    const result = computeCostBasis({ events })
    expect(result.coverage.invalidEvents).toBe(1)
    expect(result.totals.complete).toBe(false)
    expect(result.warnings.some(line => /Skipped invalid event/.test(line))).toBe(true)

    const csv = resultToTaxCsv(result)
    const summaryRows = csv.split('\n').slice(4).map(line => line.split(','))
    const completeRow = summaryRows.find(item => item[0] === 'complete')
    expect(completeRow[2]).toBe('false')
  })

  it('leaves unknown price values null and flags both acquisition and disposal gaps', () => {
    const events = [
      makeEvent('buy-unknown', { timestamp: BASE, quantity: 2, priceUsd: null }),
      makeEvent('sell-1', { timestamp: BASE + DAY, type: 'sell', quantity: 1, priceUsd: 10 })
    ]
    const result = computeCostBasis({ events })
    expect(result.disposals[0].proceedsUsd).toBe(10)
    expect(result.disposals[0].costBasisUsd).toBeNull()
    expect(result.disposals[0].realizedGainUsd).toBeNull()
    expect(result.totals.complete).toBe(false)
    expect(result.totals.remainingCostBasisUsd).toBeNull()
    expect(result.coverage.unpricedEvents).toHaveLength(2)
    expect(result.coverage.unpricedEvents.map(item => item.eventId).sort()).toEqual(['buy-unknown', 'sell-1'])
    expect(result.warnings.some(line => /Missing USD price/.test(line))).toBe(true)
  })

  it('attaches only explicitly supplied prices and never fabricates a fallback', () => {
    const events = [
      makeEvent('needs-hive', { priceUsd: null }),
      makeEvent('needs-hbd', { asset: 'HBD', priceUsd: null }),
      makeEvent('already-priced', { asset: 'HBD', priceUsd: 1.01 })
    ]
    const attached = attachMissingPrices(events, { HIVE: 0.25, HBD: '' })
    expect(attached[0].priceUsd).toBe(0.25)
    expect(attached[1].priceUsd).toBeNull()
    expect(attached[2].priceUsd).toBe(1.01)

    const none = attachMissingPrices(events, {})
    expect(none[0].priceUsd).toBeNull()
    expect(none[1].priceUsd).toBeNull()

    const fromFunction = attachMissingPrices([makeEvent('fn', { priceUsd: null })], event => event.asset === 'HIVE' ? 0.3 : null)
    expect(fromFunction[0].priceUsd).toBe(0.3)
  })
})

describe('CSV import and event roundtrip', () => {
  it('parses valid rows, allows blank prices, and reports row errors', () => {
    const csv = [
      COST_BASIS_CSV_HEADER,
      '2025-01-15T12:00:00Z,buy,HIVE,2,10,1.5,bob,tx-1,"first, lot"',
      '2025-01-16T00:00:00Z,sell,HBD,5,,0,,tx-2,',
      '2025-01-17T00:00:00Z,buy,HIVE,-1,1,0,,,',
      '2025-01-17T00:00:00Z,stake,HIVE,1,1,0,,,',
      'not-a-date,buy,HIVE,1,1,0,,,',
      '2025-01-17T00:00:00Z,buy,DOGE,1,1,0,,,',
      '2025-01-17T00:00:00Z,buy,HIVE,1,abc,0,,,',
      '2025-01-17T00:00:00Z,buy,HIVE,1'
    ].join('\n')

    const { events, errors } = parseCostBasisCsv(csv)
    expect(events).toHaveLength(2)

    expect(events[0]).toMatchObject({
      type: 'buy',
      asset: 'HIVE',
      quantity: 2,
      priceUsd: 10,
      feeUsd: 1.5,
      counterparty: 'bob',
      txId: 'tx-1',
      memo: 'first, lot',
      source: 'csv'
    })
    expect(events[0].timestamp).toBe(Date.UTC(2025, 0, 15, 12, 0, 0))
    expect(events[1]).toMatchObject({
      type: 'sell',
      asset: 'HBD',
      quantity: 5,
      priceUsd: null,
      feeUsd: 0,
      counterparty: '',
      txId: 'tx-2',
      memo: ''
    })
    expect(events[1].timestamp).toBe(Date.UTC(2025, 0, 16, 0, 0, 0))

    expect(errors).toHaveLength(6)
    expect(errors.map(error => error.row)).toEqual([3, 4, 5, 6, 7, 8])
    expect(errors[0].field).toBe('quantity')
    expect(errors[0].message).toMatch(/non-negative/)
    expect(errors[1].field).toBe('type')
    expect(errors[2].field).toBe('timestamp')
    expect(errors[3].field).toBe('asset')
    expect(errors[4].field).toBe('priceUsd')
    expect(errors[5].field).toBe('columns')
  })

  it('rejects missing/extra/duplicate headers and empty input without throwing', () => {
    const missing = parseCostBasisCsv('timestamp,type,asset,quantity\n2025-01-01T00:00:00Z,buy,HIVE,1')
    expect(missing.events).toHaveLength(0)
    expect(missing.errors[0].field).toBe('header')
    expect(missing.errors[0].message).toMatch(/Missing column/)

    const duplicate = parseCostBasisCsv(COST_BASIS_CSV_HEADER + ',quantity\n')
    expect(duplicate.events).toHaveLength(0)
    expect(duplicate.errors.some(error => /Duplicate column/.test(error.message))).toBe(true)

    const extra = parseCostBasisCsv(COST_BASIS_CSV_HEADER + ',extra\n')
    expect(extra.events).toHaveLength(0)
    expect(extra.errors.some(error => /Unexpected column/.test(error.message))).toBe(true)

    const empty = parseCostBasisCsv('   \n\n')
    expect(empty.events).toHaveLength(0)
    expect(empty.errors[0].message).toMatch(/empty/i)
  })

  it('roundtrips events through the documented event CSV', () => {
    const source = [
      makeEvent('a', {
        timestamp: BASE,
        type: 'buy',
        asset: 'HE:LEO',
        quantity: 12.5,
        priceUsd: 0.125,
        feeUsd: 0.01,
        counterparty: 'alice',
        txId: 'tx-a',
        memo: 'Long term, lot "A"'
      }),
      makeEvent('b', {
        timestamp: BASE + DAY,
        type: 'sell',
        asset: 'HBD',
        quantity: 3,
        priceUsd: null,
        proceedsUsd: null,
        feeUsd: 0,
        memo: ''
      })
    ]
    const csv = eventsToCostBasisCsv(source)
    expect(csv.split('\n')[0]).toBe(COST_BASIS_CSV_HEADER)
    const parsed = parseCostBasisCsv(csv)
    expect(parsed.errors).toEqual([])
    expect(parsed.events).toHaveLength(2)

    const [first, second] = parsed.events
    expect(first.timestamp).toBe(source[0].timestamp)
    expect(first.type).toBe('buy')
    expect(first.asset).toBe('HE:LEO')
    expect(first.quantity).toBe(12.5)
    expect(first.priceUsd).toBe(0.125)
    expect(first.feeUsd).toBe(0.01)
    expect(first.counterparty).toBe('alice')
    expect(first.txId).toBe('tx-a')
    expect(first.memo).toBe('Long term, lot "A"')
    expect(first.source).toBe('csv')

    expect(second.timestamp).toBe(source[1].timestamp)
    expect(second.priceUsd).toBeNull()
    expect(second.feeUsd).toBe(0)
    expect(second.memo).toBe('')
    expect(COST_BASIS_EVENT_TYPES).toContain(second.type)
  })
})

describe('tax CSV export', () => {
  it('writes disposal columns and a summary section with realized gains and remaining basis', () => {
    const events = [
      makeEvent('buy-1', { timestamp: BASE, quantity: 2, priceUsd: 10, feeUsd: 2 }),
      makeEvent('sell-1', { timestamp: BASE + 2 * DAY, type: 'sell', quantity: 1, priceUsd: 30 })
    ]
    const result = computeCostBasis({ events, method: 'fifo' })
    const csv = resultToTaxCsv(result)
    const lines = csv.split('\n')

    expect(lines[0]).toBe(COST_BASIS_TAX_COLUMNS.join(','))
    const disposalCells = lines[1].split(',')
    expect(disposalCells).toHaveLength(COST_BASIS_TAX_COLUMNS.length)
    expect(disposalCells[0]).toBe('sell-1')
    expect(disposalCells[1]).toBe('2025-01-03T00:00:00.000Z')
    expect(disposalCells[2]).toBe('sell')
    expect(disposalCells[3]).toBe('HIVE')
    expect(disposalCells[4]).toBe('1')
    expect(disposalCells[5]).toBe('1')
    expect(disposalCells[6]).toBe('0')
    expect(disposalCells[7]).toBe('30')
    expect(disposalCells[8]).toBe('11')
    expect(disposalCells[9]).toBe('19')
    expect(disposalCells[10]).toBe('2')
    expect(disposalCells[11]).toBe('true')
    expect(disposalCells[12]).toBe('0')
    expect(disposalCells[13]).toContain('buy-1')
    expect(disposalCells[14]).toBe('false')

    expect(lines[2]).toBe('')
    expect(lines[3]).toBe('summary_metric,asset,value')
    const summaryRows = lines.slice(4).map(line => line.split(','))
    const metric = (name, asset = '') => {
      const row = summaryRows.find(item => item[0] === name && item[1] === asset)
      return row ? row[2] : undefined
    }
    expect(metric('method')).toBe('fifo')
    expect(metric('realized_gain_usd')).toBe('19')
    expect(metric('proceeds_usd')).toBe('30')
    expect(metric('cost_basis_usd')).toBe('11')
    expect(metric('income_usd')).toBe('0')
    expect(metric('fees_usd')).toBe('2')
    expect(metric('remaining_cost_basis_usd')).toBe('11')
    expect(metric('complete')).toBe('true')
    expect(metric('asset_remaining_quantity', 'HIVE')).toBe('1')
    expect(metric('asset_remaining_cost_basis_usd', 'HIVE')).toBe('11')
    expect(metric('asset_realized_gain_usd', 'HIVE')).toBe('19')
  })

  it('leaves unknown values blank and matches toTaxCsv', () => {
    const events = [
      makeEvent('buy-unknown', { timestamp: BASE, quantity: 1, priceUsd: null }),
      makeEvent('sell-unknown', {
        timestamp: BASE + DAY,
        type: 'sell',
        quantity: 1,
        priceUsd: null
      })
    ]
    const result = computeCostBasis({ events })
    const csv = resultToTaxCsv(result)
    const disposalCells = csv.split('\n')[1].split(',')
    expect(disposalCells[7]).toBe('')
    expect(disposalCells[8]).toBe('')
    expect(disposalCells[9]).toBe('')
    expect(disposalCells[10]).toBe('1')
    expect(disposalCells[11]).toBe('true')
    expect(resultToTaxCsv(result)).toBe(toTaxCsv({ events, method: 'fifo' }))
  })
})

describe('Hive history normalization', () => {
  it('maps common operations conservatively and records unmapped operations', () => {
    const ops = [
      [0, {
        timestamp: '2025-01-01T00:00:00',
        trx_id: 'tx1',
        op: ['transfer', { from: 'bob', to: 'alice', amount: '10.000 HBD', memo: 'gift' }]
      }],
      [1, {
        timestamp: '2025-01-02T00:00:00',
        trx_id: 'tx2',
        op: ['transfer', { from: 'alice', to: 'bob', amount: '2.500 HIVE', memo: 'pay' }]
      }],
      [2, {
        timestamp: '2025-01-03T00:00:00',
        trx_id: 'tx3',
        op: ['claim_reward_balance', {
          account: 'alice',
          reward_hive: '1.000 HIVE',
          reward_hbd: '2.000 HBD',
          reward_vests: '100.000000 VESTS'
        }]
      }],
      [3, {
        timestamp: '2025-01-04T00:00:00',
        trx_id: 'tx4',
        op: ['convert', { owner: 'alice', requestid: 42, amount: '1.000 HIVE' }]
      }],
      [4, {
        timestamp: '2025-01-04T00:01:00',
        trx_id: 'tx5',
        op: ['fill_convert_request', {
          owner: 'alice',
          requestid: 42,
          amount_in: '1.000 HIVE',
          amount_out: '2.500 HBD'
        }]
      }],
      [5, {
        timestamp: '2025-01-05T00:00:00',
        trx_id: 'tx6',
        op: ['fill_order', {
          current_owner: 'alice',
          open_owner: 'bob',
          open_pays: '3.000 HIVE',
          current_pays: '1.500 HBD'
        }]
      }],
      [6, {
        timestamp: '2025-01-06T00:00:00',
        trx_id: 'tx7',
        op: ['vote', { voter: 'alice', author: 'bob', permlink: 'post', weight: 100 }]
      }]
    ]

    const normalized = normalizeHiveHistoryOps(ops, 'alice')
    expect(normalized.events).toHaveLength(6)
    expect(normalized.unmapped).toHaveLength(1)
    expect(normalized.unmapped[0]).toMatchObject({ index: 6, type: 'vote', txId: 'tx7' })
    expect(normalized.unmapped[0].reason).toMatch(/Unsupported/)

    const byType = type => normalized.events.filter(event => event.type === type)
    const transferIn = byType('transfer_in')
    expect(transferIn).toHaveLength(2)
    expect(transferIn[0]).toMatchObject({
      asset: 'HBD',
      quantity: 10,
      counterparty: 'bob',
      memo: 'gift',
      txId: 'tx1',
      priceUsd: null,
      proceedsUsd: null
    })
    expect(transferIn[0].timestamp).toBe(Date.UTC(2025, 0, 1, 0, 0, 0))
    expect(transferIn[1]).toMatchObject({ asset: 'HBD', quantity: 2.5, memo: /Conversion fill incoming/ })

    const transferOut = byType('transfer_out')
    expect(transferOut).toHaveLength(1)
    expect(transferOut[0]).toMatchObject({ asset: 'HIVE', quantity: 2.5, counterparty: 'bob' })

    const income = byType('income')
    expect(income).toHaveLength(0)
    expect(normalized.events.some(event => event.asset.includes('VESTS'))).toBe(false)
    expect(normalized.warnings.some(line => /Skipped 1 claim_reward_balance/.test(line))).toBe(true)

    const convert = byType('convert')
    expect(convert).toHaveLength(1)
    expect(convert[0]).toMatchObject({ asset: 'HIVE', quantity: 1, txId: 'tx5', priceUsd: null })
    expect(normalized.warnings.some(line => /Skipped conversion request 42/.test(line))).toBe(true)

    const buy = byType('buy')
    const sell = byType('sell')
    expect(buy).toHaveLength(1)
    expect(buy[0]).toMatchObject({ asset: 'HIVE', quantity: 3, counterparty: 'bob', priceUsd: null })
    expect(sell).toHaveLength(1)
    expect(sell[0]).toMatchObject({ asset: 'HBD', quantity: 1.5, counterparty: 'bob', priceUsd: null })

    for (const event of normalized.events) {
      expect(event.priceUsd).toBeNull()
      expect(event.proceedsUsd).toBeNull()
      expect(event.source).toBe('hive-history')
    }
    expect(new Set(normalized.events.map(event => event.id)).size).toBe(normalized.events.length)
    expect(normalized.warnings.some(line => /were not mapped/.test(line))).toBe(true)
  })

  it('maps savings, power-down, delegation and order operations without review rows', () => {
    const zeroTx = '0000000000000000000000000000000000000000'
    const globalProps = {
      total_vesting_shares: '1000.000000 VESTS',
      total_vesting_fund_hive: '500.000 HIVE'
    }
    const ops = [
      [0, {
        timestamp: '2026-01-05T06:36:33',
        trx_id: zeroTx,
        op: ['fill_vesting_withdraw', {
          deposited: '50.000 HIVE',
          withdrawn: '100.000000 VESTS',
          to_account: 'alice',
          from_account: 'alice'
        }]
      }],
      [1, {
        timestamp: '2026-02-02T06:37:42',
        trx_id: 'tx-withdraw',
        op: ['withdraw_vesting', { account: 'alice', vesting_shares: '64094083.000000 VESTS' }]
      }],
      [2, {
        timestamp: '2026-02-25T00:36:00',
        trx_id: 'tx-delegate',
        op: ['delegate_vesting_shares', {
          delegatee: 'bob',
          delegator: 'alice',
          vesting_shares: '2040271.000000 VESTS'
        }]
      }],
      [3, {
        timestamp: '2026-09-15T10:56:15',
        trx_id: zeroTx,
        op: ['return_vesting_delegation', { account: 'alice', vesting_shares: '9155451.000000 VESTS' }]
      }],
      [4, {
        timestamp: '2026-11-21T11:14:36',
        trx_id: 'tx-to-savings',
        op: ['transfer_to_savings', {
          to: 'alice', from: 'alice', memo: '', amount: '0.002 HBD'
        }]
      }],
      [5, {
        timestamp: '2026-12-03T07:48:30',
        trx_id: 'tx-from-savings',
        op: ['transfer_from_savings', {
          to: 'alice', from: 'alice', memo: '', amount: '0.015 HBD', request_id: 1
        }]
      }],
      [6, {
        timestamp: '2026-01-26T05:10:39',
        trx_id: 'tx-cancel-savings',
        op: ['cancel_transfer_from_savings', { from: 'alice', request_id: 2 }]
      }],
      [7, {
        timestamp: '2026-02-28T00:36:54',
        trx_id: zeroTx,
        op: ['fill_transfer_from_savings', {
          to: 'bob', from: 'alice', memo: '', amount: '1.659 HBD', request_id: 3
        }]
      }],
      [8, {
        timestamp: '2026-02-28T00:46:54',
        trx_id: zeroTx,
        op: ['fill_transfer_from_savings', {
          to: 'alice', from: 'alice', memo: '', amount: '0.015 HBD', request_id: 4
        }]
      }],
      [9, {
        timestamp: '2026-05-12T23:46:00',
        trx_id: 'tx-order',
        op: ['limit_order_create', {
          owner: 'alice',
          orderid: 10,
          amount_to_sell: '88.905 HIVE',
          min_to_receive: '6.134 HBD'
        }]
      }],
      [10, {
        timestamp: '2026-11-21T11:05:36',
        trx_id: 'tx-cancel-order',
        op: ['limit_order_cancel', { owner: 'alice', orderid: 10 }]
      }],
      [11, {
        timestamp: '2026-11-21T11:05:36',
        trx_id: zeroTx,
        op: ['limit_order_cancelled', { seller: 'alice', orderid: 10, amount_back: '0.028 HIVE' }]
      }]
    ]

    const normalized = normalizeHiveHistoryOps(ops, 'alice', { globalProps })

    expect(normalized.unmapped).toHaveLength(0)
    expect(normalized.events).toHaveLength(3)
    expect(normalized.events.find(event => event.type === 'convert')).toMatchObject({
      asset: 'HP',
      quantity: 50,
      txId: zeroTx,
      priceUsd: null
    })
    expect(normalized.events.find(event => event.type === 'transfer_in')).toMatchObject({
      asset: 'HIVE',
      quantity: 50,
      txId: zeroTx,
      priceUsd: null
    })
    expect(normalized.events.find(event => event.type === 'transfer_out')).toMatchObject({
      asset: 'HBD',
      quantity: 1.659,
      counterparty: 'bob',
      txId: zeroTx,
      priceUsd: null
    })
    expect(new Set(normalized.events.map(event => event.id)).size).toBe(3)
    expect(normalized.warnings.some(line =>
      /Skipped 8 non-taxable or request-only Hive operation\(s\)/.test(line))).toBe(true)
    expect(normalized.warnings.some(line => /Skipped 2 self-to-self savings/.test(line))).toBe(true)
  })

  it('records VESTS rewards as HP income aggregated per UTC day and skips reward claims', () => {
    const globalProps = {
      total_vesting_shares: '1000.000000 VESTS',
      total_vesting_fund_hive: '500.000 HIVE'
    }
    const ops = [
      [0, {
        timestamp: '2025-03-01T01:00:00',
        trx_id: 'tx-producer-1',
        op: ['producer_reward', { producer: 'alice', vesting_shares: '10.000000 VESTS' }]
      }],
      [1, {
        timestamp: '2025-03-01T02:00:00',
        trx_id: 'tx-producer-2',
        op: ['producer_reward', { producer: 'alice', vesting_shares: '20.000000 VESTS' }]
      }],
      [2, {
        timestamp: '2025-03-02T00:00:00',
        trx_id: 'tx-curation',
        op: ['curation_reward', {
          curator: 'alice',
          author: 'bob',
          permlink: 'post',
          reward: '10.000000 VESTS'
        }]
      }],
      [3, {
        timestamp: '2025-03-02T01:00:00',
        trx_id: 'tx-author',
        op: ['author_reward', {
          author: 'alice',
          permlink: 'post',
          hive_payout: '5.000 HIVE',
          hbd_payout: '2.000 HBD',
          vesting_payout: '10.000000 VESTS'
        }]
      }],
      [4, {
        timestamp: '2025-03-02T02:00:00',
        trx_id: 'tx-claim',
        op: ['claim_reward_balance', {
          account: 'alice',
          reward_hive: '5.000 HIVE',
          reward_hbd: '2.000 HBD',
          reward_vests: '10.000000 VESTS'
        }]
      }],
      [5, {
        timestamp: '2025-03-02T03:00:00',
        trx_id: 'tx-other-producer',
        op: ['producer_reward', { producer: 'bob', vesting_shares: '50.000000 VESTS' }]
      }]
    ]

    const normalized = normalizeHiveHistoryOps(ops, 'alice', { globalProps })
    expect(normalized.unmapped).toHaveLength(0)
    expect(normalized.events).toHaveLength(5)
    const income = normalized.events.filter(event => event.type === 'income')
    expect(income).toHaveLength(5)
    const producer = income.find(event => event.memo.startsWith('Witness producer reward'))
    expect(producer).toMatchObject({ asset: 'HP', quantity: 15 })
    expect(producer.memo).toMatch(/2 ops aggregated per UTC day/)
    expect(producer.memo).toMatch(/current global properties/)
    expect(producer.timestamp).toBe(Date.UTC(2025, 2, 1, 2, 0, 0))
    expect(producer.id).toMatch(/^hive-day-2025-03-01-reward-producer-reward-income-HP$/)
    expect(income.find(event => event.memo.startsWith('Curation reward'))).toMatchObject({ asset: 'HP', quantity: 5 })
    expect(income.find(event => event.asset === 'HIVE')).toMatchObject({ quantity: 5 })
    expect(income.find(event => event.asset === 'HBD')).toMatchObject({ quantity: 2 })
    expect(income.filter(event => event.asset === 'HP')).toHaveLength(3)
    expect(normalized.warnings.some(line => /Ignored producer_reward for @bob/.test(line))).toBe(true)
    expect(normalized.warnings.some(line => /Skipped 1 claim_reward_balance/.test(line))).toBe(true)
  })

  it('reports VESTS rewards as unmapped when global properties are unavailable', () => {
    const ops = [
      [0, {
        timestamp: '2025-03-01T01:00:00',
        trx_id: 'tx-producer',
        op: ['producer_reward', { producer: 'alice', vesting_shares: '10.000000 VESTS' }]
      }]
    ]
    const normalized = normalizeHiveHistoryOps(ops, 'alice')
    expect(normalized.events).toHaveLength(0)
    expect(normalized.unmapped).toHaveLength(1)
    expect(normalized.unmapped[0].reason).toMatch(/global properties/)
    expect(normalized.warnings.some(line => /Could not convert/.test(line))).toBe(true)
  })

  it('maps a standalone collateralized_convert request and ignores unrelated transfers', () => {
    const ops = [
      [0, {
        timestamp: '2025-02-01T00:00:00',
        trx_id: 'tx-convert',
        op: ['collateralized_convert', { owner: 'alice', requestid: 7, amount: '5.000 HIVE' }]
      }],
      [1, {
        timestamp: '2025-02-02T00:00:00',
        trx_id: 'tx-other',
        op: ['transfer', { from: 'bob', to: 'carol', amount: '1.000 HIVE', memo: '' }]
      }]
    ]
    const normalized = normalizeHiveHistoryOps(ops, 'alice')
    expect(normalized.events).toHaveLength(1)
    expect(normalized.events[0]).toMatchObject({
      type: 'convert',
      asset: 'HIVE',
      quantity: 5,
      txId: 'tx-convert',
      priceUsd: null
    })
    expect(normalized.unmapped).toHaveLength(0)
    expect(normalized.warnings.some(line => /not involving @alice/.test(line))).toBe(true)
  })

  it('preserves manual edits and fiat values when history is reloaded', () => {
    const aggregate = {
      id: 'hive-day-2025-03-01-reward-producer-reward-income-HP',
      timestamp: Date.UTC(2025, 2, 1, 2),
      type: 'income',
      asset: 'HP',
      quantity: 15,
      priceUsd: 0.4,
      proceedsUsd: 6,
      feeUsd: 0.25,
      counterparty: '',
      memo: 'Witness producer reward (witness); 2 ops aggregated per UTC day; HP converted with current global properties; USD value not supplied.',
      txId: '',
      source: 'hive-history',
      manualEdited: false
    }
    const corrected = {
      ...aggregate,
      id: 'hive-day-2025-03-02-reward-producer-reward-income-HP',
      timestamp: Date.UTC(2025, 2, 2, 2),
      quantity: 9.5,
      priceUsd: 0.5,
      proceedsUsd: 4.75,
      feeUsd: 0,
      memo: 'Corrected daily witness reward total',
      manualEdited: true
    }
    const incoming = [
      {
        ...aggregate,
        quantity: 20,
        timestamp: Date.UTC(2025, 2, 1, 3),
        memo: 'Witness producer reward (witness); 3 ops aggregated per UTC day; HP converted with current global properties; USD value not supplied.'
      },
      {
        ...corrected,
        quantity: 12,
        priceUsd: null,
        proceedsUsd: null,
        memo: 'Auto-generated replacement'
      },
      {
        ...aggregate,
        id: 'hive-day-2025-03-03-reward-curation-reward-income-HP',
        timestamp: Date.UTC(2025, 2, 3, 4),
        quantity: 1,
        priceUsd: null,
        proceedsUsd: null,
        feeUsd: 0
      }
    ]

    const result = mergeHiveHistoryEvents([aggregate, corrected], incoming)
    expect(result.added).toBe(1)
    expect(result.updated).toBe(1)
    expect(result.removedLegacy).toBe(0)
    const updated = result.events.find(event => event.id === aggregate.id)
    expect(updated).toMatchObject({
      quantity: 20,
      priceUsd: 0.4,
      proceedsUsd: 6,
      feeUsd: 0.25,
      timestamp: Date.UTC(2025, 2, 1, 3)
    })
    expect(updated.memo).toMatch(/3 ops aggregated/)

    const storage = memoryStorage()
    saveCostBasisEvents('alice', result.events, storage)
    const reloaded = loadCostBasisEvents('alice', storage)
    expect(reloaded.find(event => event.id === corrected.id)).toMatchObject({
      quantity: 9.5,
      priceUsd: 0.5,
      proceedsUsd: 4.75,
      memo: 'Corrected daily witness reward total',
      source: 'hive-history',
      manualEdited: true
    })
  })

  it('removes only pristine legacy claim-income events', () => {
    const pristineClaim = {
      id: 'hive-txclaim-op3-hive-income-HIVE',
      timestamp: Date.UTC(2025, 1, 1),
      type: 'income',
      asset: 'HIVE',
      quantity: 1,
      priceUsd: null,
      proceedsUsd: null,
      feeUsd: 0,
      counterparty: '',
      memo: 'Claim reward balance (reward_hive); USD value not supplied.',
      txId: 'txclaim',
      source: 'hive-history',
      manualEdited: false
    }
    const editedClaim = {
      ...pristineClaim,
      id: 'hive-txclaim2-op4-hbd-income-HBD',
      asset: 'HBD',
      quantity: 2,
      priceUsd: 1.5,
      memo: 'Claim reward balance (reward_hbd); USD value not supplied.',
      manualEdited: true
    }
    const legacyManualSource = {
      ...pristineClaim,
      id: 'hive-txclaim3-op5-hive-income-HIVE',
      priceUsd: 0.5,
      source: 'manual'
    }

    const result = mergeHiveHistoryEvents([pristineClaim, editedClaim, legacyManualSource], [])
    expect(result.removedLegacy).toBe(1)
    expect(result.events.map(event => event.id)).toEqual([editedClaim.id, legacyManualSource.id])
  })
})

describe('local storage persistence', () => {
  it('scopes events per account, sorts them and clears one account', () => {
    const storage = memoryStorage()
    const aliceEvents = [
      makeEvent('late', { timestamp: BASE + DAY, quantity: 2 }),
      makeEvent('early', { timestamp: BASE, quantity: 1 })
    ]
    const saved = saveCostBasisEvents('@Alice', aliceEvents, storage, { now: 100 })
    expect(saved.map(event => event.id)).toEqual(['early', 'late'])
    saveCostBasisEvents('bob', [makeEvent('bob-1', { asset: 'HBD' })], storage, { now: 200 })

    expect(loadCostBasisEvents('alice', storage).map(event => event.id)).toEqual(['early', 'late'])
    expect(loadCostBasisEvents('bob', storage).map(event => event.id)).toEqual(['bob-1'])

    expect(clearCostBasisEvents('alice', storage)).toBe(true)
    expect(loadCostBasisEvents('alice', storage)).toEqual([])
    expect(loadCostBasisEvents('bob', storage)).toHaveLength(1)
  })

  it('bounds each account to the supported event cap, keeping the newest events', () => {
    const storage = memoryStorage()
    const events = Array.from({ length: MAX_COST_BASIS_EVENTS + 3 }, (_, index) => makeEvent('e-' + index, {
      timestamp: BASE + index * 1000,
      quantity: 1
    }))
    const saved = saveCostBasisEvents('alice', events, storage)
    expect(saved).toHaveLength(MAX_COST_BASIS_EVENTS)
    expect(saved[0].id).toBe('e-3')
    expect(saved[saved.length - 1].id).toBe('e-' + (MAX_COST_BASIS_EVENTS + 2))
    expect(loadCostBasisEvents('alice', storage)).toHaveLength(MAX_COST_BASIS_EVENTS)
  })
})
