// Reader key lifecycle for Banksia Vault (banksia.vault@1).
//
// Every origin keeps its own P-256 ECDH reader key per blog and Hive account.
// Keeping accounts separate means a second account on the same browser is a real
// subscriber: it pays with its own public key, the creator issues it its own
// grant, and switching accounts cannot reuse another account's entitlement. The
// private key never leaves the device: it is stored as a `CryptoKey` in
// IndexedDB (structured clone) or, when IndexedDB is unavailable, in a
// module-level map for the life of the page. Nothing here writes key material to
// localStorage, sessionStorage, logs or the network.
//
// Keys are generated extractable so an anonymous reader can export a
// passphrase-wrapped recovery file. The inspector can see the key only while
// this origin is open, exactly like a non-extractable IndexedDB key; the export
// is the deliberate recovery path.

import { normalizeAccountName } from 'src/utils/primitives'

import {
  VaultCryptoError,
  exportReaderPrivateJwk,
  generateReaderKeyPair,
  importReaderPrivateKey,
  readerKeyThumbprint,
  validateReaderKeyPair
} from './vaultCrypto'
import { exportReaderRecovery, importReaderRecovery } from './vaultKeys'
import { PasskeyError } from '../passkeyPrf'
import {
  READER_PASSKEY_VERSION,
  createReaderPasskeySlot,
  normalizeReaderPasskey,
  publicReaderPasskeySlots,
  unlockReaderPasskeySlot
} from './vaultReaderPasskey'
import { ignoreError } from 'src/utils/bestEffort'

export const READER_KEY_DB = 'banksia-vault'
export const READER_KEY_STORE = 'reader-keys'
export const READER_KEY_ACCOUNT_STORE = 'reader-keys-by-account'

const DB_VERSION = 2
const HIVE_ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const ACCOUNT_SEPARATOR = '\u0000'

// Memory mirror: also the whole store when IndexedDB is unavailable (tests,
// private mode, some embedded webviews). Keyed by the same id as IndexedDB.
// For passkey-protected records `memory` never holds `privateKey`; unlocked
// session keys live only in `unlockedKeys`.
const memory = new Map()
const unlockedKeys = new Map()

let dbPromise = null

function normalizeBlog (value) {
  const blog = String(value || '').trim().replace(/^@/, '').toLowerCase()
  if (!HIVE_ACCOUNT_RE.test(blog)) {
    throw new VaultCryptoError('VAULT_BAD_INPUT', 'A valid blog account is required for a reader key.')
  }
  return blog
}

function recordId (blog, account) {
  return blog + ACCOUNT_SEPARATOR + normalizeAccountName(account)
}

function idFor (record) {
  if (record && typeof record.id === 'string' && record.id) return record.id
  const blog = String(record && record.blog || '').trim().replace(/^@/, '').toLowerCase()
  return recordId(blog, record && record.account)
}

function hasPrivateKey (value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    value.type === 'private'
  )
}

function isRecord (value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    typeof value.blog === 'string' &&
    typeof value.publicKeyB64 === 'string' &&
    value.publicKeyB64.startsWith('p256:') &&
    typeof value.rkt === 'string' &&
    value.rkt.length === 16 &&
    (hasPrivateKey(value.privateKey) || normalizeReaderPasskey(value.passkey))
  )
}

function indexedDbAvailable () {
  try {
    return typeof globalThis.indexedDB !== 'undefined' && globalThis.indexedDB !== null
  } catch {
    return false
  }
}

