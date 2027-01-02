// Shared helpers for the managed relay upload portal and its worker.

import { createECDH, randomBytes, webcrypto } from 'node:crypto'
import { chmod, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { gunzipSync } from 'node:zlib'

export const RELAY_BUNDLE_TYPE = 'banksia.vault.relay@1'
export const RELAY_BUNDLE_TYPE_V2 = 'banksia.vault.relay@2'
export const RELAY_BUNDLE_ALG_V2 = 'P256-HKDF-SHA256-A256GCM'
export const RELAY_BUNDLE_AAD_PREFIX_V2 = 'banksia.vault.relay.v2'
export const COMPRESSION_GZIP = 'gzip'
export const MAX_DECOMPRESSED_BYTES = 1024 * 1024
export const TOKEN_RE = /^[A-Za-z0-9_-]{40,64}$/
export const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
export const PRODUCT_RE = /^[a-z][a-z0-9.-]{2,15}\/[a-z0-9][a-z0-9._-]{0,255}$/
export const CONTAINER_RE = /^[a-z0-9][a-z0-9._-]{0,255}$/
export const PERIOD_RE = /^\d{4}-(?:0[1-9]|1[0-2])$/
export const TIER_RE = /^[a-z][a-z0-9_-]{0,31}$/

export function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

export function isAccount (value) {
  return ACCOUNT_RE.test(normalizeAccount(value))
}

/** Parse a comma-separated operator comp allowlist (free tenants). */
export function parseCompBlogs (value) {
  const out = []
  for (const item of String(value || '').split(',')) {
    const name = normalizeAccount(item)
    if (!ACCOUNT_RE.test(name) || out.includes(name)) continue
    out.push(name)
  }
  return out
}

export function isProduct (value) {
  return PRODUCT_RE.test(String(value || '').trim().toLowerCase())
}

export function isToken (value) {
  return TOKEN_RE.test(String(value || ''))
}

export function isContainer (value) {
  return CONTAINER_RE.test(String(value || '').trim())
}

export function isPlainObject (value) {
  return Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
}

export function tenantRecord ({ blog, product, relayAccount, container = 'banksia-vault' }) {
  const owner = normalizeAccount(blog)
  const relay = normalizeAccount(relayAccount)
  const ref = String(product || '').trim().toLowerCase()
  const containerName = String(container || '').trim().toLowerCase() || 'banksia-vault'
  if (!isAccount(owner) || !isAccount(relay) || !isProduct(ref)) return null
  if (!ref.startsWith(owner + '/')) return null
  // The container is a permlink on the creator's account. A custom vault
  // container must reach the relay config or it would publish bulletins under
  // the default container where readers never look.
  if (!isContainer(containerName)) return null
  const id = owner
  return {
    id,
    blog: owner,
    product: ref,
    container: containerName,
    relayAccount: relay,
    bundleFile: 'data/relays/' + id + '/bundle.json',
    secretFile: 'data/secrets/' + id + '.env'
  }
}

function rawTenant (value) {
  if (!isPlainObject(value)) return null
  return tenantRecord({
    blog: value.blog,
    product: value.product,
    relayAccount: value.relayAccount || value.relay_account,
    container: value.container || 'banksia-vault'
  })
}

/**
 * Upsert a tenant into a v1 or v2 relay config.
 *
 * The relay reads v2 suites; a v1 config is converted without dropping any of
 * its existing settings.
 */
export function mergeRelayConfig (config, tenant) {
  if (!isPlainObject(config)) throw new Error('The relay config must be an object.')
  const record = rawTenant(tenant)
  if (!record) throw new Error('The relay tenant is invalid.')
  let base
  if (config.v === 1) {
    const existing = rawTenant({
      ...config,
      relayAccount: config.relayAccount || config.relay_account
    })
    if (existing) {
      // Preserve the v1 single-relay file paths; a portal-managed tenant uses
      // the standard per-tenant paths, but the first relay may point at the
      // suite secret/env files.
      existing.bundleFile = config.bundleFile || existing.bundleFile
      existing.secretFile = config.secretFile || existing.secretFile
    }
    base = {
      v: 2,
      dataDir: config.dataDir || 'data',
      secretFile: config.secretFile || 'data/secrets.env',
      hive: config.hive,
      bulletin: config.bulletin,
      admin: config.admin,
      dryRun: Boolean(config.dryRun),
      relays: existing ? [{
        id: existing.id,
        blog: existing.blog,
        product: existing.product,
        container: existing.container,
        relayAccount: existing.relayAccount,
        bundleFile: existing.bundleFile,
        secretFile: existing.secretFile
      }] : []
    }
  } else if (config.v === 2) {
    if (!Array.isArray(config.relays)) throw new Error('The relay config relays list is missing.')
    base = { ...config, relays: config.relays.map(entry => ({ ...entry })) }
  } else {
    throw new Error('Unsupported relay config version.')
  }
  const index = base.relays.findIndex(entry =>
    String(entry.blog || '').toLowerCase() === record.blog ||
    String(entry.id || '').toLowerCase() === record.id
  )
  const entry = {
    id: record.id,
    blog: record.blog,
    product: record.product,
    container: record.container,
    relayAccount: record.relayAccount,
    bundleFile: record.bundleFile,
    secretFile: record.secretFile
  }
  if (index >= 0) base.relays[index] = { ...base.relays[index], ...entry }
  else base.relays.push(entry)
  return base
}

const BASE64URL_FIELD_RE = /^[A-Za-z0-9_-]+$/

function decodeBundleField (value) {
  if (typeof value !== 'string' || !BASE64URL_FIELD_RE.test(value)) return null
  try {
    return base64UrlDecode(value)
  } catch {
    return null
  }
}

function validateV2BundleEnvelope (bundle, { blog, relayAccount }) {
  if (bundle.type !== RELAY_BUNDLE_TYPE_V2) return 'This is not a banksia.vault.relay@2 bundle.'
  if (normalizeAccount(bundle.blog) !== normalizeAccount(blog)) return 'The bundle belongs to a different blog.'
  if (normalizeAccount(bundle.relay_account) !== normalizeAccount(relayAccount)) {
    return 'The bundle belongs to a different relay account.'
  }
  if (bundle.comp !== undefined && bundle.comp !== null && bundle.comp !== COMPRESSION_GZIP) {
    return 'The bundle compression is unsupported.'
  }
  if (bundle.alg !== RELAY_BUNDLE_ALG_V2) return 'The bundle algorithm is unsupported.'
  const epk = bundle.epk
  if (!isPlainObject(epk)) return 'The bundle ephemeral key is missing.'
  if (epk.kty !== 'EC' || epk.crv !== 'P-256') return 'The bundle ephemeral key is invalid.'
  const x = decodeBundleField(epk.x)
  if (!x || x.length !== 32) return 'The bundle ephemeral key x is invalid.'
  const y = decodeBundleField(epk.y)
  if (!y || y.length !== 32) return 'The bundle ephemeral key y is invalid.'
  const iv = decodeBundleField(bundle.iv)
  if (!iv || iv.length !== 12) return 'The bundle IV is invalid.'
  const ct = decodeBundleField(bundle.ct)
  if (!ct || ct.length < 16) return 'The bundle ciphertext is invalid.'
  return ''
}

export function validateBundleEnvelope (bundle, { blog, relayAccount }) {
  if (!isPlainObject(bundle)) return 'The bundle must be a JSON object.'
  if (bundle.v === 1) {
    if (bundle.type !== RELAY_BUNDLE_TYPE) return 'This is not a banksia.vault.relay@1 bundle.'
    if (normalizeAccount(bundle.blog) !== normalizeAccount(blog)) return 'The bundle belongs to a different blog.'
    if (normalizeAccount(bundle.relay_account) !== normalizeAccount(relayAccount)) {
      return 'The bundle belongs to a different relay account.'
    }
    if (!isPlainObject(bundle.kdf)) return 'The bundle KDF is missing.'
    if (bundle.comp !== undefined && bundle.comp !== null && bundle.comp !== COMPRESSION_GZIP) {
      return 'The bundle compression is unsupported.'
    }
    return ''
  }
  if (bundle.v === 2) return validateV2BundleEnvelope(bundle, { blog, relayAccount })
  return 'Unsupported relay bundle version.'
}

export function isV2BundleEnvelope (bundle) {
  return isPlainObject(bundle) && bundle.v === 2
}

/**
 * Atomic write with an in-place fallback for file bind mounts.
 *
 * A container with `read_only: true` can write a mounted config file in place,
 * but cannot create the sibling temp file an atomic rename needs. The config is
 * read once at startup and the reload happens after the write, so an in-place
 * write is safe there.
 */
export async function writeConfigFile (path, data, mode = 0o600) {
  try {
    await writeFileAtomic(path, data, mode)
  } catch (error) {
    if (!['EROFS', 'EXDEV', 'EACCES', 'EPERM'].includes(error?.code)) throw error
    await writeFile(path, data, { encoding: 'utf8', mode })
    try { await chmod(path, mode) } catch { /* bind mounts may reject chmod */ }
  }
}

export async function writeFileAtomic (path, data, mode = 0o600) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temp = path + '.tmp-' + process.pid + '-' + Date.now()
  await writeFile(temp, data, { encoding: 'utf8', mode })
  await rename(temp, path)
}

