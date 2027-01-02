// Banksia Vault relay companion (`banksia.vault.relay@1`).
//
// The relay is optional. This module only adds creator certificate handling,
// delegated-bulletin verification and encrypted relay-bundle export. The
// self-sovereign v1 path does not import any relay behaviour.

import { isPlainObject, normalizeAccountName } from 'src/utils/primitives'
import {
  VaultCryptoError,
  base64UrlDecode,
  base64UrlEncode,
  canonicalJson,
  randomBytes,
  sha256Hex
} from './vaultCrypto'
import { openPassphraseEnvelope, sealPassphraseEnvelope } from './vaultEnvelope'
import {
  COMPRESSION_GZIP,
  DEFAULT_DECOMPRESSED_LIMIT,
  gunzipBytes,
  maybeGzipBytes
} from '../compression'
import { buildBulletinSigningPayload, buildDelegationSigningPayload, signDelegation } from './vaultGrant'
import { postingPublicKeys, verifyVaultPayloadForAccount } from './vaultSigning'

export const RELAY_BUNDLE_TYPE = 'banksia.vault.relay@1'
export const RELAY_BUNDLE_TYPE_V2 = 'banksia.vault.relay@2'
export const RELAY_BUNDLE_ALG_V2 = 'P256-HKDF-SHA256-A256GCM'
export const RELAY_CERT_ID = 'banksia.vault.delegate'
export const RELAY_BUNDLE_AAD_PREFIX = 'banksia.vault.relay@1'
export const RELAY_BUNDLE_AAD_PREFIX_V2 = 'banksia.vault.relay.v2'
const RELAY_BUNDLE_HKDF_INFO_V2 = 'banksia.vault.relay.v2|key'
const UTF8 = new TextEncoder()

const HIVE_ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const STM_RE = /^STM[1-9A-HJ-NP-Za-km-z]{40,60}$/
const NONCE_RE = /^[A-Za-z0-9_-]{16,128}$/
const SIG_RE = /^[0-9a-fA-F]{130}$/
const PERIOD_RE = /^\d{4}-(?:0[1-9]|1[0-2])$/
const TIER_RE = /^[a-z][a-z0-9_-]{0,31}$/
const PBKDF2_ITERATIONS = 310000

function iso (value) {
  const time = value instanceof Date ? value.getTime() : Date.parse(String(value || ''))
  return Number.isFinite(time) ? new Date(time).toISOString() : ''
}

function withoutSig (cert) {
  const { sig: _sig, ...rest } = cert
  return rest
}

function rawKeyBytes (value, label) {
  if (typeof value !== 'string' || !value) {
    throw new VaultCryptoError('VAULT_BAD_KEY', `The relay bundle ${label} must be a 32-byte base64url key.`)
  }
  let bytes
  try {
    bytes = base64UrlDecode(value)
  } catch (error) {
    throw new VaultCryptoError('VAULT_BAD_KEY', `The relay bundle ${label} must be a 32-byte base64url key.`, { cause: error })
  }
  if (bytes.length !== 32) {
    throw new VaultCryptoError('VAULT_BAD_KEY', `The relay bundle ${label} must be a 32-byte base64url key.`)
  }
}

/**
 * Normalize the optional named-tier key sets in a relay bundle.
 *
 * These are the creator vault's raw `tierKeys`; the relay seals each keyring as
 * a bulletin `tierKeyrings[tier]` and wraps the configured product tier's
 * grants with that tier's ring key. `member` stays in the top-level fields so
 * the bundle never has two sources of truth.
 */
function normalizePeriodRings (value, label) {
  if (value === undefined || value === null) return undefined
  if (!isPlainObject(value)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', `The relay bundle ${label}periodRings must be an object.`)
  }
  const out = {}
  for (const [period, ring] of Object.entries(value)) {
    if (!PERIOD_RE.test(period)) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', `The relay bundle ${label}periodRings contains an invalid period.`)
    }
    if (!isPlainObject(ring)) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', `The relay bundle ${label}periodRings[${period}] must be an object.`)
    }
    rawKeyBytes(ring.ringKey, `${label}periodRings[${period}] ring key`)
    if (typeof ring.ringId !== 'string' || !ring.ringId.trim()) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', `The relay bundle ${label}periodRings[${period}] ringId is missing.`)
    }
    out[period] = { ringKey: ring.ringKey, ringId: ring.ringId.trim() }
  }
  return Object.keys(out).length ? out : undefined
}

