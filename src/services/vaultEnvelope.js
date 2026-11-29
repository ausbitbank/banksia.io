// Shared passphrase envelope for Vault at-rest data and relay bundles.
//
// The envelope is PBKDF2-SHA256 (310,000 iterations) + AES-256-GCM. The
// plaintext is canonical JSON. When gzip makes the JSON smaller, the envelope
// carries `comp: "gzip"`; readers that do not know the field fail closed on the
// decrypted bytes rather than returning partial plaintext.
//
// This module is deliberately independent of any one storage key so the creator
// vault and the relay bundle use the exact same format and limits.

import {
  COMPRESSION_GZIP,
  CompressionError,
  DEFAULT_DECOMPRESSED_LIMIT,
  gunzipBytes,
  maybeGzipBytes
} from './compression'
import {
  VaultCryptoError,
  base64UrlDecode,
  base64UrlEncode,
  canonicalJson,
  randomBytes
} from './vaultCrypto'

export const PASSPHRASE_ENVELOPE_ALG = 'PBKDF2-SHA256-A256GCM'
export const DEFAULT_ITERATIONS = 310000
export const PBKDF2_ITERATIONS = DEFAULT_ITERATIONS
export const MIN_ITERATIONS = 10000
export const MAX_ITERATIONS = 5000000
export const PBKDF2_SALT_BYTES = 16
export const GCM_IV_BYTES = 12

const BASE64URL_RE = /^[A-Za-z0-9_-]*$/

// A short-lived cache of derived envelope keys. Reusing the same salt for the
// same vault removes a 310k-iteration PBKDF2 pass from every save. The cache is
// keyed by salt + iterations + a fast SHA-256 digest of the passphrase, so a
// wrong passphrase never hits an entry. Values are non-extractable CryptoKeys.
const KEY_CACHE_LIMIT = 4
const KEY_CACHE_TTL_MS = 5 * 60 * 1000
const keyCache = new Map()

/** Drop every cached derived key. Called when the creator vault locks. */
export function clearPassphraseKeyCache () {
  keyCache.clear()
}

function subtle () {
  const api = globalThis.crypto && globalThis.crypto.subtle
  if (!api) throw new VaultCryptoError('VAULT_UNAVAILABLE', 'WebCrypto is not available in this environment.')
  return api
}

function isPlainObject (value) {
  if (!value || typeof value !== 'object') return false
  if (Object.prototype.toString.call(value) !== '[object Object]') return false
  const proto = Object.getPrototypeOf(value)
  return proto === null || Object.getPrototypeOf(proto) === null
}

function decodeBase64Url (value, label) {
  if (typeof value !== 'string') {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} is missing.`)
  }
  try {
    return base64UrlDecode(value)
  } catch (error) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} is not valid base64url.`, { cause: error })
  }
}

async function deriveRawPassphraseKey (passphrase, salt, iterations) {
  try {
    const material = await subtle().importKey(
      'raw',
      new TextEncoder().encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    )
    return await subtle().deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    )
  } catch (error) {
    throw new VaultCryptoError('VAULT_BAD_PASSPHRASE', 'The envelope key could not be derived.', { cause: error })
  }
}

async function passphraseDigest (passphrase) {
  const digest = await subtle().digest('SHA-256', new TextEncoder().encode(passphrase))
  return base64UrlEncode(digest)
}

async function derivePassphraseKey (passphrase, salt, iterations) {
  const digest = await passphraseDigest(passphrase)
  const id = `${iterations}|${base64UrlEncode(salt)}|${digest}`
  const now = Date.now()
  const cached = keyCache.get(id)
  if (cached && now - cached.at < KEY_CACHE_TTL_MS) return cached.key
  if (cached) keyCache.delete(id)
  const key = await deriveRawPassphraseKey(passphrase, salt, iterations)
  if (keyCache.size >= KEY_CACHE_LIMIT) {
    const oldest = keyCache.keys().next().value
    if (oldest !== undefined) keyCache.delete(oldest)
  }
  keyCache.set(id, { key, at: now })
  return key
}

function normalizeIterations (value) {
  const iterations = Number(value)
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The envelope KDF iteration count is out of range.')
  }
  return iterations
}

/**
 * Parse and validate the common envelope shape.
 *
 * `label` is used in error messages only. Returns the raw object; `alg` and
 * `kdf` are validated before any key derivation.
 */
