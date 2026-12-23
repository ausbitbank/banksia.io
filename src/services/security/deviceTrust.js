// Local device trust registry.
//
// Each account's trusted and revoked devices live only in this browser's
// localStorage registry. Private key material for a device created on this
// browser never leaves Web Crypto: it is held as a non-extractable CryptoKey in
// IndexedDB when available, otherwise in memory for the session. Nothing here
// signs for the chain, queues a transaction, or broadcasts.

import {
  base64UrlDecode,
  base64UrlEncode,
  canonicalJson,
  randomBytes,
  sha256Hex
} from 'src/services/vault/vaultCrypto'

export const DEVICE_TRUST_STORAGE_KEY = 'banksia.deviceTrust.v1'
export const DEVICE_TRUST_SCHEMA_VERSION = 1
export const ENROLLMENT_CODE_PREFIX = 'banksia-device-1.'
export const MAX_ENROLLMENT_CODE_LENGTH = 4096
export const ENROLLMENT_CODE_TTL_MS = 15 * 60 * 1000
export const ENROLLMENT_CODE_CLOCK_SKEW_MS = 60 * 1000
export const MAX_DEVICES = 16
export const DEFAULT_ACCOUNT = 'local'
export const DEVICE_SCOPES = Object.freeze([
  'signing-review',
  'kit-sync',
  'vault-reader',
  'publishing'
])

const MAX_LABEL_LENGTH = 64
const MAX_REASON_LENGTH = 200
const BASE64URL_COORD_RE = /^[A-Za-z0-9_-]{43}$/
const BASE64URL_BODY_RE = /^[A-Za-z0-9_-]+$/
const FINGERPRINT_RE = /^[0-9a-f]{64}$/
const ACCOUNT_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/
const PRIVATE_KEY_DB_NAME = 'banksia-device-trust'
const PRIVATE_KEY_DB_VERSION = 1
const PRIVATE_KEY_STORE = 'self-private-keys'
const utf8Encoder = new TextEncoder()
const utf8Decoder = new TextDecoder('utf-8', { fatal: true })

export class DeviceTrustError extends Error {
  constructor (code, message, options = {}) {
    super(message, options)
    this.name = 'DeviceTrustError'
    this.code = code
  }
}

function isPlainObject (value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  if (Object.prototype.toString.call(value) !== '[object Object]') return false
  const proto = Object.getPrototypeOf(value)
  return proto === null || Object.getPrototypeOf(proto) === null
}

function hasControlCharacters (value) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

function getSubtle () {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new DeviceTrustError('unavailable', 'Web Crypto is unavailable in this browser.')
  return subtle
}

export function normalizeAccount (value) {
  if (value === undefined || value === null) return DEFAULT_ACCOUNT
  if (typeof value !== 'string') throw new DeviceTrustError('invalid-account', 'Account must be a string.')
  const trimmed = value.trim()
  if (!trimmed) return DEFAULT_ACCOUNT
  const account = trimmed.replace(/^@/, '').toLowerCase()
  if (!ACCOUNT_RE.test(account)) {
    throw new DeviceTrustError('invalid-account', 'Use a valid account name or "local".')
  }
  return account
}

function normalizeDeviceId (value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new DeviceTrustError('invalid-device', 'A device id is required.')
  }
  return value.trim()
}

function normalizeTimestamp (value, fallback = Date.now()) {
  const timestamp = value === undefined ? fallback : value
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new DeviceTrustError('invalid-time', 'Timestamp must be a non-negative integer.')
  }
  return timestamp
}

function normalizeLabel (value) {
  if (typeof value !== 'string') throw new DeviceTrustError('invalid-label', 'Device label must be text.')
  const label = value.trim()
  if (!label) throw new DeviceTrustError('invalid-label', 'Give this device a label.')
  if (label.length > MAX_LABEL_LENGTH) {
    throw new DeviceTrustError('invalid-label', `Device labels are limited to ${MAX_LABEL_LENGTH} characters.`)
  }
  if (hasControlCharacters(label)) {
    throw new DeviceTrustError('invalid-label', 'Device label contains unsupported control characters.')
  }
  return label
}

function normalizeReason (value) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new DeviceTrustError('invalid-reason', 'Reason must be text.')
  const reason = value.trim()
  if (reason.length > MAX_REASON_LENGTH) {
    throw new DeviceTrustError('invalid-reason', `Reasons are limited to ${MAX_REASON_LENGTH} characters.`)
  }
  if (hasControlCharacters(reason)) {
    throw new DeviceTrustError('invalid-reason', 'Reason contains unsupported control characters.')
  }
  return reason
}

