import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Quasar, QBtn, QInput, QSelect } from 'quasar'
import {
  MAX_COLLABORATORS,
  MAX_PRESETS,
  PRESETS_PREFIX,
  POST_ROWS_PREFIX,
  allocatePayout,
  assetDecimals,
  buildSettlementQueueActions,
  computeSettlements,
  defaultSplit,
  deletePreset,
  formatBaseUnits,
  hivePriceFromMedian,
  indexAuthorRewards,
  isAuthoredPost,
  isHiveAccount,
  normalizeAccount,
  normalizeAsset,
  normalizePostPayoutRows,
  normalizeSplits,
  parseAssetAmount,
  postRowsStorageKey,
  presetsStorageKey,
  previewPayout,
  readPresets,
  readSavedPostRows,
  resolvePostRewardBreakdown,
  savePostPayoutRows,
  savePreset,
  settlementRows,
  settlementTransferOperations,
  settlementsToCsv,
  validateSplits,
  writePresets
} from '../../src/services/publishing/payoutStudio'

vi.mock('../../src/services/chain/chainData', () => ({
  fetchAccountPosts: vi.fn(),
  fetchAccountHistoryFiltered: vi.fn(),
  fetchGlobalProps: vi.fn(),
  fetchMedianHistoryPrice: vi.fn()
}))

import PayoutStudio from '../../src/pages/payoutStudio.vue'
import {
  fetchAccountHistoryFiltered,
  fetchAccountPosts,
  fetchGlobalProps,
  fetchMedianHistoryPrice
} from '../../src/services/chain/chainData'

function memoryStorage () {
  const map = new Map()
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: key => { map.delete(key) },
    map
  }
}

const SPLITS_60_40 = [
  { account: 'alice', percent: 60 },
  { account: 'bob', percent: 40 }
]

function payoutRow (id, overrides = {}) {
  return {
    id,
    author: 'alice',
    permlink: 'post-' + id,
    createdAt: '2026-01-01T00:00:00',
    HIVE: '',
    HP: '',
    HBD: '',
    USD: '',
    ...overrides
  }
}

describe('Payout Studio split model', () => {
  it('normalizes account names and drops completely blank rows', () => {
    expect(isHiveAccount('Alice')).toBe(true)
    expect(isHiveAccount('hive.user-1')).toBe(true)
    expect(isHiveAccount('ab')).toBe(false)
    expect(isHiveAccount('not a hive name!')).toBe(false)
    expect(normalizeAccount('  @Alice ')).toBe('@alice')

    expect(normalizeSplits([
      { account: ' ALICE ', percent: '60', role: ' writer ' },
      { account: '', percent: '' },
      null,
      { account: 'bob', percent: 40 }
    ])).toEqual([
      { account: 'alice', percent: 60, role: 'writer' },
      { account: 'bob', percent: 40 }
    ])
    expect(defaultSplit('Alice')).toEqual([{ account: 'alice', percent: 100 }])
  })

  it('validates accounts, positive percentages, duplicates and exact total', () => {
    expect(validateSplits(SPLITS_60_40).valid).toBe(true)

    const duplicate = validateSplits([
      { account: 'alice', percent: 50 },
      { account: 'Alice', percent: 50 }
    ])
    expect(duplicate.valid).toBe(false)
    expect(duplicate.errors.join(' ')).toContain('appears more than once')

    const badAccount = validateSplits([
      { account: 'ab', percent: 70 },
      { account: 'bob', percent: 30 }
    ])
    expect(badAccount.errors.join(' ')).toContain('valid Hive account')

    const badPercents = validateSplits([
      { account: 'alice', percent: 'abc' },
      { account: 'bob', percent: '0' }
    ])
    expect(badPercents.valid).toBe(false)
    expect(badPercents.errors.some(error => error.includes('above 0'))).toBe(true)
    expect(badPercents.errors.some(error => error.includes('Total split'))).toBe(false)

    const low = validateSplits([
      { account: 'alice', percent: 50 },
      { account: 'bob', percent: 49.998 }
    ])
    expect(low.valid).toBe(false)
    expect(low.errors.join(' ')).toContain('99.998%')

    // Inclusive tolerance at +/- 0.001.
    expect(validateSplits([
      { account: 'alice', percent: 50 },
      { account: 'bob', percent: 49.999 }
    ]).valid).toBe(true)
    expect(validateSplits([
      { account: 'alice', percent: 50.001 },
      { account: 'bob', percent: 50 }
    ]).valid).toBe(true)

    expect(validateSplits([]).errors.join(' ')).toContain('at least one collaborator')
  })

  it('caps collaborators at the maximum', () => {
    const splits = []
    for (let i = 0; i < 12; i += 1) {
      splits.push({ account: 'collab' + i, percent: 7.5 })
    }
    splits.push({ account: 'collab12', percent: 10 })
    expect(splits).toHaveLength(MAX_COLLABORATORS + 1)
    const result = validateSplits(splits)
    expect(result.valid).toBe(false)
    expect(result.errors.join(' ')).toContain('At most ' + MAX_COLLABORATORS + ' collaborators')
  })
})

describe('Payout Studio preset storage', () => {
  const now = 1700000000000

  it('normalizes stored presets and drops invalid or duplicate entries', () => {
    const storage = memoryStorage()
    storage.setItem(presetsStorageKey('Alice'), JSON.stringify({
      version: 1,
      presets: [
        { id: 'p1', name: ' Team ', splits: [{ account: ' ALICE ', percent: '60' }, { account: 'bob', percent: 40 }], createdAt: 100, updatedAt: 200 },
        { id: 'p2', name: 'Bad sum', splits: [{ account: 'alice', percent: 50 }] },
        { id: 'p1', name: 'Duplicate id', splits: SPLITS_60_40 },
        { id: 'p3', name: '', splits: SPLITS_60_40 },
        { id: 'p4', name: 'No splits' },
        { id: 'p5', name: 'No dates', splits: SPLITS_60_40, createdAt: 'nope', updatedAt: null },
        'not a preset'
      ]
    }))

    const presets = readPresets(storage, 'ALICE', { now })
    expect(presets).toHaveLength(2)
    expect(presets[0]).toEqual({
      id: 'p1',
      name: 'Team',
      splits: [{ account: 'alice', percent: 60 }, { account: 'bob', percent: 40 }],
      createdAt: 100,
      updatedAt: 200
    })
    expect(presets[1]).toMatchObject({
      id: 'p5',
      name: 'No dates',
      createdAt: now,
      updatedAt: now
    })
  })

  it('supports legacy array storage, corrupt data and per-account keys', () => {
    const storage = memoryStorage()
    storage.setItem(presetsStorageKey('alice'), JSON.stringify([
      { id: 'legacy', name: 'Legacy', splits: SPLITS_60_40, createdAt: 10, updatedAt: 20 }
    ]))
    expect(readPresets(storage, 'alice', { now })).toHaveLength(1)
    expect(presetsStorageKey('Alice')).toBe(PRESETS_PREFIX + 'alice')
    expect(presetsStorageKey('  ')).toBe(PRESETS_PREFIX + 'guest')

    storage.setItem(presetsStorageKey('bob'), '{not json')
    expect(readPresets(storage, 'bob', { now })).toEqual([])
    expect(readPresets(storage, 'alice', { now })).toHaveLength(1)
    expect(readPresets(null, 'alice', { now })).toEqual([])
  })

  it('saves, updates and deletes presets while preserving createdAt', () => {
    const storage = memoryStorage()
    const saved = savePreset(storage, 'alice', { name: '  Core team  ', splits: SPLITS_60_40 }, { now: 1000 })
    expect(saved).toMatchObject({
      name: 'Core team',
      createdAt: 1000,
      updatedAt: 1000,
      splits: SPLITS_60_40
    })
    expect(saved.id).toBeTruthy()

    const updated = savePreset(storage, 'alice', {
      id: saved.id,
      name: 'Core team v2',
      splits: [{ account: 'alice', percent: 70, role: 'editor' }, { account: 'bob', percent: 30 }]
    }, { now: 2000 })
    expect(updated.id).toBe(saved.id)
    expect(updated.createdAt).toBe(1000)
    expect(updated.updatedAt).toBe(2000)
    expect(readPresets(storage, 'alice')).toHaveLength(1)
    expect(readPresets(storage, 'alice')[0].splits[0]).toEqual({ account: 'alice', percent: 70, role: 'editor' })

    expect(savePreset(storage, 'alice', { name: '', splits: SPLITS_60_40 }, { now: 3000 })).toBeNull()
    expect(savePreset(storage, 'alice', { name: 'Bad', splits: [{ account: 'alice', percent: 50 }] }, { now: 3000 })).toBeNull()
    expect(readPresets(storage, 'alice')).toHaveLength(1)

    expect(deletePreset(storage, 'alice', saved.id)).toEqual([])
    expect(readPresets(storage, 'alice')).toEqual([])
    expect(readPresets(storage, 'bob')).toEqual([])
  })

  it('bounds the number of stored presets and deduplicates ids', () => {
    const storage = memoryStorage()
    let last = null
    for (let i = 0; i < MAX_PRESETS + 3; i += 1) {
      last = savePreset(storage, 'alice', { name: 'Preset ' + i, splits: SPLITS_60_40 }, { now: 1000 + i })
    }
    const presets = readPresets(storage, 'alice')
    expect(presets).toHaveLength(MAX_PRESETS)
    expect(presets[0].id).toBe(last.id)
    expect(presets[0].name).toBe('Preset ' + (MAX_PRESETS + 2))

    const written = writePresets(storage, 'alice', [
      ...Array.from({ length: MAX_PRESETS + 2 }, (_, i) => ({
        id: 'id-' + i,
        name: 'Name ' + i,
        splits: SPLITS_60_40,
        createdAt: i,
        updatedAt: i
      }))
    ])
    expect(written).toHaveLength(MAX_PRESETS)
    const raw = JSON.parse(storage.getItem(presetsStorageKey('alice')))
    expect(raw.version).toBe(1)
    expect(raw.presets).toHaveLength(MAX_PRESETS)
  })
})

