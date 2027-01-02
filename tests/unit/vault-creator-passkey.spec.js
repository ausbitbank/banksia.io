import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  CREATOR_PASSKEY_STORAGE_PREFIX,
  enrollCreatorPasskey,
  hasCreatorPasskey,
  publicCreatorPasskeySlots,
  readCreatorPasskey,
  removeCreatorPasskeySlot,
  unlockCreatorVaultWithPasskey
} from '../../src/services/vault/vaultCreatorPasskey'
import { createCreatorVault, saveCreatorVault } from '../../src/services/vault/vaultKeys'
import { unlockCreatorVault } from '../../src/services/vault/vaultSession'
import { installFakePasskeys } from './fakePasskey'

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

async function storedVault (storage) {
  const vault = await createCreatorVault({ account: ACCOUNT, passphrase: PASS, now: NOW })
  await saveCreatorVault(ACCOUNT, vault, PASS, storage)
  return vault
}

describe('creator vault passkey protection', { tags: ['slow'] }, () => {
  let fake

  beforeEach(() => {
    fake = installFakePasskeys()
  })

  afterEach(() => {
    fake.restore()
  })

  it('wraps the vault passphrase and unlocks without typing it', async () => {
    const storage = memoryStorage()
    const original = await storedVault(storage)

    const enrolled = await enrollCreatorPasskey({
      account: ACCOUNT,
      passphrase: PASS,
      label: 'Laptop',
      storage
    })

    expect(enrolled.slot).toMatchObject({ label: 'Laptop' })
    expect(enrolled.slots).toHaveLength(1)
    expect(hasCreatorPasskey(ACCOUNT, storage)).toBe(true)
    expect(publicCreatorPasskeySlots(readCreatorPasskey(ACCOUNT, storage))).toEqual([
      expect.objectContaining({ credentialId: enrolled.slot.credentialId, label: 'Laptop' })
    ])
    const raw = storage.getItem(CREATOR_PASSKEY_STORAGE_PREFIX + ACCOUNT)
    expect(raw).not.toContain(PASS)
    expect(raw).not.toContain(original.keyring[NOW.toISOString().slice(0, 7)])

    const unlocked = await unlockCreatorVaultWithPasskey({ account: ACCOUNT, storage })
    expect(unlocked.passphrase).toBe(PASS)
    expect(unlocked.vault.account).toBe(ACCOUNT)
    expect(unlocked.vault.keyring).toEqual(original.keyring)
  })

  it('refuses to wrap the wrong passphrase', async () => {
    const storage = memoryStorage()
    await storedVault(storage)

    await expect(enrollCreatorPasskey({
      account: ACCOUNT,
      passphrase: 'not the real passphrase',
      label: 'Laptop',
      storage
    })).rejects.toMatchObject({ code: 'unlock-failed' })
    expect(hasCreatorPasskey(ACCOUNT, storage)).toBe(false)
  })

  it('removes the last slot while keeping the passphrase vault usable', async () => {
    const storage = memoryStorage()
    const original = await storedVault(storage)
    const enrolled = await enrollCreatorPasskey({
      account: ACCOUNT,
      passphrase: PASS,
      label: 'Phone',
      storage
    })

    const removed = await removeCreatorPasskeySlot({
      account: ACCOUNT,
      credentialId: enrolled.slot.credentialId,
      storage
    })

    expect(removed.removed).toBe(enrolled.slot.credentialId)
    expect(removed.slots).toEqual([])
    expect(hasCreatorPasskey(ACCOUNT, storage)).toBe(false)
    expect(storage.getItem(CREATOR_PASSKEY_STORAGE_PREFIX + ACCOUNT)).toBeNull()
    const unlocked = await unlockCreatorVault(ACCOUNT, PASS, { storage })
    expect(unlocked.keyring).toEqual(original.keyring)
  })
})
