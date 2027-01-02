import { describe, expect, it } from 'vitest'
import {
  base64UrlDecode,
  base64UrlEncode,
  exportReaderPrivateJwk,
  generateReaderKeyPair,
  importReaderPrivateKey,
  readerKeyThumbprint
} from '../../src/services/vault/vaultCrypto'
import {
  READER_RECOVERY_TYPE,
  VAULT_STORAGE_PREFIX,
  createCreatorVault,
  decryptVault,
  deleteCreatorVault,
  encryptVault,
  exportCreatorVault,
  exportReaderRecovery,
  hasCreatorVault,
  importCreatorVault,
  importReaderRecovery,
  loadCreatorVault,
  periodRingFor,
  prepareVaultPeriods,
  rotatePeriod,
  saveCreatorVault,
  vaultMaterialForPeriod,
  vaultNeedsPeriodRotation,
  vaultPreissuedPeriod
} from '../../src/services/vault/vaultKeys'

const PASS = 'correct horse battery staple'
const FIXED_NOW = new Date('2026-11-15T10:00:00Z')

function memoryStorage () {
  const data = new Map()
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)) },
    removeItem: key => { data.delete(key) },
    entries: () => Array.from(data.entries())
  }
}

async function vaultFixture (overrides = {}) {
  return createCreatorVault({
    account: 'alice',
    passphrase: PASS,
    now: FIXED_NOW,
    ...overrides
  })
}

describe('pre-issued vault periods', () => {
  it('catches up the current month and pre-issues the next key and ring', async () => {
    const vault = await vaultFixture()
    const now = new Date('2027-01-05T10:00:00Z')
    const prepared = prepareVaultPeriods(vault, { now })

    expect(prepared.changed).toBe(true)
    expect(prepared.vault.kid).toBe('2027-01')
    expect(prepared.vault.ringKid).toBe('2027-01')
    expect(Object.keys(prepared.vault.keyring).sort()).toEqual(['2026-11', '2027-01', '2027-02'])
    expect(Object.keys(prepared.vault.periodRings).sort()).toEqual(['2026-11', '2027-01', '2027-02'])
    expect(periodRingFor(prepared.vault, '2027-01')).toEqual({
      ringKey: prepared.vault.ringKey,
      ringId: prepared.vault.ringId
    })
    expect(vaultPreissuedPeriod(prepared.vault, now)).toBe('2027-02')
    expect(vaultNeedsPeriodRotation(prepared.vault, now)).toBe(false)
    expect(prepareVaultPeriods(prepared.vault, { now }).changed).toBe(false)

    const material = vaultMaterialForPeriod(prepared.vault, '2027-01')
    expect(Object.keys(material.keyring).sort()).toEqual(['2026-11', '2027-01'])
    expect(material.ringKey).toBe(prepared.vault.ringKey)
  })

  it('keeps pre-issued periods when rotating and skips taken periods', async () => {
    const vault = await vaultFixture()
    const prepared = prepareVaultPeriods(vault, { now: new Date('2026-12-05T10:00:00Z') }).vault
    expect(Object.keys(prepared.keyring).sort()).toEqual(['2026-11', '2026-12', '2027-01'])

    const rotated = rotatePeriod(prepared, { now: new Date('2026-12-10T10:00:00Z') })
    expect(Object.keys(rotated.keyring).sort()).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
    expect(rotated.kid).toBe('2027-02')
    expect(Object.keys(rotated.periodRings).sort()).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
    expect(periodRingFor(rotated, '2027-01').ringKey).toBe(prepared.periodRings['2027-01'].ringKey)
  })
})

describe('creator vault creation', () => {
  it('creates one content key and a separate ring key for the period', async () => {
    const vault = await vaultFixture()
    expect(vault.v).toBe(1)
    expect(vault.account).toBe('alice')
    expect(vault.kid).toBe('2026-11')
    expect(vault.ringKid).toBe('2026-11')
    expect(vault.createdAt).toBe('2026-11-15T10:00:00.000Z')
    expect(Object.keys(vault.keyring)).toEqual(['2026-11'])
    expect(base64UrlDecode(vault.keyring['2026-11'])).toHaveLength(32)
    expect(base64UrlDecode(vault.ringKey)).toHaveLength(32)
    expect(vault.keyring['2026-11']).not.toBe(vault.ringKey)
    expect(vault.tierKeys).toEqual({})
  })

  it('derives the kid from the supplied date', async () => {
    const vault = await vaultFixture({ now: new Date('2027-01-02T03:04:05Z') })
    expect(vault.kid).toBe('2027-01')
    expect(vault.ringKid).toBe('2027-01')
  })

  it('rejects invalid accounts and passphrases', async () => {
    await expect(createCreatorVault({ account: 'A!', passphrase: PASS, now: FIXED_NOW }))
      .rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
    await expect(createCreatorVault({ account: 'alice', passphrase: '', now: FIXED_NOW }))
      .rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
  })
})

