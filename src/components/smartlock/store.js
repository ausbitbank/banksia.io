import { encryptKey, decryptKey, isLegacyRecord } from './utils'
import { summariseSmartlockAccounts } from '../../services/smartlockAudit'
import { authenticatePrfCredential } from '../../services/passkeyPrf'
import {
  normalizePasskeyRecord,
  openPasskeySlot,
  publicPasskeySlots,
  selectPasskeySlot
} from '../../services/smartlockPasskey'

export const LOCKER_LOCALSTORAGE_KEY = 'ausbitdev_peaklock_v2'
export const DEFAULT_SESSION_TIMEOUT_MS = 15 * 60 * 1000

// Older SmartLock versions wrote unlocked posting keys to lscache in plaintext.
// The app no longer reads or writes these entries; purge them so a later XSS
// cannot recover them.
const LEGACY_UNLOCKED_CACHE_PREFIX = 'ausbitdev_peaklock_cache_v2_'
const LEGACY_LSCACHE_PREFIX = `lscache-${LEGACY_UNLOCKED_CACHE_PREFIX}`

// Unlocked posting keys live in memory only. They are never written to
// localStorage/sessionStorage, so a reload always requires the password again.
const unlocked = {}
const lastActivity = {}

function getLocker () {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return {}
    const storedLocker = localStorage.getItem(LOCKER_LOCALSTORAGE_KEY)
    if (!storedLocker) return {}

    try {
      const parsed = JSON.parse(storedLocker)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch (error) {
      console.error("Couldn't parse stored keys", error)
    }
  } catch (error) {
    console.warn('SmartLock storage is unavailable', error)
  }

  return {}
}

/** Persist the encrypted locker. Returns false when storage is blocked. */
function writeLocker (locker) {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return false
    localStorage.setItem(LOCKER_LOCALSTORAGE_KEY, JSON.stringify(locker))
    return true
  } catch (error) {
    console.warn('Could not save SmartLock keys', error)
    return false
  }
}

function getUser (username) {
  const locker = getLocker()
  return locker[username]
}

// One-time migration: remove plaintext unlocked-key entries written by older
// SmartLock builds. Safe to call in browsers, jsdom and private-mode contexts.
export function purgeLegacyUnlockedKeyCache () {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) {
      return 0
    }

    const legacyKeys = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && (key.startsWith(LEGACY_UNLOCKED_CACHE_PREFIX) || key.startsWith(LEGACY_LSCACHE_PREFIX))) {
        legacyKeys.push(key)
      }
    }

    legacyKeys.forEach(key => localStorage.removeItem(key))
    return legacyKeys.length
  } catch (error) {
    console.warn('Could not purge legacy SmartLock cache', error)
    return 0
  }
}

async function getAccountKey (username, role = 'posting', password) {
  const storedUser = getUser(username)
  const record = storedUser && storedUser[role]
  if (!record) {
    return undefined
  }

  const legacy = isLegacyRecord(record)
  const key = await decryptKey(record, password, { role })

  if (legacy && key) {
    // Upgrade one role at a time. A legacy posting key is upgraded during
    // unlock; active and memo are upgraded the first time they are used. A
    // failed storage write must never turn a successful unlock into an error.
    try {
      const upgraded = await encryptKey(key, password, { role })
      const locker = getLocker()
      const current = locker[username]
      if (current && current[role] === record) {
        current[role] = upgraded
        if (!writeLocker(locker)) {
          console.warn('Could not save the upgraded SmartLock key envelope')
        }
      }
    } catch (error) {
      console.warn('Could not upgrade the SmartLock key envelope', error)
    }
  }

  return key
}

export function allUsers () {
  const locker = getLocker()
  return Object.keys(locker)
}

export function hasPosting (username) {
  const user = getUser(username)
  return user.posting && user.posting.length
}

export function hasActive (username) {
  const user = getUser(username)
  return user.active && user.active.length
}

export function hasMemo (username) {
  const user = getUser(username)
  return user.memo && user.memo.length
}

export function getPosting (username, timeoutMs = DEFAULT_SESSION_TIMEOUT_MS) {
  // The signing boundary is the last line of defence: a throttled tab must not
  // be able to sign past the configured idle timeout just because the sweeper
  // has not run yet.
  if (!isUnlocked(username, timeoutMs)) return undefined
  return unlocked[username]
}

export function touchActivity (username) {
  const now = Date.now()
  if (username) {
    if (unlocked[username]) lastActivity[username] = now
    return
  }
  for (const user of Object.keys(unlocked)) lastActivity[user] = now
}

export function isUnlocked (username, timeoutMs = DEFAULT_SESSION_TIMEOUT_MS) {
  if (!unlocked[username]) return false
  const last = lastActivity[username] || 0
  if (timeoutMs > 0 && Date.now() - last > timeoutMs) {
    lock(username)
    return false
  }
  return true
}

