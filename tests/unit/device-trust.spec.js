import { beforeEach, describe, expect, it } from 'vitest'
import { base64UrlEncode } from 'src/services/vault/vaultCrypto'
import {
  DEVICE_SCOPES,
  DEVICE_TRUST_STORAGE_KEY,
  ENROLLMENT_CODE_CLOCK_SKEW_MS,
  ENROLLMENT_CODE_PREFIX,
  ENROLLMENT_CODE_TTL_MS,
  MAX_DEVICES,
  MAX_ENROLLMENT_CODE_LENGTH,
  createOwnDevice,
  deleteSelfPrivateKey,
  deviceTrustSummary,
  enrollDevice,
  exportEnrollmentCode,
  fingerprintPublicKey,
  generateDeviceKeypair,
  getSelfPrivateKey,
  loadDeviceTrust,
  parseEnrollmentCode,
  purgeRevokedDevice,
  recordDeviceSeen,
  revokeDevice,
  saveSelfPrivateKey,
  signDeviceChallenge,
  verifyDeviceChallenge
} from 'src/services/security/deviceTrust'

const T0 = 1_700_000_000_000

// A real P-256 public point generated for this fixture. Its canonical JWK is
// {crv,kty,x,y} in sorted key order; expected fingerprint hardcodes SHA-256 of
// that canonical JSON.
const FIXED_PUBLIC_JWK = {
  kty: 'EC',
  crv: 'P-256',
  x: 'vu1e6A3Z-L86EL9bjRAqXlPK5v735ph73MN2eqj6Qkw',
  y: 'SDBAf0gOUOYIlHqCSGJvhPK0O-sKp5NnVrsv8u5zN_c'
}
const FIXED_FINGERPRINT = 'f1b96af66101c6bc5ea5facd136841c09b70049201ac2b11b9393028b5c0f1a5'

function codeOfError (fn) {
  try {
    fn()
  } catch (error) {
    return error?.code
  }
  return null
}

function encodeRawPayload (payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload))
  return ENROLLMENT_CODE_PREFIX + base64UrlEncode(bytes)
}

async function makeEnrollment (overrides = {}) {
  const pair = await generateDeviceKeypair()
  const payload = {
    publicKeyJwk: pair.publicKeyJwk,
    label: 'Phone',
    scopes: ['signing-review'],
    requestedAt: T0,
    ...overrides
  }
  return { pair, payload, code: exportEnrollmentCode(payload) }
}

beforeEach(() => {
  localStorage.clear()
})

describe('device keypairs and fingerprints', () => {
  it('generates non-extractable P-256 private keys and exports canonical public JWKs', async () => {
    const pair = await generateDeviceKeypair()
    expect(pair.privateKey.type).toBe('private')
    expect(pair.privateKey.extractable).toBe(false)
    expect(Object.keys(pair.publicKeyJwk).sort()).toEqual(['crv', 'kty', 'x', 'y'])
    expect(pair.publicKeyJwk.kty).toBe('EC')
    expect(pair.publicKeyJwk.crv).toBe('P-256')
    expect(pair.publicKeyJwk.x).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(pair.publicKeyJwk.y).toMatch(/^[A-Za-z0-9_-]{43}$/)

    const extractable = await generateDeviceKeypair({ extractable: true })
    expect(extractable.privateKey.extractable).toBe(true)
    expect(extractable.publicKeyJwk).not.toEqual(pair.publicKeyJwk)
  })

  it('hashes the canonical public JWK deterministically', async () => {
    expect(await fingerprintPublicKey(FIXED_PUBLIC_JWK)).toBe(FIXED_FINGERPRINT)
    const reordered = {
      y: FIXED_PUBLIC_JWK.y,
      x: FIXED_PUBLIC_JWK.x,
      crv: FIXED_PUBLIC_JWK.crv,
      kty: FIXED_PUBLIC_JWK.kty
    }
    expect(await fingerprintPublicKey(reordered)).toBe(FIXED_FINGERPRINT)
    expect(await fingerprintPublicKey({ ...FIXED_PUBLIC_JWK, ext: true, key_ops: ['verify'] })).toBe(FIXED_FINGERPRINT)

    await expect(fingerprintPublicKey({ ...FIXED_PUBLIC_JWK, kty: 'RSA' })).rejects.toMatchObject({ code: 'invalid-key' })
    await expect(fingerprintPublicKey({ ...FIXED_PUBLIC_JWK, x: 'too-short' })).rejects.toMatchObject({ code: 'invalid-key' })
    await expect(fingerprintPublicKey(null)).rejects.toMatchObject({ code: 'invalid-key' })
  })
})

