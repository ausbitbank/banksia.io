import { describe, expect, it } from 'vitest'
import {
  buildRecoveryChallenge,
  recoveryChallengeAgeMinutes,
  recoveryChallengeKeys,
  verifyRecoveryChallenge
} from '../../src/services/recovery/recoveryDrill'

function authority (key) {
  return { weight_threshold: 1, key_auths: [[key, 1]], account_auths: [] }
}

async function signedChallenge (challenge, key) {
  const { sha256 } = await import('@noble/hashes/sha2.js')
  const digest = sha256(new TextEncoder().encode(challenge))
  return key.sign(digest).customToString()
}

describe('recovery challenge', () => {
  it('builds a stable public challenge', () => {
    const challenge = buildRecoveryChallenge({
      account: '@Alice',
      issuedAt: Date.parse('2026-12-01T00:00:00Z'),
      nonce: '0123456789abcdef'
    })

    expect(challenge).toBe('banksia.io/recovery-drill/v1|account=alice|permission=owner|issued=2026-12-01T00:00:00.000Z|nonce=0123456789abcdef')
    expect(recoveryChallengeAgeMinutes(challenge, Date.parse('2026-12-01T00:10:00Z'))).toBeCloseTo(10, 5)
  })

  it('rejects an invalid account, timestamp or nonce', () => {
    expect(() => buildRecoveryChallenge({ account: 'A' })).toThrow(/longer/)
    expect(() => buildRecoveryChallenge({ account: 'alice', issuedAt: 0 })).toThrow(/timestamp/)
    expect(() => buildRecoveryChallenge({ account: 'alice', nonce: 'nope' })).toThrow(/nonce/)
  })

  it('lists only key-based authority members', () => {
    expect(recoveryChallengeKeys({
      key_auths: [['STMkey', 1]],
      account_auths: [['bob', 1]]
    })).toEqual(['STMkey'])
  })
})

describe('verifyRecoveryChallenge', () => {
  it('recovers the matching owner public key from a valid signature', async () => {
    const { PrivateKey } = await import('hive-tx')
    const key = PrivateKey.randomKey()
    const publicKey = key.createPublic().toString()
    const challenge = buildRecoveryChallenge({ account: 'alice' })
    const signature = await signedChallenge(challenge, key)

    const result = await verifyRecoveryChallenge({
      challenge,
      signature,
      authority: authority(publicKey)
    })

    expect(result.valid).toBe(true)
    expect(result.matchedKey).toBe(publicKey)
    expect(result.checked).toBe(1)
  })

  it('rejects a signature for a different challenge', async () => {
    const { PrivateKey } = await import('hive-tx')
    const key = PrivateKey.randomKey()
    const publicKey = key.createPublic().toString()
    const challenge = buildRecoveryChallenge({ account: 'alice' })
    const signature = await signedChallenge(challenge + '-tampered', key)

    const result = await verifyRecoveryChallenge({
      challenge,
      signature,
      authority: authority(publicKey)
    })

    expect(result.valid).toBe(false)
    expect(result.reason).toBe('no-match')
  })

  it('reports missing input and account-only authorities', async () => {
    expect((await verifyRecoveryChallenge({ challenge: '', signature: 'x', authority: authority('STMkey') })).reason)
      .toBe('missing-challenge')
    expect((await verifyRecoveryChallenge({ challenge: 'abc', signature: '', authority: authority('STMkey') })).reason)
      .toBe('missing-signature')
    expect((await verifyRecoveryChallenge({
      challenge: 'abc',
      signature: 'sig',
      authority: { weight_threshold: 1, key_auths: [], account_auths: [['bob', 1]] }
    })).reason).toBe('no-key-authority')
  })
})
