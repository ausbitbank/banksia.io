import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { Memo, PublicKey } from 'hive-tx'
import {
  encodeMemo,
  generateKeys,
  isValidWif,
  signBufferData,
  toPublicKey
} from '../../src/services/hive/hiveTx'

// The signing and memo tests need a real-shaped Hive keypair. Derive it at
// runtime from this fixed, non-secret seed instead of committing key material.
// The seed is not a wallet password and the derived keys are test-only.
const FIXTURE_ACCOUNT = 'alice'
const FIXTURE_SEED = 'banksia-hive-tx-spec-seed-v1-not-a-secret'

let fixture
function getFixture () {
  return (fixture ||= generateKeys(FIXTURE_ACCOUNT, FIXTURE_SEED))
}

describe('hive-tx service helpers', () => {
  it('derives a consistent account key set from a fixed fixture seed', async () => {
    const generated = await getFixture()
    expect(generated.privateKeys.posting).toMatch(/^5[HJK][1-9A-HJ-NP-Za-km-z]{49}$/)
    expect(generated.publicKeys.posting).toMatch(/^STM[1-9A-HJ-NP-Za-km-z]{50}$/)
    expect(await toPublicKey(generated.privateKeys.posting)).toBe(generated.publicKeys.posting)
    expect(generated.posting.key_auths).toEqual([[generated.publicKeys.posting, 1]])
    expect(generated.memo_key).toBe(generated.publicKeys.memo)
    expect(await toPublicKey(generated.privateKeys.memo)).toBe(generated.memo_key)
  })

  it('validates WIFs and exposes the matching public key', async () => {
    const { privateKeys, publicKeys } = await getFixture()
    expect(await isValidWif(privateKeys.posting)).toBe(true)
    expect(await isValidWif('not-a-wif')).toBe(false)
    expect(await toPublicKey(privateKeys.posting)).toBe(publicKeys.posting)
  })

  it('signs strings and buffers with a recoverable signature', async () => {
    const { privateKeys, publicKeys } = await getFixture()
    for (const data of ['hello', new TextEncoder().encode('hello')]) {
      const signature = await signBufferData(data, privateKeys.posting)
      const hash = new Uint8Array(createHash('sha256').update(data).digest())
      expect(signature).toHaveLength(130)
      expect(PublicKey.from(publicKeys.posting).verify(hash, signature)).toBe(true)
    }
  })

  it('round-trips an encrypted memo', async () => {
    const { privateKeys, publicKeys } = await getFixture()
    const encoded = await encodeMemo(privateKeys.memo, publicKeys.memo, '#hello')
    expect(encoded.startsWith('#')).toBe(true)
    expect(Memo.decode(privateKeys.memo, encoded)).toBe('#hello')
  })
})
