import { describe, expect, it } from 'vitest'
import {
  compareWitnessBallots,
  consensusWitnessBallot,
  normalizeWitnessBallot,
  planWitnessAdditions
} from '../../src/services/governance/witnessBallotCompare'

function witness (owner, votes, health = []) {
  return { owner, votes: String(votes), health }
}

describe('normalizeWitnessBallot', () => {
  it('lowercases, strips @ and removes duplicates while preserving order', () => {
    expect(normalizeWitnessBallot(['@Alice', 'bob', 'alice', '', null, 'BOB'])).toEqual(['alice', 'bob'])
  })
})

describe('compareWitnessBallots', () => {
  it('reports shared, only-mine, only-target and empty slots', () => {
    const witnesses = [
      witness('a', 100),
      witness('b', 90),
      witness('c', 80, [{ id: 'missed', severity: 'critical', label: 'Missed blocks' }]),
      witness('d', 70),
      witness('x', 10)
    ]
    const result = compareWitnessBallots({
      myVotes: ['a', 'b', 'x'],
      targetVotes: ['b', 'c', 'd', 'y'],
      witnesses
    })

    expect(result.shared).toEqual(['b'])
    expect(result.onlyMine).toEqual(['a', 'x'])
    expect(result.onlyTarget).toEqual(['c', 'd', 'y'])
    expect(result.slots).toEqual({
      total: 30,
      shared: 1,
      onlyMine: 2,
      onlyTarget: 3,
      union: 6,
      emptyForMe: 27,
      emptyForTarget: 26,
      emptyInBoth: 24
    })
    expect(result.directoryAvailable).toBe(true)
    expect(result.targetDormant).toEqual(['y'])
    expect(result.warnings.some(warning => /not in the current witness directory/.test(warning))).toBe(true)
    expect(result.warnings.some(warning => /target-only witness has a critical health warning/.test(warning))).toBe(true)
    expect(result.rows.onlyTarget.find(row => row.owner === 'y')).toMatchObject({ missing: true })
    expect(result.rows.onlyTarget.find(row => row.owner === 'c').health[0].id).toBe('missed')
  })

  it('warns when a full ballot would need a removal before adding', () => {
    const myVotes = Array.from({ length: 30 }, (_, index) => 'w' + index)
    const witnesses = myVotes.map(owner => witness(owner, 10))
    const result = compareWitnessBallots({
      myVotes,
      targetVotes: [...myVotes.slice(0, 29), 'extra'],
      witnesses
    })

    expect(result.onlyTarget).toEqual(['extra'])
    expect(result.slots.emptyForMe).toBe(0)
    expect(result.warnings.some(warning => /ballot is full/.test(warning))).toBe(true)
  })

  it('reports unavailable health data without inventing dormant votes', () => {
    const result = compareWitnessBallots({
      myVotes: ['a'],
      targetVotes: ['b'],
      witnesses: []
    })

    expect(result.directoryAvailable).toBe(false)
    expect(result.targetDormant).toEqual([])
    expect(result.warnings).toContain('Witness health data is unavailable, so ballot warnings cannot be checked.')
  })
})

describe('consensusWitnessBallot', () => {
  it('sorts by approval and returns the top-20 set with deterministic ties', () => {
    const witnesses = Array.from({ length: 22 }, (_, index) => witness('w' + String(index).padStart(2, '0'), index === 21 ? 999 : index))
    const ballot = consensusWitnessBallot(witnesses)

    expect(ballot).toHaveLength(20)
    expect(ballot[0]).toBe('w21')
    expect(ballot[19]).toBe('w02')
    expect(ballot).not.toContain('w01')
    expect(ballot).not.toContain('w00')
  })

  it('caps at 30 even when a larger limit is requested', () => {
    const witnesses = Array.from({ length: 35 }, (_, index) => witness('w' + index, index))
    expect(consensusWitnessBallot(witnesses, 50)).toHaveLength(30)
  })
})

describe('planWitnessAdditions', () => {
  it('queues only selected target-only witnesses that fit the ballot', () => {
    const plan = planWitnessAdditions({
      myVotes: ['a', 'b'],
      targetVotes: ['b', 'c', 'd'],
      selected: ['c', '@A', 'c', 'z', 'd'],
      username: '@Alice'
    })

    expect(plan.username).toBe('alice')
    expect(plan.owners).toEqual(['c', 'd'])
    expect(plan.slotsLeft).toBe(28)
    expect(plan.skippedAlreadyVoted).toEqual(['a'])
    expect(plan.skippedNotInTarget).toEqual(['z'])
    expect(plan.skippedOverLimit).toEqual([])
    expect(plan.items).toHaveLength(2)
    expect(plan.items[0]).toEqual([
      'alice',
      'active',
      ['account_witness_vote', { account: 'alice', witness: 'c', approve: true }]
    ])
  })

  it('skips additions over the 30-vote cap and omits items when signed out', () => {
    const myVotes = Array.from({ length: 29 }, (_, index) => 'w' + index)
    const plan = planWitnessAdditions({
      myVotes,
      targetVotes: ['c', 'd'],
      selected: ['c', 'd'],
      username: 'alice'
    })

    expect(plan.slotsLeft).toBe(1)
    expect(plan.owners).toEqual(['c'])
    expect(plan.skippedOverLimit).toEqual(['d'])
    expect(plan.items).toHaveLength(1)

    const signedOut = planWitnessAdditions({
      myVotes: ['a'],
      targetVotes: ['b'],
      selected: ['b'],
      username: ''
    })
    expect(signedOut.owners).toEqual(['b'])
    expect(signedOut.items).toEqual([])
  })
})
