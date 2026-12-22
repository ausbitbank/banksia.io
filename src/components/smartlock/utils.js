import sjcl from 'sjcl'
import base58 from 'bs58'
import { ignoreError } from 'src/utils/bestEffort'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

// PBKDF2-HMAC-SHA256 rounds for new ciphertexts. WebCrypto runs this in native
// code, so new records use OWASP's 600k recommendation instead of the 310k that
// pure-JS SJCL made affordable. Existing records keep the count embedded in
// their envelope until they are upgraded after a successful unlock.
export const KDF_ITERATIONS = 600000
export const ENVELOPE_VERSION = 2
export const ENVELOPE_ALG = 'PBKDF2-SHA256-A256GCM'
export const ENVELOPE_AAD_PREFIX = 'banksia.smartlock.key.v1'

const SALT_BYTES = 16
const IV_BYTES = 12
const GCM_TAG_BYTES = 16
const MIN_ITERATIONS = 10000
const MAX_ITERATIONS = 5000000

function subtle () {
  const api = globalThis.crypto && globalThis.crypto.subtle
  if (!api) throw new Error('WebCrypto is not available in this browser.')
  return api
}

function randomBytes (length) {
  const api = globalThis.crypto
  if (!api || typeof api.getRandomValues !== 'function') {
    throw new Error('A secure random source is not available in this browser.')
  }
  const bytes = new Uint8Array(length)
  api.getRandomValues(bytes)
  return bytes
}

function toBase64Url (bytes) {
  let binary = ''
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url (value) {
  const text = String(value || '')
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) {
    throw new Error('The SmartLock key record is not valid.')
  }
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') +
    '='.repeat((4 - (text.length % 4)) % 4)
  let binary
  try {
    binary = atob(padded)
  } catch {
    throw new Error('The SmartLock key record is not valid.')
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function aadFor (role) {
  const normalized = typeof role === 'string' ? role.trim().toLowerCase() : ''
  return encoder.encode(ENVELOPE_AAD_PREFIX + (normalized ? '|' + normalized : ''))
}

function parseStoredRecord (secured) {
  const original = String(secured || '')
  if (!original) return { text: '', parsed: null, legacy: false }

  let text = original
  try {
    text = decoder.decode(base58.decode(original))
  } catch { ignoreError() }

  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return { text, parsed: null, legacy: false }
  }

  return {
    text,
    parsed,
    legacy: Boolean(parsed && parsed.cipher === 'aes' && parsed.mode === 'ccm')
  }
}

/** True when a stored record is a legacy SJCL AES-CCM envelope. */
export function isLegacyRecord (secured) {
  return parseStoredRecord(secured).legacy
}

/** True when a string is a SmartLock cipher envelope, not plaintext key material. */
export function isEncryptedRecord (secured) {
  const record = parseStoredRecord(secured)
  if (!record.parsed) return false
  if (record.legacy) return Number(record.parsed.iter) >= MIN_ITERATIONS
  return isWebCryptoEnvelope(record.parsed)
}

function isWebCryptoEnvelope (value) {
  return Boolean(
    value &&
    Number(value.v) === ENVELOPE_VERSION &&
    value.alg === ENVELOPE_ALG &&
    value.kdf &&
    value.kdf.name === 'PBKDF2' &&
    value.kdf.hash === 'SHA-256'
  )
}

async function deriveAesKey (password, salt, iterations) {
  const material = await subtle().importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  return subtle().deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

/**
 * Encrypt one SmartLock key with PBKDF2-SHA256 + AES-256-GCM.
 *
 * `role` binds the ciphertext to the stored permission slot, so a posting blob
 * cannot be swapped into the active slot. The result stays a base58 string, the
 * same storage shape used by legacy records.
 */
export async function encryptKey (key, password, { role = '' } = {}) {
  if (typeof key !== 'string' || !key) throw new Error('A SmartLock key is required.')
  if (typeof password !== 'string' || !password) throw new Error('A SmartLock password is required.')

  const salt = randomBytes(SALT_BYTES)
  const iv = randomBytes(IV_BYTES)
  const aesKey = await deriveAesKey(password, salt, KDF_ITERATIONS)
  const ciphertext = await subtle().encrypt(
    { name: 'AES-GCM', iv, additionalData: aadFor(role), tagLength: 128 },
    aesKey,
    encoder.encode(key)
  )

  return base58.encode(encoder.encode(JSON.stringify({
    v: ENVELOPE_VERSION,
    alg: ENVELOPE_ALG,
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: KDF_ITERATIONS,
      salt: toBase64Url(salt)
    },
    iv: toBase64Url(iv),
    ct: toBase64Url(new Uint8Array(ciphertext))
  })))
}

/**
 * Decrypt a SmartLock key record.
 *
 * New WebCrypto envelopes use the role-bound AAD. Records written by older
 * builds are SJCL AES-CCM envelopes with their own KDF parameters and are still
 * accepted so an upgrade never locks a reader out.
 */
export async function decryptKey (secured, password, { role = '' } = {}) {
  if (typeof password !== 'string' || !password) throw new Error('A SmartLock password is required.')

  const record = parseStoredRecord(secured)
  if (!record.parsed) throw new Error('The SmartLock key record is not valid.')
  if (record.legacy) return sjcl.decrypt(password, record.text)

  if (!isWebCryptoEnvelope(record.parsed)) {
    throw new Error('The SmartLock key record uses an unsupported format.')
  }

  const iterations = Number(record.parsed.kdf.iterations)
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    throw new Error('The SmartLock key record has invalid KDF parameters.')
  }

  const salt = fromBase64Url(record.parsed.kdf.salt)
  const iv = fromBase64Url(record.parsed.iv)
  const ciphertext = fromBase64Url(record.parsed.ct)
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || ciphertext.length < GCM_TAG_BYTES) {
    throw new Error('The SmartLock key record is not valid.')
  }

  const aesKey = await deriveAesKey(password, salt, iterations)
  let plaintext
  try {
    plaintext = await subtle().decrypt(
      { name: 'AES-GCM', iv, additionalData: aadFor(role), tagLength: 128 },
      aesKey,
      ciphertext
    )
  } catch (error) {
    throw new Error('The SmartLock password is incorrect or the key record is damaged.', { cause: error })
  }

  return decoder.decode(plaintext)
}
