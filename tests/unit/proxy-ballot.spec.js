import { describe, expect, it } from 'vitest'
import { analyzeProxyBallots } from '../../src/services/governance/proxyBallot'
import { DISABLED_SIGNING_KEY } from '../../src/services/witness/witnesses'

const NOW = new Date('2026-12-22T00:00:00Z')

function proposal (id, overrides = {}) {
  return {
    id,
    subject: id === 0 ? 'Return proposal' : 'Proposal ' + id,
    status: 'active',
    start_date: '2026-12-01T00:00:00',
    end_date: '2027-06-01T00:00:00',
    total_votes: '1000000',
    ...overrides
  }
}

describe('analyzeProxyBallots', () => {
  it('compares public ballots and flags overlap, new votes and dormant votes', () => {
    const result = analyzeProxyBallots({
      proxy: '@Trusted',
      proxyAccount: {
        name: 'trusted',
        witness_votes: ['bob', 'carol', 'ghost']
      },
      proxyProposalIds: [1, 2, 77],
      proposals: [
        proposal(1),
        proposal(0),
        proposal(2, { end_date: '2026-12-01T00:00:00' })
      ],
      witnesses: [
        { owner: 'bob', signing_key: 'STMactive' },
        { owner: 'carol', signing_key: DISABLED_SIGNING_KEY }
      ],
      myWitnessVotes: ['bob', 'mine'],
      myProposalIds: [1, 5],
      now: NOW
    })

    expect(result.proxy).toBe('trusted')
    expect(result.available).toMatchObject({ witness: true, proposals: true, any: true })
    expect(result.witness.total).toBe(3)
    expect(result.witness.overlap).toEqual(['bob'])
    expect(result.witness.onlyProxy).toEqual(['carol', 'ghost'])
    expect(result.witness.onlyMine).toEqual(['mine'])
    expect(result.witness.dormant.map(row => row.name)).toEqual(['carol', 'ghost'])
    expect(result.witness.dormant.map(row => row.reason)).toEqual([
      'Signing key is disabled',
      'No longer in the witness directory'
    ])
    expect(result.proposals.overlapKnown).toBe(true)
    expect(result.proposals.overlap).toEqual([1])
    expect(result.proposals.onlyProxy).toEqual([2, 77])
    expect(result.proposals.onlyMine).toEqual([5])
    expect(result.proposals.dormant.map(row => row.id)).toEqual([2, 77])
    expect(result.proposals.dormant[0].reason).toMatch(/ended/i)
    expect(result.hasDormant).toBe(true)
    expect(result.warnings.some(warning => /dormant witness/i.test(warning))).toBe(true)
    expect(result.warnings.some(warning => /dormant proposal/i.test(warning))).toBe(true)
    expect(result.warnings.some(warning => /no proposal votes in common/i.test(warning))).toBe(false)
  })

  it('reports unavailable ballots honestly instead of treating them as empty', () => {
    const result = analyzeProxyBallots({
      proxy: 'trusted',
      proxyAccount: null,
      proxyProposalIds: null,
      proposals: [proposal(1)],
      witnesses: [],
      myWitnessVotes: ['bob'],
      myProposalIds: [1],
      now: NOW
    })

    expect(result.available).toMatchObject({ witness: false, proposals: false, any: false })
    expect(result.witness.available).toBe(false)
    expect(result.proposals.available).toBe(false)
    expect(result.warnings).toContain('Witness ballot unavailable for @trusted.')
    expect(result.warnings).toContain('Proposal ballot unavailable for @trusted.')
    expect(result.hasDormant).toBe(false)
  })

  it('skips dormant checks when the witness directory or proposal list is unavailable', () => {
    const result = analyzeProxyBallots({
      proxy: 'trusted',
      proxyAccount: { name: 'trusted', witness_votes: ['bob', 'ghost'] },
      proxyProposalIds: [1, 77],
      proposals: [],
      witnesses: [],
      myWitnessVotes: [],
      myProposalIds: null,
      now: NOW
    })

    expect(result.witness.directoryAvailable).toBe(false)
    expect(result.witness.dormant).toEqual([])
    expect(result.proposals.listAvailable).toBe(false)
    expect(result.proposals.dormant).toEqual([])
    expect(result.proposals.overlapKnown).toBe(false)
    expect(result.proposals.onlyMine).toEqual([])
    expect(result.proposals.onlyProxy).toEqual([1, 77])
  })

  it('warns when the proxy shares no votes with the current ballot', () => {
    const result = analyzeProxyBallots({
      proxy: 'trusted',
      proxyAccount: { name: 'trusted', witness_votes: ['bob'] },
      proxyProposalIds: [1],
      proposals: [proposal(1)],
      witnesses: [{ owner: 'bob', signing_key: 'STMactive' }],
      myWitnessVotes: ['mine'],
      myProposalIds: [5],
      now: NOW
    })

    expect(result.warnings).toContain('Proxy has no witness votes in common with your current ballot.')
    expect(result.warnings).toContain('Proxy has no proposal votes in common with your current ballot.')
  })
})
