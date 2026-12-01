import { describe, expect, it } from 'vitest'
import {
  authorityCardSummary,
  authorityFingerprint,
  authorityFingerprintPayload,
  authorityPublicKeys,
  fingerprintMatches
} from '../../src/services/authorityFingerprint'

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
    ...overrides
  }
}

describe('authorityFingerprint', () => {
  it('is stable when authority rows are reordered', () => {
    const left = authorityFingerprintPayload(account({
      active: { weight_threshold: 2, key_auths: [[KEY_B, 1], [KEY_A, 1]], account_auths: [['bob', 1]] }
    }))
    const right = authorityFingerprintPayload(account({
      active: { weight_threshold: 2, key_auths: [[KEY_A, 1], [KEY_B, 1]], account_auths: [['bob', 1]] }
    }))
    expect(left).toBe(right)
  })

  it('changes when a key, threshold or memo key changes', async () => {
    const base = await authorityFingerprint(account())
    const changed = await authorityFingerprint(account({ memo_key: KEY_A }))
    const threshold = await authorityFingerprint(account({
      owner: { weight_threshold: 2, key_auths: [[KEY_A, 1], [KEY_B, 1]], account_auths: [] }
    }))

    expect(base.hash).not.toBe(changed.hash)
    expect(base.hash).not.toBe(threshold.hash)
    expect(fingerprintMatches({ hash: base.hash }, base)).toBe(true)
    expect(fingerprintMatches({ hash: base.hash }, changed)).toBe(false)
  })

  it('lists unique public keys and a printable authority summary', () => {
    const keys = authorityPublicKeys(account())
    expect(keys).toEqual([KEY_A, KEY_B, KEY_C])
    const summary = authorityCardSummary(account())
    expect(summary.map(row => row.permission)).toEqual(['owner', 'active', 'posting', 'memo'])
  })
})
