import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { exportReaderPrivateJwk, generateReaderKeyPair } from '../../src/services/vault/vaultCrypto'
import {
  createReaderPasskeySlot,
  openReaderPasskeySlot,
  unlockReaderPasskeySlot
} from '../../src/services/vault/vaultReaderPasskey'
import {
  clearPreviousReaderKey,
  clearReaderKeyMemory,
  createPendingReaderKey,
  discardPendingReaderKey,
  enrollReaderKeyPasskey,
  ensureReaderKey,
  exportReaderKeyForTransfer,
  exportReaderKeyRecovery,
  forgetReaderKey,
  getPendingReaderKey,
  getReaderKey,
  hasReaderKeyPasskey,
  importReaderKeyTransfer,
  isReaderKeyUnlocked,
  listReaderKeyPasskeySlots,
  listReaderKeys,
  lockReaderKey,
  promotePendingReaderKey,
  removeReaderKeyPasskey,
  unlockReaderKeyWithPasskey
} from '../../src/services/vault/vaultReaderKey'
import { buildPairingResponse, createPairingTarget } from '../../src/services/devicePairing'
import { installFakePasskeys } from './fakePasskey'

const BLOG = 'rotation-a'
const ACCOUNT = 'alice'

describe('vault reader key rotation', () => {
  beforeEach(() => {
    clearReaderKeyMemory()
  })

  it('creates a pending key without changing the active key', async () => {
    const active = await ensureReaderKey(BLOG, { account: ACCOUNT })
    const rotation = await createPendingReaderKey(BLOG, ACCOUNT)

    expect(rotation.created).toBe(true)
    expect(rotation.pending.publicKeyB64).not.toBe(active.publicKeyB64)

    const record = await getReaderKey(BLOG, ACCOUNT)
    expect(record.publicKeyB64).toBe(active.publicKeyB64)
    expect(record.rkt).toBe(active.rkt)
    expect(record.pending.rkt).toBe(rotation.pending.rkt)
    expect(await getPendingReaderKey(BLOG, ACCOUNT)).toMatchObject({ rkt: rotation.pending.rkt })
  })

  it('is idempotent while a pending key exists', async () => {
    await ensureReaderKey(BLOG, { account: ACCOUNT })
    const first = await createPendingReaderKey(BLOG, ACCOUNT)
    const second = await createPendingReaderKey(BLOG, ACCOUNT)

    expect(second.created).toBe(false)
    expect(second.pending.rkt).toBe(first.pending.rkt)
  })

  it('promotes only the pending key and keeps cleanup metadata for the old one', async () => {
    const active = await ensureReaderKey(BLOG, { account: ACCOUNT })
    const rotation = await createPendingReaderKey(BLOG, ACCOUNT)
    const promoted = await promotePendingReaderKey(BLOG, ACCOUNT)

    expect(promoted.promoted).toBe(true)
    expect(promoted.record.publicKeyB64).toBe(rotation.pending.publicKeyB64)
    expect(promoted.record.rkt).toBe(rotation.pending.rkt)
    expect(promoted.record.pending).toBeUndefined()
    expect(promoted.record.previous.publicKeyB64).toBe(active.publicKeyB64)
    expect(promoted.record.previous.privateKey).toBeUndefined()

    const record = await getReaderKey(BLOG, ACCOUNT)
    expect(record.publicKeyB64).toBe(rotation.pending.publicKeyB64)
    expect(record.previous.rkt).toBe(active.rkt)
  })

  it('discards a pending key and leaves the active key usable', async () => {
    const active = await ensureReaderKey(BLOG, { account: ACCOUNT })
    await createPendingReaderKey(BLOG, ACCOUNT)
    const discarded = await discardPendingReaderKey(BLOG, ACCOUNT)

    expect(discarded.discarded).toBe(true)
    const record = await getReaderKey(BLOG, ACCOUNT)
    expect(record.publicKeyB64).toBe(active.publicKeyB64)
    expect(record.pending).toBeUndefined()
    expect(await getPendingReaderKey(BLOG, ACCOUNT)).toBeNull()
  })

  it('clears the old-key cleanup record after removal', async () => {
    await ensureReaderKey(BLOG, { account: ACCOUNT })
    await createPendingReaderKey(BLOG, ACCOUNT)
    await promotePendingReaderKey(BLOG, ACCOUNT)

    const cleared = await clearPreviousReaderKey(BLOG, ACCOUNT)
    expect(cleared.cleared).toBe(true)
    expect((await getReaderKey(BLOG, ACCOUNT)).previous).toBeUndefined()
  })

  it('refuses a second rotation until the old-key cleanup is cleared', async () => {
    await ensureReaderKey(BLOG, { account: ACCOUNT })
    await createPendingReaderKey(BLOG, ACCOUNT)
    await promotePendingReaderKey(BLOG, ACCOUNT)
    await createPendingReaderKey(BLOG, ACCOUNT)

    await expect(promotePendingReaderKey(BLOG, ACCOUNT)).rejects.toThrow(/Finish removing/)
  })
})

