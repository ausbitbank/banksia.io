import { describe, expect, it } from 'vitest'
import {
  TAX_PACK_COLUMNS,
  TAX_PACK_SUMMARY_COLUMNS,
  buildTaxPack,
  buildTaxPackRows,
  collectTaxYearHistory,
  summarizeTaxPack,
  taxPackCsvName,
  taxYearStart
} from '../../src/services/wallet/walletTaxPack'

const globalProps = {
  head_block_number: 100000000,
  vesting_reward_percent: 1500,
  virtual_supply: '500000000.000 HIVE',
  total_vesting_fund_hive: '200000000.000 HIVE',
  total_vesting_shares: '400000000000.000000 VESTS',
  hbd_interest_rate: 2000
}

function entry (type, data, timestamp = '2025-03-01T10:00:00', trxId = 'abc123') {
  return [1, { op: [type, data], timestamp, trx_id: trxId, block: 99 }]
}

const entries = [
  entry('transfer', {
    from: 'v4vapp',
    to: 'alice',
    amount: '0.421 HIVE',
    memo: 'Converted 77 sats to 0.421 HIVE with fee: 52 sats for alice | thanks | § woVqr/s6PX | Thank you for using v4v.app'
  }, '2025-03-01T10:00:00', 'lightning-in'),
  entry('transfer', {
    from: 'alice',
    to: 'v4vapp',
    amount: '5.000 HBD',
    memo: 'alice Deposit to #SATS'
  }, '2025-03-02T10:00:00', 'keepsats-deposit'),
  entry('transfer', {
    from: 'alice',
    to: 'bob',
    amount: '2.000 HIVE',
    memo: 'lunch'
  }, '2025-03-03T10:00:00', 'plain-out'),
  entry('custom_json', {
    id: 'v4vapp_transfer',
    json: JSON.stringify({ from_account: 'alice', to_account: 'v4vapp', sats: '1234', memo: '#HBD' })
  }, '2025-03-04T10:00:00', 'keepsats-instruction'),
  entry('custom_json', {
    id: 'v4vapp_notification',
    json: JSON.stringify({ from_account: 'v4vapp', to_account: 'alice', memo: 'Paid', parent_id: 'XYZ', notification: true })
  }, '2025-03-05T10:00:00', 'keepsats-notice'),
  entry('claim_reward_balance', {
    account: 'alice',
    reward_hive: '1.000 HIVE',
    reward_hbd: '2.000 HBD',
    reward_vests: '1000000.000000 VESTS'
  }, '2025-03-06T10:00:00', 'rewards'),
  entry('interest', {
    owner: 'alice',
    interest: '0.500 HBD'
  }, '2025-03-07T10:00:00', 'interest'),
  entry('fill_order', {
    current_owner: 'alice',
    open_owner: 'bob',
    open_pays: '10.000 HIVE',
    current_pays: '5.000 HBD'
  }, '2025-03-08T10:00:00', 'market'),
  entry('vote', {
    voter: 'alice',
    author: 'bob',
    permlink: 'post',
    weight: 10000
  }, '2025-03-09T10:00:00', 'vote'),
  entry('transfer_to_vesting', {
    from: 'alice',
    to: 'alice',
    amount: '3.000 HIVE'
  }, '2025-03-10T10:00:00', 'powerup'),
  entry('withdraw_vesting', {
    account: 'alice',
    vesting_shares: '4000000.000000 VESTS'
  }, '2025-03-11T10:00:00', 'powerdown'),
  entry('transfer_to_savings', {
    from: 'alice',
    to: 'alice',
    amount: '4.000 HIVE',
    memo: ''
  }, '2025-03-12T10:00:00', 'savings'),
  entry('convert', {
    owner: 'alice',
    requestid: 1,
    amount: '1.000 HBD'
  }, '2025-03-13T10:00:00', 'convert')
]

const priced = {
  username: 'alice',
  year: '2025',
  hivePriceUsd: 0.5,
  hbdPriceUsd: 1,
  priceSource: 'coingecko',
  globalProps
}

