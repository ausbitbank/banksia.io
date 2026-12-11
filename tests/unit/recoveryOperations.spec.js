import { describe, expect, it } from 'vitest'
import {
  authorityEquals,
  authorityFromPublicKey,
  buildAccountUpdate,
  buildCancelRecoveryRequest,
  buildChangeRecoveryAccount,
  buildClearWitnessProxy,
  buildCancelWithdrawVestingRoute,
  buildSetWithdrawVestingRoute,
  buildRecoverAccount,
  buildRequestAccountRecovery,
  buildWithdrawVestingCancel,
  signatureSummary,
  validateAuthority
} from '../../src/services/recovery/recoveryOperations'

const KEY_A = 'STM6LLegbAgLAy28EHrffBVuANFWcFgmqRMW13wBmTExqFE9SCkg4'
const KEY_B = 'STM7uwP8TNxSvZZKkVmnAC26iKo9wthwfzS6vax2Uh2AkqQuCQfRh'
const KEY_C = 'STM5BNNBcNUyK8A2LCkNTqRXgUQqpjZ8KWZqvTCqcNFvxZ1wzdBVa'

function account (overrides = {}) {
  return {
    name: 'alice',
    owner: { weight_threshold: 1, key_auths: [[KEY_A, 1]], account_auths: [] },
    active: { weight_threshold: 1, key_auths: [[KEY_B, 1]], account_auths: [] },
    posting: { weight_threshold: 1, key_auths: [[KEY_C, 1]], account_auths: [] },
    memo_key: KEY_C,
    json_metadata: '{"profile":{}}',
    ...overrides
  }
}

describe('validateAuthority', () => {
  it('accepts a satisfiable key authority and sorts its entries', () => {
    const result = validateAuthority({
      weight_threshold: 2,
      key_auths: [[KEY_B, 1], [KEY_A, 1]],
      account_auths: []
    })

    expect(result.key_auths).toEqual([[KEY_A, 1], [KEY_B, 1]])
    expect(result.weight_threshold).toBe(2)
  })

  it('rejects an unsatisfiable threshold, duplicate members, invalid keys and self delegation', () => {
    expect(() => validateAuthority({
      weight_threshold: 3,
      key_auths: [[KEY_A, 1]],
      account_auths: []
    })).toThrow(/cannot be met/)

    expect(() => validateAuthority({
      weight_threshold: 1,
      key_auths: [[KEY_A, 1], [KEY_A, 1]],
      account_auths: []
    })).toThrow(/duplicate/)

    expect(() => validateAuthority({
      weight_threshold: 1,
      key_auths: [['STMnotakey', 1]],
      account_auths: []
    })).toThrow(/invalid Hive public key/)

    expect(() => validateAuthority({
      weight_threshold: 1,
      key_auths: [],
      account_auths: [['alice', 1]]
    }, { accountName: 'alice' })).toThrow(/itself/)
  })

  it('allows an empty threshold-zero authority only for cancellation', () => {
    expect(validateAuthority({ weight_threshold: 0, key_auths: [], account_auths: [] }, { allowEmpty: true }))
      .toEqual({ weight_threshold: 0, key_auths: [], account_auths: [] })
    expect(() => validateAuthority({ weight_threshold: 0, key_auths: [], account_auths: [] }))
      .toThrow(/at least 1/)
  })
})

describe('buildAccountUpdate', () => {
  it('preserves memo metadata when only a permission changes', () => {
    const operation = buildAccountUpdate({
      account: account(),
      owner: authorityFromPublicKey(KEY_B)
    })

    expect(operation[0]).toBe('account_update')
    expect(operation[1].owner.key_auths).toEqual([[KEY_B, 1]])
    expect(operation[1].active).toBeUndefined()
    expect(operation[1].memo_key).toBe(KEY_C)
    expect(operation[1].json_metadata).toBe('{"profile":{}}')
  })

  it('builds a full authority reset when all permissions and memo are supplied', () => {
    const operation = buildAccountUpdate({
      account: account(),
      owner: authorityFromPublicKey(KEY_A),
      active: authorityFromPublicKey(KEY_B),
      posting: authorityFromPublicKey(KEY_C),
      memoKey: KEY_A
    })

    expect(operation[1]).toMatchObject({
      account: 'alice',
      memo_key: KEY_A
    })
    expect(operation[1].owner.key_auths).toEqual([[KEY_A, 1]])
    expect(operation[1].active.key_auths).toEqual([[KEY_B, 1]])
    expect(operation[1].posting.key_auths).toEqual([[KEY_C, 1]])
  })

  it('rejects an empty change', () => {
    expect(() => buildAccountUpdate({ account: account() })).toThrow(/at least one authority/)
  })
})