describe('vault reader key passkey protection', { tags: ['slow'] }, () => {
  const PASSKEY_BLOG = 'passkey-a'
  let fake

  beforeEach(() => {
    clearReaderKeyMemory()
    fake = installFakePasskeys()
  })

  afterEach(() => {
    clearReaderKeyMemory()
    fake.restore()
  })

  it('protects the private key at rest and unlocks it only in memory', async () => {
    const original = await ensureReaderKey(PASSKEY_BLOG, { account: ACCOUNT })
    const enrolled = await enrollReaderKeyPasskey(PASSKEY_BLOG, { account: ACCOUNT, label: 'Laptop' })

    expect(enrolled.slot).toMatchObject({ label: 'Laptop' })
    expect(await hasReaderKeyPasskey(PASSKEY_BLOG, ACCOUNT)).toBe(true)
    expect(await listReaderKeyPasskeySlots(PASSKEY_BLOG, ACCOUNT)).toEqual([
      expect.objectContaining({ credentialId: enrolled.slot.credentialId, label: 'Laptop' })
    ])
    expect(isReaderKeyUnlocked(PASSKEY_BLOG, ACCOUNT)).toBe(true)
    expect((await getReaderKey(PASSKEY_BLOG, ACCOUNT)).privateKey.extractable).toBe(false)

    expect(lockReaderKey(PASSKEY_BLOG, ACCOUNT)).toBe(true)
    expect(isReaderKeyUnlocked(PASSKEY_BLOG, ACCOUNT)).toBe(false)
    const locked = await getReaderKey(PASSKEY_BLOG, ACCOUNT)
    expect(locked.publicKeyB64).toBe(original.publicKeyB64)
    expect(locked.privateKey).toBeUndefined()
    expect(locked.passkey.slots).toHaveLength(1)

    const [listed] = await listReaderKeys()
    expect(listed).toMatchObject({ hasPasskey: true, unlocked: false })

    const unlocked = await unlockReaderKeyWithPasskey(PASSKEY_BLOG, { account: ACCOUNT })
    expect(unlocked.privateKey.type).toBe('private')
    expect(unlocked.privateKey.extractable).toBe(false)
    expect(isReaderKeyUnlocked(PASSKEY_BLOG, ACCOUNT)).toBe(true)
  })

  it('rejects a wrong passkey and tampered or wrongly bound wrapped key material', async () => {
    const original = await ensureReaderKey(PASSKEY_BLOG, { account: ACCOUNT })
    const privateJwk = await exportReaderPrivateJwk(original.privateKey)
    const enrolled = await enrollReaderKeyPasskey(PASSKEY_BLOG, { account: ACCOUNT, label: 'Laptop' })
    const entry = fake.byCredentialId(enrolled.slot.credentialId)
    const correctOutput = entry.prfOutput

    entry.prfOutput = new Uint8Array(32).fill(9)
    lockReaderKey(PASSKEY_BLOG, ACCOUNT)
    await expect(unlockReaderKeyWithPasskey(PASSKEY_BLOG, { account: ACCOUNT }))
      .rejects.toMatchObject({ code: 'unlock-failed' })
    expect(isReaderKeyUnlocked(PASSKEY_BLOG, ACCOUNT)).toBe(false)
    entry.prfOutput = correctOutput

    const slot = await createReaderPasskeySlot({
      blog: PASSKEY_BLOG,
      account: ACCOUNT,
      privateJwk,
      label: 'Tampered'
    })
    const slotOutput = fake.byCredentialId(slot.credentialId).prfOutput
    const ciphertext = slot.wrappedKey.ct
    const tampered = {
      ...slot,
      wrappedKey: {
        ...slot.wrappedKey,
        ct: (ciphertext[0] === 'A' ? 'B' : 'A') + ciphertext.slice(1)
      }
    }
    await expect(openReaderPasskeySlot({
      blog: PASSKEY_BLOG,
      account: ACCOUNT,
      slot: tampered,
      prfOutput: slotOutput
    })).rejects.toMatchObject({ code: 'unlock-failed' })
    await expect(openReaderPasskeySlot({
      blog: PASSKEY_BLOG,
      account: 'bob',
      slot,
      prfOutput: slotOutput
    })).rejects.toMatchObject({ code: 'unlock-failed' })
  })

  it('adds and removes passkey slots and restores the legacy record on removal of the last', async () => {
    await ensureReaderKey(PASSKEY_BLOG, { account: ACCOUNT })
    const first = await enrollReaderKeyPasskey(PASSKEY_BLOG, { account: ACCOUNT, label: 'Laptop' })
    const second = await enrollReaderKeyPasskey(PASSKEY_BLOG, { account: ACCOUNT, label: 'Phone' })
    expect((await listReaderKeyPasskeySlots(PASSKEY_BLOG, ACCOUNT)).map(slot => slot.credentialId))
      .toEqual([first.slot.credentialId, second.slot.credentialId])

    lockReaderKey(PASSKEY_BLOG, ACCOUNT)
    fake.select(second.slot.credentialId)
    await unlockReaderKeyWithPasskey(PASSKEY_BLOG, { account: ACCOUNT })
    expect(isReaderKeyUnlocked(PASSKEY_BLOG, ACCOUNT)).toBe(true)

    const removedFirst = await removeReaderKeyPasskey(PASSKEY_BLOG, first.slot.credentialId, { account: ACCOUNT })
    expect(removedFirst).toMatchObject({ remaining: 1, removed: { credentialId: first.slot.credentialId } })
    expect(isReaderKeyUnlocked(PASSKEY_BLOG, ACCOUNT)).toBe(true)

    lockReaderKey(PASSKEY_BLOG, ACCOUNT)
    await unlockReaderKeyWithPasskey(PASSKEY_BLOG, {
      account: ACCOUNT,
      credentialId: second.slot.credentialId
    })
    expect(isReaderKeyUnlocked(PASSKEY_BLOG, ACCOUNT)).toBe(true)

    await expect(createPendingReaderKey(PASSKEY_BLOG, ACCOUNT))
      .rejects.toThrow(/Remove passkey protection/)
    expect(await getPendingReaderKey(PASSKEY_BLOG, ACCOUNT)).toBeNull()

    const removedLast = await removeReaderKeyPasskey(PASSKEY_BLOG, second.slot.credentialId, { account: ACCOUNT })
    expect(removedLast.remaining).toBe(0)
    expect(await hasReaderKeyPasskey(PASSKEY_BLOG, ACCOUNT)).toBe(false)
    const restored = await getReaderKey(PASSKEY_BLOG, ACCOUNT)
    expect(restored.privateKey.extractable).toBe(true)
    expect(restored.passkey).toBeUndefined()

    const rotation = await createPendingReaderKey(PASSKEY_BLOG, ACCOUNT)
    expect(rotation.created).toBe(true)
  })

  it('requires a fresh matching passkey tap to export recovery after locking', async () => {
    await ensureReaderKey(PASSKEY_BLOG, { account: ACCOUNT })
    const enrolled = await enrollReaderKeyPasskey(PASSKEY_BLOG, { account: ACCOUNT, label: 'Laptop' })
    const entry = fake.byCredentialId(enrolled.slot.credentialId)
    const correctOutput = entry.prfOutput
    lockReaderKey(PASSKEY_BLOG, ACCOUNT)

    entry.prfOutput = new Uint8Array(32).fill(9)
    await expect(exportReaderKeyRecovery(PASSKEY_BLOG, 'recovery passphrase', { account: ACCOUNT }))
      .rejects.toMatchObject({ code: 'unlock-failed' })

    entry.prfOutput = correctOutput
    const recovery = await exportReaderKeyRecovery(PASSKEY_BLOG, 'recovery passphrase', { account: ACCOUNT })
    expect(recovery).toMatchObject({ type: 'banksia.vault.recovery@1' })
  })

  it('unlocks mixed-salt slots with evalByCredential', async () => {
    const original = await ensureReaderKey(PASSKEY_BLOG, { account: ACCOUNT })
    const privateJwk = await exportReaderPrivateJwk(original.privateKey)
    const first = await createReaderPasskeySlot({
      blog: PASSKEY_BLOG,
      account: ACCOUNT,
      privateJwk,
      label: 'Legacy'
    })
    const second = await createReaderPasskeySlot({
      blog: PASSKEY_BLOG,
      account: ACCOUNT,
      privateJwk,
      label: 'New'
    })
    expect(first.prfSalt).not.toBe(second.prfSalt)

    fake.select(second.credentialId)
    const unlocked = await unlockReaderPasskeySlot({
      blog: PASSKEY_BLOG,
      account: ACCOUNT,
      record: { v: 1, slots: [first, second] }
    })
    expect(unlocked.slot.credentialId).toBe(second.credentialId)
    expect(unlocked.privateJwk.d).toBe(privateJwk.d)

    fake.select(first.credentialId)
    const legacy = await unlockReaderPasskeySlot({
      blog: PASSKEY_BLOG,
      account: ACCOUNT,
      record: { v: 1, slots: [first, second] }
    })
    expect(legacy.slot.credentialId).toBe(first.credentialId)
    expect(legacy.privateJwk.d).toBe(privateJwk.d)
  })
})

