// Local cross-device pairing over a two-way QR exchange.
//
// The new device creates an ephemeral P-256 ECDH keypair and shows only its
// public key plus a short verification code. The existing device scans that
// request, derives a one-time AES-GCM key, encrypts a scope-specific payload
// and shows the ciphertext as a reply QR. The new device decrypts with its
// ephemeral private key, which is discarded after a successful accept.
//
// Nothing is sent to a server. The transcript binds the scope, pairing id,
// both public keys and the public context with HKDF info and AES-GCM AAD, so
// a code cannot be moved between accounts, blogs or scopes. The verification
// code is for visual comparison on the two screens; it is not an
// authentication secret.

import { isValidHiveAccountName } from './blog/blogHost'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const PAIRING_VERSION = 1
export const PAIRING_REQUEST_TYPE = 'bpr1'
export const PAIRING_RESPONSE_TYPE = 'bps1'
export const PAIRING_SCOPES = ['vault', 'smartlock']
const SCOPE_SET = new Set(PAIRING_SCOPES)
const P256_PREFIX = 'p256:'
const P256_BYTES = 65
const ID_BYTES = 16
const IV_BYTES = 12
const GCM_TAG_BYTES = 16
const MAX_CODE_LENGTH = 16384

export class PairingError extends Error {
  constructor (code, message, options = {}) {
    super(message)
    this.name = 'PairingError'
    this.code = code
    if (options.cause) this.cause = options.cause
  }
}

function subtle () {
  const api = globalThis.crypto && globalThis.crypto.subtle
  if (!api) throw new PairingError('unavailable', 'WebCrypto is not available in this browser.')
  return api
}

function randomBytes (length) {
  const api = globalThis.crypto
  if (!api || typeof api.getRandomValues !== 'function') {
    throw new PairingError('unavailable', 'A secure random source is not available in this browser.')
  }
  const bytes = new Uint8Array(length)
  api.getRandomValues(bytes)
  return bytes
}

function toBase64Url (value) {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value)
  let binary = ''
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url (value, label = 'pairing data') {
  const text = String(value || '')
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) {
    throw new PairingError('invalid-code', `The ${label} is not valid base64url data.`)
  }
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') +
    '='.repeat((4 - (text.length % 4)) % 4)
  let binary
  try {
    binary = atob(padded)
  } catch (error) {
    throw new PairingError('invalid-code', `The ${label} is not valid base64url data.`, { cause: error })
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function bytesEqual (left, right) {
  if (!left || !right || left.length !== right.length) return false
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false
  }
  return true
}

function normalizeName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function requireHiveName (value, label) {
  const name = normalizeName(value)
  if (!isValidHiveAccountName(name)) {
    throw new PairingError('invalid-context', `${label} must be a valid Hive account name.`)
  }
  return name
}

/** Normalise and validate the public context bound into the pairing transcript. */
export function normalizePairingContext (scope, context = {}) {
  if (!SCOPE_SET.has(scope)) {
    throw new PairingError('invalid-code', 'This pairing code has an unknown purpose.')
  }
  if (!context || typeof context !== 'object' || Array.isArray(context)) {
    throw new PairingError('invalid-code', 'This pairing code is missing its account details.')
  }
  if (scope === 'vault') {
    return {
      blog: requireHiveName(context.blog, 'The blog account'),
      account: requireHiveName(context.account, 'The reader account')
    }
  }
  return {
    username: requireHiveName(context.username, 'The Hive account')
  }
}

function normalizeId (value) {
  const id = String(value || '')
  if (!id) throw new PairingError('invalid-code', 'This pairing code is missing its session id.')
  const bytes = fromBase64Url(id, 'pairing session id')
  if (bytes.length !== ID_BYTES) {
    throw new PairingError('invalid-code', 'This pairing code has an invalid session id.')
  }
  return toBase64Url(bytes)
}

function normalizePublicKey (value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text.startsWith(P256_PREFIX)) {
    throw new PairingError('invalid-code', 'This pairing code has an invalid device key.')
  }
  const bytes = fromBase64Url(text.slice(P256_PREFIX.length), 'device key')
  if (bytes.length !== P256_BYTES || bytes[0] !== 0x04) {
    throw new PairingError('invalid-code', 'This pairing code has an invalid device key.')
  }
  return P256_PREFIX + toBase64Url(bytes)
}

