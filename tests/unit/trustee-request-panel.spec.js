import { beforeEach, describe, expect, it, vi } from 'vitest'
import TrusteeRequestPanel from '../../src/components/recovery/TrusteeRequestPanel.vue'

const KEY = 'STM6LLegbAgLAy28EHrffBVuANFWcFgmqRMW13wBmTExqFE9SCkg4'

function context (overrides = {}) {
  return {
    packet: {
      a: 'alice',
      r: 'trusted',
      o: { weight_threshold: 1, key_auths: [[KEY, 1]], account_auths: [] }
    },
    proofState: { state: 'idle' },
    error: '',
    busy: false,
    queued: false,
    signedIn: 'trusted',
    effectiveTarget: 'alice',
    $hiveStore: { addToQueue: vi.fn() },
    $q: { notify: vi.fn() },
    ...overrides
  }
}

describe('trustee request filing', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('queues the request under the trustee and opens the signing queue', async () => {
    const dispatch = vi.spyOn(window, 'dispatchEvent')
    const ctx = context()

    await TrusteeRequestPanel.methods.fileRequest.call(ctx)

    expect(ctx.$hiveStore.addToQueue).toHaveBeenCalledWith(['trusted', 'active', [
      'request_account_recovery',
      expect.objectContaining({
        recovery_account: 'trusted',
        account_to_recover: 'alice',
        new_owner_authority: expect.objectContaining({ key_auths: [[KEY, 1]] })
      })
    ]])
    expect(ctx.queued).toBe(true)
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'banksia:open-queue' }))
  })

  it('refuses to queue when the attached proof is invalid', async () => {
    const ctx = context({ proofState: { state: 'invalid' } })

    await TrusteeRequestPanel.methods.fileRequest.call(ctx)

    expect(ctx.$hiveStore.addToQueue).not.toHaveBeenCalled()
    expect(ctx.error).toContain('invalid')
  })

  it('queues a zero-threshold cancellation and opens the queue', async () => {
    const dispatch = vi.spyOn(window, 'dispatchEvent')
    const ctx = context()

    await TrusteeRequestPanel.methods.cancelRequest.call(ctx)

    expect(ctx.$hiveStore.addToQueue).toHaveBeenCalledWith(['trusted', 'active', [
      'request_account_recovery',
      expect.objectContaining({
        recovery_account: 'trusted',
        account_to_recover: 'alice',
        new_owner_authority: { weight_threshold: 0, key_auths: [], account_auths: [] }
      })
    ]])
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'banksia:open-queue' }))
  })
})
