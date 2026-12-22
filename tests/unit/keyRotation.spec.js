import { describe, expect, it } from 'vitest'
import {
  buildKeyRotation,
  keychainRotationKeys,
  planKeyRotation,
  rotationIsFresh,
  rotationIsLive,
  rotationMatchesAccount
} from '../../src/services/security/keyRotation'

const OWNER = 'STM' + 'A'.repeat(45)
const ACTIVE_OLD = 'STM' + 'B'.repeat(45)
const ACTIVE_OTHER = 'STM' + 'C'.repeat(45)
const ACTIVE_NEW = 'STM' + 'D'.repeat(45)
const POSTING_OLD = 'STM' + 'E'.repeat(45)
const MEMO_OLD = 'STM' + 'F'.repeat(45)
const MEMO_NEW = 'STM' + 'G'.repeat(45)
const PRIVATE = '5K' + '1'.repeat(49)

function account () {
  return {
    name: 'alice',
    owner: { weight_threshold: 1, key_auths: [[OWNER, 1]], account_auths: [] },
    active: {
      weight_threshold: 3,
      key_auths: [[ACTIVE_OLD, 2], [ACTIVE_OTHER, 1]],
      account_auths: [['bob', 2]]
    },
    posting: { weight_threshold: 1, key_auths: [[POSTING_OLD, 1]], account_auths: [] },
    memo_key: MEMO_OLD,
    json_metadata: '{"profile":{}}'
  }
}

describe('guided key rotation', () => {
  it('replaces one active key while preserving thresholds, other members and owner', () => {
    const current = account()
    const plan = buildKeyRotation({
      account: current,
      permission: 'active',
      oldKey: ACTIVE_OLD,
      privateKey: PRIVATE,
      publicKey: ACTIVE_NEW
    })

    expect(plan.account).toBe('alice')
    expect(plan.ownerUntouched).toBe(true)
    expect(plan.operation[0]).toBe('account_update')
    expect(plan.operation[1].owner).toBeUndefined()
    expect(plan.operation[1].active.weight_threshold).toBe(3)
    expect(plan.operation[1].active.key_auths).toEqual([[ACTIVE_OTHER, 1], [ACTIVE_NEW, 2]])
    expect(plan.operation[1].active.account_auths).toEqual([['bob', 2]])
    expect(plan.operation[1].memo_key).toBe(MEMO_OLD)
    expect(plan.preflight.before.satisfied).toBe(true)
    expect(plan.preflight.after.satisfied).toBe(true)
    expect(plan.preflight.requiresConfirmation).toBe(true)
    expect(plan.preflight.warnings.some(row => row.code === 'removal')).toBe(true)
    expect(current.active.key_auths[0]).toEqual([ACTIVE_OLD, 2])
  })

  it('rotates only the memo key without sending active authority', () => {
    const plan = buildKeyRotation({
      account: account(),
      permission: 'memo',
      oldKey: MEMO_OLD,
      privateKey: PRIVATE,
      publicKey: MEMO_NEW
    })

    expect(plan.operation[1]).toMatchObject({
      account: 'alice',
      memo_key: MEMO_NEW,
      json_metadata: '{"profile":{}}'
    })
    expect(plan.operation[1].active).toBeUndefined()
    expect(plan.operation[1].owner).toBeUndefined()
    expect(rotationIsLive(plan, { memo_key: MEMO_NEW })).toBe(true)
    expect(rotationMatchesAccount(plan, { memo_key: MEMO_NEW })).toBe(true)
  })

  it('rejects owner rotations, reused public keys and stale old keys', () => {
    expect(() => buildKeyRotation({
      account: account(),
      permission: 'owner',
      oldKey: OWNER,
      privateKey: PRIVATE,
      publicKey: ACTIVE_NEW
    })).toThrow(/owner/i)

    expect(() => buildKeyRotation({
      account: account(),
      permission: 'posting',
      oldKey: POSTING_OLD,
      privateKey: PRIVATE,
      publicKey: ACTIVE_OTHER
    })).toThrow(/already used/)

    expect(() => buildKeyRotation({
      account: account(),
      permission: 'posting',
      oldKey: ACTIVE_OLD,
      privateKey: PRIVATE,
      publicKey: ACTIVE_NEW
    })).toThrow(/not in the current posting/)
    expect(rotationIsFresh(account(), ACTIVE_OTHER)).toBe(false)
    expect(rotationIsFresh(account(), ACTIVE_NEW)).toBe(true)
  })

  it('plans from a generated keypair and checks both live and preserved threshold', async () => {
    const plan = await planKeyRotation({
      account: account(),
      permission: 'posting',
      oldKey: POSTING_OLD,
      generate: async () => ({ privateKey: PRIVATE, publicKey: ACTIVE_NEW })
    })
    const chain = {
      ...account(),
      posting: { weight_threshold: 1, key_auths: [[ACTIVE_NEW, 1]], account_auths: [] }
    }

    expect(plan.privateKey).toBe(PRIVATE)
    expect(rotationIsLive(plan, chain)).toBe(true)
    expect(rotationMatchesAccount(plan, chain)).toBe(true)
    expect(rotationIsLive(plan, account())).toBe(false)
    expect(rotationMatchesAccount(plan, {
      ...chain,
      posting: { weight_threshold: 2, key_auths: [[ACTIVE_NEW, 1]], account_auths: [] }
    })).toBe(false)
  })

  it('always uses the rotated key for Keychain import', () => {
    const plan = buildKeyRotation({
      account: account(),
      permission: 'active',
      oldKey: ACTIVE_OLD,
      privateKey: PRIVATE,
      publicKey: ACTIVE_NEW
    })
    expect(keychainRotationKeys(plan, {
      active: 'stale-active',
      posting: 'posting-key',
      memo: 'memo-key'
    })).toEqual({
      active: PRIVATE,
      posting: 'posting-key',
      memo: 'memo-key'
    })
    expect(() => keychainRotationKeys(plan, { active: PRIVATE })).toThrow(/required/)
  })
})
