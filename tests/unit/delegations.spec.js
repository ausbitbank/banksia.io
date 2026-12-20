import { describe, expect, it } from 'vitest'
import {
  availableDelegationVests,
  delegationHp,
  delegationOperation,
  delegationVests,
  extractDelegationEvents,
  extractRcDelegationEvents,
  hpToDelegationVests,
  summarizeDelegations
} from '../../src/services/delegations'

const GLOBAL_PROPS = {
  total_vesting_shares: '1000000.000000 VESTS',
  total_vesting_fund_hive: '1000000.000 HIVE'
}

function historyEntry (index, operation, data, timestamp = '2026-11-18T12:00:00') {
  return [index, {
    op: [operation, data],
    timestamp,
    trx_id: 'tx-' + index
  }]
}

describe('extractDelegationEvents', () => {
  it('resolves inbound and outbound delegation operations', () => {
    const history = [
      historyEntry(1, 'delegate_vesting_shares', {
        delegator: 'alice',
        delegatee: 'bob',
        vesting_shares: '1000000.000000 VESTS'
      }, '2026-11-01T00:00:00'),
      historyEntry(2, 'delegate_vesting_shares', {
        delegator: 'bob',
        delegatee: 'carol',
        vesting_shares: '250000.000000 VESTS'
      }, '2026-11-02T00:00:00'),
      historyEntry(3, 'return_vesting_delegation', {
        account: 'bob',
        vesting_shares: '50000.000000 VESTS'
      }, '2026-11-03T00:00:00')
    ]

    const events = extractDelegationEvents(history, 'bob')
    expect(events).toHaveLength(3)
    expect(events[0]).toMatchObject({ direction: 'return', vests: 50000, trxId: 'tx-3' })
    expect(events[1]).toMatchObject({ direction: 'out', counterparty: 'carol', vests: 250000 })
    expect(events[2]).toMatchObject({ direction: 'in', counterparty: 'alice', vests: 1000000 })
  })

  it('ignores unrelated operations and missing accounts', () => {
    const history = [historyEntry(1, 'vote', { voter: 'bob', author: 'alice' })]
    expect(extractDelegationEvents(history, 'bob')).toEqual([])
    expect(extractDelegationEvents(history, '')).toEqual([])
  })
})

describe('delegation operations', () => {
  it('normalizes account names and builds update and removal operations', () => {
    expect(delegationOperation(' @Alice ', 'Bob', 1234.5)).toEqual([
      'delegate_vesting_shares',
      { delegator: 'alice', delegatee: 'bob', vesting_shares: '1234.500000 VESTS' }
    ])
    expect(delegationOperation('alice', 'bob', 0)[1].vesting_shares).toBe('0.000000 VESTS')
  })

  it('rejects missing accounts and unsafe amounts', () => {
    expect(() => delegationOperation('', 'bob', 1)).toThrow()
    expect(() => delegationOperation('alice', '', 1)).toThrow()
    expect(() => delegationOperation('alice', 'bob', -1)).toThrow()
    expect(() => delegationOperation('alice', 'bob', Number.NaN)).toThrow()
    expect(() => delegationOperation('alice', 'bob', 0.0000001)).toThrow()
  })
})

describe('hpToDelegationVests', () => {
  it('converts positive Hive Power and rejects empty input', () => {
    expect(hpToDelegationVests(1, GLOBAL_PROPS)).toBe('1.000000 VESTS')
    expect(hpToDelegationVests(0, GLOBAL_PROPS)).toBe('')
    expect(hpToDelegationVests(0.0000001, GLOBAL_PROPS)).toBe('')
    expect(hpToDelegationVests(1, null)).toBe('')
  })
})

describe('delegation amounts', () => {
  it('parses vests and converts to HP', () => {
    expect(delegationVests({ vesting_shares: '1500000.000000 VESTS' })).toBe(1500000)
    expect(delegationHp({ vesting_shares: '1500000.000000 VESTS' }, GLOBAL_PROPS)).toBeCloseTo(1500000)
  })

  it('reserves outgoing delegations and an active powerdown', () => {
    const account = {
      vesting_shares: '1000000.000000 VESTS',
      delegated_vesting_shares: '200000.000000 VESTS',
      to_withdraw: '150000000000',
      withdrawn: '30000000000'
    }
    // 1,000,000 - 200,000 - ((150,000,000,000 - 30,000,000,000) / 1e6)
    expect(availableDelegationVests(account)).toBeCloseTo(680000)
    expect(availableDelegationVests({ vesting_shares: '10.000000 VESTS', delegated_vesting_shares: '20.000000 VESTS' })).toBe(0)
    expect(availableDelegationVests(null)).toBe(0)
  })

  it('limits delegation to voting mana and regenerates it over five days', () => {
    const account = {
      vesting_shares: '1000000.000000 VESTS',
      voting_manabar: { current_mana: '20000000000', last_update_time: 1000 }
    }
    // Only 20,000 VESTS of mana, so 35,000 HP cannot be delegated yet.
    expect(availableDelegationVests(account, 1000)).toBeCloseTo(20000)
    // Half a regeneration window later: +500,000 VESTS.
    expect(availableDelegationVests(account, 1000 + 216000)).toBeCloseTo(520000)
    // Capped at full mana once a full window has passed.
    expect(availableDelegationVests(account, 1000 + 500000)).toBeCloseTo(1000000)
  })

  it('does not allow delegating received VESTS even at full mana', () => {
    const account = {
      vesting_shares: '1000000.000000 VESTS',
      delegated_vesting_shares: '100000.000000 VESTS',
      received_vesting_shares: '400000.000000 VESTS',
      voting_manabar: { current_mana: '999999999999999', last_update_time: 1000 }
    }
    expect(availableDelegationVests(account, 1000)).toBeCloseTo(900000)
  })

  it('reserves an active powerdown from regenerated voting mana', () => {
    const account = {
      vesting_shares: '1000000.000000 VESTS',
      vesting_withdraw_rate: '100000.000000 VESTS',
      to_withdraw: '400000000000',
      withdrawn: '0',
      voting_manabar: { current_mana: '450000000000', last_update_time: 1000 }
    }
    // 450,000 mana, minus the 300,000 still powering down beyond this week.
    expect(availableDelegationVests(account, 1000)).toBeCloseTo(150000)
  })
})