describe('vault at-rest encryption', { tags: ['slow'] }, () => {
  it('encrypts and decrypts with PBKDF2-SHA256 and AES-256-GCM', async () => {
    const vault = await vaultFixture()
    const envelope = await encryptVault(vault, PASS)

    expect(envelope.v).toBe(1)
    expect(envelope.account).toBe('alice')
    expect(envelope.alg).toBe('PBKDF2-SHA256-A256GCM')
    expect(envelope.kdf).toMatchObject({ name: 'PBKDF2', hash: 'SHA-256', iterations: 310000 })
    expect(base64UrlDecode(envelope.kdf.salt)).toHaveLength(16)
    expect(base64UrlDecode(envelope.iv)).toHaveLength(12)

    const serialized = JSON.stringify(envelope)
    expect(serialized).not.toContain(vault.ringKey)
    expect(serialized).not.toContain(vault.keyring[vault.kid])

    expect(await decryptVault(envelope, PASS)).toEqual(vault)
    expect(await decryptVault(JSON.stringify(envelope), PASS)).toEqual(vault)
  })

  it('fails closed on the wrong passphrase or a tampered envelope', async () => {
    const vault = await vaultFixture()
    const envelope = await encryptVault(vault, PASS)

    await expect(decryptVault(envelope, 'wrong passphrase'))
      .rejects.toMatchObject({ code: 'VAULT_BAD_PASSPHRASE' })

    const ct = base64UrlDecode(envelope.ct)
    ct[ct.length - 1] ^= 0x01
    const tampered = { ...envelope, ct: base64UrlEncode(ct) }
    await expect(decryptVault(tampered, PASS))
      .rejects.toMatchObject({ code: 'VAULT_BAD_PASSPHRASE' })
  })

  it('binds the envelope to the account', async () => {
    const vault = await vaultFixture()
    const envelope = await encryptVault(vault, PASS)
    await expect(decryptVault({ ...envelope, account: 'bob' }, PASS))
      .rejects.toMatchObject({ code: 'VAULT_BAD_PASSPHRASE' })
  })

  it('rejects malformed envelopes', async () => {
    const vault = await vaultFixture()
    const envelope = await encryptVault(vault, PASS)
    await expect(decryptVault({ ...envelope, v: 2 }, PASS)).rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
    await expect(decryptVault({ ...envelope, alg: 'A128GCM' }, PASS)).rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
    await expect(decryptVault({ ...envelope, kdf: { ...envelope.kdf, iterations: 1 } }, PASS))
      .rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
  })
})

describe('creator vault storage', { tags: ['slow'] }, () => {
  it('stores only the encrypted envelope', async () => {
    const vault = await vaultFixture()
    const storage = memoryStorage()
    const envelope = await saveCreatorVault('alice', vault, PASS, storage)

    const raw = storage.getItem(VAULT_STORAGE_PREFIX + 'alice')
    expect(raw).toBe(JSON.stringify(envelope))
    expect(raw).not.toContain(vault.ringKey)
    expect(raw).not.toContain(vault.keyring[vault.kid])
    expect(raw).not.toContain('keyring')

    expect(hasCreatorVault('alice', storage)).toBe(true)
    expect(await loadCreatorVault('alice', PASS, storage)).toEqual(vault)
  })

  it('reuses the KDF salt across saves but never the IV', async () => {
    const vault = await vaultFixture()
    const storage = memoryStorage()
    const first = await saveCreatorVault('alice', vault, PASS, storage)
    const second = await saveCreatorVault('alice', vault, PASS, storage)

    expect(second.kdf.salt).toBe(first.kdf.salt)
    expect(second.iv).not.toBe(first.iv)
    expect(await loadCreatorVault('alice', PASS, storage)).toEqual(vault)
  })

  it('returns null when no vault is stored and after deletion', async () => {
    const storage = memoryStorage()
    expect(hasCreatorVault('alice', storage)).toBe(false)
    expect(await loadCreatorVault('alice', PASS, storage)).toBeNull()

    const vault = await vaultFixture()
    await saveCreatorVault('alice', vault, PASS, storage)
    deleteCreatorVault('alice', storage)

    expect(hasCreatorVault('alice', storage)).toBe(false)
    expect(await loadCreatorVault('alice', PASS, storage)).toBeNull()
  })

  it('rejects a vault saved under another account', async () => {
    const vault = await vaultFixture()
    const storage = memoryStorage()
    await expect(saveCreatorVault('bob', vault, PASS, storage))
      .rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
    expect(storage.entries()).toHaveLength(0)
  })
})

