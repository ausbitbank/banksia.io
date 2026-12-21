import { describe, expect, it } from 'vitest'
import {
  buildPairingResponse,
  createPairingTarget,
  formatPairingCode,
  normalizePairingContext,
  pairingCode,
  readPairingRequest
} from '../../src/services/devicePairing'

const VAULT_CONTEXT = { blog: 'alice-blog', account: 'bob' }
const VAULT_PAYLOAD = {
  v: 1,
  scope: 'vault',
  blog: 'alice-blog',
  account: 'bob',
  publicKeyB64: 'public-key',
  rkt: 'rkt',
  privateJwk: { kty: 'EC', crv: 'P-256', x: 'x', y: 'y', d: 'secret' }
}

function mutate (code, change) {
  const value = JSON.parse(code)
  change(value)
  return JSON.stringify(value)
}

describe('device pairing protocol', () => {
  it('round-trips an encrypted vault reader key between two devices', async () => {
    const target = await createPairingTarget({ scope: 'vault', context: { blog: 'Alice-Blog', account: 'Bob' } })
    expect(target.active).toBe(true)
    expect(target.code).toMatch(/^\d{6}$/)
    expect(formatPairingCode(target.code)).toMatch(/^\d{3} \d{3}$/)
    expect(await pairingCode(target.requestEncoded)).toBe(target.code)

    const request = readPairingRequest(target.requestEncoded)
    expect(request.c).toEqual(VAULT_CONTEXT)
    expect(JSON.parse(target.requestEncoded).c).toEqual(VAULT_CONTEXT)

    const { encoded } = await buildPairingResponse(target.requestEncoded, VAULT_PAYLOAD)
    expect(encoded).not.toContain('secret')
    expect(encoded).not.toContain('privateJwk')

    const payload = await target.accept(encoded)
    expect(payload).toEqual(VAULT_PAYLOAD)
    expect(target.active).toBe(false)
    await expect(target.accept(encoded)).rejects.toMatchObject({ code: 'used' })
  })

  it('round-trips a SmartLock account payload', async () => {
    const target = await createPairingTarget({ scope: 'smartlock', context: { username: 'Alice' } })
    const payload = {
      v: 1,
      scope: 'smartlock',
      username: 'alice',
      keys: { posting: 'posting-secret', active: 'active-secret' }
    }
    const { encoded } = await buildPairingResponse(target.requestEncoded, payload)
    expect(encoded).not.toContain('posting-secret')

    await expect(target.accept(encoded)).resolves.toEqual(payload)
  })

  it('rejects invalid context, wrong-scope payloads and unreadable codes', async () => {
    expect(() => normalizePairingContext('vault', { blog: 'not valid', account: 'bob' }))
      .toThrow(/valid Hive account/)
    expect(() => normalizePairingContext('smartlock', { username: '' }))
      .toThrow(/valid Hive account/)
    expect(() => readPairingRequest('{"t":"bpr1","v":1,"s":"other","id":"x","pk":"p256:x","c":{}}'))
      .toThrow(/unknown purpose/)

    const target = await createPairingTarget({ scope: 'vault', context: VAULT_CONTEXT })
    await expect(buildPairingResponse(target.requestEncoded, { ...VAULT_PAYLOAD, scope: 'smartlock' }))
      .rejects.toMatchObject({ code: 'invalid-payload' })
    await expect(buildPairingResponse(target.requestEncoded, { ...VAULT_PAYLOAD, v: 2 }))
      .rejects.toMatchObject({ code: 'invalid-payload' })
    await expect(buildPairingResponse(target.requestEncoded, { ...VAULT_PAYLOAD, account: 'carol' }))
      .rejects.toMatchObject({ code: 'invalid-payload' })
  })

  it('disposes a target and rejects a second concurrent accept', async () => {
    const disposed = await createPairingTarget({ scope: 'vault', context: VAULT_CONTEXT })
    const { encoded } = await buildPairingResponse(disposed.requestEncoded, VAULT_PAYLOAD)
    disposed.dispose()
    expect(disposed.active).toBe(false)
    await expect(disposed.accept(encoded)).rejects.toMatchObject({ code: 'used' })

    const target = await createPairingTarget({ scope: 'vault', context: VAULT_CONTEXT })
    const reply = await buildPairingResponse(target.requestEncoded, VAULT_PAYLOAD)
    const first = target.accept(reply.encoded)
    const second = expect(target.accept(reply.encoded)).rejects.toMatchObject({ code: 'used' })
    await expect(first).resolves.toEqual(VAULT_PAYLOAD)
    await second
  })

  it('rejects replies for another session and tampered ciphertext', async () => {
    const target = await createPairingTarget({ scope: 'vault', context: VAULT_CONTEXT })
    const other = await createPairingTarget({ scope: 'vault', context: VAULT_CONTEXT })
    const { encoded } = await buildPairingResponse(target.requestEncoded, VAULT_PAYLOAD)

    await expect(target.accept(encoded)).resolves.toEqual(VAULT_PAYLOAD)
    expect(other.active).toBe(true)

    const fresh = await createPairingTarget({ scope: 'vault', context: VAULT_CONTEXT })
    const wrongSession = await buildPairingResponse(other.requestEncoded, VAULT_PAYLOAD)
    await expect(fresh.accept(wrongSession.encoded)).rejects.toMatchObject({ code: 'mismatch' })
    expect(fresh.active).toBe(true)

    const freshReply = await buildPairingResponse(fresh.requestEncoded, VAULT_PAYLOAD)
    const tampered = mutate(freshReply.encoded, value => {
      value.sealed.ct = (value.sealed.ct[0] === 'A' ? 'B' : 'A') + value.sealed.ct.slice(1)
    })
    await expect(fresh.accept(tampered)).rejects.toMatchObject({ code: 'decrypt-failed' })
    expect(fresh.active).toBe(true)
    await expect(fresh.accept(freshReply.encoded)).resolves.toEqual(VAULT_PAYLOAD)
  })
})