describe('Payout Studio allocation', () => {
  const equalSplits = [
    { account: 'alice', percent: 50 },
    { account: 'bob', percent: 30 },
    { account: 'carol', percent: 20 }
  ]

  it('parses and formats base units with asset precision', () => {
    expect(assetDecimals('HBD')).toBe(3)
    expect(assetDecimals('hive')).toBe(3)
    expect(assetDecimals('SATS')).toBe(0)
    expect(normalizeAsset(' hbd ')).toBe('HBD')
    expect(() => normalizeAsset('USD')).toThrow(/Unsupported asset/)
    expect(() => assetDecimals('USD')).toThrow(/Unsupported asset/)

    expect(parseAssetAmount('1.25', 'HBD')).toBe(1250n)
    expect(parseAssetAmount('1.250 HBD', 'HBD')).toBe(1250n)
    expect(parseAssetAmount(1.25, 'HBD')).toBe(1250n)
    expect(parseAssetAmount('5', 'SATS')).toBe(5n)
    expect(() => parseAssetAmount('1.0001', 'HBD')).toThrow(/decimal places/)
    expect(() => parseAssetAmount('1.5', 'SATS')).toThrow(/whole numbers/)
    expect(() => parseAssetAmount('1 HIVE', 'HBD')).toThrow(/Asset mismatch/)
    expect(() => parseAssetAmount('-1', 'HBD')).toThrow(/negative/)
    expect(() => parseAssetAmount('abc', 'HBD')).toThrow(/valid HBD amount/)
    expect(parseAssetAmount('-1.000', 'HBD', { allowNegative: true })).toBe(-1000n)

    expect(formatBaseUnits(1n, 'HBD')).toBe('0.001')
    expect(formatBaseUnits(1250n, 'HBD')).toBe('1.250')
    expect(formatBaseUnits(5n, 'SATS')).toBe('5')
    expect(formatBaseUnits(-1250n, 'HIVE')).toBe('-1.250')
  })

  it('allocates exact shares and preserves totals', () => {
    const result = allocatePayout({ amount: '1.000', asset: 'HBD', splits: equalSplits })
    expect(result.asset).toBe('HBD')
    expect(result.decimals).toBe(3)
    expect(result.totalText).toBe('1.000')
    expect(result.remainderUnits).toBe('0')
    expect(result.remainderAccounts).toEqual([])
    expect(result.shares.map(share => share.amountText)).toEqual(['0.500', '0.300', '0.200'])
    expect(result.shares.reduce((sum, share) => sum + BigInt(share.units), 0n)).toBe(BigInt(result.totalUnits))
  })

  it('assigns leftover units by largest remainder, ties by account, deterministically', () => {
    const tieResult = allocatePayout({
      amount: '0.001',
      asset: 'HBD',
      splits: [
        { account: 'bob', percent: 50 },
        { account: 'alice', percent: 50 }
      ]
    })
    expect(tieResult.remainderUnits).toBe('1')
    expect(tieResult.remainderAccounts).toEqual(['alice'])
    expect(tieResult.shares.find(share => share.account === 'alice').amountText).toBe('0.001')
    expect(tieResult.shares.find(share => share.account === 'bob').amountText).toBe('0.000')
    expect(tieResult.shares.reduce((sum, share) => sum + BigInt(share.units), 0n)).toBe(1n)

    const reversed = allocatePayout({
      amount: '0.001',
      asset: 'HBD',
      splits: [
        { account: 'alice', percent: 50 },
        { account: 'bob', percent: 50 }
      ]
    })
    expect(reversed.remainderAccounts).toEqual(['alice'])
    expect(reversed.shares.find(share => share.account === 'alice').units).toBe('1')
    expect(reversed.shares.find(share => share.account === 'bob').units).toBe('0')

    const largest = allocatePayout({
      amount: '0.002',
      asset: 'HBD',
      splits: [
        { account: 'alice', percent: 33.333 },
        { account: 'bob', percent: 33.333 },
        { account: 'carol', percent: 33.334 }
      ]
    })
    expect(largest.remainderUnits).toBe('2')
    expect(largest.remainderAccounts).toEqual(['alice', 'carol'])
    expect(largest.shares.map(share => share.amountText)).toEqual(['0.001', '0.000', '0.001'])
    expect(largest.shares.reduce((sum, share) => sum + BigInt(share.units), 0n)).toBe(2n)
  })

  it('allocates SATS and large amounts without floating point drift', () => {
    const sats = allocatePayout({
      amount: '5',
      asset: 'SATS',
      splits: [{ account: 'alice', percent: 40 }, { account: 'bob', percent: 60 }]
    })
    expect(sats.decimals).toBe(0)
    expect(sats.totalText).toBe('5')
    expect(sats.shares.map(share => share.amountText)).toEqual(['2', '3'])
    expect(sats.shares.every(share => share.asset === 'SATS')).toBe(true)
    expect(sats.shares.reduce((sum, share) => sum + BigInt(share.units), 0n)).toBe(5n)

    const odd = allocatePayout({
      amount: '101',
      asset: 'SATS',
      splits: [
        { account: 'alice', percent: 33.333 },
        { account: 'bob', percent: 33.333 },
        { account: 'carol', percent: 33.334 }
      ]
    })
    expect(odd.shares.reduce((sum, share) => sum + BigInt(share.units), 0n)).toBe(101n)

    const huge = allocatePayout({
      amount: '123456789012345.678',
      asset: 'HIVE',
      splits: [{ account: 'alice', percent: 33.333 }, { account: 'bob', percent: 66.667 }]
    })
    expect(huge.totalText).toBe('123456789012345.678')
    expect(huge.shares.reduce((sum, share) => sum + BigInt(share.units), 0n)).toBe(BigInt(huge.totalUnits))
    expect(huge.shares[0].amountText.length).toBeGreaterThan(10)
  })

  it('rejects invalid inputs instead of rounding silently', () => {
    expect(() => allocatePayout({ amount: '1.0001', asset: 'HBD', splits: SPLITS_60_40 })).toThrow(/decimal places/)
    expect(() => allocatePayout({ amount: '-1', asset: 'HBD', splits: SPLITS_60_40 })).toThrow(/negative/)
    expect(() => allocatePayout({ amount: '1', asset: 'USD', splits: SPLITS_60_40 })).toThrow(/Unsupported asset/)
    expect(() => allocatePayout({ amount: '1', asset: 'HBD', splits: [{ account: 'alice', percent: 50 }] })).toThrow(/Invalid splits/)
    expect(() => allocatePayout({ amount: '1', asset: 'HBD', splits: SPLITS_60_40, rounding: 'floor' })).toThrow(/Unsupported rounding/)
  })

  it('previews a pending payout from amounts, objects and asset fields', () => {
    const fromObject = previewPayout({ payout: { amount: '2', asset: 'HIVE' }, splits: SPLITS_60_40 })
    expect(fromObject.asset).toBe('HIVE')
    expect(fromObject.totalText).toBe('2.000')
    expect(fromObject.payout).toEqual({ amount: '2.000', asset: 'HIVE' })
    expect(fromObject.shares.map(share => share.amountText)).toEqual(['1.200', '0.800'])

    const fromString = previewPayout({ payout: '3.5 HIVE', splits: SPLITS_60_40 })
    expect(fromString.asset).toBe('HIVE')
    expect(fromString.totalText).toBe('3.500')

    const defaultAsset = previewPayout({ payout: 1, splits: SPLITS_60_40 })
    expect(defaultAsset.asset).toBe('HBD')
    expect(defaultAsset.shares.map(share => share.amountText)).toEqual(['0.600', '0.400'])

    const fromField = previewPayout({ payout: { HBD: '0.500' }, splits: SPLITS_60_40 })
    expect(fromField.totalText).toBe('0.500')
    expect(fromField.shares.map(share => share.amountText)).toEqual(['0.300', '0.200'])

    const sats = previewPayout({ payout: { SATS: 10 }, splits: SPLITS_60_40 })
    expect(sats.asset).toBe('SATS')
    expect(sats.totalText).toBe('10')
    expect(sats.shares.map(share => share.amountText)).toEqual(['6', '4'])
  })
})

