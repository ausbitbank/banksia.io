import { describe, expect, it } from 'vitest'
import {
  formatMagiTokenAmount,
  magiAccountName,
  magiActivityRows,
  magiAmount,
  magiBalances,
  magiLedgerRows,
  magiTokenPrices,
  magiTokenRows,
  magiTransactionRows
} from '../../src/services/magi'

describe('magi', () => {
  it('maps an account into the hive namespace', () => {
    expect(magiAccountName('ausbitbank')).toBe('hive:ausbitbank')
    expect(magiAccountName('@AusbitBank')).toBe('hive:ausbitbank')
    expect(magiAccountName('hive:ausbitbank')).toBe('hive:ausbitbank')
    expect(magiAccountName('')).toBe('')
  })

  it('scales ledger integers to three decimals', () => {
    expect(magiAmount(30064)).toBe(30.064)
    expect(magiAmount(-58493)).toBe(-58.493)
    expect(magiAmount('25')).toBe(0.025)
    expect(magiAmount('nope')).toBe(0)
  })

  it('normalises a balance record', () => {
    const balances = magiBalances({
      account: 'hive:ausbitbank',
      block_height: 109826460,
      hive: 0,
      hbd: 25,
      hive_consensus: 1000,
      hbd_savings: 500,
      consensus_unstaking: 0,
      pending_hbd_unstaking: 250
    })
    expect(balances).toMatchObject({
      account: 'hive:ausbitbank',
      hbd: 0.025,
      consensus: 1,
      hbdSavings: 0.5,
      pendingUnstaking: 0.25
    })
    expect(magiBalances(null)).toBeNull()
  })

  it('formats ledger rows with direction and amount', () => {
    const rows = magiLedgerRows([
      { id: 'a', amount: -58493, asset: 'hive', type: 'withdraw', timestamp: '2026-09-07T08:40:21' },
      { id: 'b', amount: 30064, asset: 'hive', type: 'deposit', timestamp: '2026-06-08T12:34:12' }
    ])
    expect(rows[0]).toMatchObject({ label: 'Magi withdraw', direction: 'out', amountLabel: '58.493 HIVE' })
    expect(rows[1]).toMatchObject({ label: 'Magi deposit', direction: 'in', amountLabel: '30.064 HIVE' })
  })

  it('turns a contract call without a ledger row into activity', () => {
    const rows = magiTransactionRows([{
      id: 'tx-call',
      type: 'hive',
      status: 'CONFIRMED',
      anchr_height: 109826450,
      anchr_ts: '2026-09-11T17:12:33',
      op_types: ['call'],
      error: '',
      ops: [{
        type: 'call',
        index: 0,
        data: { action: 'claimTradeFees', contract_id: 'vsc1BisggC1NtviuYN1mSR372HGSU6hUfdZARt' }
      }],
      ledger: [],
      ledger_actions: [],
      output: [{ id: 'bafyreidwb42g6uhegejhmepujwhiwqsj5selwm2z7jsnko7zkrhnmjw26y' }]
    }])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      kind: 'transaction',
      type: 'call',
      direction: 'call',
      label: 'Magi contract call',
      txId: 'tx-call',
      contractId: 'vsc1BisggC1NtviuYN1mSR372HGSU6hUfdZARt',
      block: 109826450
    })
    expect(rows[0].summary).toContain('claimTradeFees')
    expect(rows[0].amountLabel).toContain('bafyrei')
  })

  it('merges transfers and calls without showing a transaction twice', () => {
    const rows = magiActivityRows({
      ledger: [
        {
          id: 'tx-a#out',
          amount: -25000,
          block_height: 109826460,
          timestamp: '2026-09-11T17:12:33',
          type: 'transfer',
          asset: 'hbd',
          tx_id: ''
        },
        {
          id: 'tx-c',
          amount: 30064,
          block_height: 107092753,
          timestamp: '2026-06-08T12:34:12',
          type: 'deposit',
          asset: 'hive',
          tx_id: 'tx-c'
        }
      ],
      transactions: [
        {
          id: 'tx-a',
          op_types: ['call'],
          anchr_height: 109826450,
          anchr_ts: '2026-09-11T17:12:33',
          ops: [{ data: { action: 'claimTradeFees', contract_id: 'vsc1contract' } }],
          ledger: [{ amount: -25000, asset: 'hbd' }],
          output: []
        },
        {
          id: 'tx-b',
          op_types: ['call'],
          anchr_height: 108000000,
          anchr_ts: '2026-07-01T00:00:00',
          ops: [{ data: { action: 'register', contract_id: 'vsc1contract' } }],
          ledger: [],
          output: [{ id: 'bafy-output' }]
        },
        {
          id: 'tx-c',
          op_types: ['deposit'],
          anchr_height: 107092753,
          anchr_ts: '2026-06-08T12:34:12',
          ops: [],
          ledger: [{ amount: 30064, asset: 'hive' }],
          output: []
        }
      ],
      limit: 10
    })

    expect(rows.map(row => row.txId)).toEqual(['tx-a', 'tx-b', 'tx-c'])
    expect(rows[0]).toMatchObject({ kind: 'ledger', label: 'Magi contract call' })
    expect(rows[0].summary).toContain('claimTradeFees')
    expect(rows[1]).toMatchObject({ kind: 'transaction', label: 'Magi contract call' })
    expect(rows[2]).toMatchObject({ kind: 'ledger', label: 'Magi deposit' })
  })

  it('limits merged activity to the requested size', () => {
    const rows = magiActivityRows({
      ledger: [
        { id: 'a', amount: 1000, block_height: 3, timestamp: '2026-09-03T00:00:00', type: 'deposit', asset: 'hive' },
        { id: 'b', amount: 1000, block_height: 2, timestamp: '2026-09-02T00:00:00', type: 'deposit', asset: 'hive' },
        { id: 'c', amount: 1000, block_height: 1, timestamp: '2026-09-01T00:00:00', type: 'deposit', asset: 'hive' }
      ],
      limit: 2
    })

    expect(rows).toHaveLength(2)
    expect(rows.map(row => row.txId)).toEqual(['a', 'b'])
  })

  it('formats token integers exactly without losing large values', () => {
    expect(formatMagiTokenAmount(123456789, 5)).toBe('1,234.56789')
    expect(formatMagiTokenAmount(1, 8)).toBe('0.00000001')
    expect(formatMagiTokenAmount(100000000, 8)).toBe('1')
    expect(formatMagiTokenAmount('1878581732629513', 8)).toBe('18,785,817.32629513')
    expect(formatMagiTokenAmount('nope', 8)).toBe('0')
  })

  it('merges token balances by contract id, not symbol', () => {
    const rows = magiTokenRows([
      { contract_id: 'vsc1dup-a', balance: 31406299067 },
      { contract_id: 'vsc1dup-b', balance: 1 },
      { contract_id: 'vsc1zero', balance: 0 }
    ], [
      { contract_id: 'vsc1dup-a', symbol: 'LASSECASH', decimals: 8 },
      { contract_id: 'vsc1dup-b', symbol: 'LASSECASH', decimals: 0 }
    ])

    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      contractId: 'vsc1dup-a',
      symbol: 'LASSECASH',
      amount: 314.06299067,
      amountLabel: '314.06299067'
    })
    expect(rows[1]).toMatchObject({
      contractId: 'vsc1dup-b',
      symbol: 'LASSECASH',
      amount: 1,
      amountLabel: '1'
    })
  })

  it('derives HBD token prices from DEX pool reserves', () => {
    const prices = magiTokenPrices([
      { pool_contract: 'pool-hbd-hive', asset0: 'hbd', asset1: 'hive' },
      { pool_contract: 'pool-hbd-lassecash', asset0: 'hbd', asset1: 'lassecash' },
      { pool_contract: 'pool-hbd-starpro', asset0: 'hbd', asset1: 'starpro' }
    ], [
      { pool_contract: 'pool-hbd-hive', reserve0: 2300434, reserve1: 60252425 },
      { pool_contract: 'pool-hbd-lassecash', reserve0: 31470, reserve1: 4744068444024 },
      { pool_contract: 'pool-hbd-starpro', reserve0: 17000, reserve1: 242857 }
    ], [
      { contract_id: 'vsc1lassecash', symbol: 'LASSECASH', decimals: 8 },
      { contract_id: 'vsc1starpro', symbol: 'STARPRO', decimals: 5 }
    ])

    expect(prices.hbdPerHive).toBeCloseTo(0.03818, 4)
    expect(prices.pricesBySymbol.lassecash.priceHbd).toBeCloseTo(31470 / 1000 / (4744068444024 / 1e8), 8)
    expect(prices.pricesBySymbol.starpro.priceHbd).toBeCloseTo(17000 / 1000 / (242857 / 1e5), 6)
  })

  it('converts token/HIVE pools through the HBD/HIVE pool', () => {
    const prices = magiTokenPrices([
      { pool_contract: 'pool-hbd-hive', asset0: 'hbd', asset1: 'hive' },
      { pool_contract: 'pool-token-hive', asset0: 'hive', asset1: 'token' }
    ], [
      { pool_contract: 'pool-hbd-hive', reserve0: 1000000, reserve1: 2000000 },
      { pool_contract: 'pool-token-hive', reserve0: 500000, reserve1: 25000 }
    ], [
      { contract_id: 'vsc1token', symbol: 'TOKEN', decimals: 0 }
    ])

    expect(prices.pricesBySymbol.token.priceHbd).toBeCloseTo(0.01, 8)
  })
})