describe('summarizeDelegations', () => {
  it('totals outbound, inbound and net HP', () => {
    const account = {
      vesting_shares: '5000000.000000 VESTS',
      received_vesting_shares: '2000000.000000 VESTS',
      delegated_vesting_shares: '1000000.000000 VESTS',
      vesting_withdraw_rate: '0.000000 VESTS'
    }
    const result = summarizeDelegations(
      [{ delegatee: 'alice', vesting_shares: '1000000.000000 VESTS', min_delegation_time: '2026-10-01T00:00:00' }],
      [{ delegator: 'carol', vesting_shares: '2000000.000000 VESTS', min_delegation_time: '2026-10-02T00:00:00' }],
      GLOBAL_PROPS,
      account
    )

    expect(result.outgoingCount).toBe(1)
    expect(result.inboundCount).toBe(1)
    expect(result.outgoingHp).toBeCloseTo(1000000)
    expect(result.inboundHp).toBeCloseTo(2000000)
    expect(result.netHp).toBeCloseTo(1000000)
    expect(result.outgoingShare).toBeCloseTo(0.2)
    expect(result.inboundShare).toBeCloseTo(2 / 6)
    expect(result.topOutgoing.delegatee).toBe('alice')
    expect(result.topInbound.delegator).toBe('carol')
  })

  it('handles empty input', () => {
    const result = summarizeDelegations([], [], GLOBAL_PROPS, null)
    expect(result.outgoingHp).toBe(0)
    expect(result.inboundHp).toBe(0)
    expect(result.netHp).toBe(0)
    expect(result.topOutgoing).toBeNull()
  })
})

describe('extractRcDelegationEvents', () => {
  function rcRow (index, operation, data, trxId) {
    return [index, { op: [operation, data], timestamp: '2026-12-08T00:00:00', trx_id: trxId }]
  }

  const CUSTOM_JSON = rcRow(1, 'custom_json', {
    required_posting_auths: ['alice'],
    id: 'rc',
    json: JSON.stringify(['delegate_rc', { from: 'alice', delegatees: ['bob'], max_rc: 5000000000 }])
  }, 'tx-rc')
  const INJECTED = rcRow(2, 'delegate_rc', {
    from: 'alice',
    delegatees: ['bob'],
    max_rc: 5000000000
  }, 'tx-rc')

  it('shows one outgoing delegation when both shapes appear in one transaction', () => {
    const events = extractRcDelegationEvents([CUSTOM_JSON, INJECTED], 'alice')
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      type: 'rc',
      direction: 'out',
      counterparty: 'bob',
      rc: 5000000000,
      timestamp: '2026-12-08T00:00:00',
      trxId: 'tx-rc'
    })
  })

  it('reads the pre-fork custom_json and the delegatee side', () => {
    const preFork = extractRcDelegationEvents([CUSTOM_JSON], 'alice')
    expect(preFork).toHaveLength(1)
    expect(preFork[0]).toMatchObject({ direction: 'out', counterparty: 'bob', rc: 5000000000 })

    const inbound = extractRcDelegationEvents([INJECTED], 'bob')
    expect(inbound).toHaveLength(1)
    expect(inbound[0]).toMatchObject({ direction: 'in', counterparty: 'alice', rc: 5000000000 })
  })

  it('ignores expiry-shaped and unrelated operations', () => {
    const history = [
      rcRow(1, 'expire_rc_delegation', { from: 'alice', delegatees: ['bob'] }, 'tx-exp'),
      rcRow(2, 'vote', { voter: 'alice' }, 'tx-vote')
    ]
    expect(extractRcDelegationEvents(history, 'alice')).toEqual([])
    expect(extractRcDelegationEvents(history, '')).toEqual([])
  })
})