describe('Payout Studio settlement ledger', () => {
  it('aggregates collaborators per asset across posts', () => {
    const result = computeSettlements({
      posts: [
        { author: 'alice', permlink: 'one', createdAt: '2026-01-01T00:00:00', payout: { HBD: '1.000' } },
        { author: 'alice', permlink: 'two', createdAt: '2026-01-02T00:00:00', payout: { HBD: 0.1 } },
        { author: 'alice', permlink: 'three', createdAt: '2026-01-03T00:00:00', payout: { HIVE: '2.000' } }
      ],
      splits: SPLITS_60_40,
      presetId: 'preset-team',
      account: 'Alice',
      now: 1700000000000
    })

    expect(result.account).toBe('alice')
    expect(result.presetId).toBe('preset-team')
    expect(result.generatedAt).toBe(1700000000000)
    expect(result.posts).toBe(3)
    expect(result.missing).toEqual([])
    expect(result.notConverted).toEqual([])
    expect(result.ignored).toEqual([])
    expect(result.rows).toEqual([
      { asset: 'HBD', account: 'alice', role: '', percent: 60, units: '660', amount: 0.66, amountText: '0.660', fromPosts: 2 },
      { asset: 'HBD', account: 'bob', role: '', percent: 40, units: '440', amount: 0.44, amountText: '0.440', fromPosts: 2 },
      { asset: 'HIVE', account: 'alice', role: '', percent: 60, units: '1200', amount: 1.2, amountText: '1.200', fromPosts: 1 },
      { asset: 'HIVE', account: 'bob', role: '', percent: 40, units: '800', amount: 0.8, amountText: '0.800', fromPosts: 1 }
    ])
    expect(result.totals).toEqual({
      HBD: { asset: 'HBD', units: '1100', amount: 1.1, amountText: '1.100', posts: 2 },
      HIVE: { asset: 'HIVE', units: '2000', amount: 2, amountText: '2.000', posts: 1 }
    })
    expect(result.entries).toHaveLength(3)
    expect(result.entries[0].shares.map(share => share.amountText)).toEqual(['0.600', '0.400'])
    expect(result.entries[1].shares.map(share => share.amountText)).toEqual(['0.060', '0.040'])
  })

  it('reports missing payout rows and ignores zero or unknown values', () => {
    const result = computeSettlements({
      posts: [
        { author: 'alice', permlink: 'no-payout-property', createdAt: '2026-01-01T00:00:00' },
        { author: 'alice', permlink: 'empty-payout', createdAt: '2026-01-01T00:00:00', payout: {} },
        { author: 'alice', permlink: 'blank-fields', createdAt: '2026-01-01T00:00:00', payout: { HIVE: '', HBD: null } },
        { author: 'alice', permlink: 'zero', createdAt: '2026-01-01T00:00:00', payout: { HIVE: '0.000', HBD: '0' } },
        { author: 'alice', permlink: 'unknown', createdAt: '2026-01-01T00:00:00', payout: { LEO: '5.000' } },
        { author: 'alice', permlink: 'mixed', createdAt: '2026-01-01T00:00:00', payout: { HBD: '1.000', LEO: '5.000' } },
        { author: 'alice', permlink: 'invalid', createdAt: '2026-01-01T00:00:00', payout: { HBD: 'abc' } }
      ],
      splits: SPLITS_60_40,
      now: 5000
    })

    expect(result.missing.map(item => item.permlink)).toEqual(['no-payout-property', 'empty-payout', 'blank-fields'])
    expect(result.missing.every(item => item.reason === 'No payout values provided.')).toBe(true)
    expect(result.ignored.map(item => item.permlink + ':' + (item.asset || ''))).toEqual([
      'zero:',
      'unknown:LEO',
      'mixed:LEO',
      'invalid:HBD'
    ])
    expect(result.ignored.find(item => item.permlink === 'zero').reason).toBe('Zero payout.')
    expect(result.ignored.find(item => item.permlink === 'invalid').reason).toBe('Invalid HBD payout value.')
    expect(result.rows).toHaveLength(2)
    expect(result.rows.map(row => row.asset + ':' + row.account + ':' + row.amountText)).toEqual([
      'HBD:alice:0.600',
      'HBD:bob:0.400'
    ])
    expect(result.totals.HBD.posts).toBe(1)
  })

  it('never converts USD payouts into HIVE or HBD', () => {
    const result = computeSettlements({
      posts: [
        { author: 'alice', permlink: 'usd-only', createdAt: '2026-01-01T00:00:00', payout: { USD: '5.00' } },
        { author: 'alice', permlink: 'usd-empty', createdAt: '2026-01-01T00:00:00', payout: { USD: '0' } },
        { author: 'alice', permlink: 'usd-bad', createdAt: '2026-01-01T00:00:00', payout: { USD: 'abc' } },
        { author: 'alice', permlink: 'mixed', createdAt: '2026-01-01T00:00:00', payout: { HBD: '1.000', USD: '2.50' } }
      ],
      splits: SPLITS_60_40,
      now: 5000
    })

    expect(result.notConverted.map(item => item.permlink + ':' + item.amount)).toEqual(['usd-only:5.00', 'mixed:2.50'])
    expect(result.notConverted[0].reason).toContain('no price conversion')
    expect(result.missing.map(item => item.permlink)).toEqual(['usd-empty', 'usd-bad'])
    expect(result.rows.some(row => row.asset === 'USD')).toBe(false)
    expect(result.totals.USD).toBeUndefined()
    expect(result.totals.HBD.amountText).toBe('1.000')
    expect(result.rows.map(row => row.asset + ':' + row.amountText)).toEqual(['HBD:0.600', 'HBD:0.400'])
  })

  it('rounds chain precision half-up to base units and rejects missing authors', () => {
    const result = computeSettlements({
      posts: [
        { author: 'alice', permlink: 'precision', createdAt: '2026-01-01T00:00:00', payout: { HIVE: '0.1236' } },
        { author: '', permlink: '', createdAt: '2026-01-01T00:00:00', payout: { HBD: '1.000' } },
        null
      ],
      splits: SPLITS_60_40
    })
    expect(result.totals.HIVE.amountText).toBe('0.124')
    expect(result.rows[0]).toMatchObject({ asset: 'HIVE', account: 'alice', amountText: '0.074' })
    expect(result.rows[1]).toMatchObject({ asset: 'HIVE', account: 'bob', amountText: '0.050' })
    expect(result.ignored).toHaveLength(1)
    expect(result.posts).toBe(2)
  })

  it('validates splits before computing', () => {
    expect(() => computeSettlements({
      posts: [{ author: 'alice', permlink: 'one', payout: { HBD: '1.000' } }],
      splits: [{ account: 'alice', percent: 50 }]
    })).toThrow(/Invalid splits/)
  })

  it('exposes positive settlement rows and exports CSV safely', () => {
    const result = computeSettlements({
      posts: [
        { author: 'alice', permlink: 'one', createdAt: '2026-01-01T00:00:00', payout: { HBD: '1.000' } }
      ],
      splits: [
        { account: 'alice', percent: 60, role: 'lead, writer' },
        { account: 'bob', percent: 40, role: '=CMD()' }
      ]
    })

    expect(settlementRows(result)).toHaveLength(2)
    expect(settlementRows([
      { asset: 'HBD', account: 'alice', amount: 0, amountText: '0.000' },
      { asset: 'HBD', account: 'bob', amount: 0.001, amountText: '0.001' }
    ])).toHaveLength(1)
    expect(settlementRows([])).toEqual([])

    const csv = settlementsToCsv(result)
    const lines = csv.split('\n')
    expect(lines[0]).toBe('asset,account,role,percent,amount,from_posts')
    expect(lines).toHaveLength(3)
    expect(lines[1]).toBe('HBD,alice,"lead, writer",60,0.600,1')
    expect(lines[2]).toBe("HBD,bob,'=CMD(),40,0.400,1")
    expect(settlementsToCsv([])).toBe('asset,account,role,percent,amount,from_posts')
  })
})

