import { describe, expect, it, vi } from 'vitest'
import DevicePairingDialog from '../../src/components/DevicePairingDialog.vue'
import { createPairingTarget } from '../../src/services/devicePairing'

function pairingContext (overrides = {}) {
  const methods = DevicePairingDialog.methods
  return {
    ...DevicePairingDialog.data(),
    ...methods,
    t: key => key,
    $emit: vi.fn(),
    stopCamera: vi.fn(),
    ...overrides
  }
}

describe('DevicePairingDialog flow', () => {
  it('reads a request, refuses a mismatched context, and completes a target pairing', async () => {
    const target = pairingContext({
      mode: 'target',
      scope: 'vault',
      context: { blog: 'alice-blog', account: 'bob' }
    })
    target.completeTarget = vi.fn(async () => 'paired message')
    await target.startFlow()
    expect(target.requestEncoded).toBeTruthy()
    expect(target.code).toMatch(/^\d{6}$/)
    expect(target.loading).toBe(false)

    const otherRequest = await createPairingTarget({
      scope: 'vault',
      context: { blog: 'other-blog', account: 'bob' }
    })
    const mismatch = pairingContext({
      mode: 'source',
      scope: 'vault',
      context: { blog: 'alice-blog', account: 'bob' }
    })
    await mismatch.readRequestInput(otherRequest.requestEncoded)
    expect(mismatch.error).toBe('pairing.contextMismatch')
    expect(mismatch.parsedRequest).toBeNull()
    mismatch.teardown()
    otherRequest.dispose()

    const source = pairingContext({
      mode: 'source',
      scope: 'vault',
      context: { blog: 'alice-blog', account: 'bob' }
    })
    source.sourcePayload = vi.fn(async request => ({
      v: 1,
      scope: 'vault',
      blog: request.c.blog,
      account: request.c.account,
      publicKeyB64: 'public-key',
      rkt: 'rkt',
      privateJwk: { kty: 'EC', crv: 'P-256', x: 'x', y: 'y', d: 'secret' }
    }))

    await source.readRequestInput(target.requestEncoded)
    expect(source.parsedRequest).toBeTruthy()
    expect(source.parsedCode).toBe(target.code)

    await source.approveRequest()
    expect(source.responseEncoded).toBeTruthy()
    expect(source.responseEncoded).not.toContain('secret')

    await target.acceptReply(source.responseEncoded)
    expect(target.error).toBe('')
    expect(target.paired).toBe(true)
    expect(target.pairedMessage).toBe('paired message')
    expect(target.completeTarget).toHaveBeenCalledTimes(1)
    expect(target.$emit).toHaveBeenCalledWith('paired', expect.objectContaining({
      blog: 'alice-blog',
      account: 'bob'
    }))

    target.teardown()
    source.teardown()
  })
})