export function parseEnvFile (text) {
  const out = {}
  for (const line of String(text || '').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq < 1) continue
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1)
  }
  return out
}

function parseHbd (value) {
  const match = String(value || '').trim().match(/^(\d+(?:\.\d{1,3})?) HBD$/)
  if (!match) return null
  const amount = Number(match[1])
  return Number.isFinite(amount) && amount > 0 ? amount : null
}

/**
 * Find a relay subscription payment in provider account-history rows.
 *
 * The payment is a normal HOM transfer/recurrent transfer whose memo names the
 * provider listing product. The payer must be the blog account and the
 * recipient must be the provider account.
 *
 * @returns {{txid: string, amount: number, amountLabel: string, timestamp: string}|null}
 */
export function findRelayPayment (rows, { provider, blog, product, minAmount = 0 } = {}) {
  const owner = normalizeAccount(blog)
  const payee = normalizeAccount(provider)
  const ref = String(product || '').trim().toLowerCase()
  if (!isAccount(owner) || !isAccount(payee) || !isProduct(ref)) return null
  const list = Array.isArray(rows) ? rows : []
  for (let index = list.length - 1; index >= 0; index--) {
    const row = list[index]
    const record = Array.isArray(row) ? row[1] : row
    if (!isPlainObject(record) || !Array.isArray(record.op) || record.op.length < 2) continue
    const [name, body] = record.op
    if (!['transfer', 'recurrent_transfer', 'fill_recurrent_transfer'].includes(name)) continue
    if (!isPlainObject(body)) continue
    if (normalizeAccount(body.from) !== owner || normalizeAccount(body.to) !== payee) continue
    const amount = parseHbd(body.amount)
    if (amount === null || amount < Number(minAmount || 0)) continue
    let memo
    try { memo = JSON.parse(String(body.memo || '')) } catch { continue }
    if (!isPlainObject(memo) || String(memo.product || '').toLowerCase() !== ref) continue
    return {
      txid: String(record.trx_id || ''),
      amount,
      amountLabel: String(body.amount),
      timestamp: String(record.timestamp || '')
    }
  }
  return null
}