describe('Payout Studio transfer operations and queue actions', () => {
  const hbdRow = { asset: 'HBD', account: 'bob', amountText: '0.440', units: '440', amount: 0.44 }
  const hiveRow = { asset: 'HIVE', account: 'carol', amountText: '1.200', units: '1200', amount: 1.2 }

  it('builds Hive transfer operations for explicit review only', () => {
    const operations = settlementTransferOperations({
      account: 'Alice',
      rows: [{ ...hbdRow, account: 'Bob' }, hiveRow],
      memo: 'Team payout'
    })
    expect(operations).toEqual([
      ['transfer', { from: 'alice', to: 'bob', amount: '0.440 HBD', memo: 'Team payout' }],
      ['transfer', { from: 'alice', to: 'carol', amount: '1.200 HIVE', memo: 'Team payout' }]
    ])

    const defaults = settlementTransferOperations({ account: 'alice', rows: [hbdRow] })
    expect(defaults[0][1].memo).toBe('Payout Studio settlement')

    const blankMemo = settlementTransferOperations({ account: 'alice', rows: [hbdRow], memo: '' })
    expect(blankMemo[0][1].memo).toBe('')

    expect(settlementTransferOperations({ account: 'alice', rows: [] })).toEqual([])
    expect(settlementTransferOperations({ account: 'alice', rows: [{ ...hbdRow, account: 'alice' }] })).toEqual([])
  })

  it('filters by asset and minimum amount, and validates amounts precisely', () => {
    const rows = [
      hbdRow,
      { asset: 'HBD', account: 'dave', amountText: '0.000', units: '0', amount: 0 },
      { asset: 'HIVE', account: 'eve', amountText: '0.900', amount: 0.9 },
      hiveRow
    ]

    expect(settlementTransferOperations({ account: 'alice', rows, asset: 'HIVE' })).toEqual([
      ['transfer', { from: 'alice', to: 'eve', amount: '0.900 HIVE', memo: 'Payout Studio settlement' }],
      ['transfer', { from: 'alice', to: 'carol', amount: '1.200 HIVE', memo: 'Payout Studio settlement' }]
    ])

    expect(settlementTransferOperations({ account: 'alice', rows, minAmount: '0.500' })).toEqual([
      ['transfer', { from: 'alice', to: 'eve', amount: '0.900 HIVE', memo: 'Payout Studio settlement' }],
      ['transfer', { from: 'alice', to: 'carol', amount: '1.200 HIVE', memo: 'Payout Studio settlement' }]
    ])

    expect(settlementTransferOperations({ account: 'alice', rows, asset: 'HBD', minAmount: '0.440' })).toHaveLength(1)
    expect(settlementTransferOperations({ account: 'alice', rows, asset: 'HBD', minAmount: '0.441' })).toEqual([])

    expect(() => settlementTransferOperations({
      account: 'alice',
      rows: [{ asset: 'HBD', account: 'bob', amountText: '0.4401' }]
    })).toThrow(/decimal places/)

    expect(() => settlementTransferOperations({
      account: 'alice',
      rows: [{ asset: 'HBD', account: 'bob', amount: 0.0005 }]
    })).toThrow(/decimal places/)

    expect(() => settlementTransferOperations({
      account: 'alice',
      rows: [{ asset: 'SATS', account: 'bob', amountText: '100' }]
    })).toThrow(/HBD or HIVE only/)

    expect(() => settlementTransferOperations({
      account: 'alice',
      rows: [hbdRow],
      asset: 'USD'
    })).toThrow(/HBD or HIVE only/)

    expect(() => settlementTransferOperations({
      account: 'alice',
      rows: [hbdRow],
      minAmount: '0.0001'
    })).toThrow(/decimal places/)
  })

  it('validates sender and recipient accounts and missing assets', () => {
    expect(() => settlementTransferOperations({ account: 'not valid', rows: [] })).toThrow(/Invalid sender account/)
    expect(() => settlementTransferOperations({ account: 'ab', rows: [] })).toThrow(/Invalid sender account/)
    expect(() => settlementTransferOperations({ account: '', rows: [] })).toThrow(/Invalid sender account/)
    expect(() => settlementTransferOperations({
      account: 'alice',
      rows: [{ asset: 'HBD', account: 'bad name', amountText: '1.000' }]
    })).toThrow(/Invalid recipient account/)
    expect(() => settlementTransferOperations({
      account: 'alice',
      rows: [{ account: 'bob', amountText: '1.000' }]
    })).toThrow(/missing an asset/)

    const numeric = settlementTransferOperations({
      account: 'alice',
      rows: [{ asset: 'HBD', account: 'bob', amount: 0.5 }]
    })
    expect(numeric[0][1].amount).toBe('0.500 HBD')
  })

  it('shapes settlement queue actions with the active key', () => {
    const actions = buildSettlementQueueActions({
      account: 'Alice',
      rows: [hbdRow, hiveRow],
      memo: 'Settle'
    })
    expect(actions).toEqual([
      ['alice', 'active', ['transfer', { from: 'alice', to: 'bob', amount: '0.440 HBD', memo: 'Settle' }]],
      ['alice', 'active', ['transfer', { from: 'alice', to: 'carol', amount: '1.200 HIVE', memo: 'Settle' }]]
    ])
    expect(buildSettlementQueueActions({ account: 'alice', rows: [] })).toEqual([])
    expect(() => buildSettlementQueueActions({ account: 'bad!', rows: [hbdRow] })).toThrow(/Invalid sender account/)
  })
})

