// Saved Hive identities on this device.
//
// The record only ever holds a username, the signing methods that account has
// used and timestamps. Keys stay with Keychain, HiveAuth or the encrypted
// SmartLock locker; nothing here can sign.

import { bestEffort, ignoreError } from 'src/utils/bestEffort'
import { LocalStorage } from 'quasar'
import { isValidAccountName } from './hive/hiveNames'
import { t } from '../i18n'

export const SAVED_LOGINS_KEY = 'savedLogins.v2'
export const LEGACY_SAVED_USERS_KEY = 'savedUsers'
export const REMEMBER_ACCOUNTS_KEY = 'savedLogins.remember'

export const LOGIN_METHODS = ['keychain', 'smartlock', 'hiveauth']

export const METHOD_LABELS = {
  get keychain () { return t('savedLogins.method.keychain') },
  get smartlock () { return t('settings.smartlock.title') },
  get hiveauth () { return t('hiveAuthSessionsCard.eyebrow') }
}

function normalizedName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function normalizedMethod (value) {
  return LOGIN_METHODS.includes(value) ? value : ''
}

function timestamp (value, fallback = 0) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : fallback
}

export function normalizeSavedLogin (value) {
  if (!value || typeof value !== 'object') return null
  const username = normalizedName(value.username)
  if (!isValidAccountName(username)) return null

  const methods = Array.isArray(value.methods)
    ? [...new Set(value.methods.map(normalizedMethod).filter(Boolean))]
    : []
  if (methods.length === 0) return null

  const requestedLast = normalizedMethod(value.lastMethod)
  const lastMethod = requestedLast && methods.includes(requestedLast) ? requestedLast : methods[0]
  const addedAt = timestamp(value.addedAt)
  const lastUsedAt = timestamp(value.lastUsedAt, addedAt)

  return {
    username,
    methods,
    lastMethod,
    addedAt,
    lastUsedAt
  }
}

function mergeRecord (base, incoming) {
  if (!base) return incoming
  if (!incoming) return base
  const methods = [...new Set([...base.methods, ...incoming.methods])]
  const incomingIsNewer = incoming.lastUsedAt >= base.lastUsedAt
  const lastMethod = methods.includes(incoming.lastMethod) && incomingIsNewer
    ? incoming.lastMethod
    : methods.includes(base.lastMethod)
      ? base.lastMethod
      : incoming.lastMethod
  const addedAt = [base.addedAt, incoming.addedAt].filter(Boolean).sort((a, b) => a - b)[0] || 0
  return {
    username: base.username,
    methods,
    lastMethod,
    addedAt,
    lastUsedAt: Math.max(base.lastUsedAt, incoming.lastUsedAt)
  }
}

function dedupe (records) {
  const byName = new Map()
  for (const record of records) {
    byName.set(record.username, mergeRecord(byName.get(record.username), record))
  }
  return [...byName.values()]
}

function readLegacyRecords () {
  try {
    const legacy = LocalStorage.getItem(LEGACY_SAVED_USERS_KEY)
    if (!Array.isArray(legacy)) return { records: [], found: false }
    const now = Date.now()
    const records = legacy
      .map(value => normalizeSavedLogin({ username: value, methods: ['keychain'], lastMethod: 'keychain', addedAt: now, lastUsedAt: now }))
      .filter(Boolean)
    return { records, found: legacy.length > 0 }
  } catch {
    return { records: [], found: false }
  }
}

function write (records) {
  try {
    if (!Array.isArray(records) || records.length === 0) {
      LocalStorage.remove(SAVED_LOGINS_KEY)
      return true
    }
    LocalStorage.set(SAVED_LOGINS_KEY, records)
    return true
  } catch {
    return false
  }
}

/**
 * All saved identities, newest use first. The legacy `savedUsers` list is
 * adopted once so an existing Keychain chip becomes a normal saved account.
 */
export function readSavedLogins () {
  let records = []
  try {
    const stored = LocalStorage.getItem(SAVED_LOGINS_KEY)
    if (Array.isArray(stored)) {
      records = stored.map(normalizeSavedLogin).filter(Boolean)
    }
  } catch { ignoreError() }

  const legacy = readLegacyRecords()
  if (legacy.found) {
    records = records.concat(legacy.records)
    write(dedupe(records))
    records = dedupe(records)
    bestEffort(() => LocalStorage.remove(LEGACY_SAVED_USERS_KEY))
  } else {
    records = dedupe(records)
  }

  return records.sort((a, b) => b.lastUsedAt - a.lastUsedAt || a.username.localeCompare(b.username))
}

