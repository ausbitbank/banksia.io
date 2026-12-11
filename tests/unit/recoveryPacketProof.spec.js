import { describe, expect, it } from 'vitest'
import {
  buildRecoveryRequestPacket,
  recoveryRequestChallenge
} from '../../src/services/recovery/recoveryPacket'
import {
  recoveryProofAuthorities,
  verifyRecoveryPacketProof
} from '../../src/services/recovery/recoveryPacketProof'

const KEY = 'STM6LLegbAgLAy28EHrffBVuANFWcFgmqRMW13wBmTExqFE9SCkg4'
const OTHER_KEY = 'STM7uwP8TNxSvZZKkVmnAC26iKo9wthwfzS6vax2Uh2AkqQuCQfRh'
const NOW = Date.parse('2026-12-01T12:00:00Z')

function authority (key) {
  return { weight_threshold: 1, key_auths: [[key, 1]], account_auths: [] }
}

async function sign (challenge, key) {
  const { sha256 } = await import('@noble/hashes/sha2.js')
  return key.sign(sha256(new TextEncoder().encode(challenge))).customToString()
}

function packet (overrides = {}) {
  return buildRecoveryRequestPacket({
    account: 'alice',
    newOwnerAuthority: authority(OTHER_KEY),
    recoveryAccount: 'trusted',
    createdAt: NOW,
    nonce: '0123456789abcdef',
    ...overrides
  })
}

describe('recovery packet proof', () => {
  it('verifies a signature from the current owner authority', async () => {
    const { PrivateKey } = await import('hive-tx')
    const key = PrivateKey.randomKey()
    const publicKey = key.createPublic().toString()
    const base = packet()
    const signature = await sign(recoveryRequestChallenge(base), key)
    const signed = packet({ signature })

    const result = await verifyRecoveryPacketProof({
      packet: signed,
      account: { name: 'alice', owner: authority(publicKey) },
      ownerHistory: []
    })

    expect(result.state).toBe('verified')
    expect(result.source).toBe('current-owner')
    expect(result.matchedKey).toBe(publicKey)
  })

  it('verifies a signature from an eligible previous owner authority', async () => {
    const { PrivateKey } = await import('hive-tx')
    const oldKey = PrivateKey.randomKey()
    const oldPublic = oldKey.createPublic().toString()
    const base = packet()
    const signature = await sign(recoveryRequestChallenge(base), oldKey)
    const signed = packet({ signature })

    const result = await verifyRecoveryPacketProof({
      packet: signed,
      account: { name: 'alice', owner: authority(OTHER_KEY) },
      ownerHistory: [{
        eligible: true,
        daysLeft: 12,
        previousOwnerAuthority: authority(oldPublic)
      }]
    })

    expect(result.state).toBe('verified')
    expect(result.source).toBe('previous-owner')
    expect(result.matchedKey).toBe(oldPublic)
  })

  it('reports missing, invalid and authority-less proofs honestly', async () => {
    const base = packet()
    expect((await verifyRecoveryPacketProof({
      packet: base,
      account: { name: 'alice', owner: authority(KEY) }
    })).state).toBe('missing')

    const invalid = packet({ signature: '1f'.repeat(65) })
    const result = await verifyRecoveryPacketProof({
      packet: invalid,
      account: { name: 'alice', owner: authority(KEY) }
    })
    expect(result.state).toBe('invalid')
    expect(result.reason).toBe('no-match')

    const none = await verifyRecoveryPacketProof({ packet: invalid, account: null, ownerHistory: [] })
    expect(none.state).toBe('invalid')
    expect(none.reason).toBe('no-authority')
  })

  it('deduplicates current and previous authorities for display', () => {
    const rows = recoveryProofAuthorities({
      account: { name: 'alice', owner: authority(KEY) },
      ownerHistory: [
        { eligible: true, daysLeft: 10, previousOwnerAuthority: authority(KEY) },
        { eligible: true, daysLeft: 20, previousOwnerAuthority: authority(OTHER_KEY) },
        { eligible: false, daysLeft: 0, previousOwnerAuthority: authority('STMexpired') }
      ]
    })

    expect(rows).toHaveLength(2)
    expect(rows.map(row => row.source)).toEqual(['current-owner', 'previous-owner'])
  })
})