describe('Payout Studio post payout rows storage', () => {
  it('normalizes, saves and reads saved rows per account', () => {
    const storage = memoryStorage()
    const normalized = normalizePostPayoutRows([
      { author: ' Alice ', permlink: ' post-1 ', createdAt: '2026-01-01', payout: { HBD: '1.000', HIVE: '', HP: '2.500', USD: '2.00' }, LEO: 'ignored' },
      { author: '', permlink: '', createdAt: '', payout: {} },
      null,
      { author: 'bob', permlink: 'post-2', created: '2026-01-02', HIVE: 2 }
    ])
    expect(normalized).toEqual([
      { author: 'alice', permlink: 'post-1', createdAt: '2026-01-01', payout: { HBD: '1.000', HP: '2.500', USD: '2.00' } },
      { author: 'bob', permlink: 'post-2', createdAt: '2026-01-02', payout: { HIVE: '2' } }
    ])

    const saved = savePostPayoutRows(storage, 'Alice', normalized)
    expect(saved).toHaveLength(2)
    expect(postRowsStorageKey('Alice')).toBe(POST_ROWS_PREFIX + 'alice')
    const raw = JSON.parse(storage.getItem(postRowsStorageKey('alice')))
    expect(raw.version).toBe(1)
    expect(raw.rows).toHaveLength(2)
    expect(readSavedPostRows(storage, 'alice')).toEqual(normalized)
    expect(readSavedPostRows(storage, 'bob')).toEqual([])
    expect(readSavedPostRows(null, 'alice')).toEqual([])
  })
})

describe('Payout Studio post reward breakdown', () => {
  const globalProps = {
    hbd_print_rate: 0,
    total_vesting_shares: '1000.000000 VESTS',
    total_vesting_fund_hive: '1000.000 HIVE'
  }

  it('keeps only top-level posts authored by the owner', () => {
    expect(isAuthoredPost({ author: 'alice', permlink: 'p', depth: 0, parent_author: '' }, 'Alice')).toBe(true)
    expect(isAuthoredPost({ author: 'bob', permlink: 'p', reblogged_by: ['alice'] }, 'alice')).toBe(false)
    expect(isAuthoredPost({ author: 'alice', permlink: 'c', depth: 1, parent_author: 'bob' }, 'alice')).toBe(false)
  })

  it('uses exact author_reward operations for paid posts', () => {
    const rewards = indexAuthorRewards([
      [7, {
        op: ['author_reward', {
          author: 'alice',
          permlink: 'paid',
          hive_payout: '33.941 HIVE',
          hbd_payout: '0.000 HBD',
          vesting_payout: '2000.000000 VESTS'
        }]
      }]
    ])
    const breakdown = resolvePostRewardBreakdown({ author: 'alice', permlink: 'paid' }, {
      authorReward: rewards.get('alice/paid'),
      globalProps,
      price: 0.5
    })
    expect(breakdown).toEqual({ status: 'exact', HIVE: 33.941, HBD: 0, HP: 2000 })
  })

  it('estimates pending rewards from percent_hbd, hbd_print_rate and price', () => {
    const price = 0.5
    const pending = {
      pending_payout_value: '10.000 HBD',
      is_paidout: false,
      beneficiaries: []
    }
    const fullLiquid = resolvePostRewardBreakdown({ ...pending, percent_hbd: 10000 }, { globalProps, price })
    expect(fullLiquid.HBD).toBe(0)
    expect(fullLiquid.HIVE).toBeCloseTo(5)
    expect(fullLiquid.HP).toBeCloseTo(5)

    const partialLiquid = resolvePostRewardBreakdown({ ...pending, percent_hbd: 5000 }, { globalProps, price })
    expect(partialLiquid.HIVE).toBeCloseTo(2.5)
    expect(partialLiquid.HP).toBeCloseTo(7.5)

    const withHbd = resolvePostRewardBreakdown({ ...pending, percent_hbd: 10000 }, {
      globalProps: { ...globalProps, hbd_print_rate: 10000 },
      price
    })
    expect(withHbd.HBD).toBeCloseTo(2.5)
    expect(withHbd.HIVE).toBeCloseTo(0)
    expect(withHbd.HP).toBeCloseTo(5)

    const withBeneficiary = resolvePostRewardBreakdown({
      ...pending,
      percent_hbd: 10000,
      beneficiaries: [{ account: 'bob', weight: 1000 }]
    }, { globalProps, price })
    expect(withBeneficiary.HIVE).toBeCloseTo(4.5)
    expect(withBeneficiary.HP).toBeCloseTo(4.5)
  })

  it('derives HBD per HIVE from median history and requires a valid price', () => {
    expect(hivePriceFromMedian({ base: '0.032500 HBD', quote: '1.000 HIVE' })).toBeCloseTo(0.0325)
    expect(hivePriceFromMedian({ base: '', quote: '1.000 HIVE' })).toBe(0)
    expect(resolvePostRewardBreakdown({
      pending_payout_value: '10.000 HBD',
      percent_hbd: 10000,
      is_paidout: false
    }, { globalProps, price: 0 })).toBeNull()
  })

  it('marks paid posts without author_reward as unknown instead of using current parameters', () => {
    const breakdown = resolvePostRewardBreakdown({
      author_payout_value: '6.673 HBD',
      is_paidout: true,
      percent_hbd: 10000,
      beneficiaries: [{ account: 'banksia-io', weight: 1000 }]
    }, { globalProps: { ...globalProps, hbd_print_rate: 10000 }, price: 0.5 })
    expect(breakdown).toMatchObject({
      status: 'unknown',
      HIVE: null,
      HBD: null,
      HP: null
    })
    expect(breakdown.authorPayoutHbd).toBeCloseTo(6.0057)
  })
})

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

function makeDialog () {
  const pending = []
  const dialog = vi.fn(config => {
    const entry = { config, ok: [], cancel: [] }
    pending.push(entry)
    const api = {
      onOk (callback) { entry.ok.push(callback); return api },
      onCancel (callback) { entry.cancel.push(callback); return api },
      onDismiss (callback) { entry.cancel.push(callback); return api }
    }
    return api
  })
  dialog.pending = pending
  dialog.confirm = (index = 0) => {
    const entry = pending[index]
    if (!entry) throw new Error('No dialog at index ' + index)
    entry.ok.forEach(callback => callback())
  }
  dialog.cancel = (index = 0) => {
    const entry = pending[index]
    if (!entry) throw new Error('No dialog at index ' + index)
    entry.cancel.forEach(callback => callback())
  }
  return dialog
}

const pageStubs = {
  QPage: { template: '<main><slot /></main>' },
  QCard: { template: '<div><slot /></div>' },
  QCardSection: { template: '<div><slot /></div>' },
  QIcon: { template: '<i />' },
  QBanner: { template: '<div class="q-banner"><slot name="avatar" /><slot /></div>' }
}

