// Local authority snapshots for the account watchlist.
//
// The watchlist widget already fetches public account records. This module
// remembers the public owner/active/posting/memo state for each watched account
// in localStorage and reports a change the next time the widget loads. It reads
// and writes only public data; there is no server and no key material.

import { normalizeAuthority } from './authority'
import { ignoreError } from 'src/utils/bestEffort'

export const WATCHLIST_AUTHORITY_STORAGE_KEY = 'banksiaWatchlistAuthorities'
export const WATCHLIST_PERMISSIONS = ['owner', 'active', 'posting', 'memo']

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

function normaliseName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function canonicalAuthority (authority) {
  const normalized = normalizeAuthority(authority)
  return JSON.stringify({
    threshold: normalized.weight_threshold,
    keys: [...normalized.keys]
      .map(entry => [entry.key, entry.weight])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    accounts: [...normalized.accounts]
      .map(entry => [entry.account, entry.weight])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  })
}

/** Stable public state for one account, permission by permission. */
export function snapshotAuthorityState (account = {}, now = Date.now()) {
  const name = normaliseName(account?.name)
  if (!name) throw new Error('A watchlist snapshot needs an account.')
  return {
    account: name,
    at: Number(now) || Date.now(),
    owner: canonicalAuthority(account?.owner),
    active: canonicalAuthority(account?.active),
    posting: canonicalAuthority(account?.posting),
    memo: String(account?.memo_key || '').trim()
  }
}

/** Which public permissions changed between two snapshots. */
export function compareAuthoritySnapshots (previous, current) {
  if (!previous || !current) return []
  return WATCHLIST_PERMISSIONS.filter(permission => String(previous[permission] || '') !== String(current[permission] || ''))
}

function readStore (target) {
  if (!target) return {}
  try {
    const parsed = JSON.parse(target.getItem(WATCHLIST_AUTHORITY_STORAGE_KEY) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeStore (target, value) {
  if (!target) return false
  try {
    target.setItem(WATCHLIST_AUTHORITY_STORAGE_KEY, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function loadWatchlistSnapshots (storage) {
  return readStore(storageTarget(storage))
}

export function loadWatchlistSnapshot (account, storage) {
  const name = normaliseName(account)
  if (!name) return null
  const row = loadWatchlistSnapshots(storage)[name]
  return row && typeof row === 'object' ? row : null
}

/**
 * Compare the current records with the stored snapshots.
 *
 * - `changes`: permissions that differ from a stored snapshot.
 * - `missing`: accounts with no snapshot yet; the caller can record them as the
 *   starting point without pretending a change happened.
 */
export function summariseWatchlistAuthority ({ records = [], storage = null, now = Date.now() } = {}) {
  const snapshots = loadWatchlistSnapshots(storage)
  const rows = []
  const missing = []
  for (const record of Array.isArray(records) ? records : []) {
    const name = normaliseName(record?.name)
    if (!name) continue
    let current
    try {
      current = snapshotAuthorityState(record, now)
    } catch {
      continue
    }
    const previous = snapshots[name]
    if (!previous || typeof previous !== 'object') {
      missing.push(current)
      continue
    }
    const changed = compareAuthoritySnapshots(previous, current)
    if (changed.length) {
      rows.push({
        account: name,
        changed,
        labels: changed.map(permission => permission === 'memo' ? 'Memo key' : permission.charAt(0).toUpperCase() + permission.slice(1)),
        previousAt: Number(previous.at) || 0,
        currentAt: current.at
      })
    }
  }
  return {
    rows,
    changes: rows,
    missing,
    hasChanges: rows.length > 0,
    note: 'Compared with a local snapshot of public authority data. Nothing is sent to a server.'
  }
}

/** Record current state for the supplied records. */
export function recordWatchlistSnapshots (records = [], storage, { now = Date.now(), only = [] } = {}) {
  const target = storageTarget(storage)
  if (!target) return false
  const intended = new Set((Array.isArray(only) ? only : []).map(normaliseName).filter(Boolean))
  const store = readStore(target)
  for (const record of Array.isArray(records) ? records : []) {
    const name = normaliseName(record?.name)
    if (!name) continue
    if (intended.size && !intended.has(name)) continue
    try {
      store[name] = snapshotAuthorityState(record, now)
    } catch {
      // A malformed record simply does not get a snapshot.
      ignoreError()
    }
  }
  return writeStore(target, store)
}

/** Accept the current state for one account, clearing its change alert. */
export function acknowledgeWatchlistAuthority (account, record, storage, { now = Date.now() } = {}) {
  const name = normaliseName(account)
  if (!name || !record) return false
  return recordWatchlistSnapshots([{ ...record, name }], storage, { now, only: [name] })
}

export function forgetWatchlistAuthority (account, storage) {
  const name = normaliseName(account)
  const target = storageTarget(storage)
  if (!name || !target) return false
  const store = readStore(target)
  if (!store[name]) return false
  delete store[name]
  return writeStore(target, store)
}
