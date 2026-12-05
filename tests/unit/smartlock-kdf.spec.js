import base58 from 'bs58'
import sjcl from 'sjcl'
import { describe, expect, it } from 'vitest'
import {
  ENVELOPE_ALG,
  ENVELOPE_VERSION,
  KDF_ITERATIONS,
  decryptKey,
  encryptKey,
  isLegacyRecord
} from '../../src/components/smartlock/utils'

const KEY = '5Kdummykeydummykeydummykeydummykeydummy'
const PASSWORD = 'correct horse battery staple'

function parseEnvelope (secured) {
  return JSON.parse(new TextDecoder().decode(base58.decode(secured)))
}

function legacyEnvelope (key, password) {
  const text = sjcl.encrypt(password, key, { iter: 1000 })
  return base58.encode(new TextEncoder().encode(text))
}

describe('SmartLock KDF', { tags: ['slow'] }, () => {
  it('uses the WebCrypto envelope and current iteration count for new ciphertexts', async () => {
    const secured = await encryptKey(KEY, PASSWORD, { role: 'posting' })
    const envelope = parseEnvelope(secured)

    expect(envelope.v).toBe(ENVELOPE_VERSION)
    expect(envelope.alg).toBe(ENVELOPE_ALG)
    expect(envelope.kdf.iterations).toBe(KDF_ITERATIONS)
    expect(KDF_ITERATIONS).toBeGreaterThanOrEqual(600000)
    expect(isLegacyRecord(secured)).toBe(false)
  })

  it('round-trips a key with its role binding', async () => {
    const secured = await encryptKey(KEY, PASSWORD, { role: 'posting' })

    await expect(decryptKey(secured, PASSWORD, { role: 'posting' })).resolves.toBe(KEY)
    await expect(decryptKey(secured, PASSWORD, { role: 'active' })).rejects.toThrow()
  })

  it('reads legacy SJCL envelopes', async () => {
    const secured = legacyEnvelope(KEY, PASSWORD)

    expect(isLegacyRecord(secured)).toBe(true)
    await expect(decryptKey(secured, PASSWORD)).resolves.toBe(KEY)
  })

  it('rejects a wrong password', async () => {
    const secured = await encryptKey(KEY, PASSWORD, { role: 'posting' })

    await expect(decryptKey(secured, 'not the password', { role: 'posting' })).rejects.toThrow()
  })
})
