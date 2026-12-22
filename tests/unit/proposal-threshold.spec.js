import { describe, expect, it } from 'vitest'
import { proposalThresholdSnapshot } from '../../src/services/governance/proposalThreshold'

const GLOBAL_PROPS = {
  total_vesting_shares: '1000000.000000 VESTS',
  total_vesting_fund_hive: '1000000.000 HIVE'
}

function proposal (totalVotes, overrides = {}) {
  return {
    id: 42,
    subject: 'Threshold test',
    status: 'active',
    start_date: '2026-12-01T00:00:00',
    end_date: '2027-06-01T00:00:00',
    total_votes: String(totalVotes),
    ...overrides
  }
}

function account (overrides = {}) {
  return {
    name: 'alice',
    vesting_shares: '2.000000 VESTS',
    received_vesting_shares: '0.000000 VESTS',
    delegated_vesting_shares: '0.000000 VESTS',
    vesting_withdraw_rate: '0.000000 VESTS',
    witness_votes: [],
    proxy: '',
    ...overrides
  }
}

describe('proposalThresholdSnapshot', () => {
  it('shows support, threshold gap and a user vote that does not cross the gap', () => {
    const snapshot = proposalThresholdSnapshot({
      proposal: proposal(10_000_000),
      returnVotes: 15_000_000,
      globalProps: GLOBAL_PROPS,
      account: account(),
      voted: false
    })

    expect(snapshot.hpReady).toBe(true)
    expect(snapshot.thresholdAvailable).toBe(true)
    expect(snapshot.supportHp).toBeCloseTo(10)
    expect(snapshot.thresholdHp).toBeCloseTo(15)
    expect(snapshot.gapHp).toBeCloseTo(5)
    expect(snapshot.gapVotes).toBe(5_000_000)
    expect(snapshot.funded).toBe(false)
    expect(snapshot.supportPercent).toBeCloseTo(66.666, 2)
    expect(snapshot.effect).toMatchObject({
      available: true,
      voted: false,
      direction: 'add',
      crossesThreshold: false,
      dropsBelowThreshold: false
    })
    expect(snapshot.effect.voteWeightHp).toBeCloseTo(2)
    expect(snapshot.effect.supportAfterHp).toBeCloseTo(12)
    expect(snapshot.effect.gapAfterHp).toBeCloseTo(3)
  })

  it('detects when the signed-in vote would cross the funding threshold', () => {
    const snapshot = proposalThresholdSnapshot({
      proposal: proposal(14_000_000),
      returnVotes: 15_000_000,
      globalProps: GLOBAL_PROPS,
      account: account(),
      voted: false
    })

    expect(snapshot.funded).toBe(false)
    expect(snapshot.effect.crossesThreshold).toBe(true)
    expect(snapshot.effect.fundedAfter).toBe(true)
    expect(snapshot.effect.gapAfterHp).toBe(0)
  })

  it('detects when removing a voted account drops support below the threshold', () => {
    const snapshot = proposalThresholdSnapshot({
      proposal: proposal(16_000_000),
      returnVotes: 15_000_000,
      globalProps: GLOBAL_PROPS,
      account: account(),
      voted: true
    })

    expect(snapshot.funded).toBe(true)
    expect(snapshot.effect).toMatchObject({
      available: true,
      voted: true,
      direction: 'remove',
      crossesThreshold: false,
      dropsBelowThreshold: true
    })
    expect(snapshot.effect.supportAfterHp).toBeCloseTo(14)
    expect(snapshot.effect.gapAfterHp).toBeCloseTo(1)
    expect(snapshot.effect.fundedAfter).toBe(false)
  })

  it('omits vote impact when signed out, proxied or without weight', () => {
    const signedOut = proposalThresholdSnapshot({
      proposal: proposal(10_000_000),
      returnVotes: 15_000_000,
      globalProps: GLOBAL_PROPS
    })
    expect(signedOut.effect).toEqual({ available: false, reason: 'signed-out' })

    const proxied = proposalThresholdSnapshot({
      proposal: proposal(10_000_000),
      returnVotes: 15_000_000,
      globalProps: GLOBAL_PROPS,
      account: account({ proxy: 'trusted' })
    })
    expect(proxied.effect).toMatchObject({ available: false, reason: 'proxy', proxy: 'trusted' })

    const empty = proposalThresholdSnapshot({
      proposal: proposal(10_000_000),
      returnVotes: 15_000_000,
      globalProps: GLOBAL_PROPS,
      account: account({ vesting_shares: '0.000000 VESTS' })
    })
    expect(empty.effect).toMatchObject({ available: false, reason: 'zero-weight', voteWeightHp: 0 })
  })

  it('treats the return proposal as the threshold itself', () => {
    const snapshot = proposalThresholdSnapshot({
      proposal: proposal(15_000_000, { id: 0 }),
      returnVotes: 15_000_000,
      globalProps: GLOBAL_PROPS,
      account: account()
    })

    expect(snapshot.isReturnProposal).toBe(true)
    expect(snapshot.thresholdHp).toBeCloseTo(snapshot.supportHp)
    expect(snapshot.gapHp).toBe(0)
    expect(snapshot.funded).toBe(true)
    expect(snapshot.effect).toEqual({ available: false, reason: 'return-proposal' })
  })

  it('reports missing chain properties and missing proposals honestly', () => {
    expect(proposalThresholdSnapshot({ proposal: null })).toBeNull()

    const snapshot = proposalThresholdSnapshot({
      proposal: proposal(10_000_000),
      returnVotes: 0,
      globalProps: { total_vesting_shares: '', total_vesting_fund_hive: '' },
      account: account()
    })
    expect(snapshot.hpReady).toBe(false)
    expect(snapshot.thresholdAvailable).toBe(false)
    expect(snapshot.supportHp).toBe(0)
    expect(snapshot.effect.available).toBe(false)
  })
})