export function createTokenRecord ({ blog, product, relayAccount, container = 'banksia-vault', hours = 24, claimTxid = '' }) {
  const tenant = tenantRecord({ blog, product, relayAccount, container })
  if (!tenant) return null
  const now = Date.now()
  return {
    token: randomToken(),
    blog: tenant.blog,
    product: tenant.product,
    container: tenant.container,
    relayAccount: tenant.relayAccount,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + hours * 60 * 60 * 1000).toISOString(),
    usedAt: null,
    claimTxid: claimTxid || null
  }
}

export function randomToken () {
  return randomBytes(32).toString('base64url')
}

function base64UrlDecode (value) {
  const text = String(value || '').replace(/-/g, '+').replace(/_/g, '/')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text)) throw new Error('Invalid base64url value.')
  const padded = text + '='.repeat((4 - text.length % 4) % 4)
  return new Uint8Array(Buffer.from(padded, 'base64'))
}

function decodeKey (value) {
  let bytes
  try {
    bytes = base64UrlDecode(value)
  } catch (error) {
    throw new Error('The bundle contains an invalid 32-byte key.', { cause: error })
  }
  if (bytes.length !== 32) throw new Error('The bundle contains an invalid 32-byte key.')
  return bytes
}

function validatePeriodRings (periodRings, label = 'The bundle periodRings') {
  if (periodRings === undefined || periodRings === null) return
  if (!isPlainObject(periodRings)) throw new Error(label + ' must be an object.')
  for (const [period, entry] of Object.entries(periodRings)) {
    if (!PERIOD_RE.test(period)) throw new Error(label + ' has an invalid period.')
    if (!isPlainObject(entry)) throw new Error(label + ' entry is invalid.')
    if (typeof entry.ringId !== 'string' || !entry.ringId.trim()) {
      throw new Error(label + ' ringId is invalid.')
    }
    try {
      decodeKey(entry.ringKey)
    } catch (error) {
      throw new Error(label + ' ringKey is invalid.', { cause: error })
    }
  }
}