async function mountStudio ({
  username = 'alice',
  props = {},
  withDialog = true,
  dialog = makeDialog(),
  addToQueue = vi.fn(),
  notify = vi.fn()
} = {}) {
  const wrapper = mount(PayoutStudio, {
    props,
    global: {
      plugins: [[Quasar, {}]],
      mocks: {
        $q: withDialog ? { notify, dialog } : { notify },
        $hiveStore: { user: { username }, addToQueue }
      },
      components: {
        ...pageStubs,
        QBtn,
        QInput,
        QSelect
      }
    }
  })
  await flushPromises()
  return { wrapper, notify, dialog, addToQueue }
}

function buttonByText (wrapper, text) {
  return wrapper.findAll('button').find(button => button.text().includes(text))
}

async function settlePage (wrapper, splits, rows) {
  wrapper.vm.splits = splits
  wrapper.vm.payoutRows = rows
  await wrapper.vm.$nextTick()
  wrapper.vm.computeSettlement()
  await wrapper.vm.$nextTick()
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  fetchGlobalProps.mockResolvedValue({
    hbd_print_rate: 0,
    total_vesting_shares: '1000000.000000 VESTS',
    total_vesting_fund_hive: '1000.000 HIVE'
  })
  fetchMedianHistoryPrice.mockResolvedValue({ base: '1.000 HBD', quote: '1.000 HIVE' })
  fetchAccountHistoryFiltered.mockResolvedValue([])
})

afterEach(() => {
  vi.restoreAllMocks()
  delete navigator.clipboard
})

