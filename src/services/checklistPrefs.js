// Per-account dismissals for advisory publish-checklist warnings.
//
// These are UI preferences, not draft data. Errors are never dismissible, and
// restoring the list is always available from the checklist panel.

import { storageGet, storageRemove, storageSetJson as storageSet } from 'src/utils/storage'

export const DISMISSED_WARNINGS_PREFIX = 'composeDismissedWarnings:'
export const MAX_DISMISSED_WARNINGS = 40

function ownerKey (owner) {
  const account = String(owner || '').trim().toLowerCase()
  return /^[a-z][a-z0-9.-]{2,15}$/.test(account) ? account : 'guest'
}

export function dismissedWarningsKey (owner = null) {
  return DISMISSED_WARNINGS_PREFIX + ownerKey(owner)
}

function normalizeKeys (values) {
  return [...new Set(
    (Array.isArray(values) ? values : [])
      .filter(value => typeof value === 'string')
      .map(value => value.trim())
      .filter(value => /^[a-z0-9-]{1,80}$/i.test(value))
  )].slice(0, MAX_DISMISSED_WARNINGS)
}

function parseDismissed (raw) {
  if (!raw) return []
  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(String(raw).replace(/^__q_objt\|/, ''))
    } catch {
      return []
    }
  }
  return normalizeKeys(parsed?.warnings)
}

export function readDismissedWarnings (storage, owner = null) {
  return parseDismissed(storageGet(storage, dismissedWarningsKey(owner)))
}

export function dismissWarning (storage, owner, key) {
  const warnings = normalizeKeys([...readDismissedWarnings(storage, owner), key])
  storageSet(storage, dismissedWarningsKey(owner), { version: 1, warnings })
  return warnings
}

export function restoreDismissedWarnings (storage, owner = null) {
  storageRemove(storage, dismissedWarningsKey(owner))
  return []
}