function normalizeTierKeySets (value) {
  if (value === undefined || value === null) return undefined
  if (!isPlainObject(value)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle tierKeys must be an object.')
  }
  const out = {}
  for (const [tier, set] of Object.entries(value)) {
    if (tier === 'member' || !TIER_RE.test(tier)) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle tierKeys contains an invalid tier id.')
    }
    if (!isPlainObject(set)) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', `The relay bundle tierKeys[${tier}] must be an object.`)
    }
    if (typeof set.kid !== 'string' || !PERIOD_RE.test(set.kid)) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', `The relay bundle tierKeys[${tier}] kid must be YYYY-MM.`)
    }
    if (typeof set.ringKid !== 'string' || !PERIOD_RE.test(set.ringKid)) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', `The relay bundle tierKeys[${tier}] ringKid must be YYYY-MM.`)
    }
    if (!isPlainObject(set.keyring)) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', `The relay bundle tierKeys[${tier}] keyring is missing.`)
    }
    for (const [kid, key] of Object.entries(set.keyring)) {
      if (!PERIOD_RE.test(kid)) {
        throw new VaultCryptoError('VAULT_BAD_INPUT', `The relay bundle tierKeys[${tier}] keyring contains an invalid period.`)
      }
      rawKeyBytes(key, `tierKeys[${tier}] content key`)
    }
    rawKeyBytes(set.ringKey, `tierKeys[${tier}] ring key`)
    if (set.ringId !== undefined && (typeof set.ringId !== 'string' || !set.ringId.trim())) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', `The relay bundle tierKeys[${tier}] ringId must be a non-empty string when present.`)
    }
    const periodRings = normalizePeriodRings(set.periodRings, `tierKeys[${tier}] `)
    out[tier] = {
      kid: set.kid,
      keyring: set.keyring,
      ringKid: set.ringKid,
      ringKey: set.ringKey,
      ...(typeof set.ringId === 'string' && set.ringId.trim() ? { ringId: set.ringId.trim() } : {}),
      ...(periodRings ? { periodRings } : {})
    }
  }
  return Object.keys(out).length ? out : undefined
}

/** Canonical certificate hash referenced by a delegated bulletin. */
export async function relayCertificateHash (cert) {
  if (!isPlainObject(cert)) throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay certificate must be an object.')
  return 'sha256:' + await sha256Hex(canonicalJson(withoutSig(cert)))
}

/** Structural certificate parser. Signature verification is separate. */
export function parseRelayCertificate (value) {
  if (!isPlainObject(value)) return null
  if (value.v !== 1 || value.id !== RELAY_CERT_ID) return null
  const blog = normalizeAccountName(value.blog)
  const delegateAccount = normalizeAccountName(value.delegate_account)
  if (!HIVE_ACCOUNT_RE.test(blog) || !HIVE_ACCOUNT_RE.test(delegateAccount)) return null
  if (typeof value.delegate !== 'string' || !STM_RE.test(value.delegate.trim())) return null
  if (!Array.isArray(value.scope) || !value.scope.includes('grant') || !value.scope.includes('bulletin')) return null
  const notBefore = iso(value.notBefore)
  const notAfter = iso(value.notAfter)
  if (!notBefore || !notAfter || Date.parse(notAfter) <= Date.parse(notBefore)) return null
  if (typeof value.nonce !== 'string' || !NONCE_RE.test(value.nonce)) return null
  if (typeof value.sig !== 'string' || !SIG_RE.test(value.sig)) return null
  // Keep the signed fields exactly as published. Converting a timestamp to
  // `.000Z` or lowercasing a field would break the creator signature even
  // though the semantic value is unchanged.
  return {
    v: 1,
    id: RELAY_CERT_ID,
    blog: String(value.blog),
    delegate_account: String(value.delegate_account),
    delegate: String(value.delegate),
    scope: [...value.scope],
    notBefore: String(value.notBefore),
    notAfter: String(value.notAfter),
    nonce: String(value.nonce),
    sig: String(value.sig)
  }
}