function validateTierKeys (tierKeys) {
  if (tierKeys === undefined || tierKeys === null) return
  if (!isPlainObject(tierKeys)) throw new Error('The bundle tierKeys must be an object.')
  for (const [tier, set] of Object.entries(tierKeys)) {
    if (tier === 'member' || !TIER_RE.test(tier)) {
      throw new Error('The bundle tierKeys has an invalid tier id.')
    }
    if (!isPlainObject(set)) throw new Error('The bundle tier key set is invalid.')
    if (!isPlainObject(set.keyring)) throw new Error('The bundle tier keyring is missing.')
    for (const [kid, value] of Object.entries(set.keyring)) {
      if (!PERIOD_RE.test(kid)) throw new Error('The bundle tier keyring has an invalid period.')
      decodeKey(value)
    }
    if (!PERIOD_RE.test(String(set.kid || ''))) throw new Error('The bundle tier kid is invalid.')
    if (!PERIOD_RE.test(String(set.ringKid || ''))) throw new Error('The bundle tier ringKid is invalid.')
    decodeKey(set.ringKey)
    if (set.ringId !== undefined && (typeof set.ringId !== 'string' || !set.ringId.trim())) {
      throw new Error('The bundle tier ringId is invalid.')
    }
    validatePeriodRings(set.periodRings, 'The bundle tier periodRings')
  }
}

/** Validate the decrypted relay bundle payload shape. */
export function validateBundlePayload (payload) {
  if (!isPlainObject(payload)) throw new Error('The bundle payload is invalid.')
  if (!isPlainObject(payload.keyring)) throw new Error('The bundle keyring is missing.')
  for (const [kid, value] of Object.entries(payload.keyring)) {
    if (!PERIOD_RE.test(kid)) throw new Error('The bundle keyring has an invalid period.')
    decodeKey(value)
  }
  if (!PERIOD_RE.test(String(payload.ringKid || ''))) throw new Error('The bundle ringKid is invalid.')
  if (!PERIOD_RE.test(String(payload.period || ''))) throw new Error('The bundle period is invalid.')
  decodeKey(payload.ringKey)
  if (!Number.isFinite(Date.parse(String(payload.createdAt || '')))) {
    throw new Error('The bundle creation time is invalid.')
  }
  validateTierKeys(payload.tierKeys)
  validatePeriodRings(payload.periodRings)
  return payload
}

/**
 * Decompress (when `comp` is set) and validate decrypted bundle plaintext.
 */
function parseBundlePayload (bytes, comp) {
  let raw = bytes
  if (comp !== undefined && comp !== null) {
    if (comp !== COMPRESSION_GZIP) throw new Error('The bundle compression is unsupported.')
    try {
      raw = new Uint8Array(gunzipSync(bytes, { maxOutputLength: MAX_DECOMPRESSED_BYTES }))
    } catch (error) {
      throw new Error('The compressed bundle could not be read.', { cause: error })
    }
  }
  let payload
  try {
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw))
  } catch (error) {
    throw new Error('The bundle payload is invalid.', { cause: error })
  }
  return validateBundlePayload(payload)
}

