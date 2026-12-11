import { describe, expect, it } from 'vitest'
import {
  clearRecoveryBaseline,
  loadKnownRecoveryChanges,
  loadOwnerVerification,
  loadRecoveryBaseline,
  markOwnerVerified,
  recordKnownRecoveryChange,
  saveOwnerVerification,
  saveRecoveryBaseline,
  wasRecoveryChangeRecorded
} from '../../src/services/recovery/recoveryBaseline'

function memoryStorage () {
  const values = new Map()
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  }
}

describe('recovery baseline storage', () => {
  it('saves, loads and clears a public authority fingerprint', () => {
    const storage = memoryStorage()
    expect(saveRecoveryBaseline('@Alice', { hash: 'abcdef', short: 'abcdef' }, storage)).toBe(true)
    expect(loadRecoveryBaseline('alice', storage)).toMatchObject({
      hash: 'abcdef',
      fingerprint: 'abcdef',
      short: 'abcdef'
    })

    expect(markOwnerVerified('alice', { fingerprint: 'abcdef' }, storage)).toBe(true)
    expect(loadRecoveryBaseline('alice', storage).ownerFingerprint).toBe('abcdef')

    expect(clearRecoveryBaseline('alice', storage)).toBe(true)
    expect(loadRecoveryBaseline('alice', storage)).toBeNull()
  })

  it('records authority changes once and keeps them scoped by account', () => {
    const storage = memoryStorage()
    recordKnownRecoveryChange('alice', { txId: 'tx1', operation: 'account_update' }, storage)
    recordKnownRecoveryChange('alice', { txId: 'tx1', operation: 'account_update' }, storage)
    recordKnownRecoveryChange('alice', { txId: 'tx2' }, storage)
    recordKnownRecoveryChange('bob', { txId: 'tx3' }, storage)

    expect(loadKnownRecoveryChanges('alice', storage)).toHaveLength(2)
    expect(loadKnownRecoveryChanges('bob', storage)).toHaveLength(1)
    expect(wasRecoveryChangeRecorded('alice', 'tx1', storage)).toBe(true)
    expect(wasRecoveryChangeRecorded('alice', 'tx3', storage)).toBe(false)
  })

  it('records an owner-key drill separately from the authority baseline', () => {
    const storage = memoryStorage()
    saveOwnerVerification('alice', {
      at: 1700000000000,
      publicKey: 'STMowner',
      authority: 'owner',
      challenge: 'challenge'
    }, storage)

    expect(loadOwnerVerification('alice', storage)).toMatchObject({
      at: 1700000000000,
      publicKey: 'STMowner',
      authority: 'owner'
    })
    expect(loadRecoveryBaseline('alice', storage)).toBeNull()
    expect(loadOwnerVerification('bob', storage)).toBeNull()
  })
})