/** Read `blog.vault.relay` from a Hive account object. */
export function relayCertificateFromAccount (account) {
  if (!account || typeof account !== 'object') return null
  let metadata = account.posting_json_metadata
  if (typeof metadata === 'string') {
    try { metadata = JSON.parse(metadata) } catch { return null }
  }
  if (!isPlainObject(metadata)) return null
  const namespace = isPlainObject(metadata['banksia.io'])
    ? metadata['banksia.io']
    : isPlainObject(metadata.banksia_io)
        ? metadata.banksia_io
        : null
  const blog = namespace && isPlainObject(namespace.blog) ? namespace.blog : null
  const vault = blog && isPlainObject(blog.vault) ? blog.vault : null
  if (!vault || !isPlainObject(vault.relay)) return null
  return parseRelayCertificate(vault.relay)
}

/** Build an unsigned certificate; call `signRelayCertificate` with a signer. */
export function buildRelayCertificate ({
  blog,
  delegateAccount,
  delegatePublicKey,
  scope = ['grant', 'bulletin'],
  notBefore,
  notAfter,
  now = Date.now(),
  days = 365,
  nonce
} = {}) {
  const owner = normalizeAccountName(blog)
  const relay = normalizeAccountName(delegateAccount)
  if (!HIVE_ACCOUNT_RE.test(owner) || !HIVE_ACCOUNT_RE.test(relay)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'A valid blog and relay account are required.')
  }
  if (owner === relay) throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay account must be separate from the blog.')
  if (typeof delegatePublicKey !== 'string' || !STM_RE.test(delegatePublicKey.trim())) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay posting public key is invalid.')
  }
  if (!Array.isArray(scope) || !scope.includes('grant') || !scope.includes('bulletin')) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The certificate scope must include grant and bulletin.')
  }
  const start = notBefore ? iso(notBefore) : new Date(now).toISOString()
  const end = notAfter ? iso(notAfter) : new Date(now + Math.max(1, Number(days) || 90) * 86400000).toISOString()
  if (!start || !end || Date.parse(end) <= Date.parse(start)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The certificate validity window is invalid.')
  }
  return {
    v: 1,
    id: RELAY_CERT_ID,
    blog: owner,
    delegate_account: relay,
    delegate: delegatePublicKey.trim(),
    scope: [...new Set(scope)],
    notBefore: start,
    notAfter: end,
    nonce: nonce || base64UrlEncode(randomBytes(16))
  }
}

/** Sign a certificate with the creator's posting-key adapter. */
export async function signRelayCertificate (cert, signerAdapter) {
  return signDelegation(cert, signerAdapter)
}

/**
 * Verify a certificate against the creator's posting authority and, when
 * supplied, the current relay account authority.
 */
export async function verifyRelayCertificate ({
  cert,
  blog,
  relayAccount = '',
  relayPublicKey = '',
  creatorAccount = null,
  creatorPostingKeys = null,
  relayAccountObject = null,
  certHash = '',
  now = Date.now(),
  verify = verifyVaultPayloadForAccount
} = {}) {
  const parsed = parseRelayCertificate(cert)
  if (!parsed) return { ok: false, reason: 'malformed-certificate' }
  const owner = normalizeAccountName(blog)
  if (!HIVE_ACCOUNT_RE.test(owner) || parsed.blog !== owner) return { ok: false, reason: 'wrong-blog' }
  if (relayAccount && parsed.delegate_account !== normalizeAccountName(relayAccount)) {
    return { ok: false, reason: 'wrong-delegate-account' }
  }
  if (relayPublicKey && parsed.delegate !== relayPublicKey) return { ok: false, reason: 'wrong-delegate-key' }
  if (now < Date.parse(parsed.notBefore)) return { ok: false, reason: 'not-yet-valid' }
  if (now > Date.parse(parsed.notAfter)) return { ok: false, reason: 'expired' }
  const hash = await relayCertificateHash(parsed)
  if (certHash && certHash !== hash) return { ok: false, reason: 'cert-hash-mismatch' }

  const keys = Array.isArray(creatorPostingKeys) && creatorPostingKeys.length
    ? creatorPostingKeys
    : postingPublicKeys(creatorAccount)
  if (!keys.length) return { ok: false, reason: 'no-creator-posting-key' }
  let signed = false
  for (const key of keys) {
    if (await verify({
      payload: buildDelegationSigningPayload(parsed),
      signature: parsed.sig,
      account: creatorAccount,
      publicKeys: [key]
    })) {
      signed = true
      break
    }
  }
  if (!signed) return { ok: false, reason: 'bad-creator-signature' }

  if (relayAccountObject) {
    const relayKeys = postingPublicKeys(relayAccountObject)
    if (relayKeys.length && !relayKeys.includes(parsed.delegate)) {
      return { ok: false, reason: 'relay-authority-mismatch' }
    }
  }
  return { ok: true, reason: '', certificate: parsed, hash }
}