export function isRememberingAccounts () {
  try {
    const value = LocalStorage.getItem(REMEMBER_ACCOUNTS_KEY)
    return value !== false
  } catch {
    return true
  }
}

export function setRememberingAccounts (value) {
  try {
    LocalStorage.set(REMEMBER_ACCOUNTS_KEY, Boolean(value))
    return true
  } catch {
    return false
  }
}

/**
 * Record a successful sign-in. Called for every login method; when the reader
 * has turned saving off this is a no-op.
 */
export function rememberAccountLogin (username, method, now = Date.now()) {
  const name = normalizedName(username)
  const loginMethod = normalizedMethod(method)
  if (!isValidAccountName(name) || !loginMethod) return null
  if (!isRememberingAccounts()) return null

  const incoming = {
    username: name,
    methods: [loginMethod],
    lastMethod: loginMethod,
    addedAt: now,
    lastUsedAt: now
  }
  const records = readSavedLogins()
  const existing = records.find(record => record.username === name)
  const merged = mergeRecord(existing, incoming)
  const next = existing
    ? records.map(record => (record.username === name ? merged : record))
    : records.concat([merged])
  write(next)
  return merged
}

export function forgetSavedLogin (username) {
  const name = normalizedName(username)
  if (!name) return false
  const records = readSavedLogins()
  const next = records.filter(record => record.username !== name)
  if (next.length === records.length) return false
  write(next)
  return true
}

export function removeSavedLoginMethod (username, method) {
  const name = normalizedName(username)
  const loginMethod = normalizedMethod(method)
  if (!name || !loginMethod) return false
  const records = readSavedLogins()
  let changed = false
  const next = []
  for (const record of records) {
    if (record.username !== name || !record.methods.includes(loginMethod)) {
      next.push(record)
      continue
    }
    changed = true
    const methods = record.methods.filter(entry => entry !== loginMethod)
    if (methods.length === 0) continue
    next.push({
      ...record,
      methods,
      lastMethod: methods.includes(record.lastMethod) ? record.lastMethod : methods[0]
    })
  }
  if (changed) write(next)
  return changed
}

export function clearSavedLogins () {
  try {
    LocalStorage.remove(SAVED_LOGINS_KEY)
    LocalStorage.remove(LEGACY_SAVED_USERS_KEY)
    return true
  } catch {
    return false
  }
}

/**
 * Merge stored identities with accounts whose encrypted keys live in the
 * SmartLock locker. The SmartLock account list is authoritative for whether
 * that method is currently usable on this device.
 */
export function mergeSavedAccounts (records = [], smartlockNames = []) {
  const smartlockSet = new Set(smartlockNames.map(normalizedName).filter(Boolean))
  const byName = new Map()

  for (const record of records) {
    const normalized = normalizeSavedLogin(record)
    if (!normalized) continue
    const methods = normalized.methods.filter(method => method !== 'smartlock' || smartlockSet.has(normalized.username))
    if (methods.length === 0) continue
    const lastMethod = methods.includes(normalized.lastMethod) ? normalized.lastMethod : methods[0]
    byName.set(normalized.username, {
      ...normalized,
      methods,
      lastMethod,
      hasSmartlockKeys: smartlockSet.has(normalized.username)
    })
  }

  for (const name of smartlockSet) {
    if (byName.has(name)) continue
    byName.set(name, {
      username: name,
      methods: ['smartlock'],
      lastMethod: 'smartlock',
      addedAt: 0,
      lastUsedAt: 0,
      hasSmartlockKeys: true
    })
  }

  return [...byName.values()]
}

export function savedAccountsFor (records, smartlockNames, currentUsername) {
  const current = normalizedName(currentUsername)
  return mergeSavedAccounts(records, smartlockNames)
    .filter(record => record.methods.length > 0)
    .map(record => {
      const lastMethod = record.methods.includes(record.lastMethod) ? record.lastMethod : record.methods[0]
      return {
        ...record,
        lastMethod,
        isCurrent: Boolean(current) && record.username === current
      }
    })
    .sort((a, b) => {
      if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1
      return b.lastUsedAt - a.lastUsedAt || a.username.localeCompare(b.username)
    })
}
