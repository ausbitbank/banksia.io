import { describe, expect, it } from 'vitest'
import committedLedger from '../../public/data/dhf-ledger.json'
import {
  formatCompactHbd,
  ledgerCategoryRows,
  ledgerConcentration,
  ledgerDataThroughLabel,
  ledgerPaidLabel,
  ledgerProposalFor,
  ledgerSnapshotLabel,
  ledgerTopReceivers,
  ledgerYearSeries,
  mergeLedgerIntoProposals,
  normalizeLedger,
  requestedTotalHbd,
  topLedgerCategories
} from '../../src/services/dhfLedger'

function rawLedger (overrides = {}) {
  return {
    generatedAt: '2026-12-08T00:00:00.000Z',
    source: 'HafSQL proposal_pay virtual operations',
    period: { from: '2020-03-20', to: '2026-12-08' },
    totals: {
      grantsHbd: 1200,
      fundedProposals: 3,
      receivers: 3,
      proposalsCreated: 5,
      stabilizerHbd: 500,
      returnProposalHbd: 900
    },
    stabilizer: { returnedHbd: 400, returnedHive: 1000 },
    byProposal: [
      {
        id: 1,
        creator: 'alice',
        receiver: 'alpha',
        subject: 'Alpha',
        permlink: 'alpha',
        dailyPayHbd: 10,
        requestedHbd: 100,
        paidHbd: 700,
        fundedDays: 70,
        totalDays: 100,
        isReturn: false,
        isStabilizer: false,
        category: 'Core blockchain & HAF'
      },
      {
        id: 2,
        creator: 'bob',
        receiver: 'beta',
        subject: 'Beta',
        permlink: 'beta',
        dailyPayHbd: 10,
        requestedHbd: 100,
        paidHbd: 400,
        fundedDays: 40,
        totalDays: 100,
        isReturn: false,
        isStabilizer: false,
        category: 'Marketing & promotion'
      },
      {
        id: 3,
        creator: 'carol',
        receiver: 'gamma',
        subject: 'Gamma',
        permlink: 'gamma',
        dailyPayHbd: 10,
        requestedHbd: 100,
        paidHbd: 100,
        fundedDays: 10,
        totalDays: 100,
        isReturn: false,
        isStabilizer: false,
        category: 'Other'
      }
    ],
    byReceiver: [
      { account: 'alpha', paidHbd: 700, proposals: 1, category: 'Core blockchain & HAF' },
      { account: 'beta', paidHbd: 400, proposals: 1, category: 'Marketing & promotion' },
      { account: 'gamma', paidHbd: 100, proposals: 1, category: 'Other' }
    ],
    byCategory: [
      { category: 'Core blockchain & HAF', paidHbd: 700, proposals: 1 },
      { category: 'Marketing & promotion', paidHbd: 400, proposals: 1 },
      { category: 'Other', paidHbd: 100, proposals: 1 }
    ],
    byYear: [
      { year: 2024, paidHbd: 900 },
      { year: 2025, paidHbd: 300 }
    ],
    ...overrides
  }
}

function proposal (overrides = {}) {
  return {
    id: 1,
    creator: 'alice',
    receiver: 'alpha',
    start_date: '2026-01-01T00:00:00',
    end_date: '2026-01-11T00:00:00',
    daily_pay: '10.000 HBD',
    total_votes: '100',
    status: 'active',
    subject: 'Alpha',
    permlink: 'alpha',
    ...overrides
  }
}

describe('HIVE payouts', () => {
  it('labels each asset without adding them up', () => {
    expect(ledgerPaidLabel({ paidHbd: 0, paidHive: 250 })).toBe('250 HIVE')
    expect(ledgerPaidLabel({ paidHbd: 90, paidHive: 250 })).toBe('90 HBD + 250 HIVE')
    expect(ledgerPaidLabel({ paidHbd: 0, paidHive: 0 })).toBe('0 HBD')
  })

  it('keeps HIVE grants out of the HBD totals', () => {
    const ledger = normalizeLedger(rawLedger({
      totals: { ...rawLedger().totals, grantsHive: 250 },
      byProposal: rawLedger().byProposal.map(row =>
        row.id === 1
          ? { ...row, paidHbd: 100, paidHive: 250, fundedDays: null }
          : { ...row, paidHive: 0 }
      )
    }))
    expect(ledger.totals.grantsHive).toBe(250)
    expect(ledger.totals.grantsHbd).toBe(1200)

    const entry = ledgerProposalFor(ledger, 1)
    expect(entry.fundedDays).toBeNull()
    expect(ledgerPaidLabel(entry)).toBe('100 HBD + 250 HIVE')
  })
})