function normalizeSealed (value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new PairingError('invalid-code', 'This pairing reply is missing its encrypted payload.')
  }
  const iv = fromBase64Url(value.iv, 'pairing IV')
  const ct = fromBase64Url(value.ct, 'encrypted payload')
  if (iv.length !== IV_BYTES || ct.length < GCM_TAG_BYTES + 1) {
    throw new PairingError('invalid-code', 'This pairing reply has an invalid encrypted payload.')
  }
  return { iv: toBase64Url(iv), ct: toBase64Url(ct) }
}

function parseCode (input) {
  if (input && typeof input === 'object' && !Array.isArray(input)) return input
  if (typeof input !== 'string') {
    throw new PairingError('invalid-code', 'Scan or paste a Banksia pairing code.')
  }
  const text = input.trim()
  if (!text || text.length > MAX_CODE_LENGTH) {
    throw new PairingError('invalid-code', 'Scan or paste a Banksia pairing code.')
  }
  try {
    const value = JSON.parse(text)
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new PairingError('invalid-code', 'This is not a Banksia pairing code.')
    }
    return value
  } catch (error) {
    if (error instanceof PairingError) throw error
    throw new PairingError('invalid-code', 'This is not a Banksia pairing code.', { cause: error })
  }
}

/** Parse and validate a pairing request from a scanned or pasted code. */
export function readPairingRequest (input) {
  const raw = parseCode(input)
  if (raw.t !== PAIRING_REQUEST_TYPE || Number(raw.v) !== PAIRING_VERSION) {
    throw new PairingError('invalid-code', 'This is not a Banksia pairing request.')
  }
  if (!SCOPE_SET.has(raw.s)) {
    throw new PairingError('invalid-code', 'This pairing code has an unknown purpose.')
  }
  return {
    t: PAIRING_REQUEST_TYPE,
    v: PAIRING_VERSION,
    s: raw.s,
    id: normalizeId(raw.id),
    pk: normalizePublicKey(raw.pk),
    c: normalizePairingContext(raw.s, raw.c)
  }
}

function readPairingResponse (input) {
  const raw = parseCode(input)
  if (raw.t !== PAIRING_RESPONSE_TYPE || Number(raw.v) !== PAIRING_VERSION) {
    throw new PairingError('invalid-code', 'This is not a Banksia pairing reply code.')
  }
  if (!SCOPE_SET.has(raw.s)) {
    throw new PairingError('invalid-code', 'This pairing reply has an unknown purpose.')
  }
  return {
    t: PAIRING_RESPONSE_TYPE,
    v: PAIRING_VERSION,
    s: raw.s,
    id: normalizeId(raw.id),
    epk: normalizePublicKey(raw.epk),
    sealed: normalizeSealed(raw.sealed)
  }
}

function canonicalJson (value) {
  if (value === null) return 'null'
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new PairingError('invalid-input', 'Pairing data contains a non-finite number.')
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return '[' + value.map(item => canonicalJson(item)).join(',') + ']'
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).filter(key => value[key] !== undefined).sort()
    return '{' + keys.map(key => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}'
  }
  throw new PairingError('invalid-input', 'Pairing data is not serializable.')
}

function transcript (scope, id, targetPk, sourceEpk, context) {
  return `banksia.pair.v1|${scope}|${id}|${targetPk}|${sourceEpk}|${canonicalJson(context)}`
}

function requestCodeTranscript (request) {
  return `banksia.pair.v1|code|${request.s}|${request.id}|${request.pk}|${canonicalJson(request.c)}`
}

function publicKeyBytes (value) {
  const normalized = normalizePublicKey(value)
  return fromBase64Url(normalized.slice(P256_PREFIX.length), 'device key')
}