describe('enrollment codes', () => {
  it('round-trips strict payload fields and normalizes label whitespace', async () => {
    const pair = await generateDeviceKeypair()
    const scopes = ['kit-sync', 'signing-review', 'publishing']
    const code = exportEnrollmentCode({
      publicKeyJwk: pair.publicKeyJwk,
      label: '  Work phone  ',
      scopes,
      requestedAt: T0
    })
    expect(code.startsWith(ENROLLMENT_CODE_PREFIX)).toBe(true)
    const parsed = parseEnrollmentCode(code, { now: T0 })
    expect(parsed).toEqual({
      publicKeyJwk: pair.publicKeyJwk,
      label: 'Work phone',
      scopes,
      requestedAt: T0
    })
    expect(parseEnrollmentCode(code, { now: T0 + ENROLLMENT_CODE_TTL_MS }).requestedAt).toBe(T0)

    const allScopesCode = exportEnrollmentCode({
      publicKeyJwk: pair.publicKeyJwk,
      label: 'All scopes',
      scopes: [...DEVICE_SCOPES],
      requestedAt: T0
    })
    expect(parseEnrollmentCode(allScopesCode, { now: T0 }).scopes).toEqual([...DEVICE_SCOPES])
  })

  it('rejects invalid, tampered, oversized and expired codes', async () => {
    const { pair, payload, code } = await makeEnrollment({ label: 'Living room', scopes: ['vault-reader'] })

    expect(codeOfError(() => parseEnrollmentCode(''))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode('banksia-device-2.' + code.split('.')[1]))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(ENROLLMENT_CODE_PREFIX + '!!!'))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A')))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(ENROLLMENT_CODE_PREFIX + 'A'.repeat(MAX_ENROLLMENT_CODE_LENGTH)))).toBe('oversized-code')
    expect(codeOfError(() => parseEnrollmentCode(code, { now: T0 + ENROLLMENT_CODE_TTL_MS + 1 }))).toBe('expired-code')

    expect(codeOfError(() => parseEnrollmentCode(encodeRawPayload('text')))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(encodeRawPayload({ ...payload, extra: true })))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(encodeRawPayload({ ...payload, scopes: ['admin'] })))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(encodeRawPayload({ ...payload, scopes: ['kit-sync', 'kit-sync'] })))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(encodeRawPayload({ ...payload, scopes: [] })))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(encodeRawPayload({ ...payload, label: '' })))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(encodeRawPayload({ ...payload, label: 'Bad\nlabel' })))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(encodeRawPayload({ ...payload, requestedAt: 0 })))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(encodeRawPayload({ ...payload, requestedAt: 1.5 })))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(encodeRawPayload({
      ...payload,
      publicKeyJwk: { ...pair.publicKeyJwk, d: 'private-material' }
    })))).toBe('invalid-code')
    expect(codeOfError(() => parseEnrollmentCode(encodeRawPayload({
      ...payload,
      publicKeyJwk: { ...pair.publicKeyJwk, ext: true }
    })))).toBe('invalid-code')
  })

  it('rejects enrollment codes dated beyond the allowed clock skew', async () => {
    const atSkew = await makeEnrollment({ requestedAt: T0 + ENROLLMENT_CODE_CLOCK_SKEW_MS })
    expect(parseEnrollmentCode(atSkew.code, { now: T0 }).requestedAt).toBe(T0 + ENROLLMENT_CODE_CLOCK_SKEW_MS)

    const future = await makeEnrollment({ requestedAt: T0 + ENROLLMENT_CODE_CLOCK_SKEW_MS + 1 })
    expect(codeOfError(() => parseEnrollmentCode(future.code, { now: T0 }))).toBe('invalid-code')
    await expect(enrollDevice({
      account: 'futurecheck',
      code: future.code,
      reviewed: true,
      now: T0
    })).rejects.toMatchObject({ code: 'invalid-code' })
    expect(loadDeviceTrust({ account: 'futurecheck' }).devices).toHaveLength(0)
  })

  it('rejects export inputs with unknown or duplicate scopes and non-positive timestamps', async () => {
    const { pair } = await makeEnrollment()
    expect(codeOfError(() => exportEnrollmentCode({
      publicKeyJwk: pair.publicKeyJwk,
      label: 'Phone',
      scopes: ['not-a-scope'],
      requestedAt: T0
    }))).toBe('invalid-scope')
    expect(codeOfError(() => exportEnrollmentCode({
      publicKeyJwk: pair.publicKeyJwk,
      label: 'Phone',
      scopes: ['kit-sync', 'kit-sync'],
      requestedAt: T0
    }))).toBe('invalid-scope')
    expect(codeOfError(() => exportEnrollmentCode({
      publicKeyJwk: pair.publicKeyJwk,
      label: 'Phone',
      scopes: ['kit-sync'],
      requestedAt: 0
    }))).toBe('invalid-time')
  })

  it('rejects an enrollment code whose public key is structurally valid but not a P-256 point', async () => {
    const code = exportEnrollmentCode({
      publicKeyJwk: {
        kty: 'EC',
        crv: 'P-256',
        x: 'A'.repeat(43),
        y: 'A'.repeat(43)
      },
      label: 'Invalid point',
      scopes: ['kit-sync'],
      requestedAt: T0
    })
    await expect(enrollDevice({ account: 'pointcheck', code, reviewed: true, now: T0 }))
      .rejects.toMatchObject({ code: 'invalid-code' })
    expect(loadDeviceTrust({ account: 'pointcheck' }).devices).toHaveLength(0)
  })
})