describe('normalizeLedger', () => {
  it('normalises a valid snapshot and rejects malformed input', () => {
    const ledger = normalizeLedger(rawLedger())
    expect(ledger.totals.grantsHbd).toBe(1200)
    expect(ledger.byReceiver[0]).toMatchObject({ account: 'alpha', paidHbd: 700 })
    expect(ledger.stabilizer.returnedHive).toBe(1000)
    expect(ledgerYearSeries(ledger).map(row => row.year)).toEqual([2020, 2021, 2022, 2023, 2024, 2025, 2026])
    expect(normalizeLedger(null)).toBeNull()
    expect(normalizeLedger({ totals: {}, byProposal: [] })).toBeNull()
  })

  it('preserves the incremental watermark and attribution', () => {
    const ledger = normalizeLedger(rawLedger({
      schemaVersion: 2,
      dataThrough: '2026-12-07T23:59:00Z',
      watermark: { sourceOp: '482449308377939983', paidAt: '2026-12-07T23:59:00Z', block: 112330000, transferId: '482457906902466560' },
      credit: { source: 'HafSQL', author: 'mahdiyari', url: 'https://mahdiyari.gitlab.io/hafsql/', proposals: '/proposals?search=mahdiyari' }
    }))
    expect(ledger.schemaVersion).toBe(2)
    expect(ledger.watermark.sourceOp).toBe('482449308377939983')
    expect(ledger.watermark.transferId).toBe('482457906902466560')
    expect(ledger.dataThrough).toBe('2026-12-07T23:59:00Z')
    expect(ledger.credit.proposals).toBe('/proposals?search=mahdiyari')
  })

  it('attaches ledger rows without mutating the proposal list', () => {
    const source = [proposal({ id: 1 }), proposal({ id: 99 })]
    const merged = mergeLedgerIntoProposals(source, normalizeLedger(rawLedger()))
    expect(merged[0]._dhf.paidHbd).toBe(700)
    expect(merged[1]._dhf).toBeUndefined()
    expect(source[0]._dhf).toBeUndefined()
    expect(ledgerProposalFor(normalizeLedger(rawLedger()), 2).paidHbd).toBe(400)
  })
})

describe('ledger analytics', () => {
  it('computes concentration, top receivers and category shares', () => {
    const ledger = normalizeLedger(rawLedger())
    const concentration = ledgerConcentration(ledger.byReceiver, 2)
    expect(concentration.totalHbd).toBe(1200)
    expect(concentration.top5Share).toBe(1)
    expect(concentration.top10Share).toBe(1)
    expect(concentration.hhi).toBeCloseTo(10000 * ((700 / 1200) ** 2 + (400 / 1200) ** 2 + (100 / 1200) ** 2), 5)
    expect(ledgerTopReceivers(ledger, 2).map(row => row.account)).toEqual(['alpha', 'beta'])

    const categories = ledgerCategoryRows(ledger)
    expect(categories[0]).toMatchObject({ category: 'Core blockchain & HAF', share: 700 / 1200 })
    expect(topLedgerCategories(ledger, 2).map(row => row.category)).toEqual(['Core blockchain & HAF', 'Marketing & promotion', 'Other'])
  })

  it('formats compact amounts and dates', () => {
    expect(formatCompactHbd(12_611_136.761)).toBe('12.61M')
    expect(formatCompactHbd(553_464.886)).toBe('553.46k')
    expect(formatCompactHbd(42.5)).toBe('42.5')
    expect(ledgerSnapshotLabel(normalizeLedger(rawLedger()))).toBe('8 Dec 2026, 00:00 UTC')
    expect(ledgerDataThroughLabel(normalizeLedger(rawLedger({
      dataThrough: '2026-12-07T23:59:00Z'
    })))).toBe('7 Dec 2026, 23:59 UTC')
  })

  it('sums nominal requests while excluding the return, stabilizer and spam', () => {
    const proposals = [
      proposal({ id: 0, receiver: 'steem.dao', daily_pay: '240000000.000 HBD' }),
      proposal({ id: 1, daily_pay: '10.000 HBD' }),
      proposal({ id: 2, receiver: 'hbdstabilizer', daily_pay: '12000.000 HBD' }),
      proposal({ id: 3, daily_pay: '999999999999999.000 HBD' })
    ]
    expect(requestedTotalHbd(proposals, 1_000_000)).toBe(100)
  })

  it('keeps the committed snapshot structurally usable', () => {
    const ledger = normalizeLedger(committedLedger)
    expect(ledger).not.toBeNull()
    expect(ledger.totals.grantsHbd).toBeGreaterThan(1_000_000)
    expect(ledger.totals.stabilizerHbd).toBeGreaterThan(1_000_000)
    expect(ledger.byProposal.some(row => row.id === 372 && row.paidHbd > 0)).toBe(true)
    expect(ledger.byProposal.find(row => row.id === 0).requestedHbd).toBe(0)
    expect(ledger.byYear.some(row => row.year === 2024 && row.paidHbd > 0)).toBe(true)
    expect(ledger.byReceiver[0].paidHbd).toBeGreaterThan(0)
  })
})