/**
 * Verify a relay-authored bulletin after its creator certificate has passed.
 * The signature is checked with exactly the delegate key named by the
 * certificate, not with any current relay posting key.
 */
export async function verifyDelegatedBulletin ({
  bulletin,
  certificate,
  certHash = '',
  creatorAccount = null,
  relayAccount = null,
  now = Date.now(),
  verify = verifyVaultPayloadForAccount
} = {}) {
  if (!isPlainObject(bulletin)) return { ok: false, reason: 'bulletin' }
  if (!isPlainObject(certificate)) return { ok: false, reason: 'certificate' }
  const signer = normalizeAccountName(bulletin.signer)
  if (!HIVE_ACCOUNT_RE.test(signer) || signer !== certificate.delegate_account) {
    return { ok: false, reason: 'signer' }
  }
  if (!isPlainObject(bulletin.delegation)) return { ok: false, reason: 'delegation' }
  if (bulletin.delegation.delegate_account !== certificate.delegate_account ||
    bulletin.delegation.delegate !== certificate.delegate) {
    return { ok: false, reason: 'delegation' }
  }
  const expectedHash = certHash || await relayCertificateHash(certificate)
  if (bulletin.delegation.certHash !== expectedHash) return { ok: false, reason: 'cert-hash' }

  const certCheck = await verifyRelayCertificate({
    cert: certificate,
    blog: bulletin.blog,
    relayAccount: signer,
    relayPublicKey: certificate.delegate,
    creatorAccount,
    relayAccountObject: relayAccount,
    certHash: expectedHash,
    now,
    verify
  })
  if (!certCheck.ok) return { ok: false, reason: certCheck.reason }

  let payload
  try {
    payload = await buildBulletinSigningPayload(bulletin)
  } catch {
    return { ok: false, reason: 'bulletin' }
  }
  let ok
  try {
    ok = Boolean(await verify({
      payload,
      signature: bulletin.sig,
      account: relayAccount,
      publicKeys: [certificate.delegate]
    }))
  } catch {
    ok = false
  }
  return ok ? { ok: true, reason: '' } : { ok: false, reason: 'signature' }
}

export function relayBundleAad (blog, relayAccount) {
  return RELAY_BUNDLE_AAD_PREFIX + '|' + normalizeAccountName(blog) + '|' + normalizeAccountName(relayAccount)
}

/**
 * Encrypt the relay bundle the operator imports into the relay. Plaintext is
 * `{ keyring, ringKid, ringKey, period, createdAt, ringId?, tierKeys? }`; the
 * passphrase is never included. `tierKeys` carries the creator vault's named
 * tiers so the relay can seal their keyrings and issue the product's tier.
 */
function buildRelayBundlePlaintext ({
  blog,
  relayAccount,
  keyring,
  ringKid,
  ringKey,
  period,
  ringId = '',
  tierKeys,
  periodRings,
  now = new Date()
}) {
  const owner = normalizeAccountName(blog)
  const relay = normalizeAccountName(relayAccount)
  if (!HIVE_ACCOUNT_RE.test(owner) || !HIVE_ACCOUNT_RE.test(relay)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'A valid blog and relay account are required.')
  }
  if (!isPlainObject(keyring)) throw new VaultCryptoError('VAULT_BAD_INPUT', 'The keyring is missing.')
  if (typeof ringKey !== 'string' || !ringKey) throw new VaultCryptoError('VAULT_BAD_KEY', 'The ring key is missing.')
  const ringPeriod = String(period || ringKid || '')
  if (!PERIOD_RE.test(ringPeriod)) throw new VaultCryptoError('VAULT_BAD_INPUT', 'The bundle period must be YYYY-MM.')
  const ringKidValue = String(ringKid || ringPeriod)
  if (!PERIOD_RE.test(ringKidValue)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle ringKid must be YYYY-MM.')
  }
  // Mirror the relay's bundle validator so the app never produces an envelope
  // the relay would reject after the passphrase is gone.
  for (const [kid, key] of Object.entries(keyring)) {
    if (!PERIOD_RE.test(kid)) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle keyring contains an invalid period.')
    }
    let bytes
    try {
      bytes = base64UrlDecode(key)
    } catch (error) {
      throw new VaultCryptoError('VAULT_BAD_KEY', 'The relay bundle keyring contains an invalid content key.', { cause: error })
    }
    if (bytes.length !== 32) {
      throw new VaultCryptoError('VAULT_BAD_KEY', 'Every relay bundle content key must be 32 bytes.')
    }
  }
  try {
    if (base64UrlDecode(ringKey).length !== 32) {
      throw new VaultCryptoError('VAULT_BAD_KEY', 'The relay bundle ring key must be 32 bytes.')
    }
  } catch (error) {
    if (error instanceof VaultCryptoError) throw error
    throw new VaultCryptoError('VAULT_BAD_KEY', 'The relay bundle ring key must be 32 bytes.', { cause: error })
  }
  if (ringId !== undefined && ringId !== null && typeof ringId !== 'string') {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle ringId must be a string.')
  }
  const tierSets = normalizeTierKeySets(tierKeys)
  const rings = normalizePeriodRings(periodRings, '')
  return {
    keyring,
    ringKid: ringKidValue,
    ringKey,
    period: ringPeriod,
    createdAt: (now instanceof Date ? now : new Date(now)).toISOString(),
    ...(typeof ringId === 'string' && ringId.trim() ? { ringId: ringId.trim() } : {}),
    ...(rings ? { periodRings: rings } : {}),
    ...(tierSets ? { tierKeys: tierSets } : {})
  }
}