describe('creator vault export and import', { tags: ['slow'] }, () => {
  it('round-trips a downloadable backup', async () => {
    const vault = await vaultFixture()
    const backup = await exportCreatorVault(vault, PASS)

    expect(backup.type).toBe('banksia.vault.creator@1')
    expect(backup.vault.v).toBe(1)
    expect(JSON.stringify(backup)).not.toContain(vault.ringKey)

    expect(await importCreatorVault(backup, PASS)).toEqual(vault)
    expect(await importCreatorVault(JSON.stringify(backup), PASS)).toEqual(vault)
  })

  it('rejects a wrong passphrase and unsupported backups', async () => {
    const vault = await vaultFixture()
    const backup = await exportCreatorVault(vault, PASS)

    await expect(importCreatorVault(backup, 'wrong')).rejects.toMatchObject({ code: 'VAULT_BAD_PASSPHRASE' })
    await expect(importCreatorVault({ ...backup, type: 'banksia.vault.other@1' }, PASS))
      .rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
    await expect(importCreatorVault('{bad json', PASS)).rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
  })
})

describe('period rotation', () => {
  it('issues a new content key and ring key while keeping the archive', async () => {
    const vault = await vaultFixture()
    const rotated = rotatePeriod(vault, { kid: '2026-12' })

    expect(rotated.kid).toBe('2026-12')
    expect(rotated.ringKid).toBe('2026-12')
    expect(rotated.keyring['2026-11']).toBe(vault.keyring['2026-11'])
    expect(rotated.keyring['2026-12']).toBeDefined()
    expect(rotated.keyring['2026-12']).not.toBe(vault.keyring['2026-11'])
    expect(rotated.ringKey).not.toBe(vault.ringKey)

    expect(vault.kid).toBe('2026-11')
    expect(Object.keys(vault.keyring)).toEqual(['2026-11'])
    expect(rotated.account).toBe(vault.account)
    expect(rotated.createdAt).toBe(vault.createdAt)
  })

  it('derives the new kid from now when omitted', () => {
    return vaultFixture().then(vault => {
      const rotated = rotatePeriod(vault, { now: new Date('2026-12-03T00:00:00Z') })
      expect(rotated.kid).toBe('2026-12')
      expect(rotated.ringKid).toBe('2026-12')
    })
  })

  it('rotates to the next period instead of overwriting the current key', async () => {
    const vault = await vaultFixture()
    const rotated = rotatePeriod(vault, { now: FIXED_NOW })
    expect(rotated.kid).toBe('2026-12')
    expect(rotated.keyring['2026-11']).toBe(vault.keyring['2026-11'])
    expect(rotated.keyring['2026-12']).toBeDefined()
  })

  it('rotates every named tier with its own content key and ring key', async () => {
    const vault = await vaultFixture()
    const patron = await vaultFixture()
    vault.tierKeys = {
      patron: {
        kid: patron.kid,
        keyring: patron.keyring,
        ringKey: patron.ringKey,
        ringKid: patron.ringKid,
        ringId: patron.ringId
      }
    }
    const rotated = rotatePeriod(vault, { kid: '2026-12' })

    expect(rotated.tierKeys.patron.kid).toBe('2026-12')
    expect(rotated.tierKeys.patron.keyring['2026-11']).toBe(patron.keyring['2026-11'])
    expect(rotated.tierKeys.patron.keyring['2026-12']).toBeDefined()
    expect(rotated.tierKeys.patron.ringKey).not.toBe(patron.ringKey)
    expect(rotated.keyring['2026-12']).not.toBe(rotated.tierKeys.patron.keyring['2026-12'])
  })

  it('rejects an invalid tier id before rotating', async () => {
    const vault = await vaultFixture()
    vault.tierKeys = { Patron: { ...vault, tierKeys: undefined } }
    expect(() => rotatePeriod(vault, { kid: '2026-12' })).toThrow(/tier id/)
  })

  it('refuses to overwrite an existing period key', async () => {
    const vault = await vaultFixture()
    expect(() => rotatePeriod(vault, { kid: '2026-11' })).toThrow(/already exists/)
  })

  it('rejects an invalid kid', async () => {
    const vault = await vaultFixture()
    expect(() => rotatePeriod(vault, { kid: 'December' })).toThrow(/kid/)
  })

  it('only asks for a rotation when publishing would lack the current key', async () => {
    const vault = await vaultFixture()
    // The fixture is 2026-11. Publishing in the same month needs nothing.
    expect(vaultNeedsPeriodRotation(vault, new Date('2026-11-20T00:00:00Z'))).toBe(false)
    // A new month with no key does.
    expect(vaultNeedsPeriodRotation(vault, new Date('2026-12-01T00:00:00Z'))).toBe(true)
    // A vault that already has this month's key can publish without a rotation.
    const prepared = rotatePeriod(vault, { kid: '2026-12' })
    const revertedKid = { ...prepared, kid: '2026-11' }
    expect(vaultNeedsPeriodRotation(revertedKid, new Date('2026-12-01T00:00:00Z'))).toBe(false)
  })
})