async function generateEphemeralKeyPair () {
  try {
    const pair = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])
    const raw = new Uint8Array(await subtle().exportKey('raw', pair.publicKey))
    return {
      privateKey: pair.privateKey,
      publicKeyB64: P256_PREFIX + toBase64Url(raw)
    }
  } catch (error) {
    throw new PairingError('unavailable', 'This browser could not create a pairing key.', { cause: error })
  }
}

async function derivePairingKey ({ privateKey, peerPublicKey, scope, id, targetPk, sourceEpk, context }) {
  let publicKey
  try {
    publicKey = await subtle().importKey(
      'raw',
      publicKeyBytes(peerPublicKey),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    )
  } catch (error) {
    throw new PairingError('invalid-code', 'The other device key in this pairing code is not valid.', { cause: error })
  }
  let shared
  try {
    shared = new Uint8Array(await subtle().deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256))
  } catch (error) {
    throw new PairingError('decrypt-failed', 'This code could not be matched to the pairing session. Start again.', { cause: error })
  }
  const salt = encoder.encode(`banksia.pair.v1|salt|${scope}|${id}`)
  const info = encoder.encode(`banksia.pair.v1|seal|${transcript(scope, id, targetPk, sourceEpk, context)}`)
  try {
    const material = await subtle().importKey('raw', shared, 'HKDF', false, ['deriveKey'])
    return await subtle().deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt, info },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    )
  } catch (error) {
    throw new PairingError('unavailable', 'The pairing key could not be derived.', { cause: error })
  }
}

function payloadAad (scope, id, targetPk, sourceEpk, context) {
  return encoder.encode(`banksia.pair.v1|payload|${transcript(scope, id, targetPk, sourceEpk, context)}`)
}

async function sealPairingPayload ({ key, payload, scope, id, targetPk, sourceEpk, context }) {
  const iv = randomBytes(IV_BYTES)
  const plaintext = encoder.encode(canonicalJson(payload))
  try {
    const ciphertext = new Uint8Array(await subtle().encrypt(
      { name: 'AES-GCM', iv, additionalData: payloadAad(scope, id, targetPk, sourceEpk, context), tagLength: 128 },
      key,
      plaintext
    ))
    return { iv: toBase64Url(iv), ct: toBase64Url(ciphertext) }
  } catch (error) {
    throw new PairingError('encrypt-failed', 'The pairing reply could not be encrypted.', { cause: error })
  }
}

async function openPairingPayload ({ key, sealed, scope, id, targetPk, sourceEpk, context }) {
  const iv = fromBase64Url(sealed.iv, 'pairing IV')
  const ciphertext = fromBase64Url(sealed.ct, 'encrypted payload')
  let plaintext
  try {
    plaintext = new Uint8Array(await subtle().decrypt(
      { name: 'AES-GCM', iv, additionalData: payloadAad(scope, id, targetPk, sourceEpk, context), tagLength: 128 },
      key,
      ciphertext
    ))
  } catch (error) {
    throw new PairingError(
      'decrypt-failed',
      'This reply code could not be decrypted. Scan the reply from the device you are pairing with.',
      { cause: error }
    )
  }
  try {
    const parsed = JSON.parse(decoder.decode(plaintext))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object')
    }
    return parsed
  } catch (error) {
    throw new PairingError('invalid-payload', 'The pairing reply did not contain valid data.', { cause: error })
  }
}

/** Six-digit code derived from the request; format it with `formatPairingCode`. */
export async function pairingCode (requestInput) {
  const request = readPairingRequest(requestInput)
  try {
    const digest = new Uint8Array(await subtle().digest('SHA-256', encoder.encode(requestCodeTranscript(request))))
    const value = ((digest[0] << 24) | (digest[1] << 16) | (digest[2] << 8) | digest[3]) >>> 0
    return String(value % 1000000).padStart(6, '0')
  } catch (error) {
    throw new PairingError('unavailable', 'The pairing verification code could not be created.', { cause: error })
  }
}

export function formatPairingCode (code) {
  const digits = String(code || '').replace(/\D/g, '').padStart(6, '0').slice(0, 6)
  return digits.slice(0, 3) + ' ' + digits.slice(3)
}

