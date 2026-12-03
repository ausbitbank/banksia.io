import { describe, expect, it } from 'vitest'
import { needsAttentionSummary } from '../../src/services/needsAttention'

const account = {
  name: 'alice',
  reward_hive_balance: '2.500 HIVE',
  reward_hbd_balance: '0.000 HBD',
  reward_vesting_balance: '0.000000 VESTS'
}

const globalProps = {
  total_vesting_fund_hive: '1000000.000 HIVE',
  total_vesting_shares: '1000000000.000000 VESTS',
  hbd_interest_rate: 1500
}

const prices = {
  hive: { usd: 0.5 },
  hive_dollar: { usd: 1 }
}

describe('needsAttentionSummary', () => {
  it('returns an empty list when no sources have anything to report', () => {
    const summary = needsAttentionSummary({})
    expect(summary.hasItems).toBe(false)
    expect(summary.items).toEqual([])
    expect(summary.total).toBe(0)
  })

  it('prioritises rewards, then notifications and drafts', () => {
    const summary = needsAttentionSummary({
      account,
      globalProps,
      prices,
      notificationsUnread: 3,
      draftCount: 2
    })
    expect(summary.items.map(row => row.id)).toEqual(['rewards', 'notifications', 'drafts'])
    expect(summary.items[0].detail).toContain('2.500 HIVE')
    expect(summary.items[1].label).toBe('3 unread notifications')
    expect(summary.items[2].to).toBe('/compose')
  })

  it('caps the list and reports how many items were hidden', () => {
    const summary = needsAttentionSummary({
      account: {
        ...account,
        vesting_withdraw_rate: '1000000.000000 VESTS',
        next_vesting_withdrawal: '2099-01-01T00:00:00',
        to_withdraw: '10000000',
        withdrawn: '0'
      },
      globalProps,
      prices,
      openOrders: [{ orderid: 1, sell_price: { base: '1.000 HIVE', quote: '1.000 HBD' } }],
      savingsWithdrawals: [{ request_id: 1, amount: '1.000 HBD', complete: '2099-01-01T00:00:00' }],
      conversions: [{ id: 1, amount: '1.000 HIVE', conversion_date: '2099-01-01T00:00:00' }],
      notificationsUnread: 1,
      draftCount: 1,
      queuePending: 1
    })
    expect(summary.items).toHaveLength(6)
    expect(summary.total).toBeGreaterThan(6)
    expect(summary.hiddenCount).toBe(summary.total - 6)
  })

  it('marks notification and queue rows as actions rather than links', () => {
    const summary = needsAttentionSummary({
      account,
      globalProps,
      prices,
      notificationsUnread: 1,
      draftCount: 1,
      queuePending: 1
    })
    expect(summary.items.find(row => row.id === 'notifications').action).toBe('notifications')
    expect(summary.items.find(row => row.id === 'queue').action).toBe('queue')
  })
})
