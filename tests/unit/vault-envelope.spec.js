import { describe, expect, it } from 'vitest'
import { openPassphraseEnvelope, sealPassphraseEnvelope } from '../../src/services/vault/vaultEnvelope'
import { randomKey } from '../../src/services/vault/vaultCrypto'

const PASS = 'correct horse battery staple'
const AAD = 'banksia.vault.store.v1|alice'
const ITERATIONS = 10000

describe('passphrase envelope compression', () => {
  it('gzips a repetitive payload and round-trips it', async () => {
    const payload = {
      v: 1,
      account: 'alice',
      keyring: { '2026-11': randomKey() },
      note: 'members-only note. '.repeat(500)
    }
    const sealed = await sealPassphraseEnvelope(payload, PASS, AAD, { iterations: ITERATIONS })

    expect(sealed.alg).toBe('PBKDF2-SHA256-A256GCM')
    expect(sealed.comp).toBe('gzip')
    expect(sealed.kdf.iterations).toBe(ITERATIONS)
    expect(await openPassphraseEnvelope(sealed, PASS, AAD)).toEqual(payload)
  })

  it('leaves incompressible payloads alone but still reads them', async () => {
    const payload = { v: 1, account: 'alice', ringKey: randomKey() }
    const sealed = await sealPassphraseEnvelope(payload, PASS, AAD, { iterations: ITERATIONS })
    expect(sealed.comp).toBeUndefined()
    expect(await openPassphraseEnvelope(sealed, PASS, AAD)).toEqual(payload)
  })

  it('fails closed on a wrong passphrase, AAD, compression or size cap', async () => {
    const payload = { note: 'x'.repeat(5000) }
    const sealed = await sealPassphraseEnvelope(payload, PASS, AAD, { iterations: ITERATIONS })

    await expect(openPassphraseEnvelope(sealed, 'wrong passphrase', AAD))
      .rejects.toMatchObject({ code: 'VAULT_BAD_PASSPHRASE' })
    await expect(openPassphraseEnvelope(sealed, PASS, 'banksia.vault.store.v1|bob'))
      .rejects.toMatchObject({ code: 'VAULT_BAD_PASSPHRASE' })
    await expect(openPassphraseEnvelope({ ...sealed, comp: 'brotli' }, PASS, AAD))
      .rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
    await expect(openPassphraseEnvelope(sealed, PASS, AAD, { maxBytes: 1 }))
      .rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
  })

  it('rejects malformed envelopes before deriving a key', async () => {
    const payload = { v: 1 }
    const sealed = await sealPassphraseEnvelope(payload, PASS, AAD, { iterations: ITERATIONS })

    await expect(openPassphraseEnvelope({ ...sealed, alg: 'A128GCM' }, PASS, AAD))
      .rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
    await expect(openPassphraseEnvelope({ ...sealed, kdf: { ...sealed.kdf, iterations: 1 } }, PASS, AAD))
      .rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
  })
})
