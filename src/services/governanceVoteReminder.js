// Local reminder state for Hive governance vote expiry.
//
// Hive clears witness and proposal votes after a year without a governance
// action and replaces `governance_vote_expiration_ts` with the "never" sentinel.
// At that point the account JSON can no longer distinguish a lapsed voter from
// someone who never voted, so a small local snapshot keeps the last real expiry
// we saw. The snapshot is public state only: an expiry timestamp and how many
// witness votes were active. It never contains keys or signing material.

import { governanceVoteExpiry } from './governance'

export const GOVERNANCE_VOTE_SNAPSHOT_KEY = 'banksiaGovernanceVoteSnapshot.v1'
export const GOVERNANCE_VOTE_REMINDER_DAYS = 30

const EMPTY_REMINDER = Object.freeze({
  state: 'none',
  daysLeft: null,
  expiresAt: null,
  witnessCount: 0,
  proxy: ''
})

function storageOrNull (storage) {
  if (storage) return storage
  try {
    return globalThis.localStorage || null
  } catch {
    // Private mode or blocked storage.
    return null
  }
}

function accountKey (account) {
  const name = typeof account === 'string' ? account : account?.name
  return String(name || '').trim().replace(/^@/, '').toLowerCase()
}

function readState (target) {
  if (!target) return {}
  try {
    const raw = target.getItem(GOVERNANCE_VOTE_SNAPSHOT_KEY)
    if (!raw) return {}
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeState (target, state) {
  if (!target) return false
  try {
    target.setItem(GOVERNANCE_VOTE_SNAPSHOT_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

function normalizeSnapshot (row) {
  if (!row || typeof row !== 'object') return null
  const expiresAt = Number(row.expiresAt)
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) return null
  return {
    expiresAt,
    witnessCount: Math.max(0, Math.floor(Number(row.witnessCount) || 0)),
    proxy: String(row.proxy || ''),
    checkedAt: Math.max(0, Number(row.checkedAt) || 0)
  }
}

/** Read the last real expiry recorded for an account, if any. */
export function loadGovernanceVoteSnapshot (account, storage) {
  const name = accountKey(account)
  if (!name) return null
  return normalizeSnapshot(readState(storageOrNull(storage))[name])
}

/** Persist the last real expiry for an account. A null snapshot clears it. */
export function saveGovernanceVoteSnapshot (account, snapshot, storage) {
  const name = accountKey(account)
  const target = storageOrNull(storage)
  if (!name || !target) return null
  const state = readState(target)
  const normalized = normalizeSnapshot(snapshot)
  if (!normalized) {
    delete state[name]
    writeState(target, state)
    return null
  }
  state[name] = normalized
  if (!writeState(target, state)) return null
  return normalized
}

/**
 * Record the account's current governance standing while its real expiry is
 * still visible. When the chain replaces the timestamp with the sentinel, the
 * saved row is what lets the notice explain that votes lapsed rather than
 * pretending the account never voted.
 */
export function recordGovernanceVoteSnapshot (account, { now = Date.now(), storage = null } = {}) {
  const name = accountKey(account)
  if (!name) return null
  const expiry = governanceVoteExpiry(account, now)
  if (!expiry.available) {
    // Keep the last real row; the chain has already reset the account state.
    return loadGovernanceVoteSnapshot(name, storage)
  }
  return saveGovernanceVoteSnapshot(name, {
    expiresAt: expiry.expiresAt,
    witnessCount: Array.isArray(account?.witness_votes) ? account.witness_votes.length : 0,
    proxy: String(account?.proxy || ''),
    checkedAt: now
  }, storage)
}

/**
 * Decide which renewal notice, if any, the account should see.
 *
 * - `expiring`: the real expiry is within the reminder window.
 * - `expired`: the timestamp is already past, or a recorded expiry has passed
 *   and the account used to have witness votes (or a proxy).
 * - `none`: no reminder, including accounts that never voted.
 */
export function governanceVoteReminder (account, { now = Date.now(), storage = null } = {}) {
  const name = accountKey(account)
  if (!name) return { ...EMPTY_REMINDER }
  const time = Number(now)
  const current = Number.isFinite(time) ? time : Date.now()
  const expiry = governanceVoteExpiry(account, current)

  if (expiry.available) {
    const witnessCount = Array.isArray(account?.witness_votes) ? account.witness_votes.length : 0
    const proxy = String(account?.proxy || '')
    if (expiry.daysLeft <= 0) {
      return {
        state: 'expired',
        daysLeft: 0,
        expiresAt: expiry.expiresAt,
        witnessCount,
        proxy
      }
    }
    if (expiry.daysLeft <= GOVERNANCE_VOTE_REMINDER_DAYS) {
      return {
        state: 'expiring',
        daysLeft: Math.max(1, Math.ceil(expiry.daysLeft)),
        expiresAt: expiry.expiresAt,
        witnessCount,
        proxy
      }
    }
    return { ...EMPTY_REMINDER, expiresAt: expiry.expiresAt }
  }

  const snapshot = loadGovernanceVoteSnapshot(name, storage)
  if (snapshot && snapshot.expiresAt <= current && (snapshot.witnessCount > 0 || snapshot.proxy)) {
    return {
      state: 'expired',
      daysLeft: 0,
      expiresAt: snapshot.expiresAt,
      witnessCount: snapshot.witnessCount,
      proxy: snapshot.proxy
    }
  }

  return { ...EMPTY_REMINDER }
}

export default governanceVoteReminder
