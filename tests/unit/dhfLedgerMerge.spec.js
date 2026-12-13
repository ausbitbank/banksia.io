import { describe, expect, it } from 'vitest'
import {
  DHF_CREDIT,
  finalizeLedger,
  mergePaymentDeltas,
  validateLedger
} from '../../scripts/lib/dhf-ledger-merge.mjs'

function baseLedger () {
  return finalizeLedger({
    byProposal: [
      {
        id: 1,
        creator: 'alice',
        receiver: 'alpha',
        subject: 'Alpha',
        permlink: 'alpha',
        startDate: '2026-01-01T00:00:00Z',
        endDate: '2026-01-11T00:00:00Z',
        dailyPayHbd: 10,
        requestedHbd: 100,
        paidHbd: 100,
        totalDays: 10,
        category: 'Core blockchain & HAF'
      },
      {
        id: 2,
        creator: 'bob',
        receiver: 'beta',
        subject: 'Beta',
        permlink: 'beta',
        startDate: '2026-01-01T00:00:00Z',
        endDate: '2026-01-11T00:00:00Z',
        dailyPayHbd: 5,
        requestedHbd: 50,
        paidHbd: 50,
        totalDays: 10,
        category: 'Marketing & promotion'
      },
      {
        id: 0,
        creator: 'gtg',
        receiver: 'steem.dao',
        subject: 'Return Proposal',
        permlink: 'dhf',
        dailyPayHbd: 240000000,
        requestedHbd: 0,
        paidHbd: 200,
        totalDays: 0,
        isReturn: true
      },
      {
        id: 4,
        creator: 'smooth',
        receiver: 'hbdstabilizer',
        subject: 'HBD stabilizer',
        permlink: 'stabilizer',
        dailyPayHbd: 12000,
        requestedHbd: 1200000,
        paidHbd: 300,
        totalDays: 100,
        isStabilizer: true
      }
    ],
    byYear: [{ year: 2024, paidHbd: 150 }],
    stabilizer: { returnedHbd: 100, returnedHive: 200 },
    proposalsCreated: 5,
    generatedAt: '2026-12-08T00:00:00Z',
    watermark: {
      sourceOp: '100',
      paidAt: '2026-12-08T00:00:00Z',
      block: 1,
      transferId: '50'
    }
  })
}

function mergeDelta (base) {
  return mergePaymentDeltas(base, {
    payments: [
      { proposalId: 1, receiver: 'alpha', paidHbd: 10 },
      { proposalId: 3, receiver: 'gamma', paidHbd: 25 },
      { proposalId: 0, receiver: 'steem.dao', paidHbd: 20 },
      { proposalId: 4, receiver: 'hbdstabilizer', paidHbd: 30 }
    ],
    years: [
      { year: 2024, proposalId: 1, receiver: 'alpha', paidHbd: 10 },
      { year: 2024, proposalId: 3, receiver: 'gamma', paidHbd: 25 },
      { year: 2024, proposalId: 0, receiver: 'steem.dao', paidHbd: 20 },
      { year: 2024, proposalId: 4, receiver: 'hbdstabilizer', paidHbd: 30 }
    ],
    transfers: { returnedHbd: 5, returnedHive: 10 },
    metadata: [
      {
        id: 1,
        creator: 'alice',
        receiver: 'alpha',
        subject: 'Alpha',
        permlink: 'alpha',
        start_date: '2026-01-01T00:00:00Z',
        end_date: '2026-01-11T00:00:00Z',
        daily_pay_hbd: 10,
        removed: false
      },
      {
        id: 3,
        creator: 'carol',
        receiver: 'gamma',
        subject: 'Gamma',
        permlink: 'gamma',
        start_date: '2026-01-01T00:00:00Z',
        end_date: '2026-01-11T00:00:00Z',
        daily_pay_hbd: 5,
        removed: false
      }
    ],
    proposalsCreated: 6,
    generatedAt: '2026-12-08T01:00:00Z',
    watermark: {
      sourceOp: '200',
      paidAt: '2026-12-08T01:00:00Z',
      block: 2,
      transferId: '60'
    }
  })
}