describe('year-end tax pack rows and CSV', () => {
  it('categorizes transfers, lightning, keepsats, rewards, conversions and unsupported operations', () => {
    const rows = buildTaxPackRows(entries, priced)
    const byTx = (txid) => rows.filter(row => row.txid === txid)

    expect(byTx('lightning-in')).toMatchObject([{
      rail: 'lightning',
      direction: 'in',
      category: 'exchange',
      tax_treatment: 'exchange',
      asset: 'HIVE',
      amount: '0.421',
      hive_equivalent: '0.421 HIVE',
      fiat_currency: 'USD',
      fiat_price_usd: '0.5',
      fiat_value_usd: '0.2105'
    }])
    expect(byTx('lightning-in')[0].valuation_note).toMatch(/current public HIVE price/i)
    expect(byTx('lightning-in')[0].valuation_note).toMatch(/Sats converted to HIVE\/HBD via v4vapp/i)

    expect(byTx('keepsats-deposit')).toMatchObject([{
      rail: 'keepsats',
      direction: 'out',
      category: 'exchange',
      tax_treatment: 'exchange',
      asset: 'HBD',
      amount: '5',
      fiat_value_usd: '5'
    }])
    expect(byTx('plain-out')).toMatchObject([{
      rail: 'hive',
      direction: 'out',
      category: 'transfer',
      tax_treatment: 'expense',
      asset: 'HIVE',
      amount: '2',
      fiat_value_usd: '1'
    }])

    expect(byTx('keepsats-instruction')).toMatchObject([{
      rail: 'keepsats',
      asset: 'sats',
      amount: '1234',
      category: 'exchange',
      tax_treatment: 'exchange',
      fiat_currency: '',
      fiat_price_usd: '',
      fiat_value_usd: ''
    }])
    expect(byTx('keepsats-instruction')[0].valuation_note).toMatch(/No BTC price supplied/i)
    expect(byTx('keepsats-notice')).toMatchObject([{
      category: 'keepsats',
      tax_treatment: 'reference'
    }])
    expect(byTx('keepsats-notice')[0].fiat_value_usd).toBe('')

    expect(byTx('rewards')).toHaveLength(3)
    expect(byTx('rewards').map(row => [row.asset, row.amount, row.tax_treatment])).toEqual([
      ['HIVE', '1', 'income'],
      ['HBD', '2', 'income'],
      ['HP', '500', 'income']
    ])
    expect(byTx('interest')).toMatchObject([{
      asset: 'HBD',
      amount: '0.5',
      category: 'income',
      tax_treatment: 'income',
      fiat_value_usd: '0.5'
    }])

    expect(byTx('market').map(row => [row.direction, row.asset, row.amount, row.category, row.tax_treatment])).toEqual([
      ['out', 'HBD', '5', 'exchange', 'exchange'],
      ['in', 'HIVE', '10', 'exchange', 'exchange']
    ])

    expect(byTx('powerup')).toMatchObject([{
      asset: 'HIVE',
      amount: '3',
      category: 'staking',
      tax_treatment: 'internal'
    }])
    expect(byTx('powerdown')).toMatchObject([{
      asset: 'HP',
      amount: '2000',
      category: 'unstaking',
      tax_treatment: 'internal'
    }])
    expect(byTx('savings')).toMatchObject([{
      asset: 'HIVE',
      amount: '4',
      category: 'savings',
      tax_treatment: 'internal'
    }])
    expect(byTx('convert')).toMatchObject([{
      asset: 'HBD',
      amount: '1',
      category: 'exchange',
      tax_treatment: 'exchange'
    }])

    expect(byTx('vote')).toMatchObject([{
      category: 'unsupported',
      tax_treatment: 'unsupported',
      status: 'unsupported operation',
      asset: '',
      amount: '',
      fiat_value_usd: ''
    }])
    expect(byTx('vote')[0].valuation_note).toMatch(/Unsupported operation: vote/i)
    expect(byTx('vote')[0].valuation_note).toMatch(/not silently dropped/i)
  })

  it('builds a CSV with summary totals and the expected columns', () => {
    const pack = buildTaxPack(entries, priced)
    const lines = pack.csv.split('\n')

    expect(TAX_PACK_COLUMNS.slice(0, 13)).toEqual([
      'timestamp', 'rail', 'direction', 'asset', 'amount', 'sats', 'fee_sats',
      'hive_equivalent', 'counterparty', 'invoice_hash', 'parent_id', 'txid', 'status'
    ])
    expect(lines[0]).toBe(TAX_PACK_COLUMNS.join(','))
    expect(pack.rows).toHaveLength(16)
    expect(pack.summary).toMatchObject({
      year: '2025',
      rowCount: 16,
      supportedCount: 15,
      unsupportedCount: 1,
      complete: true,
      truncated: false
    })
    expect(pack.summary.income.count).toBe(4)
    expect(pack.summary.income.usd).toBeCloseTo(253, 2)
    expect(pack.summary.exchange.count).toBe(6)
    expect(pack.summary.exchange.usd).toBeCloseTo(16.21, 2)
    expect(pack.summary.expense).toMatchObject({ count: 1, usd: 1 })
    expect(pack.summary.internal.count).toBe(3)
    expect(pack.summary.internal.usd).toBeCloseTo(1003.5, 2)
    expect(pack.summary.reference).toMatchObject({ count: 1, usd: null })
    expect(pack.summary.unsupported).toMatchObject({ count: 1, usd: null })

    const summaryHeaderIndex = lines.indexOf(TAX_PACK_SUMMARY_COLUMNS.join(','))
    expect(summaryHeaderIndex).toBeGreaterThan(0)
    const summaryLines = lines.slice(summaryHeaderIndex + 1)
    expect(summaryLines).toContain('year,2025,')
    expect(summaryLines).toContain('activity_rows,16,')
    expect(summaryLines).toContain('unsupported_rows,1,')
    expect(summaryLines).toContain('income_rows,4,253')
    expect(summaryLines).toContain('exchange_rows,6,16.21')
    expect(summaryLines).toContain('reference_rows,1,')
    expect(summaryLines).toContain('history_complete,yes,')
    expect(summaryLines.some(line => line.startsWith('valuation_note,') && /not historical spot prices/i.test(line))).toBe(true)
    expect(pack.csv).toContain('Unsupported operation: vote')
    expect(pack.csv).toContain('not silently dropped')
  })

  it('leaves fiat columns blank and honest when public prices are unavailable', () => {
    const rows = buildTaxPackRows([
      entry('transfer', { from: 'alice', to: 'bob', amount: '2.000 HIVE', memo: 'lunch' })
    ], { username: 'alice', year: '2025' })

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      asset: 'HIVE',
      amount: '2',
      fiat_currency: '',
      fiat_price_usd: '',
      fiat_value_usd: ''
    })
    expect(rows[0].valuation_note).toMatch(/No public HIVE price available/i)

    const summary = summarizeTaxPack(rows, { year: '2025' })
    expect(summary.expense).toMatchObject({ count: 1, valuedCount: 0, unvaluedCount: 1, usd: null })
    expect(buildTaxPack([], { year: '2025' }).csv.split('\n').slice(-1)[0])
      .toContain('not historical spot prices')
  })

  it('filters rows by UTC tax year and names the export file', () => {
    const rows = buildTaxPackRows([
      entry('transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: 'old' }, '2024-12-31T23:59:59', 'old'),
      entry('transfer', { from: 'alice', to: 'bob', amount: '2.000 HIVE', memo: 'new' }, '2025-01-01T00:00:00', 'new')
    ], { username: 'alice', year: '2025' })

    expect(rows.map(row => row.txid)).toEqual(['new'])
    expect(rows[0].tax_year).toBe('2025')
    expect(taxYearStart('2025')).toBe(Date.UTC(2025, 0, 1))
    expect(taxPackCsvName('alice', '2025')).toBe('hive-tax-pack-alice-2025.csv')
    expect(taxPackCsvName('alice', '', new Date('2026-02-01T00:00:00Z')))
      .toBe('hive-tax-pack-alice-2026.csv')
  })
})