/**
 * Encrypt a relay bundle to the relay's published P-256 key.
 *
 * This removes the shared passphrase from portal storage: the portal only
 * relays ciphertext, and the relay decrypts with its local private key.
 */
export async function createEncryptedRelayBundle ({
  blog,
  relayAccount,
  keyring,
  ringKid,
  ringKey,
  period,
  ringId = '',
  tierKeys,
  periodRings,
  relayPublicKey,
  now = new Date(),
  compress = true
} = {}) {
  const owner = normalizeAccountName(blog)
  const relay = normalizeAccountName(relayAccount)
  const plaintext = buildRelayBundlePlaintext({
    blog: owner,
    relayAccount: relay,
    keyring,
    ringKid,
    ringKey,
    period,
    ringId,
    tierKeys,
    periodRings,
    now
  })
  const publicKey = await importRelayPublicKey(relayPublicKey)
  const ephemeral = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const shared = await subtle().deriveBits({ name: 'ECDH', public: publicKey }, ephemeral.privateKey, 256)
  const key = await deriveRelayBundleKey(shared, owner, relay)
  const epkJwk = await subtle().exportKey('jwk', ephemeral.publicKey)
  const epk = normalizeEcJwk({ kty: 'EC', crv: 'P-256', x: epkJwk.x, y: epkJwk.y }, 'ephemeral public key')
  const aad = UTF8.encode(relayBundleAadV2(owner, relay, epk.x, epk.y))
  let bytes = UTF8.encode(canonicalJson(plaintext))
  let comp = ''
  if (compress) {
    const packed = await maybeGzipBytes(bytes)
    if (packed.comp) {
      bytes = packed.bytes
      comp = COMPRESSION_GZIP
    }
  }
  const iv = randomBytes(12)
  let ciphertext
  try {
    ciphertext = await subtle().encrypt(
      { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
      key,
      bytes
    )
  } catch (error) {
    throw new VaultCryptoError('VAULT_CRYPTO', 'The relay bundle could not be encrypted.', { cause: error })
  }
  return {
    v: 2,
    type: RELAY_BUNDLE_TYPE_V2,
    blog: owner,
    relay_account: relay,
    alg: RELAY_BUNDLE_ALG_V2,
    epk,
    ...(comp ? { comp } : {}),
    iv: base64UrlEncode(iv),
    ct: base64UrlEncode(new Uint8Array(ciphertext))
  }
}

function relayBundleAadV2 (blog, relayAccount, epkX, epkY) {
  return [
    RELAY_BUNDLE_AAD_PREFIX_V2,
    normalizeAccountName(blog),
    normalizeAccountName(relayAccount),
    epkX,
    epkY
  ].join('|')
}

function requireSubtle () {
  const api = globalThis.crypto && globalThis.crypto.subtle
  if (!api) throw new VaultCryptoError('VAULT_UNAVAILABLE', 'WebCrypto is not available in this environment.')
  return api
}

function subtle () {
  return requireSubtle()
}

function normalizeEcJwk (value, label) {
  if (!isPlainObject(value) || value.kty !== 'EC' || value.crv !== 'P-256' ||
    typeof value.x !== 'string' || typeof value.y !== 'string') {
    throw new VaultCryptoError('VAULT_BAD_KEY', `The ${label} must be a P-256 EC public key.`)
  }
  let x
  let y
  try {
    x = base64UrlDecode(value.x)
    y = base64UrlDecode(value.y)
  } catch (error) {
    throw new VaultCryptoError('VAULT_BAD_KEY', `The ${label} is not valid base64url.`, { cause: error })
  }
  if (x.length !== 32 || y.length !== 32) {
    throw new VaultCryptoError('VAULT_BAD_KEY', `The ${label} must be a P-256 EC public key.`)
  }
  return { kty: 'EC', crv: 'P-256', x: value.x, y: value.y }
}

/** Parse and validate a relay account's `bundle_key` for encryption. */
export async function importRelayPublicKey (value) {
  const jwk = normalizeEcJwk(value, 'relay public key')
  try {
    return await subtle().importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  } catch (error) {
    throw new VaultCryptoError('VAULT_BAD_KEY', 'The relay public key is not a valid P-256 point.', { cause: error })
  }
}

async function deriveRelayBundleKey (sharedSecret, blog, relayAccount) {
  const salt = UTF8.encode(`${RELAY_BUNDLE_AAD_PREFIX_V2}|${normalizeAccountName(blog)}|${normalizeAccountName(relayAccount)}`)
  const material = await subtle().importKey('raw', sharedSecret, 'HKDF', false, ['deriveKey'])
  return subtle().deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info: UTF8.encode(RELAY_BUNDLE_HKDF_INFO_V2)
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

const P256_P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn
const P256_A = P256_P - 3n
const P256_G = {
  x: 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n,
  y: 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n
}

function modP (value) {
  const next = value % P256_P
  return next >= 0n ? next : next + P256_P
}

function pointAdd (left, right) {
  if (!left) return right
  if (!right) return left
  if (left.x === right.x && modP(left.y + right.y) === 0n) return null
  const slope = left.x === right.x && left.y === right.y
    ? modP((3n * left.x * left.x + P256_A) * modInverse(2n * left.y))
    : modP((right.y - left.y) * modInverse(right.x - left.x))
  const x = modP(slope * slope - left.x - right.x)
  return { x, y: modP(slope * (left.x - x) - left.y) }
}

function modInverse (value) {
  let base = modP(value)
  let exponent = P256_P - 2n
  let result = 1n
  while (exponent > 0n) {
    if (exponent & 1n) result = modP(result * base)
    base = modP(base * base)
    exponent >>= 1n
  }
  return result
}

function bigIntBytes (value) {
  const hex = value.toString(16).padStart(64, '0')
  return Uint8Array.from(hex.match(/../g).map(pair => parseInt(pair, 16)))
}

async function normalizeRelayPrivateJwk (value) {
  if (typeof value === 'string') {
    let d
    try {
      d = base64UrlDecode(value)
    } catch (error) {
      throw new VaultCryptoError('VAULT_BAD_KEY', 'The relay private key is not valid base64url.', { cause: error })
    }
    if (d.length !== 32) {
      throw new VaultCryptoError('VAULT_BAD_KEY', 'The relay private key must be a 32-byte P-256 scalar.')
    }
    const scalar = BigInt('0x' + Array.from(d, byte => byte.toString(16).padStart(2, '0')).join(''))
    let point = null
    let addend = P256_G
    let n = scalar
    while (n > 0n) {
      if (n & 1n) point = pointAdd(point, addend)
      addend = pointAdd(addend, addend)
      n >>= 1n
    }
    if (!point) throw new VaultCryptoError('VAULT_BAD_KEY', 'The relay private key is invalid.')
    return {
      kty: 'EC',
      crv: 'P-256',
      x: base64UrlEncode(bigIntBytes(point.x)),
      y: base64UrlEncode(bigIntBytes(point.y)),
      d: value
    }
  }
  if (!isPlainObject(value) || value.kty !== 'EC' || value.crv !== 'P-256' ||
    typeof value.x !== 'string' || typeof value.y !== 'string' || typeof value.d !== 'string') {
    throw new VaultCryptoError('VAULT_BAD_KEY', 'The relay private key must be an EC P-256 JWK or a 32-byte scalar.')
  }
  return { kty: 'EC', crv: 'P-256', x: value.x, y: value.y, d: value.d }
}

export function validateRelayBundlePayload (payload) {
  if (!isPlainObject(payload) || !isPlainObject(payload.keyring) || !PERIOD_RE.test(String(payload.period || ''))) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle payload is invalid.')
  }
  for (const [kid, key] of Object.entries(payload.keyring)) {
    if (!PERIOD_RE.test(kid)) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle keyring contains an invalid period.')
    }
    rawKeyBytes(key, 'content key')
  }
  rawKeyBytes(payload.ringKey, 'ring key')
  const rings = normalizePeriodRings(payload.periodRings, '')
  const tierSets = normalizeTierKeySets(payload.tierKeys)
  const { tierKeys: _tierKeys, periodRings: _periodRings, ...rest } = payload
  return {
    ...rest,
    ...(rings ? { periodRings: rings } : {}),
    ...(tierSets ? { tierKeys: tierSets } : {})
  }
}

