import { describe, expect, it } from 'vitest'
import {
  buildRecoveryRequestLink,
  buildRecoveryRequestPacket,
  decodeRecoveryPacket,
  encodeRecoveryPacket,
  recoveryPacketAgeHours,
  recoveryPacketCode,
  recoveryPacketExpired,
  recoveryPacketFromLink,
  recoveryPacketHasProof,
  recoveryRequestChallenge
} from '../../src/services/recovery/recoveryPacket'

const KEY = 'STM6LLegbAgLAy28EHrffBVuANFWcFgmqRMW13wBmTExqFE9SCkg4'
const OWNER = { weight_threshold: 1, key_auths: [[KEY, 1]], account_auths: [] }
const NOW = Date.parse('2026-12-01T12:00:00Z')
const SIGNATURE = '1f'.repeat(65)

function packet (overrides = {}) {
  return buildRecoveryRequestPacket({
    account: 'alice',
    newOwnerAuthority: OWNER,
    recoveryAccount: 'trusted',
    createdAt: NOW,
    nonce: '0123456789abcdef',
    note: 'Please verify my identity',
    ...overrides
  })
}

describe('recovery request packets', () => {
  it('round-trips a public-key-only packet through a link', () => {
    const original = packet()
    const link = buildRecoveryRequestLink(original, 'https://banksia.io')
    const decoded = recoveryPacketFromLink(link)

    expect(decoded).toEqual(original)
    expect(decoded.o.key_auths).toEqual([[KEY, 1]])
    expect(JSON.stringify(decoded)).not.toContain('5J')
  })

  it('round-trips an optional owner-key proof', () => {
    const original = packet({ signature: SIGNATURE })
    const decoded = recoveryPacketFromLink(buildRecoveryRequestLink(original, 'https://banksia.io'))

    expect(recoveryPacketHasProof(decoded)).toBe(true)
    expect(decoded.s).toBe(SIGNATURE)
    expect(recoveryRequestChallenge(decoded)).toContain('banksia.io/recovery-request/v1')
    expect(recoveryRequestChallenge(decoded)).toContain('account=alice')
  })

  it('rejects a malformed proof signature', () => {
    expect(() => packet({ signature: 'not-a-signature' })).toThrow(/130-character/)
  })

  it('keeps the challenge stable across encoding and changes when the owner changes', () => {
    const first = packet()
    const second = packet({ newOwnerAuthority: { weight_threshold: 1, key_auths: [[KEY, 2]], account_auths: [] } })
    expect(recoveryRequestChallenge(decodeRecoveryPacket(encodeRecoveryPacket(first)))).toBe(recoveryRequestChallenge(first))
    expect(recoveryRequestChallenge(second)).not.toBe(recoveryRequestChallenge(first))
  })

  it('rejects invalid accounts, keys and nonces', () => {
    expect(() => packet({ account: 'A' })).toThrow(/longer/)
    expect(() => packet({ newOwnerAuthority: { weight_threshold: 1, key_auths: [['STMbad', 1]], account_auths: [] } })).toThrow(/invalid Hive public key/)
    expect(() => packet({ nonce: 'not-hex' })).toThrow(/nonce/)
  })

  it('encodes and decodes a bare payload', () => {
    const encoded = encodeRecoveryPacket(packet())
    expect(decodeRecoveryPacket(encoded).a).toBe('alice')
  })

  it('rejects a newer packet version', () => {
    const encoded = btoa(JSON.stringify({ v: 2, a: 'alice' })).replace(/=+$/, '')
    expect(() => decodeRecoveryPacket(encoded)).toThrow(/newer version/)
  })

  it('reports age and expiry', () => {
    expect(recoveryPacketAgeHours(packet(), NOW + 6 * 60 * 60 * 1000)).toBeCloseTo(6, 5)
    expect(recoveryPacketExpired(packet(), NOW + 25 * 60 * 60 * 1000)).toBe(true)
    expect(recoveryPacketExpired(packet(), NOW + 23 * 60 * 60 * 1000)).toBe(false)
  })

  it('derives a short comparison code', async () => {
    const code = await recoveryPacketCode(packet())
    expect(code).toMatch(/^[0-9A-F]{10,16}$/)
    expect(await recoveryPacketCode(packet())).toBe(code)
    expect(await recoveryPacketCode(packet({ nonce: 'fedcba9876543210' }))).not.toBe(code)
  })
})
