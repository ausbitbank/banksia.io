import { describe, expect, it } from 'vitest'
import { delegationResilience, delegationStressPreview } from '../../src/services/delegationStress'

const GLOBAL_PROPS = {
  total_vesting_shares: '1000000.000000 VESTS',
  total_vesting_fund_hive: '1000000.000 HIVE'
}

function account (overrides = {}) {
  return {
    name: 'alice',
    vesting_shares: '10000.000000 VESTS',
    received_vesting_shares: '3000.000000 VESTS',
    delegated_vesting_shares: '2000.000000 VESTS',
    vesting_withdraw_rate: '0.000000 VESTS',
    voting_manabar: { current_mana: '11000000000', last_update_time: 1000 },
    witness_votes: ['bob'],
    ...overrides
  }
}

function outgoing (delegatee, vests) {
  return { delegatee, vesting_shares: vests + '.000000 VESTS' }
}

function incoming (delegator, vests, delegatee = 'alice') {
  return { delegator, delegatee, vesting_shares: vests + '.000000 VESTS' }
}

describe('delegationStressPreview', () => {
  it('projects before and after effective HP, delegation room and voting weight', () => {
    const preview = delegationStressPreview({
      account: account(),
      globalProps: GLOBAL_PROPS,
      outgoing: [],
      to: 'bob',
      amountHp: 3000,
      nowSeconds: 1000
    })

    expect(preview.available).toBe(true)
    expect(preview.ready).toBe(true)
    expect(preview.currentDelegation).toBe(false)
    expect(preview.effectiveHpBefore).toBeCloseTo(11000)
    expect(preview.effectiveHpAfter).toBeCloseTo(8000)
    expect(preview.effectiveHpDelta).toBeCloseTo(-3000)
    expect(preview.roomHpBefore).toBeCloseTo(8000)
    expect(preview.roomHpAfter).toBeCloseTo(5000)
    expect(preview.maxHp).toBeCloseTo(8000)
    expect(preview.exceedsRoom).toBe(false)
    expect(preview.votingWeight.before).toMatchObject({ votesUsed: 1, votesLeft: 29 })
    expect(preview.votingWeight.before.hp).toBeCloseTo(11000)
    expect(preview.votingWeight.after.hp).toBeCloseTo(8000)
    expect(preview.votingWeight.before.percent).toBeCloseTo(1.1)
    expect(preview.votingWeight.after.percent).toBeCloseTo(0.8)
    expect(preview.votingWeight.percentDelta).toBeCloseTo(-0.3)
  })

  it('handles editing an existing delegation and removing it', () => {
    const edit = delegationStressPreview({
      account: account(),
      globalProps: GLOBAL_PROPS,
      outgoing: [outgoing('bob', 2000)],
      to: 'bob',
      amountHp: 2500,
      nowSeconds: 1000
    })
    expect(edit.currentDelegation).toBe(true)
    expect(edit.maxHp).toBeCloseTo(10000)
    expect(edit.effectiveHpAfter).toBeCloseTo(10500)
    expect(edit.roomHpAfter).toBeCloseTo(7500)
    expect(edit.exceedsRoom).toBe(false)

    const remove = delegationStressPreview({
      account: account(),
      globalProps: GLOBAL_PROPS,
      outgoing: [outgoing('bob', 2000)],
      to: 'bob',
      amountHp: 0,
      nowSeconds: 1000
    })
    expect(remove.effectiveHpAfter).toBeCloseTo(13000)
    expect(remove.roomHpAfter).toBeCloseTo(10000)
  })

  it('flags amounts above the available delegation room', () => {
    const preview = delegationStressPreview({
      account: account(),
      globalProps: GLOBAL_PROPS,
      to: 'bob',
      amountHp: 9000,
      nowSeconds: 1000
    })

    expect(preview.exceedsRoom).toBe(true)
    expect(preview.effectiveHpAfter).toBeCloseTo(2000)
    expect(preview.roomHpAfter).toBe(0)
  })

  it('reports unavailable account or chain data without throwing', () => {
    expect(delegationStressPreview({ account: null, globalProps: GLOBAL_PROPS, amountHp: 10 })).toMatchObject({
      available: false,
      reason: 'Account data is unavailable.'
    })

    const notReady = delegationStressPreview({
      account: account(),
      globalProps: {},
      to: 'bob',
      amountHp: 100
    })
    expect(notReady.ready).toBe(false)
    expect(notReady.exceedsRoom).toBe(false)
    expect(notReady.effectiveHpBefore).toBe(0)
  })
})

describe('delegationResilience', () => {
  const inbound = [
    incoming('bob', 6000),
    incoming('carol', 3000),
    incoming('dave', 1000),
    incoming('erin', 500)
  ]
  const dependent = account({
    vesting_shares: '500.000000 VESTS',
    received_vesting_shares: '10500.000000 VESTS',
    delegated_vesting_shares: '0.000000 VESTS'
  })

  it('summarises concentration on top inbound delegators and remaining stake', () => {
    const result = delegationResilience({
      account: dependent,
      inbound,
      globalProps: GLOBAL_PROPS
    })

    expect(result.available).toBe(true)
    expect(result.hasInbound).toBe(true)
    expect(result.effectiveHp).toBeCloseTo(11000)
    expect(result.inboundHp).toBeCloseTo(10500)
    expect(result.inboundCount).toBe(4)
    expect(result.top1.delegator).toBe('bob')
    expect(result.top1Share).toBeCloseTo(6000 / 11000)
    expect(result.top3Share).toBeCloseTo(10000 / 11000)
    expect(result.withoutTop1Hp).toBeCloseTo(5000)
    expect(result.withoutTop3Hp).toBeCloseTo(1000)
    expect(result.votingWeight.current.hp).toBeCloseTo(11000)
    expect(result.votingWeight.withoutTop1.hp).toBeCloseTo(5000)
    expect(result.votingWeight.withoutTop3.hp).toBeCloseTo(1000)
    expect(result.level).toBe('high')
    expect(result.warnings.some(warning => /@bob/.test(warning))).toBe(true)
    expect(result.warnings.some(warning => /Top 3 delegators/.test(warning))).toBe(true)
  })

  it('marks accounts with no inbound delegations as not dependent', () => {
    const result = delegationResilience({
      account: account(),
      inbound: [],
      globalProps: GLOBAL_PROPS
    })

    expect(result.available).toBe(true)
    expect(result.hasInbound).toBe(false)
    expect(result.inboundCount).toBe(0)
    expect(result.level).toBe('none')
    expect(result.warnings).toEqual([])
    expect(result.top1).toBeNull()
    expect(result.withoutTop1Hp).toBeCloseTo(result.effectiveHp)
  })

  it('returns an unavailable summary without an account', () => {
    const result = delegationResilience({ account: null, inbound, globalProps: GLOBAL_PROPS })
    expect(result.available).toBe(false)
    expect(result.effectiveHp).toBe(0)
  })
})