export function normalizeScopes (value) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new DeviceTrustError('invalid-scope', 'Select at least one device scope.')
  }
  if (value.length > DEVICE_SCOPES.length) {
    throw new DeviceTrustError('invalid-scope', 'Too many device scopes were selected.')
  }
  const seen = new Set()
  const scopes = []
  for (const scope of value) {
    if (typeof scope !== 'string' || !DEVICE_SCOPES.includes(scope)) {
      throw new DeviceTrustError('invalid-scope', 'Device scope is not allowed.')
    }
    if (seen.has(scope)) {
      throw new DeviceTrustError('invalid-scope', 'Duplicate device scope.')
    }
    seen.add(scope)
    scopes.push(scope)
  }
  return scopes
}

function canonicalPublicJwk (value) {
  if (!isPlainObject(value)) {
    throw new DeviceTrustError('invalid-key', 'The public key must be a JWK object.')
  }
  if (value.kty !== 'EC' || value.crv !== 'P-256') {
    throw new DeviceTrustError('invalid-key', 'The public key must be a P-256 EC key.')
  }
  if (
    typeof value.x !== 'string' || !BASE64URL_COORD_RE.test(value.x) ||
    typeof value.y !== 'string' || !BASE64URL_COORD_RE.test(value.y)
  ) {
    throw new DeviceTrustError('invalid-key', 'The public key coordinates are invalid.')
  }
  return { kty: 'EC', crv: 'P-256', x: value.x, y: value.y }
}

function strictPublicJwk (value) {
  if (!isPlainObject(value)) {
    throw new DeviceTrustError('invalid-key', 'The public key must be a JWK object.')
  }
  const fields = ['kty', 'crv', 'x', 'y']
  const keys = Object.keys(value)
  if (keys.length !== fields.length || fields.some(field => !Object.prototype.hasOwnProperty.call(value, field))) {
    throw new DeviceTrustError('invalid-key', 'The public key contains unsupported JWK fields.')
  }
  return canonicalPublicJwk(value)
}

function randomId () {
  const bytes = randomBytes(16)
  let out = ''
  for (let index = 0; index < bytes.length; index += 1) {
    out += bytes[index].toString(16).padStart(2, '0')
  }
  return out
}

function createUniqueId (items) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = randomId()
    if (!items.some(item => item.id === id)) return id
  }
  throw new DeviceTrustError('id-generation-failed', 'Could not allocate a unique local id.')
}

export async function generateDeviceKeypair ({ extractable = false } = {}) {
  const subtle = getSubtle()
  let keyPair
  try {
    keyPair = await subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      extractable === true,
      ['sign', 'verify']
    )
  } catch (error) {
    throw new DeviceTrustError('key-generation-failed', 'Could not generate a device keypair in this browser.', { cause: error })
  }
  if (!keyPair?.privateKey || !keyPair?.publicKey) {
    throw new DeviceTrustError('key-generation-failed', 'The browser returned an incomplete device keypair.')
  }
  try {
    const exported = await subtle.exportKey('jwk', keyPair.publicKey)
    return {
      publicKey: keyPair.publicKey,
      privateKey: keyPair.privateKey,
      publicKeyJwk: canonicalPublicJwk(exported)
    }
  } catch (error) {
    if (error instanceof DeviceTrustError) throw error
    throw new DeviceTrustError('key-generation-failed', 'Could not export the device public key.', { cause: error })
  }
}

export async function fingerprintPublicKey (publicKeyJwk) {
  const canonical = canonicalPublicJwk(publicKeyJwk)
  try {
    return await sha256Hex(canonicalJson(canonical))
  } catch (error) {
    throw new DeviceTrustError('unavailable', 'Could not compute the device fingerprint.', { cause: error })
  }
}