/**
 * Decrypt a v2 relay bundle. Used by operator tooling and tests; the relay
 * itself opens it with the same envelope rules.
 */
export async function openEncryptedRelayBundle (bundleOrArgs, privateKeyArg, options = {}) {
  const args = bundleOrArgs && !Array.isArray(bundleOrArgs) &&
    typeof bundleOrArgs === 'object' && 'bundle' in bundleOrArgs
    ? bundleOrArgs
    : { bundle: bundleOrArgs, privateKey: privateKeyArg, ...options }
  let value = args.bundle
  if (typeof value === 'string') {
    try { value = JSON.parse(value) } catch {
      throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle is not valid JSON.')
    }
  }
  if (!isPlainObject(value) || value.v !== 2 || value.type !== RELAY_BUNDLE_TYPE_V2 ||
    value.alg !== RELAY_BUNDLE_ALG_V2) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'This is not a banksia.vault.relay@2 bundle.')
  }
  const owner = normalizeAccountName(args.blog === undefined ? value.blog : args.blog)
  const relay = normalizeAccountName(args.relayAccount === undefined ? value.relay_account : args.relayAccount)
  if (value.blog !== owner || value.relay_account !== relay) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle belongs to a different blog or relay account.')
  }
  const epk = normalizeEcJwk(value.epk, 'ephemeral public key')
  let iv
  let ciphertext
  try {
    iv = base64UrlDecode(value.iv)
    ciphertext = base64UrlDecode(value.ct)
  } catch (error) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle ciphertext is malformed.', { cause: error })
  }
  if (iv.length !== 12 || ciphertext.length < 16) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle ciphertext is malformed.')
  }
  const privateJwk = await normalizeRelayPrivateJwk(args.privateKey)
  const privateKey = await subtle().importKey(
    'jwk',
    privateJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  )
  const epkKey = await subtle().importKey('jwk', epk, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = await subtle().deriveBits({ name: 'ECDH', public: epkKey }, privateKey, 256)
  const key = await deriveRelayBundleKey(shared, owner, relay)
  let plaintext
  try {
    plaintext = await subtle().decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: UTF8.encode(relayBundleAadV2(owner, relay, epk.x, epk.y)),
        tagLength: 128
      },
      key,
      ciphertext
    )
  } catch (error) {
    throw new VaultCryptoError('VAULT_DECRYPT', 'The relay bundle could not be decrypted with this relay key.', { cause: error })
  }
  let bytes = new Uint8Array(plaintext)
  if (value.comp) {
    if (value.comp !== COMPRESSION_GZIP) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle uses an unknown compression.')
    }
    try {
      bytes = await gunzipBytes(bytes, { maxBytes: DEFAULT_DECOMPRESSED_LIMIT })
    } catch (error) {
      throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle could not be decompressed.', { cause: error })
    }
  }
  let payload
  try {
    payload = JSON.parse(new TextDecoder().decode(bytes))
  } catch (error) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle payload is not valid JSON.', { cause: error })
  }
  return validateRelayBundlePayload(payload)
}