describe('DHF ledger incremental merge', () => {
  it('merges existing, new, return and stabilizer payments exactly once', () => {
    const merged = mergeDelta(baseLedger())
    const byId = new Map(merged.byProposal.map(row => [row.id, row]))

    expect(merged.totals.grantsHbd).toBeCloseTo(185)
    expect(merged.totals.fundedProposals).toBe(3)
    expect(merged.totals.receivers).toBe(3)
    expect(merged.totals.returnProposalHbd).toBeCloseTo(220)
    expect(merged.totals.stabilizerHbd).toBeCloseTo(330)
    expect(byId.get(1).paidHbd).toBeCloseTo(110)
    expect(byId.get(1).fundedDays).toBeCloseTo(10)
    expect(byId.get(3).paidHbd).toBeCloseTo(25)
    expect(byId.get(3).fundedDays).toBeCloseTo(5)
    expect(byId.get(0).paidHbd).toBeCloseTo(220)
    expect(byId.get(4).paidHbd).toBeCloseTo(330)

    expect(merged.byReceiver.map(row => [row.account, row.paidHbd])).toEqual([
      ['alpha', 110],
      ['beta', 50],
      ['gamma', 25]
    ])
    expect(merged.byCategory.map(row => [row.category, row.paidHbd])).toEqual([
      ['Core blockchain & HAF', 110],
      ['Marketing & promotion', 50],
      ['Other', 25]
    ])
    expect(merged.byYear).toEqual([{ year: 2024, paidHbd: 185, paidHive: 0 }])
    expect(merged.stabilizer).toEqual({ returnedHbd: 105, returnedHive: 210 })
    expect(merged.watermark).toMatchObject({ sourceOp: '200', transferId: '60' })
    expect(merged.dataThrough).toBe('2026-12-08T01:00:00Z')
    expect(merged.credit).toEqual(DHF_CREDIT)
    expect(validateLedger(merged)).toEqual([])
  })

  it('merges HIVE payouts without mixing them into the HBD totals', () => {
    const merged = mergePaymentDeltas(baseLedger(), {
      payments: [
        { proposalId: 1, receiver: 'alpha', paidHive: 50 },
        { proposalId: 1, receiver: 'alpha', paidHive: 25.5 }
      ],
      years: [{ year: 2025, proposalId: 1, receiver: 'alpha', paidHive: 75.5 }],
      metadata: [],
      generatedAt: '2026-06-01T00:00:00Z'
    })
    const row = merged.byProposal.find(entry => entry.id === 1)
    expect(row.paidHive).toBeCloseTo(75.5)
    expect(row.paidHbd).toBeCloseTo(100)
    expect(merged.totals.grantsHive).toBeCloseTo(75.5)
    expect(merged.totals.grantsHbd).toBeCloseTo(150)
    expect(validateLedger(merged)).toEqual([])
  })

  it('preserves the previous snapshot when a delta is empty', () => {
    const base = baseLedger()
    const merged = mergePaymentDeltas(base, {
      metadata: [],
      generatedAt: '2026-12-08T02:00:00Z',
      watermark: base.watermark
    })
    expect(merged.totals).toEqual(base.totals)
    expect(merged.byYear).toEqual(base.byYear)
    expect(validateLedger(merged)).toEqual([])
  })

  it('reports crossed totals instead of silently accepting a broken ledger', () => {
    const merged = mergeDelta(baseLedger())
    const broken = { ...merged, byYear: [{ year: 2024, paidHbd: 184 }] }
    const errors = validateLedger(broken)
    expect(errors.some(error => error.includes('byYear'))).toBe(true)
  })

  it('does not count zero-paid grants as funded or as receivers', () => {
    const ledger = finalizeLedger({
      byProposal: [
        { id: 1, receiver: 'alpha', paidHbd: 100, category: 'Core blockchain & HAF' },
        { id: 2, receiver: 'steem.dao', paidHbd: 0, paidHive: 0, category: 'Other' },
        { id: 3, receiver: 'beta', paidHbd: 0, paidHive: 50, category: 'Charity' }
      ],
      generatedAt: '2026-12-13T00:00:00Z'
    })

    expect(ledger.totals.fundedProposals).toBe(2)
    expect(ledger.totals.receivers).toBe(2)
    expect(ledger.totals.grantsHive).toBe(50)
    expect(ledger.byReceiver.map(row => row.account)).toEqual(['alpha', 'beta'])
    expect(ledger.byProposal.map(row => row.id)).toEqual([1, 3, 2])
  })

  it('recategorises a stored Other row when its receiver is now mapped', () => {
    const ledger = finalizeLedger({
      byProposal: [
        { id: 1, receiver: 'ilysarazom', paidHbd: 10, category: 'Other' }
      ],
      generatedAt: '2026-12-13T00:00:00Z'
    })

    expect(ledger.byProposal[0].category).toBe('Charity')
    expect(ledger.byCategory).toEqual([
      { category: 'Charity', paidHbd: 10, paidHive: 0, proposals: 1 }
    ])
  })

  it('applies proposal-level categories before the receiver mapping', () => {
    const ledger = finalizeLedger({
      byProposal: [
        { id: 88, receiver: 'good-karma', paidHbd: 100, category: 'Front-ends & social apps' },
        { id: 297, receiver: 'good-karma', paidHbd: 50, category: 'Front-ends & social apps' },
        { id: 133, receiver: 'blocktrades', paidHbd: 25, category: 'Core blockchain & HAF' }
      ],
      generatedAt: '2026-12-13T00:00:00Z'
    })
    const byId = new Map(ledger.byProposal.map(row => [row.id, row.category]))

    expect(byId.get(88)).toBe('Wallets, keys & auth')
    expect(byId.get(297)).toBe('Infrastructure, APIs & data')
    expect(byId.get(133)).toBe('One-offs & corrections')
    expect(ledger.byReceiver.find(row => row.account === 'good-karma').category).toBe('Mixed')
  })

  it('starts from a valid empty ledger', () => {
    const empty = finalizeLedger({
      generatedAt: '2026-12-08T00:00:00Z',
      periodFrom: '2020-03-20'
    })
    expect(empty.totals.grantsHbd).toBe(0)
    expect(empty.byProposal).toEqual([])
    expect(validateLedger(empty)).toEqual([])
  })
})