/**
 * Start the new-device side of a pairing. The returned session keeps the
 * ephemeral private key in closure memory until `accept` succeeds or
 * `dispose` is called. `accept` can be retried after an unrelated scan.
 */
export async function createPairingTarget ({ scope, context } = {}) {
  if (!SCOPE_SET.has(scope)) {
    throw new PairingError('invalid-code', 'This pairing session has an unknown purpose.')
  }
  const normalizedContext = normalizePairingContext(scope, context)
  const pair = await generateEphemeralKeyPair()
  const id = toBase64Url(randomBytes(ID_BYTES))
  const request = {
    t: PAIRING_REQUEST_TYPE,
    v: PAIRING_VERSION,
    s: scope,
    id,
    pk: pair.publicKeyB64,
    c: normalizedContext
  }
  const code = await pairingCode(request)
  let privateKey = pair.privateKey
  let settled = false
  let inFlight = false

  return {
    request,
    requestEncoded: JSON.stringify(request),
    code,
    get active () {
      return !settled && Boolean(privateKey)
    },
    async accept (responseInput) {
      if (settled || !privateKey || inFlight) {
        throw new PairingError('used', 'This pairing session has already finished. Start again to pair another device.')
      }
      const activeKey = privateKey
      inFlight = true
      try {
        const response = readPairingResponse(responseInput)
        if (response.s !== scope || response.id !== id) {
          throw new PairingError('mismatch', 'This reply is for a different pairing session. Scan the reply from the device you are pairing with.')
        }
        const key = await derivePairingKey({
          privateKey: activeKey,
          peerPublicKey: response.epk,
          scope,
          id,
          targetPk: pair.publicKeyB64,
          sourceEpk: response.epk,
          context: normalizedContext
        })
        const payload = await openPairingPayload({
          key,
          sealed: response.sealed,
          scope,
          id,
          targetPk: pair.publicKeyB64,
          sourceEpk: response.epk,
          context: normalizedContext
        })
        if (settled || privateKey !== activeKey) {
          throw new PairingError('used', 'This pairing session has already finished. Start again to pair another device.')
        }
        if (Number(payload.v) !== PAIRING_VERSION || payload.scope !== scope) {
          throw new PairingError('invalid-payload', 'The pairing reply did not match this Banksia feature.')
        }
        privateKey = null
        settled = true
        return payload
      } finally {
        inFlight = false
      }
    },
    dispose () {
      privateKey = null
      settled = true
    }
  }
}

/**
 * Encrypt a scope payload to the device that made the request. The caller
 * should show the request's verification code and get explicit confirmation
 * before calling this with real secrets.
 */
export async function buildPairingResponse (requestInput, payload) {
  const request = readPairingRequest(requestInput)
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Number(payload.v) !== PAIRING_VERSION || payload.scope !== request.s) {
    throw new PairingError('invalid-payload', 'The pairing reply payload does not match this request.')
  }
  if (request.s === 'vault') {
    if (normalizeName(payload.blog) !== request.c.blog || normalizeName(payload.account) !== request.c.account) {
      throw new PairingError('invalid-payload', 'The pairing reply payload is for a different blog or reader account.')
    }
  } else if (normalizeName(payload.username) !== request.c.username) {
    throw new PairingError('invalid-payload', 'The pairing reply payload is for a different Hive account.')
  }
  const source = await generateEphemeralKeyPair()
  const key = await derivePairingKey({
    privateKey: source.privateKey,
    peerPublicKey: request.pk,
    scope: request.s,
    id: request.id,
    targetPk: request.pk,
    sourceEpk: source.publicKeyB64,
    context: request.c
  })
  const sealed = await sealPairingPayload({
    key,
    payload,
    scope: request.s,
    id: request.id,
    targetPk: request.pk,
    sourceEpk: source.publicKeyB64,
    context: request.c
  })
  const response = {
    t: PAIRING_RESPONSE_TYPE,
    v: PAIRING_VERSION,
    s: request.s,
    id: request.id,
    epk: source.publicKeyB64,
    sealed
  }
  return { response, encoded: JSON.stringify(response) }
}

export { bytesEqual as pairingBytesEqual }