export async function createRelayBundle ({
  blog,
  relayAccount,
  keyring,
  ringKid,
  ringKey,
  period,
  ringId = '',
  tierKeys,
  periodRings,
  passphrase,
  now = new Date(),
  iterations = PBKDF2_ITERATIONS
} = {}) {
  const owner = normalizeAccountName(blog)
  const relay = normalizeAccountName(relayAccount)
  if (typeof passphrase !== 'string' || passphrase.length < 12) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'Use a relay-bundle passphrase of at least 12 characters.')
  }
  const plaintext = buildRelayBundlePlaintext({
    blog: owner,
    relayAccount: relay,
    keyring,
    ringKid,
    ringKey,
    period,
    ringId,
    tierKeys,
    periodRings,
    now
  })
  const sealed = await sealPassphraseEnvelope(plaintext, passphrase, relayBundleAad(owner, relay), {
    iterations
  })
  return {
    v: 1,
    type: RELAY_BUNDLE_TYPE,
    blog: owner,
    relay_account: relay,
    alg: sealed.alg,
    ...(sealed.comp ? { comp: sealed.comp } : {}),
    kdf: sealed.kdf,
    iv: sealed.iv,
    ct: sealed.ct
  }
}

/** Decrypt a relay bundle. Mainly used by operator tooling and tests. */
export async function openRelayBundle ({ bundle, passphrase, blog, relayAccount } = {}) {
  let value = bundle
  if (typeof value === 'string') {
    try { value = JSON.parse(value) } catch { throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle is not valid JSON.') }
  }
  if (!isPlainObject(value) || value.v !== 1 || value.type !== RELAY_BUNDLE_TYPE) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'This is not a banksia.vault.relay@1 bundle.')
  }
  if (value.blog !== normalizeAccountName(blog) || value.relay_account !== normalizeAccountName(relayAccount)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'The relay bundle belongs to a different blog or relay account.')
  }
  const payload = await openPassphraseEnvelope(
    value,
    passphrase,
    relayBundleAad(blog, relayAccount),
    { label: 'relay bundle' }
  )
  return validateRelayBundlePayload(payload)
}