export function exportEnrollmentCode ({
  publicKeyJwk,
  label,
  scopes,
  requestedAt = Date.now()
} = {}) {
  const canonical = canonicalPublicJwk(publicKeyJwk)
  const normalizedLabel = normalizeLabel(label)
  const normalizedScopes = normalizeScopes(scopes)
  const timestamp = normalizeTimestamp(requestedAt)
  if (timestamp <= 0) throw new DeviceTrustError('invalid-time', 'requestedAt must be a positive timestamp.')
  const payload = {
    publicKeyJwk: canonical,
    label: normalizedLabel,
    scopes: normalizedScopes,
    requestedAt: timestamp
  }
  let body
  try {
    body = base64UrlEncode(utf8Encoder.encode(JSON.stringify(payload)))
  } catch (error) {
    throw new DeviceTrustError('invalid-code', 'Could not encode the enrollment code.', { cause: error })
  }
  const code = ENROLLMENT_CODE_PREFIX + body
  if (code.length > MAX_ENROLLMENT_CODE_LENGTH) {
    throw new DeviceTrustError('oversized-code', 'The enrollment code is too large.')
  }
  return code
}

export function parseEnrollmentCode (code, { now = Date.now() } = {}) {
  if (typeof code !== 'string') throw new DeviceTrustError('invalid-code', 'Enrollment code must be text.')
  const trimmed = code.trim()
  if (!trimmed) throw new DeviceTrustError('invalid-code', 'Paste an enrollment code to continue.')
  if (trimmed.length > MAX_ENROLLMENT_CODE_LENGTH) {
    throw new DeviceTrustError('oversized-code', 'The enrollment code is too large.')
  }
  if (!trimmed.startsWith(ENROLLMENT_CODE_PREFIX)) {
    throw new DeviceTrustError('invalid-code', 'This does not look like a Banksia device enrollment code.')
  }
  const body = trimmed.slice(ENROLLMENT_CODE_PREFIX.length)
  if (!body || !BASE64URL_BODY_RE.test(body)) {
    throw new DeviceTrustError('invalid-code', 'The enrollment code encoding is invalid.')
  }
  let payload
  try {
    const bytes = base64UrlDecode(body)
    payload = JSON.parse(utf8Decoder.decode(bytes))
  } catch (error) {
    throw new DeviceTrustError('invalid-code', 'The enrollment code could not be decoded.', { cause: error })
  }
  if (!isPlainObject(payload)) {
    throw new DeviceTrustError('invalid-code', 'The enrollment code payload must be an object.')
  }
  const fields = ['publicKeyJwk', 'label', 'scopes', 'requestedAt']
  const keys = Object.keys(payload)
  if (keys.length !== fields.length || fields.some(field => !Object.prototype.hasOwnProperty.call(payload, field))) {
    throw new DeviceTrustError('invalid-code', 'The enrollment code payload has unexpected fields.')
  }
  let publicKeyJwk
  let label
  let scopes
  try {
    publicKeyJwk = strictPublicJwk(payload.publicKeyJwk)
    label = normalizeLabel(payload.label)
    scopes = normalizeScopes(payload.scopes)
  } catch (error) {
    if (error instanceof DeviceTrustError) {
      throw new DeviceTrustError('invalid-code', 'The enrollment code payload is invalid.', { cause: error })
    }
    throw error
  }
  if (!Number.isSafeInteger(payload.requestedAt) || payload.requestedAt <= 0) {
    throw new DeviceTrustError('invalid-code', 'The enrollment code timestamp is invalid.')
  }
  const effectiveNow = normalizeTimestamp(now)
  if (payload.requestedAt > effectiveNow + ENROLLMENT_CODE_CLOCK_SKEW_MS) {
    throw new DeviceTrustError('invalid-code', 'This enrollment code is dated in the future. Check this device clock and generate a fresh code on the other device.')
  }
  if (effectiveNow > payload.requestedAt + ENROLLMENT_CODE_TTL_MS) {
    throw new DeviceTrustError('expired-code', 'This enrollment code has expired. Generate a fresh code on the device.')
  }
  return { publicKeyJwk, label, scopes, requestedAt: payload.requestedAt }
}

// ---------------------------------------------------------------------------
// Local self private keys: IndexedDB when available, memory otherwise.

const memorySelfKeys = new Map()
let privateKeyDbPromise = null

function privateKeyStoreId (account, deviceId) {
  return `${normalizeAccount(account)}:${deviceId}`
}

function getIndexedDb () {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB ? indexedDB : null
  } catch {
    return null
  }
}

function openPrivateKeyDb () {
  if (!getIndexedDb()) return Promise.resolve(null)
  if (!privateKeyDbPromise) {
    privateKeyDbPromise = new Promise(resolve => {
      let request
      try {
        request = indexedDB.open(PRIVATE_KEY_DB_NAME, PRIVATE_KEY_DB_VERSION)
      } catch {
        resolve(null)
        return
      }
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(PRIVATE_KEY_STORE)) {
          db.createObjectStore(PRIVATE_KEY_STORE)
        }
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          db.close()
          privateKeyDbPromise = null
        }
        resolve(db)
      }
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    })
  }
  return privateKeyDbPromise
}