function privateScalar (privateKey) {
  let scalar
  if (typeof privateKey === 'string') {
    try {
      scalar = base64UrlDecode(privateKey.trim())
    } catch (error) {
      throw new Error('The relay bundle private key is invalid.', { cause: error })
    }
  } else if (isPlainObject(privateKey)) {
    if (privateKey.kty !== 'EC' || privateKey.crv !== 'P-256' || typeof privateKey.d !== 'string') {
      throw new Error('The relay bundle private key is invalid.')
    }
    try {
      scalar = base64UrlDecode(privateKey.d)
    } catch (error) {
      throw new Error('The relay bundle private key is invalid.', { cause: error })
    }
  } else {
    throw new Error('The relay bundle private key is invalid.')
  }
  if (scalar.length !== 32) throw new Error('The relay bundle private key is invalid.')
  return scalar
}

function publicJwkFromScalar (scalar) {
  let publicKey
  try {
    const ecdh = createECDH('prime256v1')
    ecdh.setPrivateKey(Buffer.from(scalar))
    publicKey = ecdh.getPublicKey(null, 'uncompressed')
  } catch (error) {
    throw new Error('The relay bundle private key is invalid.', { cause: error })
  }
  return {
    kty: 'EC',
    crv: 'P-256',
    x: Buffer.from(publicKey.subarray(1, 33)).toString('base64url'),
    y: Buffer.from(publicKey.subarray(33, 65)).toString('base64url')
  }
}

/**
 * Derive the public JWK a creator encrypts a v2 bundle to.
 *
 * Accepts a base64url 32-byte P-256 scalar or an EC private JWK.
 */
export function toPublicBundleKey (privateKey) {
  return publicJwkFromScalar(privateScalar(privateKey))
}

/** Import a base64url scalar or EC private JWK as a non-extractable ECDH key. */
export async function parseRelayPrivateKey (privateKey) {
  const scalar = privateScalar(privateKey)
  const { x, y } = publicJwkFromScalar(scalar)
  try {
    return await webcrypto.subtle.importKey(
      'jwk',
      { kty: 'EC', crv: 'P-256', x, y, d: Buffer.from(scalar).toString('base64url') },
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits']
    )
  } catch (error) {
    throw new Error('The relay bundle private key is invalid.', { cause: error })
  }
}

/**
 * Decrypt and validate a relay bundle before it is accepted.
 *
 * This prevents a wrong passphrase or malformed keyring from taking down a
 * multi-tenant relay on restart.
 */
export async function openRelayBundle (bundle, passphrase) {
  const problem = validateBundleEnvelope(bundle, {
    blog: bundle && bundle.blog,
    relayAccount: bundle && bundle.relay_account
  })
  if (problem) throw new Error(problem)
  if (typeof passphrase !== 'string' || passphrase.length < 12) throw new Error('The bundle passphrase is invalid.')
  const kdf = bundle.kdf
  if (!isPlainObject(kdf) || kdf.name !== 'PBKDF2' || kdf.hash !== 'SHA-256') {
    throw new Error('The bundle KDF is invalid.')
  }
  const iterations = Number(kdf.iterations)
  if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 5000000) {
    throw new Error('The bundle KDF iteration count is out of range.')
  }
  const salt = base64UrlDecode(kdf.salt)
  const iv = base64UrlDecode(bundle.iv)
  if (iv.length !== 12) throw new Error('The bundle IV is invalid.')
  const aad = new TextEncoder().encode('banksia.vault.relay@1|' +
    normalizeAccount(bundle.blog) + '|' + normalizeAccount(bundle.relay_account))
  try {
    const base = await webcrypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    )
    const key = await webcrypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    )
    const plain = await webcrypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aad },
      key,
      base64UrlDecode(bundle.ct)
    )
    return parseBundlePayload(new Uint8Array(plain), bundle.comp)
  } catch (error) {
    if (/bundle|payload|keyring|ringKid|period|creation|KDF|IV|passphrase|tier/i.test(String(error?.message || ''))) {
      throw error
    }
    throw new Error('The passphrase does not open this bundle.', { cause: error })
  }
}

