// WebAuthn PRF helpers shared by SmartLock and Banksia Vault.
//
// A passkey's PRF extension turns a fixed per-credential salt into a stable
// 32-byte secret. That secret never leaves the authenticator as key material:
// we expand it with HKDF into a non-extractable AES-GCM key used to wrap the
// app's own random data keys. The wrapped records are bound to their purpose
// with authenticated additional data so a blob cannot be moved between
// accounts, roles or credentials.

const encoder = new TextEncoder()

export const DEFAULT_RP_NAME = 'Banksia'
export const DEFAULT_HKDF_INFO = 'banksia.passkey.kek.v1'
const IV_BYTES = 12
const GCM_TAG_BYTES = 16
const MIN_PRF_BYTES = 16

export class PasskeyError extends Error {
  constructor (code, message, options = {}) {
    super(message)
    this.name = 'PasskeyError'
    this.code = code
    if (options.cause) this.cause = options.cause
  }
}

function subtle () {
  const api = globalThis.crypto && globalThis.crypto.subtle
  if (!api) throw new PasskeyError('unavailable', 'WebCrypto is not available in this browser.')
  return api
}

function webAuthn () {
  const credentials = globalThis.navigator && globalThis.navigator.credentials
  const PublicKeyCredentialCtor = globalThis.PublicKeyCredential ||
    (globalThis.window && globalThis.window.PublicKeyCredential)
  if (!credentials || typeof credentials.create !== 'function' || typeof credentials.get !== 'function' || !PublicKeyCredentialCtor) {
    throw new PasskeyError('unavailable', 'Passkeys are not available in this browser.')
  }
  return credentials
}

export function isPasskeySupported () {
  try {
    webAuthn()
    if (!globalThis.crypto || !globalThis.crypto.subtle) return false
    if (typeof globalThis.crypto.getRandomValues !== 'function') return false
    return true
  } catch {
    return false
  }
}

export function randomBytes (length) {
  const api = globalThis.crypto
  if (!api || typeof api.getRandomValues !== 'function') {
    throw new PasskeyError('unavailable', 'A secure random source is not available in this browser.')
  }
  const bytes = new Uint8Array(length)
  api.getRandomValues(bytes)
  return bytes
}

