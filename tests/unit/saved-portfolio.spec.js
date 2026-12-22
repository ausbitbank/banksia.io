import { describe, expect, it } from 'vitest'
import {
  aggregateSavedPortfolios
} from '../../src/services/wallet/savedPortfolio'

const globalProps = {
  head_block_number: 100000000,
  vesting_reward_percent: 1500,
  virtual_supply: '500000000.000 HIVE',
  total_vesting_fund_hive: '200000000.000 HIVE',
  total_vesting_shares: '400000000000.000000 VESTS',
  hbd_interest_rate: 2000
}

const alice = {
  name: 'alice',
  balance: '100.000 HIVE',
  vesting_shares: '4000000.000000 VESTS',
  received_vesting_shares: '1000000.000000 VESTS',
  delegated_vesting_shares: '500000.000000 VESTS',
  vesting_withdraw_rate: '100000.000000 VESTS',
  hbd_balance: '25.500 HBD',
  savings_balance: '10.000 HIVE',
  savings_hbd_balance: '5.000 HBD'
}

const bob = {
  name: 'bob',
  balance: '10.000 HIVE',
  vesting_shares: '0.000000 VESTS',
  hbd_balance: '2.000 HBD',
  savings_balance: '1.000 HIVE',
  savings_hbd_balance: '1.000 HBD'
}

describe('saved account portfolio aggregation', () => {
  it('combines ready accounts and reports missing accounts as partial failures', () => {
    const result = aggregateSavedPortfolios({
      accounts: [{ username: 'alice' }, { username: 'bob' }, { username: 'carol' }],
      accountData: [alice, bob],
      globalProps,
      hivePriceUsd: 0.5,
      hbdPriceUsd: 1
    })

    expect(result.rows.map(row => [row.username, row.status])).toEqual([
      ['alice', 'ready'],
      ['bob', 'ready'],
      ['carol', 'failed']
    ])
    expect(result.rows[0].portfolio.stakedHive).toBe(2000)
    expect(result.rows[0].portfolio.totalUsd).toBeCloseTo(1085.5, 6)
    expect(result.rows[1].portfolio.totalUsd).toBeCloseTo(8.5, 6)
    expect(result.rows[2].error).toMatch(/unavailable/i)
    expect(result.readyCount).toBe(2)
    expect(result.failedCount).toBe(1)
    expect(result.totals).toEqual({
      liquidHive: 110,
      liquidHbd: 27.5,
      hp: 2000,
      savingsHive: 11,
      savingsHbd: 6,
      totalUsd: 1094
    })
    expect(result.hasPrices).toBe(true)
  })

  it('accepts Map account data and leaves USD unavailable without prices', () => {
    const result = aggregateSavedPortfolios({
      accounts: ['alice', 'bob'],
      accountData: new Map([['alice', alice], ['bob', bob]]),
      globalProps,
      hivePriceUsd: 0,
      hbdPriceUsd: 0
    })

    expect(result.rows.every(row => row.status === 'ready')).toBe(true)
    expect(result.rows[0].portfolio.liquidHive).toBe(100)
    expect(result.totals.liquidHbd).toBe(27.5)
    expect(result.totals.totalUsd).toBe(0)
    expect(result.hasPrices).toBe(false)
  })

  it('marks every saved account failed when public data is missing', () => {
    const result = aggregateSavedPortfolios({
      accounts: ['alice'],
      accountData: {},
      globalProps
    })

    expect(result.rows).toHaveLength(1)
    expect(result.rows[0].status).toBe('failed')
    expect(result.readyCount).toBe(0)
    expect(result.failedCount).toBe(1)
    expect(result.totals.totalUsd).toBe(0)
  })
})