describe('tax-year public history pagination', () => {
  function historyRow (index, timestamp, from = 'bob', to = 'alice') {
    return [index, {
      timestamp,
      trx_id: 'tx-' + index,
      op: ['transfer', { from, to, amount: '1.000 HIVE', memo: 'history' }]
    }]
  }

  it('walks backwards across pages until the start of the selected year', async () => {
    const calls = []
    const pages = {
      '-1': [
        historyRow(4, '2025-02-01T00:00:00'),
        historyRow(5, '2025-03-01T00:00:00')
      ],
      '3': [
        historyRow(2, '2024-12-01T00:00:00'),
        historyRow(3, '2024-12-15T00:00:00')
      ]
    }
    const result = await collectTaxYearHistory({
      account: 'alice',
      year: '2025',
      limit: 2,
      pages: 5,
      fetchPage: async (account, options) => {
        calls.push({ account, ...options })
        return pages[String(options.from)] || []
      }
    })

    expect(calls).toEqual([
      { account: 'alice', from: -1, limit: 2, force: true },
      { account: 'alice', from: 3, limit: 2, force: true }
    ])
    expect(result.rows.map(row => row[0])).toEqual([2, 3, 4, 5])
    expect(result.pages).toBe(2)
    expect(result.scanned).toBe(4)
    expect(result.complete).toBe(true)
    expect(result.truncated).toBe(false)

    const pack = buildTaxPack(result.rows, {
      username: 'alice',
      year: '2025',
      hivePriceUsd: 0.5,
      hbdPriceUsd: 1,
      truncated: result.truncated,
      pages: result.pages,
      scanned: result.scanned
    })
    expect(pack.rows.map(row => row.txid)).toEqual(['tx-4', 'tx-5'])
    expect(pack.summary).toMatchObject({ rowCount: 2, pages: 2, scanned: 4, complete: true })
  })

  it('marks a capped scan as truncated and ignores an invalid year', async () => {
    const capped = await collectTaxYearHistory({
      account: 'alice',
      year: '2025',
      limit: 2,
      pages: 1,
      fetchPage: async () => [
        historyRow(4, '2025-02-01T00:00:00'),
        historyRow(5, '2025-03-01T00:00:00')
      ]
    })
    expect(capped.truncated).toBe(true)
    expect(capped.complete).toBe(false)
    expect(capped.pages).toBe(1)

    let called = false
    const invalid = await collectTaxYearHistory({
      account: 'alice',
      year: 'not-a-year',
      fetchPage: async () => { called = true; return [] }
    })
    expect(called).toBe(false)
    expect(invalid).toMatchObject({ rows: [], pages: 0, complete: true, truncated: false })
  })
})