export function lockExpired (timeoutMs = DEFAULT_SESSION_TIMEOUT_MS) {
  if (!(timeoutMs > 0)) return []
  const now = Date.now()
  const expired = Object.keys(unlocked).filter(username => now - (lastActivity[username] || 0) > timeoutMs)
  expired.forEach(lock)
  return expired
}

/** True when any SmartLock account still has a usable in-memory session. */
export function hasUnlocked (timeoutMs = DEFAULT_SESSION_TIMEOUT_MS) {
  return Object.keys(unlocked).some(username => isUnlocked(username, timeoutMs))
}

export function readMemoKey (username, password) {
  return getAccountKey(username, 'memo', password)
}

/** Decrypt every role stored for the account. Used to enroll a passkey. */
export async function readAccountKeys (username, password) {
  const storedUser = getUser(username)
  if (!storedUser || typeof storedUser !== 'object') {
    throw new Error('No SmartLock account is stored for this account.')
  }
  const keys = {}
  for (const role of ['posting', 'active', 'memo']) {
    if (!storedUser[role]) continue
    const value = await getAccountKey(username, role, password)
    if (value) keys[role] = value
  }
  if (!keys.posting) {
    throw new Error('No SmartLock posting key is stored for this account.')
  }
  return keys
}

/** Validated passkey section for the account, including wrapped secrets. */
export function getPasskeyRecord (username) {
  const user = getUser(username)
  return normalizePasskeyRecord(user && user.passkey)
}

/** Public metadata for the passkeys enrolled on a SmartLock account. */
export function listPasskeySlots (username) {
  return publicPasskeySlots(getPasskeyRecord(username))
}

/** Persist (or clear, when `record` is falsy) the account's passkey section. */
export function writePasskeyRecord (username, record) {
  const locker = getLocker()
  const current = locker[username]
  if (!current || typeof current !== 'object') return false
  const normalized = normalizePasskeyRecord(record)
  if (normalized) current.passkey = normalized
  else delete current.passkey
  return writeLocker(locker)
}

async function authenticateSlotKeys (username, { roles, credentialId } = {}) {
  const record = getPasskeyRecord(username)
  if (!record) {
    throw new Error('No passkey is enrolled for this SmartLock account.')
  }
  if (credentialId) {
    const slot = selectPasskeySlot(record, credentialId)
    const { prfOutput } = await authenticatePrfCredential({
      credentialId: slot.credentialId,
      prfSalt: slot.prfSalt,
      transports: slot.transports
    })
    return openPasskeySlot({ username, slot, prfOutput, roles })
  }
  const assertion = await authenticatePrfCredential({
    credentials: record.slots.map(slot => ({
      credentialId: slot.credentialId,
      prfSalt: slot.prfSalt,
      transports: slot.transports
    }))
  })
  const slot = selectPasskeySlot(record, assertion.credentialId)
  return openPasskeySlot({ username, slot, prfOutput: assertion.prfOutput, roles })
}

/** Authenticate with a passkey and unlock the in-memory posting session. */
export async function unlockWithPasskey (username, { credentialId } = {}) {
  const keys = await authenticateSlotKeys(username, { roles: ['posting'], credentialId })
  if (!keys.posting) {
    throw new Error('No SmartLock posting key is stored for this account.')
  }
  unlocked[username] = keys.posting
  lastActivity[username] = Date.now()
  return true
}

/**
 * Decrypt specific roles with one passkey tap. Used for active/memo signing so
 * those keys are never cached in memory.
 */
export async function readPasskeyKeys (username, roles, { credentialId } = {}) {
  return authenticateSlotKeys(username, { roles, credentialId })
}

export function readActiveKey (username, password) {
  return getAccountKey(username, 'active', password)
}

export async function unlock (username, password, _keepUnlocked = false) {
  // decrypt key
  const postingKey = await getAccountKey(username, 'posting', password)
  if (!postingKey) {
    throw new Error('No SmartLock posting key is stored for this account.')
  }

  // keep it in memory only; never persist unlocked keys
  unlocked[username] = postingKey
  lastActivity[username] = Date.now()

  return true
}

export function lock (username) {
  // clear memory only
  delete unlocked[username]
  delete lastActivity[username]
  return true
}

export async function save (username, password, keys = {}) {
  // Encrypt each role with its own salt and role-bound AAD.
  const roles = [
    ['posting', keys.posting],
    ['active', keys.active],
    ['memo', keys.memo]
  ].filter(([, value]) => Boolean(value))

  const storedUser = {}
  const encrypted = await Promise.all(roles.map(async ([role, value]) => [
    role,
    await encryptKey(value, password, { role })
  ]))
  for (const [role, value] of encrypted) storedUser[role] = value

  // store keys
  const locker = getLocker()
  locker[username] = storedUser
  if (!writeLocker(locker)) return false

  // keep the newly imported posting key in memory
  unlocked[username] = keys.posting
  lastActivity[username] = Date.now()

  return true
}

