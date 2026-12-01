import { describe, expect, it, vi } from 'vitest'
import {
  buildOfflineSigningPacket,
  buildTransactionSkeleton,
  extractSignatures,
  offlineSigningInstructions,
  parseOfflineSigningPacket,
  recoverSignatureKeys,
  signedTransactionFromPacket,
  transactionWithOperation,
  verifyOfflineSignedTransaction
} from '../../src/services/offlineOwnerSigner'

const HEAD_BLOCK_ID = '0000000a5f5e4d3c2b1a09182736455463728190'
const OWNER_KEY = 'STM6LLegbAgLAy28EHrffBVuANFWcFgmqRMW13wBmTExqFE9SCkg4'
const OTHER_KEY = 'STM7Q8v9m8KkV2N2hQ3sA3mM4vGjYq8mYbC1hYt5yG4x7hR2cE9rW'
const DIGEST = 'ab'.repeat(32)
const SIGNATURE = '1f' + '22'.repeat(64)

function skeleton (overrides = {}) {
  return buildTransactionSkeleton({
    headBlockNumber: 100,
    headBlockId: HEAD_BLOCK_ID,
    chainTime: '2026-12-01T00:00:00',
    expirationMs: 30 * 60 * 1000,
    ...overrides
  })
}

function packet (overrides = {}) {
  const transaction = transactionWithOperation(skeleton(), ['account_update', {
    account: 'alice',
    memo_key: OWNER_KEY,
    json_metadata: ''
  }])
  return buildOfflineSigningPacket({
    transaction,
    account: 'alice',
    authority: 'owner',
    digest: DIGEST,
    txId: 'a'.repeat(40),
    operation: transaction.operations[0],
    createdAt: 1700000000000,
    ...overrides
  })
}

describe('offline owner signing packets', () => {
  it('derives TAPOS, an expiration and a single prepared operation', () => {
    const tx = transactionWithOperation(skeleton(), ['account_update', { account: 'alice' }])
    expect(tx.ref_block_num).toBe(100)
    expect(tx.ref_block_prefix).toBeGreaterThan(0)
    expect(tx.expiration).toBe('2026-12-01T00:30:00')
    expect(tx.operations).toHaveLength(1)
    expect(tx.operations[0][0]).toBe('account_update')
  })

  it('rejects an expiry outside the safe window', () => {
    expect(() => skeleton({ expirationMs: 60 * 1000 })).toThrow(/between 5 minutes and 24 hours/)
    expect(() => skeleton({ expirationMs: 48 * 60 * 60 * 1000 })).toThrow(/between 5 minutes and 24 hours/)
  })

  it('round-trips a public packet and refuses a different packet kind', () => {
    const value = packet()
    expect(parseOfflineSigningPacket(JSON.stringify(value))).toMatchObject({
      account: 'alice',
      authority: 'owner',
      digest: DIGEST
    })
    expect(() => parseOfflineSigningPacket({ ...value, kind: 'something-else' })).toThrow(/not a Banksia/)
  })

  it('builds self-describing offline instructions without key material', () => {
    const text = offlineSigningInstructions(packet())
    expect(text).toContain('owner key')
    expect(text).toContain('Digest: ' + DIGEST)
    expect(text).toContain('Never paste it into a website')
    expect(text.toLowerCase()).not.toContain('5k')
    expect(text).toContain('offline-owner-sign.mjs')
    expect(text).toContain('npm install hive-tx')
    expect(text).toContain('github.com/ausbitbank/banksia.io')
  })

  it('accepts signatures in the shapes a signer may produce', () => {
    expect(extractSignatures(SIGNATURE)).toEqual([SIGNATURE])
    expect(extractSignatures({ signatures: [SIGNATURE] })).toEqual([SIGNATURE])
    expect(extractSignatures(JSON.stringify({ transaction: { signatures: ['0x' + SIGNATURE] } }))).toEqual([SIGNATURE])
    expect(() => extractSignatures({ signatures: ['not-a-signature'] })).toThrow(/130 hexadecimal/)
  })

  it('refuses to build a broadcastable transaction with no signature', () => {
    expect(() => signedTransactionFromPacket(packet(), [])).toThrow(/at least one signature/)
  })

  it('recovers signer keys from signatures', async () => {
    const recover = vi.fn().mockResolvedValue(OWNER_KEY)
    const rows = await recoverSignatureKeys({ signatures: [SIGNATURE], digest: DIGEST, recover })
    expect(rows).toEqual([{ signature: SIGNATURE, publicKey: OWNER_KEY }])
  })

  it('accepts a valid signature set from the expected owner authority', async () => {
    const result = await verifyOfflineSignedTransaction({
      packet: packet(),
      signatures: [SIGNATURE],
      expectedKeys: [OWNER_KEY],
      expectedKeyWeights: { [OWNER_KEY]: 1 },
      expectedThreshold: 1,
      digestTransaction: async () => ({ digest: DIGEST, txId: 'b'.repeat(40) }),
      recover: async () => OWNER_KEY
    })
    expect(result).toMatchObject({ ok: true, matched: [OWNER_KEY], weight: 1, threshold: 1 })
  })

  it('rejects a packet changed after export', async () => {
    const result = await verifyOfflineSignedTransaction({
      packet: packet(),
      signatures: [SIGNATURE],
      expectedKeys: [OWNER_KEY],
      digestTransaction: async () => ({ digest: 'cd'.repeat(32), txId: 'b'.repeat(40) }),
      recover: async () => OWNER_KEY
    })
    expect(result.ok).toBe(false)
    expect(result.reason).toMatch(/changed after export/)
  })

  it('rejects signatures from a key outside the owner authority', async () => {
    const result = await verifyOfflineSignedTransaction({
      packet: packet(),
      signatures: [SIGNATURE],
      expectedKeys: [OWNER_KEY],
      digestTransaction: async () => ({ digest: DIGEST, txId: 'b'.repeat(40) }),
      recover: async () => OTHER_KEY
    })
    expect(result.ok).toBe(false)
    expect(result.reason).toMatch(/expected owner authority/)
  })

  it('requires two signatures for a complete recovery operation', async () => {
    const result = await verifyOfflineSignedTransaction({
      packet: packet(),
      signatures: [SIGNATURE],
      expectedKeys: [OWNER_KEY],
      minimumSignatures: 2,
      digestTransaction: async () => ({ digest: DIGEST, txId: 'b'.repeat(40) }),
      recover: async () => OWNER_KEY
    })
    expect(result.ok).toBe(false)
    expect(result.reason).toMatch(/needs 2 owner signature/)
  })

  it('requires enough signature weight for a multisig owner authority', async () => {
    const result = await verifyOfflineSignedTransaction({
      packet: packet(),
      signatures: [SIGNATURE],
      expectedKeys: [OWNER_KEY, OTHER_KEY],
      expectedKeyWeights: { [OWNER_KEY]: 1, [OTHER_KEY]: 1 },
      expectedThreshold: 2,
      digestTransaction: async () => ({ digest: DIGEST, txId: 'b'.repeat(40) }),
      recover: async () => OWNER_KEY
    })
    expect(result.ok).toBe(false)
    expect(result.reason).toMatch(/weight 1.*needs 2/)
  })
})
