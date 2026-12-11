import { describe, expect, it } from 'vitest'
import { summarizeOrders } from '../../src/services/shop/shopHistory'

describe('summarizeOrders', () => {
  it('keeps currencies separate and counts records', () => {
    const summary = summarizeOrders({
      purchases: [
        { currency: 'HBD', amount: '10.000 HBD' },
        { currency: 'HIV E', amount: 'not money' },
        { currency: 'HIVE', amount: '2.000 HIVE' }
      ],
      sales: [
        { currency: 'HBD', amount: '7.500 HBD' },
        { currency: 'HBD', amount: '2.500 HBD' }
      ],
      failures: [{ id: 'x' }]
    })
    expect(summary).toMatchObject({
      purchaseCount: 3,
      saleCount: 2,
      failureCount: 1,
      purchaseTotals: [
        { ticker: 'HBD', label: '10.000 HBD' },
        { ticker: 'HIVE', label: '2.000 HIVE' }
      ],
      salesTotals: [{ ticker: 'HBD', label: '10.000 HBD' }]
    })
  })

  it('handles missing lists', () => {
    expect(summarizeOrders()).toMatchObject({
      purchaseCount: 0,
      saleCount: 0,
      failureCount: 0,
      purchaseTotals: [],
      salesTotals: []
    })
  })
})