describe('enrollment, limits and self devices', () => {
  it('requires explicit review, records device fields and rejects duplicate fingerprints even after revocation', async () => {
    const { code } = await makeEnrollment({ label: 'Phone', scopes: ['kit-sync', 'signing-review'] })

    await expect(enrollDevice({ account: 'alice', code, now: T0 })).rejects.toMatchObject({ code: 'review-required' })
    expect(loadDeviceTrust({ account: 'alice' }).devices).toHaveLength(0)

    const device = await enrollDevice({ account: 'alice', code, reviewed: true, now: T0 })
    expect(Object.keys(device).sort()).toEqual([
      'createdAt',
      'fingerprint',
      'id',
      'label',
      'lastSeenAt',
      'publicKeyJwk',
      'revokedAt',
      'revokedReason',
      'scopes',
      'status'
    ])
    expect(device).toMatchObject({
      label: 'Phone',
      scopes: ['kit-sync', 'signing-review'],
      createdAt: T0,
      lastSeenAt: T0,
      status: 'trusted',
      revokedAt: null,
      revokedReason: ''
    })
    expect(device.fingerprint).toMatch(/^[0-9a-f]{64}$/)

    await expect(enrollDevice({ account: 'alice', code, reviewed: true, now: T0 + 1 }))
      .rejects.toMatchObject({ code: 'duplicate-device' })

    await revokeDevice({ account: 'alice', deviceId: device.id, reason: 'Lost', now: T0 + 2 })
    await expect(enrollDevice({ account: 'alice', code, reviewed: true, now: T0 + 3 }))
      .rejects.toMatchObject({ code: 'duplicate-device' })

    const bobDevice = await enrollDevice({ account: 'bob', code, reviewed: true, now: T0 })
    expect(bobDevice.fingerprint).toBe(device.fingerprint)
    expect(bobDevice.id).not.toBe(device.id)
  })

  it('caps records per account at MAX_DEVICES', async () => {
    const account = 'maxcap'
    for (let index = 0; index < MAX_DEVICES; index += 1) {
      const pair = await generateDeviceKeypair()
      const code = exportEnrollmentCode({
        publicKeyJwk: pair.publicKeyJwk,
        label: `Device ${index + 1}`,
        scopes: ['kit-sync'],
        requestedAt: T0
      })
      await enrollDevice({ account, code, reviewed: true, now: T0 + index })
    }
    expect(deviceTrustSummary({ account })).toEqual({
      trusted: MAX_DEVICES,
      revoked: 0,
      total: MAX_DEVICES
    })

    const extraPair = await generateDeviceKeypair()
    const extraCode = exportEnrollmentCode({
      publicKeyJwk: extraPair.publicKeyJwk,
      label: 'One too many',
      scopes: ['kit-sync'],
      requestedAt: T0
    })
    await expect(enrollDevice({ account, code: extraCode, reviewed: true, now: T0 + 100 }))
      .rejects.toMatchObject({ code: 'limit-reached' })
    expect(loadDeviceTrust({ account }).devices).toHaveLength(MAX_DEVICES)
  })

  it('creates a browser self device without exporting the private key to localStorage', async () => {
    await expect(createOwnDevice({
      account: 'carol',
      label: 'Laptop',
      scopes: ['vault-reader'],
      now: T0
    })).rejects.toMatchObject({ code: 'review-required' })

    const result = await createOwnDevice({
      account: 'carol',
      label: 'Laptop',
      scopes: ['vault-reader'],
      reviewed: true,
      now: T0
    })
    if (typeof indexedDB === 'undefined') expect(result.keyStorage).toBe('memory')
    else expect(['indexeddb', 'memory']).toContain(result.keyStorage)
    expect(result.device.status).toBe('trusted')
    expect(result.device.fingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(result.code.startsWith(ENROLLMENT_CODE_PREFIX)).toBe(true)

    const parsed = parseEnrollmentCode(result.code, { now: T0 })
    expect(parsed.publicKeyJwk).toEqual(result.device.publicKeyJwk)
    expect(parsed.scopes).toEqual(['vault-reader'])

    const snapshot = loadDeviceTrust({ account: 'carol' })
    expect(snapshot.selfDeviceId).toBe(result.device.id)
    expect(snapshot.devices).toHaveLength(1)
    expect(snapshot.audit).toHaveLength(1)
    expect(snapshot.audit[0]).toMatchObject({
      deviceId: result.device.id,
      fingerprint: result.device.fingerprint,
      action: 'enroll',
      reason: 'Generated on this browser',
      at: T0
    })

    const stored = localStorage.getItem(DEVICE_TRUST_STORAGE_KEY)
    expect(stored).toContain(result.device.id)
    expect(stored).not.toMatch(/privateKey|"d"\s*:/)

    const privateKey = await getSelfPrivateKey({ account: 'carol', deviceId: result.device.id })
    expect(privateKey).toBeTruthy()
    expect(privateKey.type).toBe('private')
    expect(privateKey.extractable).toBe(false)
    const signature = await signDeviceChallenge({ privateKey, challenge: 'local challenge' })
    await expect(verifyDeviceChallenge({
      publicKeyJwk: result.device.publicKeyJwk,
      challenge: 'local challenge',
      signature
    })).resolves.toBe(true)

    await expect(createOwnDevice({
      account: 'carol',
      label: 'Second browser key',
      scopes: ['kit-sync'],
      reviewed: true,
      now: T0 + 1
    })).rejects.toMatchObject({ code: 'self-device-exists' })
  })

  it('stores only non-extractable private keys and deletes them explicitly', async () => {
    const extractable = await generateDeviceKeypair({ extractable: true })
    await expect(saveSelfPrivateKey({
      account: 'dave',
      deviceId: 'extractable-device',
      privateKey: extractable.privateKey
    })).rejects.toMatchObject({ code: 'exportable-key' })

    const pair = await generateDeviceKeypair()
    const storage = await saveSelfPrivateKey({
      account: 'dave',
      deviceId: 'device-one',
      privateKey: pair.privateKey
    })
    if (typeof indexedDB === 'undefined') expect(storage).toBe('memory')
    else expect(['indexeddb', 'memory']).toContain(storage)

    const retrieved = await getSelfPrivateKey({ account: 'dave', deviceId: 'device-one' })
    expect(retrieved).toBeTruthy()
    expect(retrieved.extractable).toBe(false)

    expect(await deleteSelfPrivateKey({ account: 'dave', deviceId: 'device-one' })).toBe(true)
    expect(await getSelfPrivateKey({ account: 'dave', deviceId: 'device-one' })).toBeNull()
  })
})

describe('revocation, activity and audit', () => {
  it('revokes immediately and irreversibly, appends immutable audit entries, updates last seen and purges only explicitly', async () => {
    const { code } = await makeEnrollment({ label: 'Tablet', scopes: ['vault-reader', 'publishing'] })
    const device = await enrollDevice({ account: 'erin', code, reviewed: true, now: T0 })

    const initialSnapshot = loadDeviceTrust({ account: 'erin' })
    initialSnapshot.devices[0].label = 'Tampered copy'
    initialSnapshot.audit.push({ id: 'fake', deviceId: device.id, fingerprint: device.fingerprint, action: 'fake', reason: '', at: T0 })
    const freshSnapshot = loadDeviceTrust({ account: 'erin' })
    expect(freshSnapshot.devices[0].label).toBe('Tablet')
    expect(freshSnapshot.audit).toHaveLength(1)

    const seen = recordDeviceSeen({ account: 'erin', deviceId: device.id, at: T0 + 500 })
    expect(seen.lastSeenAt).toBe(T0 + 500)
    expect(loadDeviceTrust({ account: 'erin' }).audit).toHaveLength(1)

    await expect(purgeRevokedDevice({ account: 'erin', deviceId: device.id, now: T0 + 600 }))
      .rejects.toMatchObject({ code: 'not-revoked' })

    const revoked = await revokeDevice({
      account: 'erin',
      deviceId: device.id,
      reason: 'Lost at sea',
      now: T0 + 1000
    })
    expect(revoked).toMatchObject({
      id: device.id,
      status: 'revoked',
      revokedAt: T0 + 1000,
      revokedReason: 'Lost at sea',
      lastSeenAt: T0 + 500
    })

    const afterRevoke = loadDeviceTrust({ account: 'erin' })
    expect(afterRevoke.devices[0].status).toBe('revoked')
    expect(afterRevoke.audit).toHaveLength(2)
    const revokeEntry = afterRevoke.audit[1]
    expect(Object.keys(revokeEntry).sort()).toEqual(['action', 'at', 'deviceId', 'fingerprint', 'id', 'reason'])
    expect(revokeEntry).toMatchObject({
      deviceId: device.id,
      fingerprint: device.fingerprint,
      action: 'revoke',
      reason: 'Lost at sea',
      at: T0 + 1000
    })
    expect(revokeEntry.id).toEqual(expect.any(String))

    await expect(revokeDevice({ account: 'erin', deviceId: device.id, reason: 'Again', now: T0 + 1100 }))
      .rejects.toMatchObject({ code: 'already-revoked' })
    expect(codeOfError(() => recordDeviceSeen({ account: 'erin', deviceId: device.id, at: T0 + 1200 })))
      .toBe('revoked-device')
    await expect(enrollDevice({ account: 'erin', code, reviewed: true, now: T0 + 1300 }))
      .rejects.toMatchObject({ code: 'duplicate-device' })
    expect(loadDeviceTrust({ account: 'erin' }).audit).toHaveLength(2)
    expect(loadDeviceTrust({ account: 'erin' }).devices[0].status).toBe('revoked')

    const purged = await purgeRevokedDevice({ account: 'erin', deviceId: device.id, now: T0 + 2000 })
    expect(purged.id).toBe(device.id)
    const afterPurge = loadDeviceTrust({ account: 'erin' })
    expect(afterPurge.devices).toHaveLength(0)
    expect(afterPurge.audit).toHaveLength(3)
    expect(afterPurge.audit[2]).toMatchObject({
      deviceId: device.id,
      fingerprint: device.fingerprint,
      action: 'purge',
      at: T0 + 2000
    })
    expect(afterPurge.audit[2].reason).toBeTruthy()
  })

  it('drops the browser private key when a self device is revoked and allows a replacement key', async () => {
    const own = await createOwnDevice({
      account: 'frank',
      label: 'Desktop',
      scopes: ['signing-review'],
      reviewed: true,
      now: T0
    })
    expect(await getSelfPrivateKey({ account: 'frank', deviceId: own.device.id })).toBeTruthy()

    const revoked = await revokeDevice({
      account: 'frank',
      deviceId: own.device.id,
      reason: 'Retired',
      now: T0 + 10
    })
    expect(revoked.status).toBe('revoked')
    expect(await getSelfPrivateKey({ account: 'frank', deviceId: own.device.id })).toBeNull()

    const replacement = await createOwnDevice({
      account: 'frank',
      label: 'Replacement',
      scopes: ['kit-sync'],
      reviewed: true,
      now: T0 + 20
    })
    expect(replacement.device.id).not.toBe(own.device.id)
    const snapshot = loadDeviceTrust({ account: 'frank' })
    expect(snapshot.selfDeviceId).toBe(replacement.device.id)
    expect(snapshot.devices).toHaveLength(2)
    expect(snapshot.devices.filter(device => device.status === 'revoked')).toHaveLength(1)

    await purgeRevokedDevice({ account: 'frank', deviceId: own.device.id, now: T0 + 30 })
    expect(loadDeviceTrust({ account: 'frank' }).selfDeviceId).toBe(replacement.device.id)
    expect(await getSelfPrivateKey({ account: 'frank', deviceId: replacement.device.id })).toBeTruthy()
  })
})

describe('challenge signatures', () => {
  it('signs and verifies ECDSA SHA-256 challenges and rejects tampering or wrong keys', async () => {
    const pair = await generateDeviceKeypair()
    const challenge = 'banksia-device-challenge:nonce-123'
    const signature = await signDeviceChallenge({ privateKey: pair.privateKey, challenge })
    expect(signature).toBeInstanceOf(Uint8Array)
    expect(signature.byteLength).toBe(64)

    await expect(verifyDeviceChallenge({
      publicKeyJwk: pair.publicKeyJwk,
      challenge,
      signature
    })).resolves.toBe(true)
    await expect(verifyDeviceChallenge({
      publicKeyJwk: { ...pair.publicKeyJwk, ext: true, key_ops: ['verify'] },
      challenge,
      signature
    })).resolves.toBe(true)

    await expect(verifyDeviceChallenge({
      publicKeyJwk: pair.publicKeyJwk,
      challenge: challenge + '-tampered',
      signature
    })).resolves.toBe(false)

    const tamperedSignature = new Uint8Array(signature)
    tamperedSignature[10] ^= 0xff
    await expect(verifyDeviceChallenge({
      publicKeyJwk: pair.publicKeyJwk,
      challenge,
      signature: tamperedSignature
    })).resolves.toBe(false)

    const otherPair = await generateDeviceKeypair()
    await expect(verifyDeviceChallenge({
      publicKeyJwk: otherPair.publicKeyJwk,
      challenge,
      signature
    })).resolves.toBe(false)

    await expect(verifyDeviceChallenge({
      publicKeyJwk: pair.publicKeyJwk,
      challenge,
      signature: new Uint8Array(63)
    })).resolves.toBe(false)

    const bytesChallenge = new TextEncoder().encode('byte challenge')
    const bytesSignature = await signDeviceChallenge({ privateKey: pair.privateKey, challenge: bytesChallenge })
    await expect(verifyDeviceChallenge({
      publicKeyJwk: pair.publicKeyJwk,
      challenge: bytesChallenge,
      signature: bytesSignature
    })).resolves.toBe(true)

    await expect(signDeviceChallenge({ privateKey: pair.publicKey, challenge })).rejects.toMatchObject({ code: 'invalid-key' })
    await expect(verifyDeviceChallenge({
      publicKeyJwk: { ...pair.publicKeyJwk, kty: 'RSA' },
      challenge,
      signature
    })).rejects.toMatchObject({ code: 'invalid-key' })
    await expect(verifyDeviceChallenge({
      publicKeyJwk: pair.publicKeyJwk,
      challenge: '',
      signature
    })).rejects.toMatchObject({ code: 'invalid-challenge' })
  })

  it('accepts extractable test keypairs and re-imported private keys for signing', async () => {
    const testPair = await generateDeviceKeypair({ extractable: true })
    expect(testPair.privateKey.extractable).toBe(true)
    const privateJwk = await crypto.subtle.exportKey('jwk', testPair.privateKey)
    const imported = await crypto.subtle.importKey(
      'jwk',
      privateJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    )
    const signature = await signDeviceChallenge({ privateKey: imported, challenge: 'imported key challenge' })
    await expect(verifyDeviceChallenge({
      publicKeyJwk: testPair.publicKeyJwk,
      challenge: 'imported key challenge',
      signature
    })).resolves.toBe(true)
  })
})

describe('scoped summaries', () => {
  it('counts trusted and revoked devices separately per normalized account', async () => {
    for (let index = 0; index < 3; index += 1) {
      const pair = await generateDeviceKeypair()
      const code = exportEnrollmentCode({
        publicKeyJwk: pair.publicKeyJwk,
        label: `Alice ${index + 1}`,
        scopes: ['signing-review'],
        requestedAt: T0
      })
      const device = await enrollDevice({ account: 'alice', code, reviewed: true, now: T0 + index })
      if (index === 2) {
        await revokeDevice({ account: 'alice', deviceId: device.id, reason: 'Test revoke', now: T0 + 10 })
      }
    }

    const bobPair = await generateDeviceKeypair()
    const bobCode = exportEnrollmentCode({
      publicKeyJwk: bobPair.publicKeyJwk,
      label: 'Bob phone',
      scopes: ['kit-sync'],
      requestedAt: T0
    })
    await enrollDevice({ account: 'bob', code: bobCode, reviewed: true, now: T0 })

    expect(deviceTrustSummary({ account: 'alice' })).toEqual({ trusted: 2, revoked: 1, total: 3 })
    expect(deviceTrustSummary({ account: '@Alice' })).toEqual({ trusted: 2, revoked: 1, total: 3 })
    expect(deviceTrustSummary({ account: 'bob' })).toEqual({ trusted: 1, revoked: 0, total: 1 })
    expect(deviceTrustSummary({ account: 'local' })).toEqual({ trusted: 0, revoked: 0, total: 0 })
    expect(deviceTrustSummary()).toEqual({ trusted: 0, revoked: 0, total: 0 })
    expect(loadDeviceTrust({ account: 'nobody' }).devices).toEqual([])
    expect(codeOfError(() => loadDeviceTrust({ account: 'bad name!' }))).toBe('invalid-account')
  })
})