export function toBase64Url (value) {
  const bytes = toBytes(value)
  let binary = ''
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromBase64Url (value) {
  const text = String(value || '')
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) {
    throw new PasskeyError('invalid-input', 'The passkey record contains invalid base64url data.')
  }
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') +
    '='.repeat((4 - (text.length % 4)) % 4)
  let binary
  try {
    binary = atob(padded)
  } catch (error) {
    throw new PasskeyError('invalid-input', 'The passkey record contains invalid base64url data.', { cause: error })
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function toBytes (value) {
  if (value instanceof Uint8Array) return value
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  if (Array.isArray(value)) return Uint8Array.from(value)
  throw new PasskeyError('invalid-input', 'Expected bytes for passkey data.')
}

function normalizeBytes (value, label) {
  if (typeof value === 'string') return fromBase64Url(value)
  try {
    return toBytes(value)
  } catch (error) {
    throw new PasskeyError('invalid-input', `${label} must be bytes.`, { cause: error })
  }
}

function rpHost () {
  return (globalThis.location && globalThis.location.hostname) || 'localhost'
}

/** Expand a passkey PRF output into a non-extractable AES-GCM wrapping key. */
export async function deriveKekFromPrf ({ prfOutput, prfSalt, info = DEFAULT_HKDF_INFO }) {
  const output = normalizeBytes(prfOutput, 'The passkey PRF output')
  if (output.length < MIN_PRF_BYTES) {
    throw new PasskeyError('prf-unavailable', 'The passkey did not provide a usable PRF output.')
  }
  const salt = normalizeBytes(prfSalt, 'The passkey PRF salt')
  if (!salt.length) {
    throw new PasskeyError('invalid-input', 'The passkey PRF salt is missing.')
  }
  const material = await subtle().importKey('raw', output, 'HKDF', false, ['deriveKey'])
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: encoder.encode(info) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

/** AES-256-GCM seal with a 12-byte IV and base64url fields. */
export async function sealWithKey (key, plaintext, aadText) {
  const data = typeof plaintext === 'string' ? encoder.encode(plaintext) : toBytes(plaintext)
  const iv = randomBytes(IV_BYTES)
  const aad = encoder.encode(String(aadText || ''))
  const cipher = await subtle().encrypt(
    { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
    key,
    data
  )
  return { iv: toBase64Url(iv), ct: toBase64Url(new Uint8Array(cipher)) }
}

/** Open a seal produced by sealWithKey. A wrong key or altered AAD fails closed. */
export async function openWithKey (key, sealed, aadText) {
  if (!sealed || typeof sealed.iv !== 'string' || typeof sealed.ct !== 'string') {
    throw new PasskeyError('invalid-input', 'The passkey-wrapped record is not valid.')
  }
  const iv = fromBase64Url(sealed.iv)
  const ciphertext = fromBase64Url(sealed.ct)
  if (iv.length !== IV_BYTES || ciphertext.length < GCM_TAG_BYTES) {
    throw new PasskeyError('invalid-input', 'The passkey-wrapped record is not valid.')
  }
  let plaintext
  try {
    plaintext = await subtle().decrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(String(aadText || '')), tagLength: 128 },
      key,
      ciphertext
    )
  } catch (error) {
    throw new PasskeyError('decrypt-failed', 'The passkey could not decrypt this record. Try again or use your password.', { cause: error })
  }
  return new Uint8Array(plaintext)
}

function prfResults (credential) {
  const results = credential && typeof credential.getClientExtensionResults === 'function'
    ? credential.getClientExtensionResults()
    : null
  return (results && results.prf) || null
}

function extractPrfOutput (credential) {
  const prf = prfResults(credential)
  const first = prf && prf.results && prf.results.first
  if (!first) return null
  const bytes = toBytes(first)
  return bytes.length >= MIN_PRF_BYTES ? bytes : null
}

function mapWebAuthnError (error, action) {
  if (error instanceof PasskeyError) return error
  const name = error && error.name
  if (name === 'NotAllowedError' || name === 'AbortError') {
    return new PasskeyError(
      'cancelled',
      action === 'create' ? 'Passkey creation was cancelled.' : 'Passkey authentication was cancelled.',
      { cause: error }
    )
  }
  if (name === 'InvalidStateError') {
    return new PasskeyError(
      'not-found',
      action === 'create'
        ? 'A passkey for this account already exists on this device. Try unlocking with it instead.'
        : 'This passkey is not available on this device.',
      { cause: error }
    )
  }
  if (name === 'SecurityError' || name === 'NotSupportedError') {
    return new PasskeyError(
      'unsupported',
      'Passkeys are not available for this site. Check the domain and try again, or use your password.',
      { cause: error }
    )
  }
  return new PasskeyError(
    'failed',
    action === 'create' ? 'The passkey could not be created. Try again or use your password.' : 'The passkey could not be verified. Try again or use your password.',
    { cause: error }
  )
}

const PASSKEY_TRANSPORTS = new Set('usb nfc ble internal hybrid'.split(' '))
const MAX_DISPLAY_NAME = 64

function cleanTransports (value) {
  if (!Array.isArray(value)) return []
  return value.filter(item => typeof item === 'string' && PASSKEY_TRANSPORTS.has(item))
}

function bytesEqual (left, right) {
  if (left.length !== right.length) return false
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false
  }
  return true
}

function normalizeAssertionCredential (item) {
  const credentialId = String((item && item.credentialId) || '').trim()
  if (!credentialId) {
    throw new PasskeyError('invalid-input', 'The passkey credential id is missing.')
  }
  if (!item || !item.prfSalt) {
    throw new PasskeyError('invalid-input', 'The passkey record is missing its PRF salt.')
  }
  let credentialIdBytes
  try {
    credentialIdBytes = fromBase64Url(credentialId)
  } catch (error) {
    throw new PasskeyError('invalid-input', 'The passkey credential id is not valid.', { cause: error })
  }
  const salt = normalizeBytes(item.prfSalt, 'The passkey PRF salt')
  if (!salt.length) {
    throw new PasskeyError('invalid-input', 'The passkey PRF salt is missing.')
  }
  return {
    credentialId,
    credentialIdBytes,
    salt,
    transports: cleanTransports(item.transports)
  }
}

function assertionCredentialOptions ({ credentialId = '', prfSalt, transports = [], credentials }) {
  if (Array.isArray(credentials)) {
    if (!credentials.length) {
      throw new PasskeyError('invalid-input', 'No passkeys are enrolled for this record.')
    }
    const resolved = credentials.map(normalizeAssertionCredential)
    if (new Set(resolved.map(item => item.credentialId)).size !== resolved.length) {
      throw new PasskeyError('invalid-input', 'The passkey record contains duplicate credentials.')
    }
    return resolved
  }
  if (credentialId && typeof credentialId !== 'string') {
    throw new PasskeyError('invalid-input', 'The passkey credential id is not valid.')
  }
  if (!prfSalt) throw new PasskeyError('invalid-input', 'The passkey record is missing its PRF salt.')
  if (!credentialId) {
    const salt = normalizeBytes(prfSalt, 'The passkey PRF salt')
    if (!salt.length) {
      throw new PasskeyError('invalid-input', 'The passkey PRF salt is missing.')
    }
    return [{
      credentialId: '',
      credentialIdBytes: new Uint8Array(0),
      salt,
      transports: cleanTransports(transports)
    }]
  }
  return [normalizeAssertionCredential({ credentialId, prfSalt, transports })]
}

function assertionExtensions (options) {
  if (options.length === 1) {
    return { prf: { eval: { first: options[0].salt } } }
  }
  // A shared salt lets simple PRF implementations evaluate `eval` for
  // whichever allowCredentials entry the user picks. Mixed legacy salts use
  // the per-credential form.
  if (options.every(option => bytesEqual(option.salt, options[0].salt))) {
    return { prf: { eval: { first: options[0].salt } } }
  }
  const evalByCredential = {}
  for (const option of options) {
    evalByCredential[option.credentialId] = { first: option.salt }
  }
  return { prf: { evalByCredential } }
}

async function assertPrf ({ credentialId = '', prfSalt, transports = [], credentials: credentialList, rpId } = {}) {
  const credentials = webAuthn()
  const options = assertionCredentialOptions({
    credentialId,
    prfSalt,
    transports,
    credentials: credentialList
  })
  const allowCredentials = options.some(option => option.credentialId)
    ? options.map(option => ({
        type: 'public-key',
        id: option.credentialIdBytes,
        ...(option.transports.length ? { transports: option.transports } : {})
      }))
    : undefined
  const publicKey = {
    challenge: randomBytes(32),
    rpId: rpId || rpHost(),
    ...(allowCredentials ? { allowCredentials } : {}),
    userVerification: 'required',
    timeout: 60000,
    extensions: assertionExtensions(options)
  }

  let credential
  try {
    credential = await credentials.get({ publicKey })
  } catch (error) {
    throw mapWebAuthnError(error, 'get')
  }
  if (!credential) throw new PasskeyError('failed', 'The passkey did not return a credential.')

  const returnedId = toBase64Url(new Uint8Array(credential.rawId))
  const restricted = options.some(option => option.credentialId)
  if (restricted && !options.some(option => option.credentialId === returnedId)) {
    throw new PasskeyError(
      'mismatch',
      options.length === 1
        ? 'A different passkey was returned. Try again with the enrolled passkey.'
        : 'That passkey is not enrolled for this record. Try an enrolled passkey.'
    )
  }
  const prf = prfResults(credential)
  if (prf && prf.enabled === false) {
    throw new PasskeyError('prf-unavailable', 'This passkey does not support the PRF extension. Try a different browser or use your password.')
  }
  const prfOutput = extractPrfOutput(credential)
  if (!prfOutput) {
    throw new PasskeyError('prf-unavailable', 'This passkey did not provide a PRF output. Try a different browser or use your password.')
  }
  return { credentialId: returnedId, prfOutput }
}

/**
 * Create a resident passkey and return its credential id plus a fresh PRF
 * output. A caller that already enrolled a credential for the same record may
 * pass that record's PRF salt so every slot can unlock with one `eval`.
 */
export async function registerPrfCredential ({
  username,
  label = '',
  displayName = '',
  prfSalt,
  rpName = DEFAULT_RP_NAME,
  rpId
} = {}) {
  const name = String(username || '').trim()
  if (!name) throw new PasskeyError('invalid-input', 'A username is required to create a passkey.')
  const credentials = webAuthn()
  const saltBytes = prfSalt === undefined || prfSalt === null || prfSalt === ''
    ? randomBytes(32)
    : normalizeBytes(prfSalt, 'The passkey PRF salt')
  if (!saltBytes.length) {
    throw new PasskeyError('invalid-input', 'The passkey PRF salt is missing.')
  }
  const resolvedRpId = rpId || rpHost()
  const shownName = String(displayName || name).trim().slice(0, MAX_DISPLAY_NAME) || name.slice(0, MAX_DISPLAY_NAME)
  const publicKey = {
    challenge: randomBytes(32),
    rp: { name: rpName, id: resolvedRpId },
    user: {
      id: randomBytes(32),
      name,
      displayName: shownName
    },
    pubKeyCredParams: [
      { type: 'public-key', alg: -7 },
      { type: 'public-key', alg: -257 }
    ],
    authenticatorSelection: {
      residentKey: 'required',
      requireResidentKey: true,
      userVerification: 'required'
    },
    timeout: 60000,
    attestation: 'none',
    extensions: {
      prf: {
        eval: { first: saltBytes }
      }
    }
  }

  let created
  try {
    created = await credentials.create({ publicKey })
  } catch (error) {
    throw mapWebAuthnError(error, 'create')
  }
  if (!created) throw new PasskeyError('failed', 'The passkey was not created.')
  const credentialId = toBase64Url(new Uint8Array(created.rawId))
  const transports = cleanTransports(
    typeof created.response?.getTransports === 'function'
      ? created.response.getTransports()
      : []
  )
  const prf = prfResults(created)
  if (prf && prf.enabled === false) {
    throw new PasskeyError('prf-unavailable', 'This passkey does not support the PRF extension. Try a different browser or use your password.')
  }
  let prfOutput = extractPrfOutput(created)
  if (!prfOutput) {
    // Some authenticators evaluate PRF only on an assertion, not during
    // creation. Ask once with the same salt before deciding it is unsupported.
    const asserted = await assertPrf({ credentialId, prfSalt: saltBytes, transports, rpId: resolvedRpId })
    prfOutput = asserted.prfOutput
  }
  return {
    credentialId,
    prfSalt: toBase64Url(saltBytes),
    prfOutput,
    transports,
    label: String(label || '').trim() || 'Passkey on this device'
  }
}

/**
 * Authenticate with one credential id or let the browser choose any of
 * several enrolled credentials. The returned credential id identifies the
 * matching stored slot; PRF output is evaluated with that slot's salt.
 */
export async function authenticatePrfCredential ({
  credentialId = '',
  prfSalt,
  transports = [],
  credentials,
  rpId
} = {}) {
  if (Array.isArray(credentials)) {
    if (!credentials.length) {
      throw new PasskeyError('invalid-input', 'No passkeys are enrolled for this record.')
    }
    return assertPrf({ credentials, rpId })
  }
  if (credentialId && typeof credentialId !== 'string') {
    throw new PasskeyError('invalid-input', 'The passkey credential id is not valid.')
  }
  if (!prfSalt) throw new PasskeyError('invalid-input', 'The passkey record is missing its PRF salt.')
  return assertPrf({ credentialId, prfSalt, transports, rpId })
}