/** Human status for the dashboard, without throwing on malformed input. */
export function relayCertificateStatus (cert, { now = Date.now(), relayAccount = '' } = {}) {
  const parsed = parseRelayCertificate(cert)
  if (!parsed) return { state: 'none', valid: false, expiresAt: '', reason: 'not-configured' }
  if (relayAccount && parsed.delegate_account !== normalizeAccountName(relayAccount)) {
    return { state: 'mismatch', valid: false, expiresAt: parsed.notAfter, reason: 'relay-account-mismatch' }
  }
  if (now < Date.parse(parsed.notBefore)) {
    return { state: 'not-yet-valid', valid: false, expiresAt: parsed.notAfter, reason: 'not-yet-valid' }
  }
  if (now > Date.parse(parsed.notAfter)) {
    return { state: 'expired', valid: false, expiresAt: parsed.notAfter, reason: 'expired' }
  }
  return { state: 'valid', valid: true, expiresAt: parsed.notAfter, reason: '' }
}

/** Latest delegated bulletin in a reply list, newest period then seq. */
export function latestDelegatedBulletin (replies, { blog, relayAccount = '' } = {}) {
  const owner = normalizeAccountName(blog)
  let best = null
  for (const reply of Array.isArray(replies) ? replies : []) {
    if (!reply || typeof reply !== 'object') continue
    const author = normalizeAccountName(reply.author)
    if (author !== owner && (!relayAccount || author !== normalizeAccountName(relayAccount))) continue
    let metadata = reply.json_metadata
    if (typeof metadata === 'string') {
      try { metadata = JSON.parse(metadata) } catch { continue }
    }
    const bulletin = isPlainObject(metadata) && isPlainObject(metadata.banksia_vault_bulletin)
      ? metadata.banksia_vault_bulletin
      : null
    if (!bulletin || (bulletin.v !== 1 && bulletin.v !== 2) || normalizeAccountName(bulletin.blog) !== owner) continue
    if (!isPlainObject(bulletin.delegation)) continue
    if (!best || String(bulletin.period) > String(best.period) ||
      (bulletin.period === best.period && Number(bulletin.seq) > Number(best.seq))) {
      best = bulletin
    }
  }
  return best
}

/** Random hex passphrase for a relay bundle. */
export function randomPassphrase (bytes = 24) {
  const buffer = new Uint8Array(bytes)
  const webcrypto = globalThis.crypto
  if (!webcrypto || typeof webcrypto.getRandomValues !== 'function') {
    throw new Error('Secure random is unavailable in this browser.')
  }
  webcrypto.getRandomValues(buffer)
  return Array.from(buffer, value => value.toString(16).padStart(2, '0')).join('')
}