export function remove (username) {
  // lock user
  lock(username)

  // remove from storage
  const locker = getLocker()
  delete locker[username]
  return writeLocker(locker)
}

/** Lock every account's in-memory signing session. */
export function lockAll () {
  const names = Object.keys(unlocked)
  for (const username of names) lock(username)
  return names.length
}

/** Snapshot the encrypted locker records for a local encrypted backup. */
export function exportLockerRecords () {
  return JSON.parse(JSON.stringify(getLocker()))
}

/**
 * Restore encrypted locker records in one storage write. Existing account
 * names are preserved unless the caller explicitly opts into overwriting.
 */
export function importLockerRecords (records, { overwrite = false } = {}) {
  if (!records || typeof records !== 'object' || Array.isArray(records)) {
    throw new Error('The SmartLock backup contains no account records.')
  }
  const locker = getLocker()
  const restored = []
  const skipped = []
  for (const [username, record] of Object.entries(records)) {
    if (!username || username === '__proto__' || username === 'constructor' || username === 'prototype') continue
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue
    if (locker[username] && !overwrite) {
      skipped.push(username)
      continue
    }
    locker[username] = record
    lock(username)
    restored.push(username)
  }
  if (restored.length && !writeLocker(locker)) {
    throw new Error('The browser blocked local storage, so the SmartLock backup could not be restored.')
  }
  return { restored, skipped }
}

/**
 * Replace one role's encrypted key after the new key is live on-chain. The
 * password verifies ownership of the stored account and the other roles and
 * passkey metadata are preserved unchanged.
 */
export async function updateAccountKey (username, password, role, key) {
  if (typeof role !== 'string' || !['posting', 'active', 'memo'].includes(role)) {
    throw new Error('Only posting, active and memo keys can be updated in SmartLock.')
  }
  if (typeof key !== 'string' || !key) throw new Error('A new SmartLock key is required.')
  if (typeof password !== 'string' || !password) throw new Error('A SmartLock password is required.')
  const storedUser = getUser(username)
  if (!storedUser || typeof storedUser !== 'object') {
    throw new Error('No SmartLock account is stored for this account.')
  }
  const verifyRole = ['posting', 'active', 'memo'].find(candidate => storedUser[candidate])
  if (!verifyRole) throw new Error('No SmartLock keys are stored for this account.')
  await getAccountKey(username, verifyRole, password)
  const encrypted = await encryptKey(key, password, { role })
  const locker = getLocker()
  const current = locker[username]
  if (!current || typeof current !== 'object') {
    throw new Error('No SmartLock account is stored for this account.')
  }
  current[role] = encrypted
  if (!writeLocker(locker)) {
    throw new Error('The browser blocked local storage, so the rotated key could not be saved in SmartLock.')
  }
  // Force a fresh unlock with the new key once the authority is live.
  lock(username)
  return true
}

/**
 * Persist a new account with both password-encrypted role blobs and a
 * passkey-wrapped section in one locker write. Used by QR account transfer so
 * the target device never stores the account without its passkey.
 */
export async function saveWithPasskey (username, password, keys = {}, passkeyRecord) {
  const normalized = normalizePasskeyRecord(passkeyRecord)
  if (!normalized) throw new Error('A passkey record is required to save this SmartLock account.')
  if (!keys || typeof keys !== 'object' || typeof keys.posting !== 'string' || !keys.posting) {
    throw new Error('SmartLock posting key is required')
  }
  const roles = [
    ['posting', keys.posting],
    ['active', keys.active],
    ['memo', keys.memo]
  ].filter(([, value]) => typeof value === 'string' && value)
  const storedUser = {}
  const encrypted = await Promise.all(roles.map(async ([role, value]) => [
    role,
    await encryptKey(value, password, { role })
  ]))
  for (const [role, value] of encrypted) storedUser[role] = value
  storedUser.passkey = normalized

  const locker = getLocker()
  locker[username] = storedUser
  if (!writeLocker(locker)) return false

  unlocked[username] = keys.posting
  lastActivity[username] = Date.now()
  return true
}

/**
 * Account metadata for the device review card. This reads the encrypted locker
 * but returns only names, permission presence and in-memory session state.
 */
export function deviceAccounts ({ timeoutMs = DEFAULT_SESSION_TIMEOUT_MS, now = Date.now() } = {}) {
  const session = {}
  for (const account of Object.keys(unlocked)) session[account] = lastActivity[account] || 0
  return summariseSmartlockAccounts({ locker: getLocker(), session, now, timeoutMs })
}
