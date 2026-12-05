import { describe, expect, it } from 'vitest'
import {
  currentStabilizerProposal,
  estimatedUsdValue,
  stabilizerProposals
} from '../../src/services/stabilizer'

describe('HBD stabilizer account valuation', () => {
  it('values liquid HIVE and HP at the median price and adds HBD at $1', () => {
    expect(estimatedUsdValue({ hive: 100, hp: 50, hbd: 25, hiveUsd: 0.5 })).toBe(100)
    expect(estimatedUsdValue({ hive: '100', hp: '50', hbd: '25', hiveUsd: '0.5' })).toBe(100)
  })

  it('never drops HP from the total', () => {
    expect(estimatedUsdValue({ hive: 0, hp: 200, hbd: 0, hiveUsd: 0.25 })).toBe(50)
  })

  it('falls back to zero for missing or invalid values', () => {
    expect(estimatedUsdValue()).toBe(0)
    expect(estimatedUsdValue({ hive: 100, hp: 50, hbd: 25, hiveUsd: 'n/a' })).toBe(25)
  })
})

describe('HBD stabilizer proposal selection', () => {
  const proposals = [
    { id: 1, receiver: 'hbdstabilizer', start_date: '2025-01-01T00:00:00', end_date: '2025-07-01T00:00:00' },
    { id: 2, receiver: 'hbdstabilizer', start_date: '2026-01-01T00:00:00', end_date: '2026-07-01T00:00:00' },
    { id: 3, receiver: 'someone-else', start_date: '2026-01-01T00:00:00', end_date: '2026-07-01T00:00:00' },
    { id: 4, receiver: 'hbdstabilizer', start_date: '2026-08-01T00:00:00', end_date: '2027-02-01T00:00:00' }
  ]
  const now = new Date('2026-01-05T00:00:00Z')

  it('keeps only stabilizer receivers and puts the current cycle first', () => {
    expect(stabilizerProposals(proposals, now).map(proposal => proposal.id)).toEqual([2, 4, 1])
  })

  it('picks the active proposal, not the upcoming renewal', () => {
    expect(currentStabilizerProposal(proposals, now).id).toBe(2)
  })

  it('returns null when no stabilizer proposal exists', () => {
    expect(currentStabilizerProposal([proposals[2]], now)).toBeNull()
  })
})