describe('recovery operation builders', () => {
  it('builds a recovery account change', () => {
    expect(buildChangeRecoveryAccount({ account: account(), newRecoveryAccount: '@trusted' })).toEqual([
      'change_recovery_account',
      {
        account_to_recover: 'alice',
        new_recovery_account: 'trusted',
        extensions: []
      }
    ])
  })

  it('builds a recovery request and refuses a self trustee', () => {
    expect(buildRequestAccountRecovery({
      recoveryAccount: 'trusted',
      accountToRecover: 'alice',
      newOwnerAuthority: authorityFromPublicKey(KEY_A)
    })).toEqual([
      'request_account_recovery',
      {
        recovery_account: 'trusted',
        account_to_recover: 'alice',
        new_owner_authority: { weight_threshold: 1, key_auths: [[KEY_A, 1]], account_auths: [] },
        extensions: []
      }
    ])

    expect(() => buildRequestAccountRecovery({
      recoveryAccount: 'alice',
      accountToRecover: 'alice',
      newOwnerAuthority: authorityFromPublicKey(KEY_A)
    })).toThrow(/itself/)
  })

  it('builds a cancellation with a zero-threshold owner authority', () => {
    expect(buildCancelRecoveryRequest({ recoveryAccount: 'trusted', accountToRecover: 'alice' })[1].new_owner_authority)
      .toEqual({ weight_threshold: 0, key_auths: [], account_auths: [] })
  })

  it('builds recover_account with both owner authorities', () => {
    const operation = buildRecoverAccount({
      accountToRecover: 'alice',
      newOwnerAuthority: authorityFromPublicKey(KEY_A),
      recentOwnerAuthority: authorityFromPublicKey(KEY_B)
    })

    expect(operation[0]).toBe('recover_account')
    expect(operation[1].new_owner_authority.key_auths).toEqual([[KEY_A, 1]])
    expect(operation[1].recent_owner_authority.key_auths).toEqual([[KEY_B, 1]])
  })

  it('builds active-authority cleanup operations', () => {
    expect(buildWithdrawVestingCancel('alice')[1].vesting_shares).toBe('0.000000 VESTS')
    expect(buildClearWitnessProxy('alice')[1].proxy).toBe('')
  })

  it('builds and cancels a withdrawal route', () => {
    const set = buildSetWithdrawVestingRoute({
      account: 'alice',
      toAccount: '@Bob',
      percent: 5000,
      autoVest: true
    })
    expect(set).toEqual(['set_withdraw_vesting_route', {
      from_account: 'alice',
      to_account: 'bob',
      percent: 5000,
      auto_vest: true
    }])

    const cancel = buildCancelWithdrawVestingRoute('alice', { to_account: 'bob', percent: 5000, auto_vest: true })
    expect(cancel[1]).toMatchObject({ from_account: 'alice', to_account: 'bob', percent: 0, auto_vest: true })
    expect(() => buildSetWithdrawVestingRoute({ account: 'alice', toAccount: 'bob', percent: 10001 }))
      .toThrow(/between 0 and 10000/)
  })
})

describe('authority helpers', () => {
  it('compares authorities independent of order', () => {
    const left = { weight_threshold: 2, key_auths: [[KEY_A, 1], [KEY_B, 1]], account_auths: [] }
    const right = { weight_threshold: 2, key_auths: [[KEY_B, 1], [KEY_A, 1]], account_auths: [] }
    expect(authorityEquals(left, right)).toBe(true)
  })

  it('summarises simple and account-based signature requirements', () => {
    expect(signatureSummary(authorityFromPublicKey(KEY_A)).simple).toBe(true)
    expect(signatureSummary(authorityFromPublicKey(KEY_A)).label).toBe('One key signature')
    expect(signatureSummary({
      weight_threshold: 1,
      key_auths: [],
      account_auths: [['bob', 1]]
    }).label).toContain('account authority')
  })
})
