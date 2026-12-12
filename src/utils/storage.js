// Local-storage boundary shared by preference and draft services.
//
// Browsers expose storage either as a Storage instance (getItem/setItem) or as
// a Quasar LocalStorage wrapper (get/set). Callers pass either object, so the
// helpers probe both shapes. Storage failures must never break the UI: they are
// reported as null/false and callers decide whether to care.

import { ignoreError } from './bestEffort'

/**
 * The browser's Storage instance, or null when access is blocked (private
 * mode, disabled cookies). Callers must treat null as "nothing persisted".
 */
export function browserStorage (type = 'localStorage') {
  try {
    if (typeof window === 'undefined') return null
    return window[type] || null
  } catch {
    return null
  }
}

export function storageGet (storage, key) {
  if (!storage) return null
  try {
    if (typeof storage.getItem === 'function') return storage.getItem(key)
    if (typeof storage.get === 'function') return storage.get(key)
  } catch {
    return null
  }
  return null
}

/** Read and parse a JSON value, returning the fallback for absent/corrupt data. */
export function readStoredJson (storage, key, fallback = null) {
  const raw = storageGet(storage, key)
  if (raw === null || raw === undefined || raw === '') return fallback
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(String(raw).replace(/^__q_objt\|/, ''))
  } catch {
    return fallback
  }
}

/** Store a JSON-encoded value; returns false when storage is unavailable. */
export function storageSetJson (storage, key, value) {
  if (!storage) return false
  try {
    if (typeof storage.set === 'function') {
      storage.set(key, value)
      return true
    }
    if (typeof storage.setItem === 'function') {
      storage.setItem(key, JSON.stringify(value))
      return true
    }
  } catch {
    return false
  }
  return false
}

/** Store a value as-is; for callers that serialise themselves. */
export function storageSetRaw (storage, key, value) {
  if (!storage) return false
  try {
    if (typeof storage.set === 'function') {
      storage.set(key, value)
      return true
    }
    if (typeof storage.setItem === 'function') {
      storage.setItem(key, value)
      return true
    }
  } catch {
    return false
  }
  return false
}

export function storageRemove (storage, key) {
  if (!storage) return
  try {
    if (typeof storage.remove === 'function') storage.remove(key)
    else if (typeof storage.removeItem === 'function') storage.removeItem(key)
  } catch {
    // A failed cleanup is never worth interrupting the caller.
    ignoreError()
  }
}
