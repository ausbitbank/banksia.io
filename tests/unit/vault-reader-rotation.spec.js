import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearPreviousReaderKey,
  clearReaderKeyMemory,
  createPendingReaderKey,
  discardPendingReaderKey,
  ensureReaderKey,
  getPendingReaderKey,
  getReaderKey,
  promotePendingReaderKey
} from '../../src/services/vault/vaultReaderKey'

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
