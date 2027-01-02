import { describe, expect, it } from 'vitest'
import {
  mergeCreatorVaults,
  mergeVaultBackup,
  parseVaultBackupSummary,
  removeVaultBackup,
  restoreVaultBackup,
  vaultBackupIsNewer
} from '../../src/services/vault/vaultBackup'
import { createCreatorVault, prepareVaultPeriods } from '../../src/services/vault/vaultKeys'

const ACCOUNT = 'alice'
const PASS = 'correct horse battery staple'
const NOW = new Date('2026-12-02T10:00:00Z')

function memoryStorage () {
  const values = new Map()
  return {
    getItem: key => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  }
}

async function vaultAt (now = NOW) {
  const created = await createCreatorVault({ account: ACCOUNT, passphrase: PASS, now })
  return prepareVaultPeriods(created, { now }).vault
}

describe('encrypted account vault backup', { tags: ['slow'] }, () => {
  it('stores an encrypted envelope in metadata without the passphrase or raw keys', async () => {
    const vault = await vaultAt()
    const metadata = {
      profile: { name: 'Alice' },
      'banksia.io': { blog: { vault: { v: 1, enabled: true } } }
    }

    const merged = await mergeVaultBackup({
      account: ACCOUNT,
      metadata,
      blog: ACCOUNT,
      vault,
      passphrase: PASS,
      now: NOW
    })

    expect(merged).toMatchObject({ ok: true, changed: true, error: '' })
    expect(merged.metadata.profile).toEqual({ name: 'Alice' })
    expect(merged.metadata['banksia.io'].blog.vault.enabled).toBe(true)
    expect(merged.text).not.toContain(PASS)
    expect(merged.text).not.toContain(vault.keyring['2026-12'])
    expect(merged.text).not.toContain(vault.ringKey)

    const summary = parseVaultBackupSummary(merged.metadata, ACCOUNT)
    expect(summary).toMatchObject({
      blog: ACCOUNT,
      period: '2026-12',
      ringKid: '2026-12',
      ringId: vault.ringId,
      preissuedPeriod: '2027-01',
      hasEnvelope: true
    })

    const restored = await restoreVaultBackup({
      metadata: merged.metadata,
      blog: ACCOUNT,
      passphrase: PASS
    })
    expect(restored.vault.keyring).toEqual(vault.keyring)
    expect(restored.vault.periodRings).toEqual(vault.periodRings)
    expect(restored.saved).toBe(false)
  })

  it('restores only with the right passphrase and saves on request', async () => {
    const vault = await vaultAt()
    const merged = await mergeVaultBackup({
      account: ACCOUNT,
      metadata: {},
      blog: ACCOUNT,
      vault,
      passphrase: PASS,
      now: NOW
    })

    await expect(restoreVaultBackup({
      metadata: merged.metadata,
      blog: ACCOUNT,
      passphrase: 'wrong passphrase'
    })).rejects.toMatchObject({ code: 'VAULT_BAD_PASSPHRASE' })

    const storage = memoryStorage()
    const restored = await restoreVaultBackup({
      metadata: merged.metadata,
      blog: ACCOUNT,
      passphrase: PASS,
      storage,
      save: true
    })
    expect(restored.saved).toBe(true)
    expect(storage.getItem('banksia_vault_creator_' + ACCOUNT)).not.toBeNull()
  })

  it('is idempotent, detects newer backups, and removes only its own blog record', async () => {
    const vault = await vaultAt()
    const first = await mergeVaultBackup({
      account: ACCOUNT,
      metadata: { profile: { name: 'Alice' } },
      blog: ACCOUNT,
      vault,
      passphrase: PASS,
      now: NOW
    })
    const again = await mergeVaultBackup({
      account: ACCOUNT,
      metadata: first.metadata,
      blog: ACCOUNT,
      vault,
      passphrase: PASS,
      now: NOW
    })
    expect(again.changed).toBe(false)
    expect(again.operation).toBeNull()

    const remote = await mergeVaultBackup({
      account: ACCOUNT,
      metadata: {},
      blog: ACCOUNT,
      vault: await vaultAt(new Date('2027-01-03T00:00:00Z')),
      passphrase: PASS,
      now: new Date('2027-01-03T00:00:00Z')
    })
    expect(vaultBackupIsNewer(remote.metadata, ACCOUNT, vault, NOW)).toBe(true)

    const removed = removeVaultBackup({
      account: ACCOUNT,
      metadata: first.metadata,
      blog: ACCOUNT
    })
    expect(removed).toMatchObject({ ok: true, changed: true })
    expect(removed.metadata.profile).toEqual({ name: 'Alice' })
    expect(removed.metadata['banksia.io']?.vault?.backup).toBeUndefined()
    expect(parseVaultBackupSummary(removed.metadata, ACCOUNT)).toBeNull()
  })
})

describe('creator vault merge', () => {
  async function baseVault (now) {
    return createCreatorVault({ account: ACCOUNT, passphrase: PASS, now })
  }

  it('unions keys and preissued periods from two devices', async () => {
    const local = await baseVault(NOW)
    const remote = await baseVault(new Date('2026-11-02T10:00:00Z'))

    const merged = mergeCreatorVaults(local, remote)
    expect(merged.ok).toBe(true)
    expect(merged.changed).toBe(true)
    expect(Object.keys(merged.vault.keyring).sort()).toEqual(['2026-11', '2026-12'])

    const same = mergeCreatorVaults(local, remote)
    expect(same.ok).toBe(true)
    expect(same.vault.keyring).toEqual(merged.vault.keyring)
  })

  it('refuses divergent same-period content keys instead of picking a side', async () => {
    const local = await baseVault(NOW)
    const remote = JSON.parse(JSON.stringify(local))
    remote.keyring['2026-12'] = remote.keyring['2026-12'].slice(0, -4) + 'AAAA'

    const result = mergeCreatorVaults(local, remote)
    expect(result).toMatchObject({
      ok: false,
      changed: false,
      conflict: true,
      reason: 'content-key',
      period: '2026-12'
    })
    expect(result.error).toContain('Restore the backup explicitly')
    expect(result.vault).toBeNull()
  })

  it('refuses vaults for different accounts', async () => {
    const local = await baseVault(NOW)
    const remote = JSON.parse(JSON.stringify(local))
    remote.account = 'bob'

    expect(mergeCreatorVaults(local, remote)).toMatchObject({
      ok: false,
      conflict: false,
      vault: null
    })
  })
})