describe('vault reader key QR transfer', { tags: ['slow'] }, () => {
  const TRANSFER_BLOG = 'pair-transfer'
  let fake

  beforeEach(() => {
    clearReaderKeyMemory()
    fake = installFakePasskeys()
  })

  afterEach(() => {
    clearReaderKeyMemory()
    fake.restore()
  })

  it('transfers a legacy reader key and stores only a new passkey-wrapped record', async () => {
    const original = await ensureReaderKey(TRANSFER_BLOG, { account: ACCOUNT })
    const exported = await exportReaderKeyForTransfer(TRANSFER_BLOG, { account: ACCOUNT })
    expect(exported).toMatchObject({
      v: 1,
      scope: 'vault',
      blog: TRANSFER_BLOG,
      account: ACCOUNT,
      publicKeyB64: original.publicKeyB64,
      rkt: original.rkt
    })
    expect(exported.privateJwk.d).toBeTruthy()

    await forgetReaderKey(TRANSFER_BLOG, ACCOUNT)
    const target = await createPairingTarget({
      scope: 'vault',
      context: { blog: TRANSFER_BLOG, account: ACCOUNT }
    })
    const { encoded } = await buildPairingResponse(target.requestEncoded, exported)
    expect(encoded).not.toContain(exported.privateJwk.d)
    const payload = await target.accept(encoded)

    const imported = await importReaderKeyTransfer(payload, { account: ACCOUNT, label: 'Phone' })
    expect(imported.record).toMatchObject({
      blog: TRANSFER_BLOG,
      account: ACCOUNT,
      publicKeyB64: original.publicKeyB64,
      rkt: original.rkt
    })
    expect(imported.record.privateKey).toBeUndefined()
    expect(imported.record.passkey.slots).toHaveLength(1)
    expect(imported.slot.label).toBe('Phone')

    const stored = await getReaderKey(TRANSFER_BLOG, ACCOUNT)
    expect(stored.privateKey.extractable).toBe(false)
    expect(stored.publicKeyB64).toBe(original.publicKeyB64)
    const listed = (await listReaderKeys()).find(key => key.blog === TRANSFER_BLOG)
    expect(listed).toMatchObject({ hasPasskey: true, unlocked: true })

    lockReaderKey(TRANSFER_BLOG, ACCOUNT)
    const unlocked = await unlockReaderKeyWithPasskey(TRANSFER_BLOG, { account: ACCOUNT })
    expect(unlocked.publicKeyB64).toBe(original.publicKeyB64)
  })

  it('requires a matching account and a fresh passkey tap to export a protected key', async () => {
    const blog = 'pair-prot'
    const original = await ensureReaderKey(blog, { account: ACCOUNT })
    await enrollReaderKeyPasskey(blog, { account: ACCOUNT, label: 'Laptop' })
    lockReaderKey(blog, ACCOUNT)

    const exported = await exportReaderKeyForTransfer(blog, { account: ACCOUNT })
    expect(exported.publicKeyB64).toBe(original.publicKeyB64)
    expect(exported.privateJwk.d).toBeTruthy()

    await expect(importReaderKeyTransfer(
      { ...exported, publicKeyB64: 'mismatch' },
      { account: ACCOUNT, label: 'Phone' }
    )).rejects.toThrow(/public and private keys do not match/i)
    const other = await generateReaderKeyPair({ extractable: true })
    const otherJwk = await exportReaderPrivateJwk(other.privateKey)
    await expect(importReaderKeyTransfer(
      { ...exported, privateJwk: { ...exported.privateJwk, d: otherJwk.d } },
      { account: ACCOUNT, label: 'Phone' }
    )).rejects.toThrow(/private key does not match its public key/i)
    await expect(importReaderKeyTransfer(exported, { account: ACCOUNT, label: 'Phone' }))
      .rejects.toThrow(/already stored on this device/i)
    await expect(importReaderKeyTransfer(exported, { account: 'bob', label: 'Phone' }))
      .rejects.toThrow(/belongs to/i)

    const pendingBlog = 'pair-pending'
    await ensureReaderKey(pendingBlog, { account: ACCOUNT })
    await createPendingReaderKey(pendingBlog, ACCOUNT)
    await expect(exportReaderKeyForTransfer(pendingBlog, { account: ACCOUNT }))
      .rejects.toThrow(/pending reader key rotation/i)
  })
})