export function parsePassphraseEnvelope (value, label = 'passphrase') {
  let envelope = value
  if (typeof envelope === 'string') {
    try {
      envelope = JSON.parse(envelope)
    } catch (error) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} envelope is not valid JSON.`, { cause: error })
    }
  }
  if (!isPlainObject(envelope)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} envelope must be an object.`)
  }
  if (envelope.alg !== PASSPHRASE_ENVELOPE_ALG) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `Unsupported ${label} algorithm.`)
  }
  const kdf = envelope.kdf
  if (!isPlainObject(kdf) || kdf.name !== 'PBKDF2' || kdf.hash !== 'SHA-256') {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} KDF parameters are invalid.`)
  }
  normalizeIterations(kdf.iterations)
  if (typeof kdf.salt !== 'string' || !kdf.salt || !BASE64URL_RE.test(kdf.salt.replace(/=+$/, ''))) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} KDF salt is missing.`)
  }
  if (typeof envelope.iv !== 'string' || !envelope.iv) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} envelope is missing iv.`)
  }
  if (typeof envelope.ct !== 'string' || !envelope.ct) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `The ${label} envelope is missing ct.`)
  }
  if (envelope.comp !== undefined && envelope.comp !== null && envelope.comp !== COMPRESSION_GZIP) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `Unsupported ${label} compression.`)
  }
  return envelope
}

async function decompressEnvelopeBytes (bytes, limit) {
  try {
    return await gunzipBytes(bytes, { limit })
  } catch (error) {
    if (error instanceof CompressionError && error.code === 'COMPRESSION_UNAVAILABLE') {
      throw new VaultCryptoError('VAULT_UNAVAILABLE', 'This browser cannot read compressed Vault data.', { cause: error })
    }
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The compressed envelope could not be read.', { cause: error })
  }
}

/**
 * Seal a canonical-JSON payload with a passphrase.
 *
 * Returns `{ alg, comp?, kdf, iv, ct }`. `comp` is only present when gzip made
 * the payload strictly smaller.
 */
export async function sealPassphraseEnvelope (payload, passphrase, aadText, {
  iterations = DEFAULT_ITERATIONS,
  salt = null,
  iv = null,
  compress = true
} = {}) {
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'A passphrase is required.')
  }
  const rounds = normalizeIterations(iterations)
  const saltBytes = salt || randomBytes(PBKDF2_SALT_BYTES)
  const ivBytes = iv || randomBytes(GCM_IV_BYTES)
  const plaintext = new TextEncoder().encode(canonicalJson(payload))
  const packed = compress ? await maybeGzipBytes(plaintext) : { bytes: plaintext, comp: null }
  const key = await derivePassphraseKey(passphrase, saltBytes, rounds)
  let ct
  try {
    ct = new Uint8Array(await subtle().encrypt(
      {
        name: 'AES-GCM',
        iv: ivBytes,
        additionalData: new TextEncoder().encode(aadText),
        tagLength: 128
      },
      key,
      packed.bytes
    ))
  } catch (error) {
    throw new VaultCryptoError('VAULT_TAG', 'The envelope could not be encrypted.', { cause: error })
  }
  return {
    alg: PASSPHRASE_ENVELOPE_ALG,
    ...(packed.comp ? { comp: packed.comp } : {}),
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: rounds,
      salt: base64UrlEncode(saltBytes)
    },
    iv: base64UrlEncode(ivBytes),
    ct: base64UrlEncode(ct)
  }
}

/**
 * Open a passphrase envelope and return the parsed JSON payload.
 *
 * Throws `VAULT_BAD_PASSPHRASE` when the AES-GCM tag fails, `VAULT_BAD_INPUT`
 * for a malformed envelope or non-JSON payload, and `VAULT_UNAVAILABLE` when
 * the browser cannot decompress a compressed envelope.
 */
export async function openPassphraseEnvelope (envelope, passphrase, aadText, {
  maxBytes = DEFAULT_DECOMPRESSED_LIMIT,
  label = 'passphrase'
} = {}) {
  const parsed = parsePassphraseEnvelope(envelope, label)
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'A passphrase is required.')
  }
  const kdf = parsed.kdf
  const iterations = normalizeIterations(kdf.iterations)
  const salt = decodeBase64Url(kdf.salt, 'KDF salt')
  const iv = decodeBase64Url(parsed.iv, 'IV')
  if (iv.length !== GCM_IV_BYTES) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The envelope IV must be 12 bytes.')
  }
  const key = await derivePassphraseKey(passphrase, salt, iterations)

  let plain
  try {
    plain = new Uint8Array(await subtle().decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: new TextEncoder().encode(aadText),
        tagLength: 128
      },
      key,
      decodeBase64Url(parsed.ct, 'ciphertext')
    ))
  } catch (error) {
    throw new VaultCryptoError('VAULT_BAD_PASSPHRASE', 'The passphrase is incorrect or the envelope is corrupted.', { cause: error })
  }

  if (parsed.comp === COMPRESSION_GZIP) {
    plain = await decompressEnvelopeBytes(plain, maxBytes)
  }

  try {
    const payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain))
    if (!isPlainObject(payload)) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', 'The decrypted envelope must be an object.')
    }
    return payload
  } catch (error) {
    if (error instanceof VaultCryptoError) throw error
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The decrypted envelope is not valid JSON.', { cause: error })
  }
}