describe('reader recovery', { tags: ['slow'] }, () => {
  async function recoveryFixture () {
    const pair = await generateReaderKeyPair({ extractable: true })
    const privateJwk = await exportReaderPrivateJwk(pair.privateKey)
    const envelope = await exportReaderRecovery({
      account: 'bob',
      blog: 'alice',
      privateJwk,
      publicKeyB64: pair.publicKeyB64,
      passphrase: PASS
    })
    return { pair, privateJwk, envelope }
  }

  it('round-trips the reader private key without exposing it at rest', async () => {
    const { pair, privateJwk, envelope } = await recoveryFixture()

    expect(envelope.v).toBe(1)
    expect(envelope.type).toBe(READER_RECOVERY_TYPE)
    expect(envelope.alg).toBe('PBKDF2-SHA256-A256GCM')
    expect(envelope.kdf.iterations).toBe(310000)

    const serialized = JSON.stringify(envelope)
    expect(serialized).not.toContain(privateJwk.d)
    expect(serialized).not.toContain('privateJwk')

    const recovered = await importReaderRecovery(JSON.stringify(envelope), PASS)
    expect(recovered.account).toBe('bob')
    expect(recovered.blog).toBe('alice')
    expect(recovered.publicKeyB64).toBe(pair.publicKeyB64)
    expect(recovered.privateJwk.d).toBe(privateJwk.d)

    const imported = await importReaderPrivateKey(recovered.privateJwk, { extractable: true })
    expect(await readerKeyThumbprint(imported)).toBe(await readerKeyThumbprint(pair.publicKeyB64))
  })

  it('fails closed on the wrong passphrase', async () => {
    const { envelope } = await recoveryFixture()
    await expect(importReaderRecovery(envelope, 'wrong'))
      .rejects.toMatchObject({ code: 'VAULT_BAD_PASSPHRASE' })
  })

  it('rejects the wrong recovery type and malformed payloads', async () => {
    const { envelope } = await recoveryFixture()
    await expect(importReaderRecovery({ ...envelope, type: 'banksia.vault.other@1' }, PASS))
      .rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
    await expect(importReaderRecovery({ ...envelope, v: 2 }, PASS))
      .rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
    await expect(importReaderRecovery('{bad json', PASS))
      .rejects.toMatchObject({ code: 'VAULT_BAD_INPUT' })
  })

  it('requires a p256 public key and a private JWK', async () => {
    const pair = await generateReaderKeyPair({ extractable: true })
    const privateJwk = await exportReaderPrivateJwk(pair.privateKey)
    await expect(exportReaderRecovery({
      account: 'bob',
      blog: 'alice',
      privateJwk,
      publicKeyB64: 'not-a-key',
      passphrase: PASS
    })).rejects.toMatchObject({ code: 'VAULT_BAD_KEY' })
    await expect(exportReaderRecovery({
      account: 'bob',
      blog: 'alice',
      privateJwk: null,
      publicKeyB64: pair.publicKeyB64,
      passphrase: PASS
    })).rejects.toMatchObject({ code: 'VAULT_BAD_KEY' })
  })
})
