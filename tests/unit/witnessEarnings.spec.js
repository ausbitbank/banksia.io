import { describe, expect, it } from 'vitest'
import {
  earningsNet,
  producerRewardEvents,
  producerRewardsCsv,
  summarizeProducerRewards
} from '../../src/services/witness/witnessEarnings'

const GLOBAL_PROPS = {
  total_vesting_shares: '1000000000.000000 VESTS',
  total_vesting_fund_hive: '1000000.000 HIVE'
}

function historyEntry (timestamp, vests, block = 1) {
  return [1, {
    timestamp,
    block,
    trx_id: 'trx-' + block,
    op: ['producer_reward', { producer: 'alice', vesting_shares: vests + ' VESTS' }]
  }]
}

describe('producer reward events', () => {
  it('keeps only producer_reward operations with usable amounts', () => {
    const rows = [
      historyEntry('2026-12-03T00:00:00', 1000, 1),
      [2, { timestamp: '2026-12-03T00:01:00', op: ['vote', { voter: 'alice' }] }],
      historyEntry('2026-12-03T00:02:00', 0, 3)
    ]
    const events = producerRewardEvents(rows)
    expect(events).toHaveLength(1)
    expect(events[0].vests).toBe(1000)
    expect(events[0].timestamp).toBe('2026-12-03T00:00:00')
  })
})

describe('producer reward summary', () => {
  it('sums VESTS, converts to HP and estimates daily and monthly rewards', () => {
    const now = Date.parse('2026-12-03T12:00:00Z')
    const rows = [
      historyEntry('2026-12-02T12:00:00', 1000000, 1),
      historyEntry('2026-12-03T12:00:00', 1000000, 2)
    ]
    const summary = summarizeProducerRewards(rows, GLOBAL_PROPS, {
      windowDays: 7,
      priceUsd: 0.5,
      now
    })

    expect(summary.count).toBe(2)
    expect(summary.vests).toBe(2000000)
    expect(summary.hp).toBeCloseTo(2000)
    expect(summary.observedDays).toBe(1)
    expect(summary.perDay.hp).toBeCloseTo(2000)
    expect(summary.monthly.hp).toBeCloseTo(60000)
    expect(summary.usd).toBeCloseTo(1000)
    expect(summary.daily).toHaveLength(2)
  })

  it('filters events outside the requested window', () => {
    const now = Date.parse('2026-12-03T12:00:00Z')
    const rows = [
      historyEntry('2026-11-01T12:00:00', 1000000, 1),
      historyEntry('2026-12-03T12:00:00', 1000000, 2)
    ]
    const summary = summarizeProducerRewards(rows, GLOBAL_PROPS, { windowDays: 2, now })
    expect(summary.count).toBe(1)
    expect(summary.observedDays).toBe(1)
  })
})

describe('witness earnings and costs', () => {
  it('reports net monthly profit and runway', () => {
    expect(earningsNet({ monthly: { usd: 100 } }, 40)).toMatchObject({
      monthlyRevenueUsd: 100,
      monthlyCostUsd: 40,
      netUsd: 60,
      profitable: true,
      runwayMonths: null
    })

    expect(earningsNet({ monthly: { usd: 100 } }, 250)).toMatchObject({
      netUsd: -150,
      profitable: false,
      runwayMonths: 0.4
    })
  })

  it('exports producer rewards as CSV', () => {
    const now = Date.parse('2026-12-03T12:00:00Z')
    const rows = [historyEntry('2026-12-03T12:00:00', 1000000, 9)]
    const summary = summarizeProducerRewards(rows, GLOBAL_PROPS, { priceUsd: 0.5, now })
    const csv = producerRewardsCsv(summary, GLOBAL_PROPS, 0.5)
    expect(csv.split('\n')).toHaveLength(2)
    expect(csv).toContain('timestamp,block,trx_id,vests,hp,hive_equivalent,usd')
    expect(csv).toContain('2026-12-03T12:00:00')
    expect(csv).toContain('1000.000000')
  })
})
