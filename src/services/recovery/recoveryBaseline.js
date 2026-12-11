// Local-only public recovery baselines and a record of changes this browser
// made. No private key, recovery phrase or signed transaction belongs here.

import { ignoreError } from 'src/utils/bestEffort'

export const RECOVERY_BASELINE_STORAGE_KEY = 'banksiaRecoveryBaselines'
export const RECOVERY_CHANGE_STORAGE_KEY = 'banksiaRecoveryChanges'
export const RECOVERY_OWNER_DRILL_STORAGE_KEY = 'banksiaRecoveryOwnerDrills'
export const MAX_KNOWN_CHANGES = 20

function storageTarget (storage) {
  if (storage) return storage
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    // Private mode or blocked storage.
    ignoreError()
  }
  return null
}

function nameKey (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function readObject (target, key) {
  if (!target) return {}
  try {
    const parsed = JSON.parse(target.getItem(key) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeObject (target, key, value) {
  if (!target) return false
  try {
    target.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function loadRecoveryBaselines (storage) {
  return readObject(storageTarget(storage), RECOVERY_BASELINE_STORAGE_KEY)
}

export function loadRecoveryBaseline (account, storage) {
  const name = nameKey(account)
  if (!name) return null
  const row = loadRecoveryBaselines(storage)[name]
  if (!row || typeof row !== 'object') return null
  return {
    fingerprint: String(row.fingerprint || row.hash || ''),
    hash: String(row.hash || row.fingerprint || ''),
    short: String(row.short || ''),
    markedAt: Number(row.markedAt) || null,
    ownerVerifiedAt: Number(row.ownerVerifiedAt) || null,
    ownerFingerprint: String(row.ownerFingerprint || '')
  }
}

export function saveRecoveryBaseline (account, fingerprint, storage, extra = {}) {
  const name = nameKey(account)
  if (!name || !fingerprint?.hash) return false
  const rows = loadRecoveryBaselines(storage)
  const previous = rows[name] && typeof rows[name] === 'object' ? rows[name] : {}
  rows[name] = {
    ...previous,
    fingerprint: String(fingerprint.hash),
    hash: String(fingerprint.hash),
    short: String(fingerprint.short || ''),
    markedAt: Date.now(),
    ...extra
  }
  return writeObject(storageTarget(storage), RECOVERY_BASELINE_STORAGE_KEY, rows)
}

export function clearRecoveryBaseline (account, storage) {
  const name = nameKey(account)
  const rows = loadRecoveryBaselines(storage)
  if (!name || !rows[name]) return false
  delete rows[name]
  return writeObject(storageTarget(storage), RECOVERY_BASELINE_STORAGE_KEY, rows)
}

export function markOwnerVerified (account, { fingerprint = '', at = Date.now() } = {}, storage) {
  const name = nameKey(account)
  const rows = loadRecoveryBaselines(storage)
  if (!name || !rows[name]) return false
  rows[name] = {
    ...rows[name],
    ownerVerifiedAt: Number(at) || Date.now(),
    ownerFingerprint: String(fingerprint || '')
  }
  return writeObject(storageTarget(storage), RECOVERY_BASELINE_STORAGE_KEY, rows)
}

export function loadOwnerVerification (account, storage) {
  const name = nameKey(account)
  if (!name) return null
  const row = readObject(storageTarget(storage), RECOVERY_OWNER_DRILL_STORAGE_KEY)[name]
  if (!row || typeof row !== 'object' || !row.at) return null
  return {
    at: Number(row.at) || null,
    publicKey: String(row.publicKey || ''),
    authority: String(row.authority || 'owner'),
    challenge: String(row.challenge || '')
  }
}

export function saveOwnerVerification (account, { at = Date.now(), publicKey = '', authority = 'owner', challenge = '' } = {}, storage) {
  const name = nameKey(account)
  if (!name || !publicKey) return false
  const rows = readObject(storageTarget(storage), RECOVERY_OWNER_DRILL_STORAGE_KEY)
  rows[name] = {
    at: Number(at) || Date.now(),
    publicKey: String(publicKey),
    authority: String(authority || 'owner'),
    challenge: String(challenge || '')
  }
  return writeObject(storageTarget(storage), RECOVERY_OWNER_DRILL_STORAGE_KEY, rows)
}

export function loadKnownRecoveryChanges (account, storage) {
  const name = nameKey(account)
  if (!name) return []
  const row = readObject(storageTarget(storage), RECOVERY_CHANGE_STORAGE_KEY)[name]
  return Array.isArray(row) ? row.filter(item => item && typeof item === 'object') : []
}

export function recordKnownRecoveryChange (account, change, storage) {
  const name = nameKey(account)
  const txId = String(change?.txId || '').trim()
  if (!name || !txId) return false
  const rows = readObject(storageTarget(storage), RECOVERY_CHANGE_STORAGE_KEY)
  const current = Array.isArray(rows[name]) ? rows[name] : []
  if (current.some(item => item.txId === txId)) return true
  rows[name] = [
    ...current,
    {
      txId,
      at: Number(change.at) || Date.now(),
      fingerprint: String(change.fingerprint || ''),
      operation: String(change.operation || '')
    }
  ].slice(-MAX_KNOWN_CHANGES)
  return writeObject(storageTarget(storage), RECOVERY_CHANGE_STORAGE_KEY, rows)
}

export function wasRecoveryChangeRecorded (account, txId, storage) {
  const value = String(txId || '').trim()
  if (!value) return false
  return loadKnownRecoveryChanges(account, storage).some(item => item.txId === value)
}