async function idbPutPrivateKey (key, privateKey) {
  const db = await openPrivateKeyDb()
  if (!db) return false
  return new Promise(resolve => {
    try {
      const transaction = db.transaction(PRIVATE_KEY_STORE, 'readwrite')
      transaction.objectStore(PRIVATE_KEY_STORE).put(privateKey, key)
      transaction.oncomplete = () => resolve(true)
      transaction.onerror = () => resolve(false)
      transaction.onabort = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

async function idbGetPrivateKey (key) {
  const db = await openPrivateKeyDb()
  if (!db) return null
  return new Promise(resolve => {
    try {
      const transaction = db.transaction(PRIVATE_KEY_STORE, 'readonly')
      const request = transaction.objectStore(PRIVATE_KEY_STORE).get(key)
      request.onsuccess = () => resolve(request.result || null)
      request.onerror = () => resolve(null)
      transaction.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function idbDeletePrivateKey (key) {
  const db = await openPrivateKeyDb()
  if (!db) return false
  return new Promise(resolve => {
    try {
      const transaction = db.transaction(PRIVATE_KEY_STORE, 'readwrite')
      transaction.objectStore(PRIVATE_KEY_STORE).delete(key)
      transaction.oncomplete = () => resolve(true)
      transaction.onerror = () => resolve(false)
      transaction.onabort = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

function isStoredPrivateKey (key) {
  return Boolean(
    key &&
    typeof key === 'object' &&
    key.type === 'private' &&
    key.algorithm?.name === 'ECDSA' &&
    key.algorithm?.namedCurve === 'P-256' &&
    Array.isArray(key.usages) &&
    key.usages.includes('sign') &&
    key.extractable === false
  )
}

export async function saveSelfPrivateKey ({
  account = DEFAULT_ACCOUNT,
  deviceId,
  privateKey
} = {}) {
  const normalizedAccount = normalizeAccount(account)
  const id = normalizeDeviceId(deviceId)
  if (
    !privateKey ||
    typeof privateKey !== 'object' ||
    privateKey.type !== 'private' ||
    privateKey.algorithm?.name !== 'ECDSA' ||
    privateKey.algorithm?.namedCurve !== 'P-256' ||
    !Array.isArray(privateKey.usages) ||
    !privateKey.usages.includes('sign')
  ) {
    throw new DeviceTrustError('invalid-key', 'A P-256 ECDSA private signing key is required.')
  }
  if (privateKey.extractable !== false) {
    throw new DeviceTrustError('exportable-key', 'Only non-extractable device private keys can be stored.')
  }
  const key = privateKeyStoreId(normalizedAccount, id)
  memorySelfKeys.set(key, privateKey)
  const persisted = await idbPutPrivateKey(key, privateKey)
  return persisted ? 'indexeddb' : 'memory'
}

export async function getSelfPrivateKey ({
  account = DEFAULT_ACCOUNT,
  deviceId
} = {}) {
  const normalizedAccount = normalizeAccount(account)
  if (typeof deviceId !== 'string' || !deviceId.trim()) return null
  const key = privateKeyStoreId(normalizedAccount, deviceId.trim())
  const cached = memorySelfKeys.get(key)
  if (cached) return cached
  const stored = await idbGetPrivateKey(key)
  if (stored && isStoredPrivateKey(stored)) {
    memorySelfKeys.set(key, stored)
    return stored
  }
  if (stored) await idbDeletePrivateKey(key)
  return null
}

export async function deleteSelfPrivateKey ({
  account = DEFAULT_ACCOUNT,
  deviceId
} = {}) {
  const normalizedAccount = normalizeAccount(account)
  if (typeof deviceId !== 'string' || !deviceId.trim()) return false
  const key = privateKeyStoreId(normalizedAccount, deviceId.trim())
  memorySelfKeys.delete(key)
  await idbDeletePrivateKey(key)
  return true
}

// ---------------------------------------------------------------------------
// localStorage registry, partitioned per account under one versioned key.

function emptyBucket () {
  return { selfDeviceId: null, devices: [], audit: [] }
}

function cloneDevice (device) {
  return {
    ...device,
    publicKeyJwk: { ...device.publicKeyJwk },
    scopes: [...device.scopes]
  }
}

function getStorage () {
  try {
    const storage = globalThis.localStorage
    if (!storage) throw new Error('localStorage is missing')
    return storage
  } catch (error) {
    throw new DeviceTrustError('storage-unavailable', 'Local device trust storage is unavailable in this browser.', { cause: error })
  }
}

function corruptRegistry (cause) {
  return new DeviceTrustError('corrupt-registry', 'The local device trust registry could not be read.', { cause })
}

function parseStoredDevice (value) {
  try {
    if (!isPlainObject(value)) throw new Error('device must be an object')
    if (typeof value.id !== 'string' || !value.id) throw new Error('device id missing')
    if (typeof value.label !== 'string' || !value.label) throw new Error('device label missing')
    const publicKeyJwk = strictPublicJwk(value.publicKeyJwk)
    if (typeof value.fingerprint !== 'string' || !FINGERPRINT_RE.test(value.fingerprint)) {
      throw new Error('device fingerprint invalid')
    }
    const scopes = normalizeScopes(value.scopes)
    if (!Number.isSafeInteger(value.createdAt) || value.createdAt < 0) throw new Error('createdAt invalid')
    if (!Number.isSafeInteger(value.lastSeenAt) || value.lastSeenAt < 0) throw new Error('lastSeenAt invalid')
    if (value.status !== 'trusted' && value.status !== 'revoked') throw new Error('status invalid')
    let revokedAt = null
    if (value.revokedAt !== null && value.revokedAt !== undefined) {
      if (!Number.isSafeInteger(value.revokedAt) || value.revokedAt < 0) throw new Error('revokedAt invalid')
      revokedAt = value.revokedAt
    }
    if (value.status === 'revoked' && revokedAt === null) throw new Error('revoked device needs revokedAt')
    const revokedReason = typeof value.revokedReason === 'string' ? value.revokedReason : ''
    return {
      id: value.id,
      label: value.label,
      publicKeyJwk,
      fingerprint: value.fingerprint,
      scopes,
      createdAt: value.createdAt,
      lastSeenAt: value.lastSeenAt,
      status: value.status,
      revokedAt,
      revokedReason
    }
  } catch (error) {
    throw corruptRegistry(error)
  }
}

function parseStoredAudit (value) {
  try {
    if (!isPlainObject(value)) throw new Error('audit entry must be an object')
    if (typeof value.id !== 'string' || !value.id) throw new Error('audit id missing')
    if (typeof value.deviceId !== 'string' || !value.deviceId) throw new Error('audit deviceId missing')
    if (typeof value.fingerprint !== 'string' || !FINGERPRINT_RE.test(value.fingerprint)) {
      throw new Error('audit fingerprint invalid')
    }
    if (typeof value.action !== 'string' || !value.action) throw new Error('audit action missing')
    if (typeof value.reason !== 'string') throw new Error('audit reason invalid')
    if (!Number.isSafeInteger(value.at) || value.at < 0) throw new Error('audit timestamp invalid')
    return {
      id: value.id,
      deviceId: value.deviceId,
      fingerprint: value.fingerprint,
      action: value.action,
      reason: value.reason,
      at: value.at
    }
  } catch (error) {
    throw corruptRegistry(error)
  }
}

function parseBucket (raw) {
  try {
    if (!isPlainObject(raw)) throw new Error('bucket must be an object')
    if (!Array.isArray(raw.devices) || !Array.isArray(raw.audit)) throw new Error('bucket lists missing')
    let selfDeviceId = null
    if (raw.selfDeviceId !== null && raw.selfDeviceId !== undefined) {
      if (typeof raw.selfDeviceId !== 'string' || !raw.selfDeviceId) throw new Error('selfDeviceId invalid')
      selfDeviceId = raw.selfDeviceId
    }
    return {
      selfDeviceId,
      devices: raw.devices.map(parseStoredDevice),
      audit: raw.audit.map(parseStoredAudit)
    }
  } catch (error) {
    if (error instanceof DeviceTrustError && error.code === 'corrupt-registry') throw error
    throw corruptRegistry(error)
  }
}

function readStore () {
  const storage = getStorage()
  let raw
  try {
    raw = storage.getItem(DEVICE_TRUST_STORAGE_KEY)
  } catch (error) {
    throw new DeviceTrustError('storage-unavailable', 'Could not read the local device trust registry.', { cause: error })
  }
  if (raw === null || raw === undefined || raw === '') {
    return { version: DEVICE_TRUST_SCHEMA_VERSION, accounts: {} }
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    throw corruptRegistry(error)
  }
  if (
    !isPlainObject(parsed) ||
    parsed.version !== DEVICE_TRUST_SCHEMA_VERSION ||
    !isPlainObject(parsed.accounts)
  ) {
    throw corruptRegistry(new Error('registry envelope invalid'))
  }
  return parsed
}

function writeStore (store) {
  const storage = getStorage()
  let serialized
  try {
    serialized = JSON.stringify(store)
  } catch (error) {
    throw new DeviceTrustError('corrupt-registry', 'Could not serialize the device trust registry.', { cause: error })
  }
  try {
    storage.setItem(DEVICE_TRUST_STORAGE_KEY, serialized)
  } catch (error) {
    throw new DeviceTrustError('storage-unavailable', 'Could not save the local device trust registry.', { cause: error })
  }
}

function bucketFor (store, account) {
  const raw = store.accounts[account]
  if (raw === undefined) return emptyBucket()
  return parseBucket(raw)
}

function saveBucket (store, account, bucket) {
  store.accounts[account] = bucket
  writeStore(store)
}

export function loadDeviceTrust ({ account = DEFAULT_ACCOUNT } = {}) {
  const normalizedAccount = normalizeAccount(account)
  const bucket = bucketFor(readStore(), normalizedAccount)
  return {
    account: normalizedAccount,
    selfDeviceId: bucket.selfDeviceId,
    devices: bucket.devices.map(cloneDevice),
    audit: bucket.audit.map(entry => ({ ...entry }))
  }
}

export function deviceTrustSummary ({ account = DEFAULT_ACCOUNT } = {}) {
  const { devices } = loadDeviceTrust({ account })
  let trusted = 0
  let revoked = 0
  for (const device of devices) {
    if (device.status === 'trusted') trusted += 1
    else revoked += 1
  }
  return { trusted, revoked, total: trusted + revoked }
}

function assertSelfSlotAvailable (bucket) {
  if (!bucket.selfDeviceId) return
  const current = bucket.devices.find(device => device.id === bucket.selfDeviceId)
  if (current && current.status === 'trusted') {
    throw new DeviceTrustError(
      'self-device-exists',
      'This account already has a trusted device on this browser. Revoke it before generating a new key.'
    )
  }
}

async function assertImportablePublicKey (publicKeyJwk) {
  const subtle = getSubtle()
  try {
    await subtle.importKey('jwk', publicKeyJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  } catch (error) {
    throw new DeviceTrustError('invalid-code', 'The enrollment code public key is not a valid P-256 key.', { cause: error })
  }
}

export async function enrollDevice ({
  account = DEFAULT_ACCOUNT,
  code,
  reviewed = false,
  now = Date.now()
} = {}) {
  if (reviewed !== true) {
    throw new DeviceTrustError('review-required', 'Review the enrollment code before trusting a device.')
  }
  const normalizedAccount = normalizeAccount(account)
  const timestamp = normalizeTimestamp(now)
  const payload = parseEnrollmentCode(code, { now: timestamp })
  const fingerprint = await fingerprintPublicKey(payload.publicKeyJwk)
  await assertImportablePublicKey(payload.publicKeyJwk)

  const store = readStore()
  const bucket = bucketFor(store, normalizedAccount)
  if (bucket.devices.some(device => device.fingerprint === fingerprint)) {
    throw new DeviceTrustError('duplicate-device', 'A device with this public key is already in the registry for this account.')
  }
  if (bucket.devices.length >= MAX_DEVICES) {
    throw new DeviceTrustError('limit-reached', `This account can trust at most ${MAX_DEVICES} devices locally.`)
  }
  const id = createUniqueId(bucket.devices)
  const device = {
    id,
    label: payload.label,
    publicKeyJwk: payload.publicKeyJwk,
    fingerprint,
    scopes: payload.scopes,
    createdAt: timestamp,
    lastSeenAt: timestamp,
    status: 'trusted',
    revokedAt: null,
    revokedReason: ''
  }
  bucket.devices.push(device)
  bucket.audit.push({
    id: createUniqueId(bucket.audit),
    deviceId: id,
    fingerprint,
    action: 'enroll',
    reason: 'Enrollment code reviewed',
    at: timestamp
  })
  saveBucket(store, normalizedAccount, bucket)
  return cloneDevice(device)
}

export async function createOwnDevice ({
  account = DEFAULT_ACCOUNT,
  label,
  scopes,
  reviewed = false,
  now = Date.now()
} = {}) {
  if (reviewed !== true) {
    throw new DeviceTrustError('review-required', 'Review the device key request before generating it.')
  }
  const normalizedAccount = normalizeAccount(account)
  const normalizedLabel = normalizeLabel(label)
  const normalizedScopes = normalizeScopes(scopes)
  const timestamp = normalizeTimestamp(now)

  const initialStore = readStore()
  assertSelfSlotAvailable(bucketFor(initialStore, normalizedAccount))

  const keypair = await generateDeviceKeypair({ extractable: false })
  const fingerprint = await fingerprintPublicKey(keypair.publicKeyJwk)
  const code = exportEnrollmentCode({
    publicKeyJwk: keypair.publicKeyJwk,
    label: normalizedLabel,
    scopes: normalizedScopes,
    requestedAt: timestamp
  })

  const store = readStore()
  const bucket = bucketFor(store, normalizedAccount)
  assertSelfSlotAvailable(bucket)
  if (bucket.devices.some(device => device.fingerprint === fingerprint)) {
    throw new DeviceTrustError('duplicate-device', 'A device with this public key is already in the registry for this account.')
  }
  if (bucket.devices.length >= MAX_DEVICES) {
    throw new DeviceTrustError('limit-reached', `This account can trust at most ${MAX_DEVICES} devices locally.`)
  }
  const id = createUniqueId(bucket.devices)
  const device = {
    id,
    label: normalizedLabel,
    publicKeyJwk: keypair.publicKeyJwk,
    fingerprint,
    scopes: normalizedScopes,
    createdAt: timestamp,
    lastSeenAt: timestamp,
    status: 'trusted',
    revokedAt: null,
    revokedReason: ''
  }
  bucket.devices.push(device)
  bucket.selfDeviceId = id
  bucket.audit.push({
    id: createUniqueId(bucket.audit),
    deviceId: id,
    fingerprint,
    action: 'enroll',
    reason: 'Generated on this browser',
    at: timestamp
  })

  let keyStorage
  try {
    keyStorage = await saveSelfPrivateKey({
      account: normalizedAccount,
      deviceId: id,
      privateKey: keypair.privateKey
    })
    saveBucket(store, normalizedAccount, bucket)
  } catch (error) {
    await deleteSelfPrivateKey({ account: normalizedAccount, deviceId: id })
    throw error
  }
  return { device: cloneDevice(device), code, keyStorage }
}

export async function revokeDevice ({
  account = DEFAULT_ACCOUNT,
  deviceId,
  reason = '',
  now = Date.now()
} = {}) {
  const normalizedAccount = normalizeAccount(account)
  const id = normalizeDeviceId(deviceId)
  const normalizedReason = normalizeReason(reason)
  const timestamp = normalizeTimestamp(now)
  const store = readStore()
  const bucket = bucketFor(store, normalizedAccount)
  const device = bucket.devices.find(item => item.id === id)
  if (!device) throw new DeviceTrustError('device-not-found', 'That device is not in the local trust registry.')
  if (device.status === 'revoked') {
    throw new DeviceTrustError('already-revoked', 'This device is already revoked and cannot be un-revoked.')
  }
  device.status = 'revoked'
  device.revokedAt = timestamp
  device.revokedReason = normalizedReason
  bucket.audit.push({
    id: createUniqueId(bucket.audit),
    deviceId: device.id,
    fingerprint: device.fingerprint,
    action: 'revoke',
    reason: normalizedReason,
    at: timestamp
  })
  saveBucket(store, normalizedAccount, bucket)
  if (bucket.selfDeviceId === device.id) {
    await deleteSelfPrivateKey({ account: normalizedAccount, deviceId: device.id })
  }
  return cloneDevice(device)
}

export function recordDeviceSeen ({
  account = DEFAULT_ACCOUNT,
  deviceId,
  at = Date.now()
} = {}) {
  const normalizedAccount = normalizeAccount(account)
  const id = normalizeDeviceId(deviceId)
  const timestamp = normalizeTimestamp(at)
  const store = readStore()
  const bucket = bucketFor(store, normalizedAccount)
  const device = bucket.devices.find(item => item.id === id)
  if (!device) throw new DeviceTrustError('device-not-found', 'That device is not in the local trust registry.')
  if (device.status === 'revoked') {
    throw new DeviceTrustError('revoked-device', 'A revoked device cannot record activity.')
  }
  device.lastSeenAt = timestamp
  saveBucket(store, normalizedAccount, bucket)
  return cloneDevice(device)
}

export async function purgeRevokedDevice ({
  account = DEFAULT_ACCOUNT,
  deviceId,
  reason = 'Revoked device record purged',
  now = Date.now()
} = {}) {
  const normalizedAccount = normalizeAccount(account)
  const id = normalizeDeviceId(deviceId)
  const normalizedReason = normalizeReason(reason)
  const timestamp = normalizeTimestamp(now)
  const store = readStore()
  const bucket = bucketFor(store, normalizedAccount)
  const index = bucket.devices.findIndex(item => item.id === id)
  if (index === -1) throw new DeviceTrustError('device-not-found', 'That device is not in the local trust registry.')
  const device = bucket.devices[index]
  if (device.status !== 'revoked') {
    throw new DeviceTrustError('not-revoked', 'Only revoked devices can be purged from the registry.')
  }
  bucket.devices.splice(index, 1)
  if (bucket.selfDeviceId === device.id) bucket.selfDeviceId = null
  bucket.audit.push({
    id: createUniqueId(bucket.audit),
    deviceId: device.id,
    fingerprint: device.fingerprint,
    action: 'purge',
    reason: normalizedReason,
    at: timestamp
  })
  saveBucket(store, normalizedAccount, bucket)
  await deleteSelfPrivateKey({ account: normalizedAccount, deviceId: device.id })
  return cloneDevice(device)
}

function challengeToBytes (challenge) {
  if (typeof challenge === 'string') {
    const bytes = utf8Encoder.encode(challenge)
    if (bytes.length === 0) throw new DeviceTrustError('invalid-challenge', 'Challenge must not be empty.')
    return bytes
  }
  if (challenge instanceof Uint8Array) {
    if (challenge.length === 0) throw new DeviceTrustError('invalid-challenge', 'Challenge must not be empty.')
    return challenge
  }
  if (challenge instanceof ArrayBuffer) {
    const bytes = new Uint8Array(challenge)
    if (bytes.length === 0) throw new DeviceTrustError('invalid-challenge', 'Challenge must not be empty.')
    return bytes
  }
  if (ArrayBuffer.isView(challenge)) {
    const bytes = new Uint8Array(challenge.buffer, challenge.byteOffset, challenge.byteLength)
    if (bytes.length === 0) throw new DeviceTrustError('invalid-challenge', 'Challenge must not be empty.')
    return bytes
  }
  throw new DeviceTrustError('invalid-challenge', 'Challenge must be a non-empty string or byte array.')
}

function signatureBytes (signature) {
  if (signature instanceof Uint8Array) return signature
  if (signature instanceof ArrayBuffer) return new Uint8Array(signature)
  if (ArrayBuffer.isView(signature)) {
    return new Uint8Array(signature.buffer, signature.byteOffset, signature.byteLength)
  }
  return null
}

export async function signDeviceChallenge ({ privateKey, challenge } = {}) {
  if (
    !privateKey ||
    typeof privateKey !== 'object' ||
    privateKey.type !== 'private' ||
    privateKey.algorithm?.name !== 'ECDSA' ||
    privateKey.algorithm?.namedCurve !== 'P-256' ||
    !Array.isArray(privateKey.usages) ||
    !privateKey.usages.includes('sign')
  ) {
    throw new DeviceTrustError('invalid-key', 'A P-256 ECDSA private signing key is required.')
  }
  const bytes = challengeToBytes(challenge)
  const subtle = getSubtle()
  let signature
  try {
    signature = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, bytes)
  } catch (error) {
    throw new DeviceTrustError('sign-failed', 'Could not sign the device challenge.', { cause: error })
  }
  return new Uint8Array(signature)
}

export async function verifyDeviceChallenge ({
  publicKeyJwk,
  challenge,
  signature
} = {}) {
  const canonical = canonicalPublicJwk(publicKeyJwk)
  const bytes = challengeToBytes(challenge)
  const signatureArray = signatureBytes(signature)
  if (!signatureArray || signatureArray.length !== 64) return false
  const subtle = getSubtle()
  try {
    const key = await subtle.importKey(
      'jwk',
      canonical,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    )
    return await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      signatureArray,
      bytes
    )
  } catch {
    return false
  }
}