/**
 * Decrypt and validate a v2 public-key relay bundle.
 *
 * The ephemeral P-256 key in `bundle.epk` and the relay private scalar derive
 * AES-256-GCM key material through HKDF-SHA256. The envelope AAD binds the blog,
 * relay account and ephemeral public coordinates.
 */
export async function openEncryptedRelayBundle (
  bundle,
  privateKey,
  { blog = bundle?.blog, relayAccount = bundle?.relay_account } = {}
) {
  const problem = validateBundleEnvelope(bundle, { blog, relayAccount })
  if (problem) throw new Error(problem)
  if (bundle.v !== 2) throw new Error('This is not a banksia.vault.relay@2 bundle.')
  if (!privateKey) throw new Error('The relay bundle private key is missing.')
  const owner = normalizeAccount(bundle.blog)
  const relay = normalizeAccount(bundle.relay_account)
  const relayKey = await parseRelayPrivateKey(privateKey)
  const epk = bundle.epk
  let ephemeralKey
  try {
    ephemeralKey = await webcrypto.subtle.importKey(
      'jwk',
      { kty: 'EC', crv: 'P-256', x: epk.x, y: epk.y },
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    )
  } catch (error) {
    throw new Error('The bundle ephemeral key is invalid.', { cause: error })
  }
  let shared
  try {
    shared = await webcrypto.subtle.deriveBits(
      { name: 'ECDH', public: ephemeralKey },
      relayKey,
      256
    )
  } catch (error) {
    throw new Error('The relay bundle key exchange failed.', { cause: error })
  }
  const base = await webcrypto.subtle.importKey(
    'raw',
    new Uint8Array(shared),
    'HKDF',
    false,
    ['deriveKey']
  )
  const key = await webcrypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode(RELAY_BUNDLE_AAD_PREFIX_V2 + '|' + owner + '|' + relay),
      info: new TextEncoder().encode(RELAY_BUNDLE_AAD_PREFIX_V2 + '|key')
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  )
  const aad = new TextEncoder().encode(
    RELAY_BUNDLE_AAD_PREFIX_V2 + '|' + owner + '|' + relay + '|' + epk.x + '|' + epk.y
  )
  let plain
  try {
    plain = await webcrypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64UrlDecode(bundle.iv),
        additionalData: aad,
        tagLength: 128
      },
      key,
      base64UrlDecode(bundle.ct)
    )
  } catch (error) {
    throw new Error('The relay private key does not open this bundle.', { cause: error })
  }
  return parseBundlePayload(new Uint8Array(plain), bundle.comp)
}

/**
 * Remove a tenant from a v1 or v2 relay config. Returns the next config and
 * whether anything changed.
 */
export function removeRelayTenant (config, blog) {
  if (!isPlainObject(config)) throw new Error('The relay config must be an object.')
  const owner = normalizeAccount(blog)
  if (config.v === 1) {
    if (normalizeAccount(config.blog) !== owner) return { config, changed: false }
    return {
      config: {
        v: 2,
        dataDir: config.dataDir || 'data',
        secretFile: config.secretFile || 'data/secrets.env',
        hive: config.hive,
        bulletin: config.bulletin,
        admin: config.admin,
        dryRun: Boolean(config.dryRun),
        relays: []
      },
      changed: true
    }
  }
  if (config.v !== 2) throw new Error('Unsupported relay config version.')
  const relays = Array.isArray(config.relays) ? config.relays : []
  const next = relays.filter(entry =>
    normalizeAccount(entry.blog) !== owner && String(entry.id || '').toLowerCase() !== owner
  )
  if (next.length === relays.length) return { config, changed: false }
  return { config: { ...config, relays: next }, changed: true }
}

/**
 * Resolve a subscription window from the latest relay payment.
 *
 * `paidThrough` is the moment the paid period ends. A tenant is overdue inside
 * the grace window and suspended after it.
 */