describe('Payout Studio page', () => {
  it('renders one h1, the warning and a default 100% owner split', async () => {
    const { wrapper } = await mountStudio()
    expect(wrapper.findAll('h1')).toHaveLength(1)
    expect(wrapper.find('h1').text()).toBe('Payout Studio')
    expect(wrapper.text()).toContain('No tax and no price conversion')
    expect(wrapper.text()).toContain('nothing is auto-signed, auto-queued or broadcast')
    expect(wrapper.vm.splits).toEqual([{ account: 'alice', percent: 100, role: '' }])
    expect(wrapper.vm.splitValidation.valid).toBe(true)
    expect(wrapper.vm.previewResult.ok).toBe(true)
    expect(wrapper.vm.previewResult.shares[0].amountText).toBe('10.000')
    expect(wrapper.text()).toContain('10.000 HBD')
    wrapper.unmount()
  })

  it('edits collaborator splits and validates the total and accounts', async () => {
    const { wrapper } = await mountStudio()
    const add = buttonByText(wrapper, 'Add collaborator')
    expect(add).toBeTruthy()
    await add.trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.splits).toHaveLength(2)
    expect(wrapper.vm.splitValidation.valid).toBe(false)

    wrapper.vm.splits = [
      { account: 'alice', percent: '60', role: 'writer' },
      { account: 'bob', percent: 40, role: '' }
    ]
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.splitValidation.valid).toBe(true)
    expect(wrapper.text()).toContain('Total 100%')

    wrapper.vm.splits[1].account = 'alice'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.splitValidation.errors.join(' ')).toContain('appears more than once')

    wrapper.vm.splits = [{ account: 'alice', percent: 100, role: '' }]
    await wrapper.vm.$nextTick()
    wrapper.vm.removeCollaborator(0)
    expect(wrapper.vm.splits).toHaveLength(1)
    wrapper.unmount()
  })

  it('updates the live preview for amount, asset and largest-remainder ties', async () => {
    const { wrapper } = await mountStudio()
    wrapper.vm.payoutAmount = '0.001'
    wrapper.vm.splits = [
      { account: 'bob', percent: 50 },
      { account: 'alice', percent: 50 }
    ]
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.previewResult.ok).toBe(true)
    expect(wrapper.vm.previewResult.totalText).toBe('0.001')
    expect(wrapper.vm.previewResult.shares.map(share => share.amountText)).toEqual(['0.000', '0.001'])
    expect(wrapper.vm.previewResult.remainderAccounts).toEqual(['alice'])
    expect(wrapper.text()).toContain('assigned by largest fractional remainder')

    wrapper.vm.payoutAsset = 'SATS'
    wrapper.vm.payoutAmount = '101'
    wrapper.vm.splits = [
      { account: 'alice', percent: 33.333 },
      { account: 'bob', percent: 33.333 },
      { account: 'carol', percent: 33.334 }
    ]
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.previewResult.ok).toBe(true)
    expect(wrapper.vm.previewResult.asset).toBe('SATS')
    const total = wrapper.vm.previewResult.shares.reduce((sum, share) => sum + BigInt(share.units), 0n)
    expect(total).toBe(101n)

    wrapper.vm.payoutAmount = '1.0001'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.previewResult.ok).toBe(false)
    expect(wrapper.vm.previewResult.error).toContain('whole numbers')
    wrapper.vm.payoutAsset = 'HBD'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.previewResult.error).toContain('decimal places')
    wrapper.vm.payoutAmount = '10.000'
    wrapper.vm.payoutAsset = 'HBD'
    await wrapper.vm.$nextTick()
    wrapper.unmount()
  })

  it('saves, updates, edits, starts a new and deletes presets through local storage', async () => {
    const { wrapper } = await mountStudio()
    const nameInput = wrapper.find('.payout-preset-name input')
    await nameInput.setValue('Team split')
    expect(wrapper.vm.presetName).toBe('Team split')

    wrapper.vm.splits = [
      { account: 'alice', percent: 60, role: 'writer' },
      { account: 'bob', percent: 40, role: '' }
    ]
    await wrapper.vm.$nextTick()
    await buttonByText(wrapper, 'Save preset').trigger('click')
    await wrapper.vm.$nextTick()

    const stored = JSON.parse(localStorage.getItem(presetsStorageKey('alice')))
    expect(stored.presets).toHaveLength(1)
    expect(stored.presets[0].name).toBe('Team split')
    expect(stored.presets[0].splits).toEqual([
      { account: 'alice', percent: 60, role: 'writer' },
      { account: 'bob', percent: 40 }
    ])
    expect(wrapper.vm.editingPresetId).toBe(stored.presets[0].id)
    expect(wrapper.text()).toContain('Update preset')

    wrapper.vm.presetName = 'Team split v2'
    wrapper.vm.splits[0].percent = 70
    wrapper.vm.splits[1].percent = 30
    await wrapper.vm.$nextTick()
    await buttonByText(wrapper, 'Update preset').trigger('click')
    await wrapper.vm.$nextTick()

    const updated = JSON.parse(localStorage.getItem(presetsStorageKey('alice')))
    expect(updated.presets).toHaveLength(1)
    expect(updated.presets[0].name).toBe('Team split v2')
    expect(updated.presets[0].splits.map(split => split.percent)).toEqual([70, 30])

    wrapper.vm.startNewPreset()
    expect(wrapper.vm.editingPresetId).toBeNull()
    expect(wrapper.vm.presetName).toBe('')
    expect(wrapper.vm.splits).toEqual([{ account: 'alice', percent: 100, role: '' }])

    wrapper.vm.editPreset(stored.presets[0].id)
    expect(wrapper.vm.presetName).toBe('Team split v2')
    expect(wrapper.vm.splits[0].percent).toBe(70)

    wrapper.vm.removePreset(stored.presets[0].id)
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.presets).toEqual([])
    expect(JSON.parse(localStorage.getItem(presetsStorageKey('alice'))).presets).toEqual([])
    expect(wrapper.text()).toContain('No saved presets yet')
    wrapper.unmount()
  })

  it('refuses to save a preset without a name or with invalid splits', async () => {
    const { wrapper, notify } = await mountStudio()
    wrapper.vm.saveCurrentPreset()
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'warning' }))

    wrapper.vm.presetName = 'Broken'
    wrapper.vm.splits = [{ account: 'alice', percent: 50 }]
    await wrapper.vm.$nextTick()
    wrapper.vm.saveCurrentPreset()
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'negative' }))
    expect(localStorage.getItem(presetsStorageKey('alice'))).toBeNull()
    wrapper.unmount()
  })

  it('computes a settlement table, missing payout report and non-converted USD report', async () => {
    const { wrapper, notify } = await mountStudio()
    await settlePage(wrapper, SPLITS_60_40, [
      payoutRow(1, { permlink: 'one', HBD: '1.000' }),
      payoutRow(2, { permlink: 'two', HBD: '0.100' }),
      payoutRow(3, { permlink: 'three', HIVE: '2.000' }),
      payoutRow(4, { permlink: 'missing-payout' }),
      payoutRow(5, { permlink: 'usd-only', USD: '5.00' }),
      payoutRow(6, { permlink: 'zero', HBD: '0', HIVE: '0.000' })
    ])

    expect(notify).not.toHaveBeenCalled()
    const result = wrapper.vm.settlementResult
    expect(result).toBeTruthy()
    expect(result.rows.map(row => row.asset + ':' + row.account + ':' + row.amountText)).toEqual([
      'HBD:alice:0.660',
      'HBD:bob:0.440',
      'HIVE:alice:1.200',
      'HIVE:bob:0.800'
    ])
    expect(result.missing.map(item => item.permlink)).toEqual(['missing-payout'])
    expect(result.notConverted.map(item => item.permlink)).toEqual(['usd-only'])
    expect(result.ignored.map(item => item.permlink)).toEqual(['zero'])

    const text = wrapper.text()
    expect(text).toContain('@alice')
    expect(text).toContain('0.660 HBD')
    expect(text).toContain('Missing payout rows (1)')
    expect(text).toContain('Not converted (1)')
    expect(text).toContain('5.00 USD')
    expect(text).toContain('HBD total 1.100 from 2 posts')
    wrapper.unmount()
  })

  it('reports validation errors and does not compute with invalid splits', async () => {
    const { wrapper, notify } = await mountStudio()
    wrapper.vm.splits = [{ account: 'alice', percent: 50 }]
    wrapper.vm.payoutRows = [payoutRow(1, { HBD: '1.000' })]
    await wrapper.vm.$nextTick()
    wrapper.vm.computeSettlement()
    expect(wrapper.vm.settlementResult).toBeNull()
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'negative' }))
    wrapper.unmount()
  })

  it('saves and loads post payout rows locally', async () => {
    const { wrapper, notify } = await mountStudio()
    wrapper.vm.splits = SPLITS_60_40
    wrapper.vm.payoutRows = [
      payoutRow(1, { author: 'alice', permlink: 'post-1', createdAt: '2026-01-01T00:00:00', HBD: '1.000', HP: '2.500' }),
      payoutRow(2, { author: 'bob', permlink: 'post-2', HIVE: '0.500', USD: '2.00' })
    ]
    await wrapper.vm.$nextTick()
    wrapper.vm.saveCurrentRows()

    const stored = JSON.parse(localStorage.getItem(postRowsStorageKey('alice')))
    expect(stored.rows).toHaveLength(2)
    expect(stored.rows[0].payout).toEqual({ HBD: '1.000', HP: '2.500' })
    expect(stored.rows[1].payout).toEqual({ HIVE: '0.500', USD: '2.00' })
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'positive' }))

    wrapper.vm.payoutRows = []
    await wrapper.vm.$nextTick()
    wrapper.vm.loadSavedRows()
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.payoutRows).toHaveLength(2)
    expect(wrapper.vm.payoutRows[0]).toMatchObject({ author: 'alice', permlink: 'post-1', HBD: '1.000', HP: '2.500' })
    expect(wrapper.vm.payoutRows[1]).toMatchObject({ author: 'bob', HIVE: '0.500', USD: '2.00' })
    expect(wrapper.vm.rowsSourceNote).toContain('loaded from this device')
    wrapper.unmount()
  })

  it('fetches only authored posts and splits paid and pending rewards into HIVE, HP and HBD', async () => {
    fetchAccountPosts.mockResolvedValue([
      { author: 'alice', permlink: 'new-post', created: '2026-02-01T00:00:00', author_payout_value: '6.000 HBD', payout: 12, is_paidout: true, percent_hbd: 10000 },
      { author: 'alice', permlink: 'pending-post', created: '2026-01-31T00:00:00', pending_payout_value: '10.000 HBD', payout: 10, is_paidout: false, percent_hbd: 5000, beneficiaries: [{ account: 'sponsor', weight: 1000 }] },
      { author: 'bob', permlink: 'reblog', created: '2026-01-25T00:00:00', reblogged_by: ['alice'], payout: 99 },
      { author: 'alice', permlink: 'zero-post', created: '2026-01-30T00:00:00', payout: 0 },
      { author: 'alice', permlink: 'duplicate', created: '2026-01-20T00:00:00', payout: 1 }
    ])
    fetchAccountHistoryFiltered.mockResolvedValue([
      [7, {
        op: ['author_reward', {
          author: 'alice',
          permlink: 'new-post',
          hive_payout: '6.000 HIVE',
          hbd_payout: '0.000 HBD',
          vesting_payout: '6000.000000 VESTS'
        }]
      }]
    ])
    const { wrapper, notify } = await mountStudio()
    wrapper.vm.payoutRows = [payoutRow(1, { author: 'alice', permlink: 'duplicate', HBD: '1.000' })]
    await wrapper.vm.$nextTick()

    await wrapper.vm.fetchRecentPosts()
    expect(fetchAccountPosts).toHaveBeenCalledWith({
      sort: 'blog',
      account: 'alice',
      observer: 'alice',
      limit: 20
    })
    expect(fetchAccountHistoryFiltered).toHaveBeenCalledWith('alice', {
      from: -1,
      limit: 1000,
      low: '2251799813685248',
      high: 0
    })
    expect(wrapper.vm.payoutRows).toHaveLength(4)
    expect(wrapper.vm.payoutRows.map(row => row.author + '/' + row.permlink)).toEqual([
      'alice/duplicate',
      'alice/new-post',
      'alice/pending-post',
      'alice/zero-post'
    ])
    expect(wrapper.vm.payoutRows[1]).toMatchObject({
      author: 'alice',
      permlink: 'new-post',
      HIVE: '6.000',
      HP: '6.000',
      HBD: '0.000'
    })
    expect(wrapper.vm.payoutRows[2]).toMatchObject({
      author: 'alice',
      permlink: 'pending-post',
      HIVE: '1.125',
      HP: '3.375',
      HBD: '0.000'
    })
    expect(wrapper.vm.payoutRows[3]).toMatchObject({
      author: 'alice',
      permlink: 'zero-post',
      HIVE: '0.000',
      HP: '0.000',
      HBD: '0.000'
    })
    expect(wrapper.text()).toContain('HP (staked)')
    expect(wrapper.vm.rowsSourceNote).toContain('authored posts only')
    expect(wrapper.vm.rowsSourceNote).toContain('beneficiary shares excluded')
    expect(wrapper.vm.rowsSourceNote).toContain('no tax')
    expect(wrapper.vm.rowsSourceNote).toContain('1 reblog/other-author row skipped')
    expect(wrapper.vm.rowsSourceNote).toContain('1 duplicate skipped')
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'positive' }))

    await settlePage(wrapper, SPLITS_60_40, wrapper.vm.payoutRows)
    expect(wrapper.vm.settlementResult.rows.map(row => row.asset + ':' + row.account + ':' + row.amountText)).toEqual([
      'HBD:alice:0.600',
      'HBD:bob:0.400',
      'HIVE:alice:4.275',
      'HIVE:bob:2.850'
    ])
    const hpIgnored = wrapper.vm.settlementResult.ignored.filter(item => item.asset === 'HP')
    expect(hpIgnored.map(item => item.permlink)).toEqual(['new-post', 'pending-post'])
    expect(hpIgnored[0].reason).toContain('HP is staked')
    expect(wrapper.vm.settlementResult.ignored.map(item => item.permlink)).toContain('zero-post')

    fetchAccountPosts.mockRejectedValueOnce(new Error('bridge down'))
    await wrapper.vm.fetchRecentPosts()
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'negative', message: 'bridge down' }))
    wrapper.unmount()
  })

  it('marks fetched paid posts without author_reward unknown and surfaces history fetch failures', async () => {
    fetchAccountPosts.mockResolvedValue([
      { author: 'alice', permlink: 'historical-paid', created: '2026-02-01T00:00:00', author_payout_value: '6.000 HBD', payout: 12, is_paidout: true, percent_hbd: 10000 }
    ])
    fetchAccountHistoryFiltered.mockResolvedValueOnce([])
    const { wrapper, notify } = await mountStudio()
    await wrapper.vm.fetchRecentPosts()
    expect(wrapper.vm.payoutRows).toHaveLength(1)
    expect(wrapper.vm.payoutRows[0]).toMatchObject({
      author: 'alice',
      permlink: 'historical-paid',
      rewardStatus: 'unknown',
      HIVE: '',
      HP: '',
      HBD: ''
    })
    expect(wrapper.vm.rowsSourceNote).toContain('unknown')
    expect(wrapper.vm.rowsSourceNote).toContain('1 unknown')
    expect(wrapper.text()).toContain('unknown (no author_reward)')
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'positive' }))

    fetchAccountHistoryFiltered.mockRejectedValueOnce(new Error('history rpc down'))
    await wrapper.vm.fetchRecentPosts()
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'negative', message: 'history rpc down' }))
    expect(wrapper.vm.payoutRows).toHaveLength(1)
    expect(wrapper.vm.payoutRows[0].permlink).toBe('historical-paid')
    wrapper.unmount()
  })

  it('requires confirmation before queueing settlement actions and never auto-signs', async () => {
    const { wrapper, dialog, addToQueue, notify } = await mountStudio()
    await settlePage(wrapper, SPLITS_60_40, [
      payoutRow(1, { permlink: 'one', HBD: '1.000', HIVE: '2.000' })
    ])
    expect(wrapper.vm.transferPreview.operations).toHaveLength(2)

    wrapper.vm.queueSettlementTransfers()
    expect(dialog).toHaveBeenCalledTimes(1)
    expect(addToQueue).not.toHaveBeenCalled()
    expect(dialog.pending[0].config.title).toContain('Add settlement transfers to the signing queue?')
    expect(dialog.pending[0].config.message).toContain('Nothing is signed or broadcast')

    dialog.cancel(0)
    expect(addToQueue).not.toHaveBeenCalled()

    wrapper.vm.queueSettlementTransfers()
    expect(dialog).toHaveBeenCalledTimes(2)
    expect(addToQueue).not.toHaveBeenCalled()
    dialog.confirm(1)

    expect(addToQueue).toHaveBeenCalledTimes(2)
    expect(addToQueue).toHaveBeenNthCalledWith(1, [
      'alice',
      'active',
      ['transfer', { from: 'alice', to: 'bob', amount: '0.400 HBD', memo: 'Payout Studio settlement' }]
    ])
    expect(addToQueue).toHaveBeenNthCalledWith(2, [
      'alice',
      'active',
      ['transfer', { from: 'alice', to: 'bob', amount: '0.800 HIVE', memo: 'Payout Studio settlement' }]
    ])
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'positive' }))
    wrapper.unmount()
  })

  it('uses an injected queue callback after confirmation instead of the store', async () => {
    const enqueueActions = vi.fn()
    const addToQueue = vi.fn()
    const { wrapper, dialog } = await mountStudio({
      props: { enqueueActions },
      addToQueue
    })
    await settlePage(wrapper, SPLITS_60_40, [
      payoutRow(1, { permlink: 'one', HBD: '1.000' })
    ])
    wrapper.vm.queueSettlementTransfers()
    expect(enqueueActions).not.toHaveBeenCalled()
    dialog.confirm(0)

    expect(addToQueue).not.toHaveBeenCalled()
    expect(enqueueActions).toHaveBeenCalledTimes(1)
    const [actions, context] = enqueueActions.mock.calls[0]
    expect(actions).toEqual([
      ['alice', 'active', ['transfer', { from: 'alice', to: 'bob', amount: '0.400 HBD', memo: 'Payout Studio settlement' }]]
    ])
    expect(context).toMatchObject({
      account: 'alice',
      presetId: null,
      minAmount: '0.001',
      memo: 'Payout Studio settlement'
    })
    expect(context.rows).toHaveLength(2)
    wrapper.unmount()
  })

  it('does not queue without a review dialog or with invalid transfer amounts', async () => {
    const noDialog = await mountStudio({ withDialog: false })
    await settlePage(noDialog.wrapper, SPLITS_60_40, [
      payoutRow(1, { permlink: 'one', HBD: '1.000' })
    ])
    noDialog.wrapper.vm.queueSettlementTransfers()
    expect(noDialog.addToQueue).not.toHaveBeenCalled()
    expect(noDialog.notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'warning' }))
    noDialog.wrapper.unmount()

    const { wrapper, notify, dialog, addToQueue } = await mountStudio()
    await settlePage(wrapper, SPLITS_60_40, [
      payoutRow(1, { permlink: 'one', HBD: '1.000' })
    ])
    wrapper.vm.minTransferAmount = '0.0001'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.transferPreview.error).toContain('decimal places')
    wrapper.vm.queueSettlementTransfers()
    expect(dialog).not.toHaveBeenCalled()
    expect(addToQueue).not.toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'negative' }))

    wrapper.vm.minTransferAmount = '0.500'
    await wrapper.vm.$nextTick()
    expect(wrapper.vm.transferPreview.operations).toHaveLength(0)
    wrapper.vm.queueSettlementTransfers()
    expect(dialog).not.toHaveBeenCalled()
    expect(addToQueue).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('copies transfer operations to the clipboard without queueing', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    })
    const { wrapper, addToQueue, notify } = await mountStudio()
    await settlePage(wrapper, SPLITS_60_40, [
      payoutRow(1, { permlink: 'one', HBD: '1.000' })
    ])
    await wrapper.vm.copyTransferOps()
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(JSON.parse(writeText.mock.calls[0][0])).toEqual([
      ['transfer', { from: 'alice', to: 'bob', amount: '0.400 HBD', memo: 'Payout Studio settlement' }]
    ])
    expect(addToQueue).not.toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'positive' }))
    wrapper.unmount()
  })

  it('exports the settlement CSV as a download', async () => {
    const { wrapper, notify } = await mountStudio()
    await settlePage(wrapper, SPLITS_60_40, [
      payoutRow(1, { permlink: 'one', HBD: '1.000' })
    ])

    const originalCreate = URL.createObjectURL
    const originalRevoke = URL.revokeObjectURL
    const createObjectURL = vi.fn(() => 'blob:payout-test')
    const revokeObjectURL = vi.fn()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
    let clicked = null
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      clicked = { href: this.href, download: this.download }
    })
    try {
      wrapper.vm.exportSettlementCsv()
      expect(createObjectURL).toHaveBeenCalledTimes(1)
      expect(createObjectURL.mock.calls[0][0]).toBeInstanceOf(Blob)
      expect(clicked).toEqual({ href: 'blob:payout-test', download: 'payout-settlements-alice.csv' })
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:payout-test')
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'positive' }))
    } finally {
      clickSpy.mockRestore()
      URL.createObjectURL = originalCreate
      URL.revokeObjectURL = originalRevoke
    }
    wrapper.unmount()
  })
})