function openDatabase () {
  if (!indexedDbAvailable()) return Promise.resolve(null)
  if (dbPromise) return dbPromise
  dbPromise = new Promise(resolve => {
    let request
    try {
      request = globalThis.indexedDB.open(READER_KEY_DB, DB_VERSION)
    } catch {
      resolve(null)
      return
    }
    request.onupgradeneeded = () => {
      const database = request.result
      // v1 stored one key per blog at `blog`. Keep that store readable for
      // devices that subscribed before accounts were separated; new keys go
      // into the account-scoped store.
      if (!database.objectStoreNames.contains(READER_KEY_STORE)) {
        database.createObjectStore(READER_KEY_STORE, { keyPath: 'blog' })
      }
      if (!database.objectStoreNames.contains(READER_KEY_ACCOUNT_STORE)) {
        database.createObjectStore(READER_KEY_ACCOUNT_STORE, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
    request.onblocked = () => resolve(null)
  })
  return dbPromise
}

function withStore (database, storeName, mode, run) {
  return new Promise(resolve => {
    let transaction
    try {
      transaction = database.transaction(storeName, mode)
    } catch {
      resolve(null)
      return
    }
    const store = transaction.objectStore(storeName)
    let request
    try {
      request = run(store)
    } catch {
      resolve(null)
      return
    }
    request.onsuccess = () => resolve(request.result ?? null)
    request.onerror = () => resolve(null)
    transaction.onabort = () => resolve(null)
  })
}

async function idbGetAccount (id) {
  const database = await openDatabase()
  if (!database) return null
  return withStore(database, READER_KEY_ACCOUNT_STORE, 'readonly', store => store.get(id))
}

async function idbGetAllAccount () {
  const database = await openDatabase()
  if (!database) return []
  const rows = await withStore(database, READER_KEY_ACCOUNT_STORE, 'readonly', store => store.getAll())
  return Array.isArray(rows) ? rows : []
}

async function idbGetLegacy (blog) {
  const database = await openDatabase()
  if (!database) return null
  return withStore(database, READER_KEY_STORE, 'readonly', store => store.get(blog))
}

async function idbGetAllLegacy () {
  const database = await openDatabase()
  if (!database) return []
  const rows = await withStore(database, READER_KEY_STORE, 'readonly', store => store.getAll())
  return Array.isArray(rows) ? rows : []
}

function withWrite (database, storeName, run) {
  return new Promise(resolve => {
    let transaction
    try {
      transaction = database.transaction(storeName, 'readwrite')
    } catch {
      resolve(false)
      return
    }
    let request
    try {
      request = run(transaction.objectStore(storeName))
    } catch {
      resolve(false)
      return
    }
    request.onsuccess = () => resolve(true)
    request.onerror = () => resolve(false)
    transaction.onabort = () => resolve(false)
  })
}

async function idbPutAccount (record) {
  const database = await openDatabase()
  if (!database) return false
  return withWrite(database, READER_KEY_ACCOUNT_STORE, store => store.put(record))
}

async function idbDeleteAccount (id) {
  const database = await openDatabase()
  if (!database) return false
  return withWrite(database, READER_KEY_ACCOUNT_STORE, store => store.delete(id))
}

async function idbDeleteLegacy (blog) {
  const database = await openDatabase()
  if (!database) return false
  return withWrite(database, READER_KEY_STORE, store => store.delete(blog))
}

function storableRecord (record) {
  const stored = { ...record, id: idFor(record) }
  const passkey = normalizeReaderPasskey(stored.passkey)
  if (passkey) {
    stored.passkey = passkey
    // Protected records never persist a raw private key. The unlocked copy is
    // an overlay held only in memory for this page session.
    delete stored.privateKey
  } else {
    delete stored.passkey
  }
  return stored
}

function exposeUnlocked (record) {
  if (!record) return null
  const key = unlockedKeys.get(idFor(record))
  return key && !record.privateKey ? { ...record, privateKey: key } : record
}

function remember (record) {
  if (!isRecord(record)) return null
  const stored = storableRecord(record)
  memory.set(stored.id, stored)
  return exposeUnlocked(stored)
}

function newestRecord (records) {
  let best = null
  for (const record of records) {
    if (!isRecord(record)) continue
    if (!best) {
      best = record
      continue
    }
    const current = Date.parse(record.createdAt || '') || 0
    const previous = Date.parse(best.createdAt || '') || 0
    if (current > previous) best = record
  }
  return best
}

/**
 * The reader key for a blog and optional Hive account, or null.
 *
 * With an account, only that account's key is returned (a legacy unbound v1 key
 * is adopted once). Without an account, the newest key for the blog is returned;
 * callers that need entitlement should always pass the signed-in account.
 *
 * Never generates a key: a visitor who has not subscribed should only see the
 * paywall.
 */
export async function getReaderKey (blog, account = '') {
  let name
  try {
    name = normalizeBlog(blog)
  } catch {
    return null
  }
  const wanted = normalizeAccountName(account)
  const id = recordId(name, wanted)
  if (memory.has(id)) return exposeUnlocked(memory.get(id))

  try {
    const stored = await idbGetAccount(id)
    if (isRecord(stored)) return remember(stored)
  } catch {
    // Fall through to the legacy store and the memory-only answer.
    ignoreError()
  }

  let legacy
  try {
    legacy = await idbGetLegacy(name)
  } catch {
    legacy = null
  }
  if (isRecord(legacy)) {
    const owner = normalizeAccountName(legacy.account)
    if (wanted) {
      if (owner === wanted || !owner) {
        // Adopt the v1 key for this account once; the private key is unchanged
        // so existing grants keep working.
        const adopted = { ...legacy, id, ...(owner ? {} : { account: wanted }) }
        const saved = await idbPutAccount(adopted)
        if (saved) await idbDeleteLegacy(name)
        return remember(adopted)
      }
    } else {
      return remember(legacy)
    }
  }

  if (!wanted) {
    const rows = (await idbGetAllAccount()).filter(record =>
      isRecord(record) && normalizeAccountName(record.blog) === name
    )
    const newest = newestRecord(rows)
    if (newest) return remember(newest)
    const memoryRows = [...memory.values()].filter(record => normalizeAccountName(record.blog) === name)
    return remember(newestRecord(memoryRows))
  }

  return null
}

/**
 * Load the existing reader key for this blog/account or generate and persist a
 * fresh one.
 *
 * A different Hive account on the same device gets a different key. It does not
 * inherit the first account's grant, so its own payment is verified and issued
 * by the creator before it can read.
 *
 * @returns {Promise<{ blog: string, account?: string, publicKeyB64: string, privateKey: CryptoKey, rkt: string, createdAt: string }>}
 */
export async function ensureReaderKey (blog, { now = Date.now(), account = '' } = {}) {
  const name = normalizeBlog(blog)
  const readerAccount = normalizeAccountName(account)
  const existing = readerAccount
    ? await getReaderKey(name, readerAccount)
    : await getReaderKey(name)
  if (existing) return existing

  const pair = await generateReaderKeyPair({ extractable: true })
  const rkt = await readerKeyThumbprint(pair.publicKeyB64)
  const stamp = now instanceof Date ? now.getTime() : Number(now)
  const createdAt = new Date(Number.isFinite(stamp) ? stamp : Date.now()).toISOString()
  const record = {
    id: recordId(name, readerAccount),
    blog: name,
    publicKeyB64: pair.publicKeyB64,
    privateKey: pair.privateKey,
    rkt,
    createdAt
  }
  if (readerAccount) record.account = readerAccount

  if (!(await idbPutAccount(record))) {
    // Memory-only mode is still a working session; the recovery export remains
    // the way to move the key to another origin.
  }
  return remember(record)
}

/** Every reader key this origin knows about, newest first. */
export async function listReaderKeys () {
  const records = new Map()
  try {
    for (const row of await idbGetAllLegacy()) {
      if (!isRecord(row)) continue
      const id = idFor(row)
      records.set(id, { ...row, id })
    }
  } catch {
    // The account store and memory still work.
    ignoreError()
  }
  try {
    for (const row of await idbGetAllAccount()) {
      if (!isRecord(row)) continue
      records.set(idFor(row), { ...row, id: idFor(row) })
    }
  } catch {
    // The legacy store and memory still work.
    ignoreError()
  }
  for (const [id, row] of memory) records.set(id, row)
  return [...records.values()].map(row => {
    const passkeySlots = publicReaderPasskeySlots(row.passkey)
    return {
      ...exposeUnlocked(row),
      passkeySlots,
      hasPasskey: passkeySlots.length > 0,
      unlocked: row.passkey ? unlockedKeys.has(idFor(row)) : true
    }
  }).sort((left, right) => {
    const leftTime = Date.parse(left.createdAt || '') || 0
    const rightTime = Date.parse(right.createdAt || '') || 0
    return rightTime - leftTime
  })
}

/**
 * Forget one reader key. With an account, only that account's key is removed;
 * without one, every key for the blog is removed.
 */
export async function forgetReaderKey (blog, account = '') {
  let name
  try {
    name = normalizeBlog(blog)
  } catch {
    return false
  }
  const wanted = normalizeAccountName(account)
  if (wanted) {
    const id = recordId(name, wanted)
    unlockedKeys.delete(id)
    const had = memory.delete(id)
    const removed = await idbDeleteAccount(id)
    let legacyRemoved = false
    try {
      const legacy = await idbGetLegacy(name)
      if (isRecord(legacy) && normalizeAccountName(legacy.account) === wanted) {
        legacyRemoved = await idbDeleteLegacy(name)
      }
    } catch {
      legacyRemoved = false
    }
    return had || removed || legacyRemoved
  }

  let had = false
  for (const [id, record] of memory) {
    if (normalizeAccountName(record.blog) === name) {
      memory.delete(id)
      had = true
    }
  }
  for (const id of [...unlockedKeys.keys()]) {
    if (id.startsWith(name + ACCOUNT_SEPARATOR)) unlockedKeys.delete(id)
  }
  let removed = false
  try {
    for (const row of await idbGetAllAccount()) {
      if (!isRecord(row) || normalizeAccountName(row.blog) !== name) continue
      if (await idbDeleteAccount(idFor(row))) removed = true
    }
  } catch {
    removed = false
  }
  let legacyRemoved
  try {
    legacyRemoved = await idbDeleteLegacy(name)
  } catch {
    legacyRemoved = false
  }
  return had || removed || legacyRemoved
}

function keyMaterial (value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    typeof value.publicKeyB64 === 'string' &&
    value.publicKeyB64.startsWith('p256:') &&
    typeof value.rkt === 'string' &&
    value.rkt.length === 16 &&
    value.privateKey &&
    typeof value.privateKey === 'object' &&
    value.privateKey.type === 'private'
  )
}

function pendingMaterial (record) {
  return keyMaterial(record && record.pending) ? record.pending : null
}

function previousMaterial (record) {
  const value = record && record.previous
  return value && typeof value === 'object' &&
    typeof value.publicKeyB64 === 'string' &&
    value.publicKeyB64.startsWith('p256:') &&
    typeof value.rkt === 'string' &&
    value.rkt.length === 16
    ? value
    : null
}

async function saveRecord (record) {
  // IndexedDB can be unavailable in private mode or an embedded webview. The
  // memory mirror is still a working session; the caller sees the record and
  // can export it before the page closes.
  const stored = storableRecord(record)
  await idbPutAccount(stored)
  return remember(stored)
}

/**
 * Create a new keypair for a device without activating it.
 *
 * Rotation is deliberately two-step. The new public key is registered on chain
 * first, the creator or relay wraps the current ring key to it, and only then
 * does `promotePendingReaderKey` replace the active key. The old key remains
 * usable while the rotation is pending, so a rejected queue item or an offline
 * creator cannot lock the reader out.
 *
 * @returns {Promise<{ record: object, pending: object, created: boolean }>}
 */
export async function createPendingReaderKey (blog, account = '') {
  const record = await getReaderKey(blog, account)
  if (!record) {
    throw new Error('No reader key is stored on this device for @' + normalizeBlog(blog) + '.')
  }
  const existing = pendingMaterial(record)
  if (existing) return { record, pending: existing, created: false }
  if (record.passkey) {
    throw new Error('Remove passkey protection before starting a reader key rotation.')
  }

  const pair = await generateReaderKeyPair({ extractable: true })
  const rkt = await readerKeyThumbprint(pair.publicKeyB64)
  const pending = {
    publicKeyB64: pair.publicKeyB64,
    privateKey: pair.privateKey,
    rkt,
    createdAt: new Date().toISOString()
  }
  const saved = await saveRecord({ ...record, pending })
  if (!saved) throw new Error('The new reader key could not be stored on this device.')
  return { record: saved, pending, created: true }
}

/** The pending rotation key for a blog/account, or null. */
export async function getPendingReaderKey (blog, account = '') {
  const record = await getReaderKey(blog, account)
  return pendingMaterial(record)
}

/**
 * Activate the pending key. The previous active key is kept as public cleanup
 * metadata only; its private half is not needed after the new key has been seen
 * in the bulletin and the grant check has passed.
 *
 * @returns {Promise<{ record: object, promoted: boolean, previous: object|null }>}
 */
export async function promotePendingReaderKey (blog, account = '') {
  const record = await getReaderKey(blog, account)
  if (!record) {
    throw new Error('No reader key is stored on this device for @' + normalizeBlog(blog) + '.')
  }
  const pending = pendingMaterial(record)
  if (!pending) return { record, promoted: false, previous: null }
  if (record.passkey) {
    throw new Error('Remove passkey protection before activating a new reader key.')
  }
  if (previousMaterial(record)) {
    throw new Error('Finish removing the previous device key before rotating again.')
  }

  const previous = {
    publicKeyB64: record.publicKeyB64,
    rkt: record.rkt,
    createdAt: record.createdAt || ''
  }
  const next = {
    ...record,
    publicKeyB64: pending.publicKeyB64,
    privateKey: pending.privateKey,
    rkt: pending.rkt,
    createdAt: pending.createdAt || record.createdAt,
    previous
  }
  delete next.pending
  const saved = await saveRecord(next)
  if (!saved) throw new Error('The rotated reader key could not be stored on this device.')
  return { record: saved, promoted: true, previous }
}

/** Discard a pending key and keep the active key unchanged. */
export async function discardPendingReaderKey (blog, account = '') {
  const record = await getReaderKey(blog, account)
  if (!record) return { record: null, discarded: false }
  if (!pendingMaterial(record)) return { record, discarded: false }
  const next = { ...record }
  delete next.pending
  const saved = await saveRecord(next)
  if (!saved) throw new Error('The pending reader key could not be discarded.')
  return { record: saved, discarded: true }
}

/** Forget the public cleanup record for the old key after it is removed. */
export async function clearPreviousReaderKey (blog, account = '') {
  const record = await getReaderKey(blog, account)
  if (!record || !previousMaterial(record)) return { record, cleared: false }
  const next = { ...record }
  delete next.previous
  const saved = await saveRecord(next)
  if (!saved) throw new Error('The previous reader key record could not be cleared.')
  return { record: saved, cleared: true }
}

/**
 * Export a passphrase-wrapped recovery file for a blog's reader key.
 *
 * `options.account` selects the account-scoped key and is the reader's Hive
 * account label inside the encrypted payload; it is informational and never
 * used as a signing authority.
 */
export async function exportReaderKeyRecovery (blog, passphrase, { account = '' } = {}) {
  const record = await getReaderKey(blog, account)
  if (!record) throw new Error('No reader key is stored on this device for @' + normalizeBlog(blog) + '.')
  let privateJwk
  if (record.passkey) {
    const unlocked = await unlockReaderPasskeySlot({
      blog: record.blog,
      account: record.account || '',
      record: record.passkey
    })
    await assertJwkMatchesRecord(unlocked.privateJwk, record)
    privateJwk = unlocked.privateJwk
  } else {
    privateJwk = await exportReaderPrivateJwk(record.privateKey)
  }
  const readerAccount = normalizeAccountName(account) || record.account || record.blog
  return exportReaderRecovery({
    account: readerAccount,
    blog: record.blog,
    privateJwk,
    publicKeyB64: record.publicKeyB64,
    passphrase
  })
}

/**
 * Import a recovery file for a blog and replace that account's local reader key.
 *
 * Pass an empty `blog` on a new device: the encrypted payload names the blog it
 * belongs to. When a blog is supplied, a file for another blog is rejected
 * rather than silently overwriting the wrong membership.
 */
export async function importReaderKeyRecovery (blog, textOrObject, passphrase) {
  const payload = await importReaderRecovery(textOrObject, passphrase)
  const requested = String(blog || '').trim()
  let name
  if (requested) {
    name = normalizeBlog(requested)
    if (payload.blog && payload.blog !== name) {
      throw new Error('This recovery file is for @' + payload.blog + ', not @' + name + '.')
    }
  } else {
    if (!payload.blog) {
      throw new Error('This recovery file does not name the blog it belongs to.')
    }
    name = normalizeBlog(payload.blog)
  }

  const publicKeyB64 = await validateReaderKeyPair(payload.privateJwk)
  if (payload.publicKeyB64 && payload.publicKeyB64 !== publicKeyB64) {
    throw new Error('The recovery file public and private keys do not match.')
  }
  const privateKey = await importReaderPrivateKey(payload.privateJwk, { extractable: true })
  const rkt = await readerKeyThumbprint(publicKeyB64)

  const account = normalizeAccountName(payload.account)
  const id = recordId(name, account)
  unlockedKeys.delete(id)
  const record = {
    id,
    blog: name,
    publicKeyB64,
    privateKey,
    rkt,
    createdAt: new Date().toISOString()
  }
  if (account) record.account = account
  await idbPutAccount(record)
  return remember(record)
}

/**
 * Export the active reader key for a local cross-device QR transfer. The
 * returned payload is plaintext and must only be passed straight to the
 * pairing service's `buildPairingResponse`; it is never persisted or logged.
 */
export async function exportReaderKeyForTransfer (blog, { account = '' } = {}) {
  const name = normalizeBlog(blog)
  const readerAccount = normalizeAccountName(account)
  const record = await getReaderKey(name, readerAccount)
  if (!record) throw new Error('No reader key is stored on this device for @' + name + '.')
  if (pendingMaterial(record)) {
    throw new Error('Finish or discard the pending reader key rotation before moving this key.')
  }
  let privateJwk
  if (record.passkey) {
    const unlocked = await unlockReaderPasskeySlot({
      blog: record.blog,
      account: record.account || '',
      record: record.passkey
    })
    await assertJwkMatchesRecord(unlocked.privateJwk, record)
    privateJwk = unlocked.privateJwk
  } else {
    if (!hasPrivateKey(record.privateKey)) {
      throw new Error('The reader key is locked and has no passkey to unlock it.')
    }
    privateJwk = await exportReaderPrivateJwk(record.privateKey)
  }
  return {
    v: 1,
    scope: 'vault',
    blog: record.blog,
    account: record.account || '',
    publicKeyB64: record.publicKeyB64,
    rkt: record.rkt,
    privateJwk
  }
}

/**
 * Install a reader key received over the local QR pairing flow. The target
 * device creates a new passkey and stores only the passkey-wrapped record;
 * plaintext private key material never reaches IndexedDB or localStorage.
 */
export async function importReaderKeyTransfer (payload, { account = '', label = '' } = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('The pairing reply did not contain a reader key.')
  }
  if (Number(payload.v) !== 1 || payload.scope !== 'vault') {
    throw new Error('The pairing reply did not contain a Banksia Vault reader key.')
  }
  const name = normalizeBlog(payload.blog)
  const targetAccount = normalizeAccountName(account) || normalizeAccountName(payload.account)
  if (!targetAccount) {
    throw new Error('Sign in to the reader account on this device before receiving a reader key.')
  }
  const sourceAccount = normalizeAccountName(payload.account)
  if (sourceAccount && sourceAccount !== targetAccount) {
    throw new Error('This reader key belongs to @' + sourceAccount + ', not @' + targetAccount + '.')
  }
  const privateJwk = payload.privateJwk
  if (!privateJwk || typeof privateJwk !== 'object' || Array.isArray(privateJwk)) {
    throw new Error('The pairing reply did not contain a valid reader key.')
  }
  const publicKeyB64 = await validateReaderKeyPair(privateJwk)
  if (payload.publicKeyB64 && payload.publicKeyB64 !== publicKeyB64) {
    throw new Error('The pairing reply public and private keys do not match.')
  }
  const rkt = await readerKeyThumbprint(publicKeyB64)
  if (payload.rkt && payload.rkt !== rkt) {
    throw new Error('The pairing reply key fingerprint does not match its key.')
  }
  const existing = await getReaderKey(name, targetAccount)
  if (existing) {
    throw new Error('A reader key for @' + name + ' is already stored on this device. Forget it before receiving another.')
  }

  const slot = await createReaderPasskeySlot({
    blog: name,
    account: targetAccount,
    privateJwk,
    label
  })
  const id = recordId(name, targetAccount)
  const record = {
    id,
    blog: name,
    account: targetAccount,
    publicKeyB64,
    rkt,
    createdAt: new Date().toISOString(),
    passkey: { v: READER_PASSKEY_VERSION, slots: [slot] }
  }
  const saved = await saveRecord(record)
  if (!saved) throw new Error('The received reader key could not be stored on this device.')
  const privateKey = await importReaderPrivateKey(privateJwk, { extractable: false })
  unlockedKeys.set(idFor(saved), privateKey)
  return { record: saved, slot }
}

async function assertJwkMatchesRecord (privateJwk, record) {
  let publicKeyB64
  try {
    publicKeyB64 = await validateReaderKeyPair(privateJwk)
  } catch (error) {
    if (error instanceof VaultCryptoError && error.code === 'VAULT_BAD_KEY') {
      throw new PasskeyError(
        'key-mismatch',
        'The passkey unlocked a reader key that does not match this device record.'
      )
    }
    throw error
  }
  if (publicKeyB64 !== record.publicKeyB64) {
    throw new PasskeyError(
      'key-mismatch',
      'The passkey unlocked a reader key that does not match this device record.'
    )
  }
}

/**
 * Whether this passkey-protected reader key currently has an unlocked private
 * key in memory. Unprotected keys are always immediately usable.
 */
export function isReaderKeyUnlocked (blog, account = '') {
  try {
    const name = normalizeBlog(blog)
    const wanted = normalizeAccountName(account)
    if (wanted) return unlockedKeys.has(recordId(name, wanted))
    const prefix = name + ACCOUNT_SEPARATOR
    return [...unlockedKeys.keys()].some(id => id.startsWith(prefix))
  } catch {
    return false
  }
}

/**
 * Enroll a passkey for an existing reader key. The private JWK is wrapped by a
 * key derived from the passkey PRF output and the stored record is replaced by
 * public metadata plus the wrapped slot. Adding another passkey re-verifies an
 * existing passkey first, so an attacker with local storage access cannot add
 * a slot silently.
 */
export async function enrollReaderKeyPasskey (blog, { account = '', label = '' } = {}) {
  const name = normalizeBlog(blog)
  const readerAccount = normalizeAccountName(account)
  const record = await getReaderKey(name, readerAccount)
  if (!record) {
    throw new Error('No reader key is stored on this device for @' + name + '.')
  }
  if (pendingMaterial(record)) {
    throw new Error('Finish or discard the pending reader key rotation before adding a passkey.')
  }

  let privateJwk
  if (record.passkey) {
    const unlocked = await unlockReaderPasskeySlot({
      blog: record.blog,
      account: record.account || '',
      record: record.passkey
    })
    privateJwk = unlocked.privateJwk
  } else {
    if (!hasPrivateKey(record.privateKey)) {
      throw new Error('The reader key is locked and has no passkey to unlock it.')
    }
    privateJwk = await exportReaderPrivateJwk(record.privateKey)
  }
  await assertJwkMatchesRecord(privateJwk, record)

  const normalized = normalizeReaderPasskey(record.passkey)
  const sharedSalt = normalized && normalized.slots.length ? normalized.slots[0].prfSalt : undefined
  const slot = await createReaderPasskeySlot({
    blog: record.blog,
    account: record.account || '',
    privateJwk,
    label,
    prfSalt: sharedSalt
  })
  const slots = normalized
    ? normalized.slots.filter(item => item.credentialId !== slot.credentialId)
    : []
  const next = {
    ...record,
    passkey: { v: READER_PASSKEY_VERSION, slots: [...slots, slot] }
  }
  delete next.privateKey
  const saved = await saveRecord(next)
  if (!saved) {
    throw new Error('The passkey-protected reader key could not be stored on this device.')
  }
  const privateKey = await importReaderPrivateKey(privateJwk, { extractable: false })
  unlockedKeys.set(idFor(saved), privateKey)
  return {
    record: { ...saved, privateKey },
    slot: {
      credentialId: slot.credentialId,
      label: slot.label,
      createdAt: slot.createdAt,
      transports: [...slot.transports]
    }
  }
}

/**
 * Tap an enrolled passkey and cache the unwrapped reader key in memory for the
 * rest of this page session. The stored record stays passkey-protected.
 */
export async function unlockReaderKeyWithPasskey (blog, { account = '', credentialId = '' } = {}) {
  const name = normalizeBlog(blog)
  const readerAccount = normalizeAccountName(account)
  const record = await getReaderKey(name, readerAccount)
  if (!record) {
    throw new Error('No reader key is stored on this device for @' + name + '.')
  }
  if (!record.passkey) {
    throw new Error('This reader key is not protected by a passkey.')
  }
  const unlocked = await unlockReaderPasskeySlot({
    blog: record.blog,
    account: record.account || '',
    record: record.passkey,
    credentialId
  })
  await assertJwkMatchesRecord(unlocked.privateJwk, record)
  const privateKey = await importReaderPrivateKey(unlocked.privateJwk, { extractable: false })
  const id = idFor(record)
  unlockedKeys.set(id, privateKey)
  const stored = memory.get(id) || storableRecord(record)
  return { ...stored, privateKey }
}

/** Drop the in-memory unlocked key for one key (or all keys of a blog). */
export function lockReaderKey (blog, account = '') {
  try {
    const name = normalizeBlog(blog)
    const wanted = normalizeAccountName(account)
    if (wanted) return unlockedKeys.delete(recordId(name, wanted))
    const prefix = name + ACCOUNT_SEPARATOR
    let removed = false
    for (const id of [...unlockedKeys.keys()]) {
      if (id.startsWith(prefix)) {
        unlockedKeys.delete(id)
        removed = true
      }
    }
    return removed
  } catch {
    return false
  }
}

/**
 * Remove one passkey slot after verifying it. Removing the last slot restores
 * the legacy extractable-key record so the reader can keep using the key and
 * export recovery files without the passkey.
 */
export async function removeReaderKeyPasskey (blog, credentialId, { account = '' } = {}) {
  const name = normalizeBlog(blog)
  const readerAccount = normalizeAccountName(account)
  const record = await getReaderKey(name, readerAccount)
  if (!record) {
    throw new Error('No reader key is stored on this device for @' + name + '.')
  }
  const normalized = normalizeReaderPasskey(record.passkey)
  if (!normalized) {
    throw new Error('This reader key is not protected by a passkey.')
  }
  const unlocked = await unlockReaderPasskeySlot({
    blog: record.blog,
    account: record.account || '',
    record: normalized,
    credentialId
  })
  await assertJwkMatchesRecord(unlocked.privateJwk, record)
  const remaining = normalized.slots.filter(slot => slot.credentialId !== unlocked.slot.credentialId)
  const id = idFor(record)
  const removed = {
    credentialId: unlocked.slot.credentialId,
    label: unlocked.slot.label,
    createdAt: unlocked.slot.createdAt,
    transports: [...unlocked.slot.transports]
  }

  if (remaining.length) {
    const privateKey = await importReaderPrivateKey(unlocked.privateJwk, { extractable: false })
    const next = {
      ...record,
      passkey: { v: normalized.v, slots: remaining }
    }
    delete next.privateKey
    const saved = await saveRecord(next)
    if (!saved) throw new Error('The updated passkey settings could not be stored on this device.')
    unlockedKeys.set(saved.id, privateKey)
    return { record: exposeUnlocked(saved), removed, remaining: remaining.length }
  }

  const privateKey = await importReaderPrivateKey(unlocked.privateJwk, { extractable: true })
  const next = { ...record, privateKey }
  delete next.passkey
  unlockedKeys.delete(id)
  const saved = await saveRecord(next)
  if (!saved) throw new Error('The reader key could not be saved without the passkey.')
  return { record: saved, removed, remaining: 0 }
}

/** Public passkey slot metadata for a reader key. */
export async function listReaderKeyPasskeySlots (blog, account = '') {
  const record = await getReaderKey(blog, account)
  return record ? publicReaderPasskeySlots(record.passkey) : []
}

export async function hasReaderKeyPasskey (blog, account = '') {
  return (await listReaderKeyPasskeySlots(blog, account)).length > 0
}

/** Test hook: drop the memory mirror (IndexedDB rows are left untouched). */
export function clearReaderKeyMemory () {
  memory.clear()
  unlockedKeys.clear()
}
