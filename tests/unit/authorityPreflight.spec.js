import { describe, expect, it } from 'vitest'
import { buildAccountUpdate } from '../../src/services/recovery/recoveryOperations'
import { preflightAuthorityChange } from '../../src/services/security/authorityPreflight'

const OWNER = 'STM' + 'A'.repeat(45)
const ACTIVE = 'STM' + 'B'.repeat(45)
const ACTIVE_TWO = 'STM' + 'C'.repeat(45)
const POSTING = 'STM' + 'D'.repeat(45)
const MEMO = 'STM' + 'E'.repeat(45)
const NEW_KEY = 'STM' + 'F'.repeat(45)

function account () {
  return {
    name: 'alice',
    owner: { weight_threshold: 1, key_auths: [[OWNER, 1]], account_auths: [] },
    active: { weight_threshold: 2, key_auths: [[ACTIVE, 2]], account_auths: [] },
    posting: { weight_threshold: 1, key_auths: [[POSTING, 1]], account_auths: [] },
    memo_key: MEMO
  }
}

function preflightFor (active, { auth = account(), raw = false } = {}) {
  const operation = raw
    ? ['account_update', { account: auth.name, active, memo_key: auth.memo_key }]
    : buildAccountUpdate({ account: auth, active })
  return preflightAuthorityChange({ account: auth, permission: 'active', operation })
}

describe('authority change preflight', () => {
  it('allows a safe addition that keeps threshold satisfaction', () => {
    const result = preflightFor({
      weight_threshold: 2,
      key_auths: [[ACTIVE, 2], [NEW_KEY, 1]],
      account_auths: []
    })

    expect(result.blocked).toBe(false)
    expect(result.requiresConfirmation).toBe(false)
    expect(result.before.satisfied).toBe(true)
    expect(result.after.totalWeight).toBe(3)
  })

  it('blocks threshold-breaking and self-delegated changes', () => {
    const broken = preflightFor({
      weight_threshold: 2,
      key_auths: [[ACTIVE, 1]],
      account_auths: []
    }, { raw: true })
    expect(broken.blocked).toBe(true)
    expect(broken.errors.join(' ')).toMatch(/threshold/i)

    const self = preflightFor({
      weight_threshold: 1,
      key_auths: [],
      account_auths: [['alice', 1]]
    }, { raw: true })
    expect(self.blocked).toBe(true)
    expect(self.errors.join(' ')).toMatch(/itself/i)
  })

  it('requires confirmation for removals and reused keys', () => {
    const removalAccount = account()
    removalAccount.active = {
      weight_threshold: 1,
      key_auths: [[ACTIVE, 1], [ACTIVE_TWO, 1]],
      account_auths: []
    }
    const removal = preflightFor({
      weight_threshold: 1,
      key_auths: [[ACTIVE, 1]],
      account_auths: []
    }, { auth: removalAccount })
    expect(removal.blocked).toBe(false)
    expect(removal.requiresConfirmation).toBe(true)
    expect(removal.warnings.some(row => row.code === 'removal')).toBe(true)

    const reusedOwner = preflightFor({
      weight_threshold: 1,
      key_auths: [[ACTIVE, 1], [OWNER, 1]],
      account_auths: []
    })
    expect(reusedOwner.blocked).toBe(false)
    expect(reusedOwner.requiresConfirmation).toBe(true)
    expect(reusedOwner.warnings.some(row => row.code === 'key-reuse')).toBe(true)

    const reusedMemo = preflightFor({
      weight_threshold: 1,
      key_auths: [[ACTIVE, 1], [MEMO, 1]],
      account_auths: []
    })
    expect(reusedMemo.warnings.some(row => row.code === 'key-reuse-memo')).toBe(true)
  })

  it('rejects owner edits and malformed operations', () => {
    expect(preflightAuthorityChange({
      account: account(),
      permission: 'owner',
      operation: ['account_update', { account: 'alice' }]
    }).blocked).toBe(true)
    expect(preflightAuthorityChange({
      account: account(),
      permission: 'active',
      operation: ['transfer', { account: 'alice' }]
    }).blocked).toBe(true)
  })
})