export function paymentWindow ({ lastPaymentAt, recurrenceHours = 730, graceHours = 72, now = Date.now() } = {}) {
  const paidAt = Date.parse(String(lastPaymentAt || ''))
  if (!Number.isFinite(paidAt)) {
    return { paidAt: null, paidThrough: null, overdue: false, suspend: false }
  }
  const periodMs = Math.max(1, Number(recurrenceHours) || 730) * 60 * 60 * 1000
  const graceMs = Math.max(0, Number(graceHours) || 0) * 60 * 60 * 1000
  const paidThrough = paidAt + periodMs
  return {
    paidAt,
    paidThrough,
    overdue: now > paidThrough,
    suspend: now > paidThrough + graceMs
  }
}

/** Latest relay payment per payer from provider account-history rows. */
export function latestRelayPayments (rows, { provider, product, minAmount = 0 } = {}) {
  const payee = normalizeAccount(provider)
  const ref = String(product || '').trim().toLowerCase()
  if (!isAccount(payee) || !isProduct(ref)) return new Map()
  const payments = new Map()
  for (const row of Array.isArray(rows) ? rows : []) {
    const record = Array.isArray(row) ? row[1] : row
    if (!isPlainObject(record) || !Array.isArray(record.op) || record.op.length < 2) continue
    const [name, body] = record.op
    if (!['transfer', 'recurrent_transfer', 'fill_recurrent_transfer'].includes(name)) continue
    if (!isPlainObject(body)) continue
    if (normalizeAccount(body.to) !== payee) continue
    const payer = normalizeAccount(body.from)
    if (!isAccount(payer)) continue
    const amount = parseHbd(body.amount)
    if (amount === null || amount < Number(minAmount || 0)) continue
    let memo
    try { memo = JSON.parse(String(body.memo || '')) } catch { continue }
    if (!isPlainObject(memo) || String(memo.product || '').toLowerCase() !== ref) continue
    const current = payments.get(payer)
    const timestamp = String(record.timestamp || '')
    if (!current || Date.parse(timestamp) > Date.parse(current.timestamp)) {
      payments.set(payer, { txid: String(record.trx_id || ''), amount, amountLabel: String(body.amount), timestamp })
    }
  }
  return payments
}

/** Read every tenant state file. Missing or corrupt files are skipped. */
export async function readTenantStates (dataDir) {
  let names
  try {
    names = (await readdir(join(dataDir, 'tenants'))).filter(name => name.endsWith('.json')).sort()
  } catch {
    return []
  }
  const states = []
  for (const name of names) {
    try {
      const state = JSON.parse(await readFile(join(dataDir, 'tenants', name), 'utf8'))
      if (isPlainObject(state) && isAccount(state.blog)) states.push(state)
    } catch {
      // A corrupt state file is treated as an absent tenant.
    }
  }
  return states
}

export const RC_REGEN_DAYS = 5
export const DEFAULT_COMMENT_COST = 1_150_000_000
export const BULLETIN_OVERHEAD = 1.4

/**
 * Estimate how many tenants the relay account can sustain from its current RC
 * capacity. Capacity follows stake and delegations automatically because it is
 * derived from `max_rc`, not from a configured limit.
 */
export function estimateCapacity ({
  maxRc = 0,
  commentCost = DEFAULT_COMMENT_COST,
  shards = 1,
  safety = 1.5,
  bulletinsPerTenantPerDay = 1
} = {}) {
  const rc = Math.max(0, Number(maxRc) || 0)
  const cost = Math.max(1, Number(commentCost) || DEFAULT_COMMENT_COST)
  const sustainable = rc / RC_REGEN_DAYS
  const perBulletin = cost * (1 + Math.max(0, shards) + BULLETIN_OVERHEAD)
  // Event-driven status writes; reserve one per day.
  const budget = Math.max(0, sustainable - cost)
  const perTenant = perBulletin * Math.max(1, bulletinsPerTenantPerDay) * Math.max(1, safety)
  return {
    maxTenants: Math.floor(budget / perTenant),
    maxRc: Math.round(rc),
    rcPerDay: Math.round(sustainable),
    bulletinCost: Math.round(perBulletin)
  }
}
