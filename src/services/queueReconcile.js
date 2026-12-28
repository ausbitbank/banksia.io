// Reconcile a failed active broadcast before it can be retried.
//
// A wallet can broadcast a transaction and then lose the response (closed
// extension, dropped network, reloaded tab). The queue records the failure but
// cannot know whether the operation landed. Re-broadcasting blind can move
// funds twice, so a failed active item is checked against the chain first:
// `transaction_status_api.find_transaction` when a tx id is known, plus a
// bounded account-history match for operations with a stable identity.
//
// History matching is deliberately narrow. It only covers operations whose
// body can be compared field by field (`transfer`, `recurrent_transfer`) and
// only inside a bounded window around the attempt. A match before the attempt
// is not proof: the same transfer may already have been sent. A truncated
// history, a missing attempt time or an empty response is `uncertain`, never
// `absent`.

import { isBatchAction, operationData, operationType } from './queue/queue'

/** Newest rows requested from `condenser_api.get_account_history`. */
export const HISTORY_LOOKUP_LIMIT = 200

/** Local clock can drift from the chain; widen the attempt cutoff by this much. */
export const RECONCILE_CLOCK_SKEW_MS = 5 * 60 * 1000

/** A queue is discarded after 24 hours, so an older match is not this attempt. */
export const RECONCILE_WINDOW_MS = 24 * 60 * 60 * 1000

/** Give indexers this long before an empty history is treated as absence. */
export const RECONCILE_INDEXING_GRACE_MS = 2 * 60 * 1000

const IDENTITY_FIELDS = {
  transfer: ['from', 'to', 'amount', 'memo'],
  recurrent_transfer: ['from', 'to', 'amount', 'memo', 'recurrence']
}

function normalizeField (field, value) {
  const text = String(value ?? '')
  // Memos are case-sensitive; account names and asset strings are not.
  return field === 'memo' ? text : text.trim().toLowerCase()
}

/**
 * The operation fields that identify a queued action in account history.
 * Returns `null` when the operation cannot be matched safely.
 */
export function reconcileIdentity (action) {
  if (isBatchAction(action)) return null
  const kind = operationType(action)
  const fields = IDENTITY_FIELDS[kind]
  if (!fields) return null
  const data = operationData(action)
  const values = {}
  for (const field of fields) values[field] = normalizeField(field, data[field])
  if (!values.from || !values.to || !values.amount) return null
  return { kind, fields: values }
}

function rowTimestamp (row) {
  return Date.parse(row?.[1]?.timestamp || '')
}

function rowOperation (row) {
  return row?.[1]?.op
}

function matches (identity, operation) {
  if (!Array.isArray(operation) || operation[0] !== identity.kind) return false
  const data = operation[1]
  if (!data || typeof data !== 'object') return false
  return Object.entries(identity.fields).every(([field, expected]) =>
    normalizeField(field, data[field]) === expected
  )
}

const TRANSACTION_PRESENT_STATUSES = new Set([
  'within_mempool',
  'within_reversible_block',
  'within_irreversible_block'
])

/** `transaction_status_api.find_transaction` proves presence with a block or live status. */
export function transactionLookupFound (status) {
  if (TRANSACTION_PRESENT_STATUSES.has(status?.status)) return true
  const block = Number(status?.block_num)
  return Number.isFinite(block) && block > 0
}

/** hive-tx only treats `expired_irreversible` as proof the transaction never landed. */
export function transactionLookupExpired (status) {
  return status?.status === 'expired_irreversible'
}

/**
 * Expiration to pass to `transaction_status_api.find_transaction` when only
 * the attempt time is known. Native broadcasts use a 60-second expiry; the
 * skew margin keeps a node from classifying a live transaction as expired.
 */
export function transactionLookupExpiration (attemptedAt) {
  const attempted = Number(attemptedAt)
  if (!Number.isFinite(attempted) || attempted <= 0) return ''
  return new Date(attempted + RECONCILE_CLOCK_SKEW_MS + 60 * 1000).toISOString().slice(0, 19)
}

/**
 * Match one queued action against account-history rows.
 *
 * @param {object} input
 * @param {Array} input.action Queue item in `[owner, authority, operation]` form.
 * @param {Array} input.rows `get_account_history` rows, newest last.
 * @param {number} input.attemptedAt Epoch ms when the broadcast was attempted.
 * @param {number} [input.now] Current epoch ms, for the match window.
 * @returns {{ verdict: 'found'|'absent'|'uncertain'|'unsupported', txId: string, reason: string }}
 */
export function reconcileHistory ({ action, rows, attemptedAt, now = Date.now() }) {
  const identity = reconcileIdentity(action)
  if (!identity) return { verdict: 'unsupported', txId: '', reason: '' }

  const attempted = Number(attemptedAt)
  if (!Number.isFinite(attempted) || attempted <= 0) {
    return { verdict: 'uncertain', txId: '', reason: 'No broadcast attempt time was recorded.' }
  }
  if (!Array.isArray(rows)) {
    return { verdict: 'uncertain', txId: '', reason: 'Account history could not be read.' }
  }

  const cutoff = attempted - RECONCILE_CLOCK_SKEW_MS
  const ceiling = Math.min(Number.isFinite(Number(now)) ? Number(now) : Date.now(), attempted + RECONCILE_WINDOW_MS) + RECONCILE_CLOCK_SKEW_MS

  let sawRow = false
  let oldest = Infinity
  let earliestAfterAttempt = null
  let sawBeforeAttempt = false
  for (const row of rows) {
    const timestamp = rowTimestamp(row)
    if (!Number.isFinite(timestamp)) continue
    sawRow = true
    if (timestamp < oldest) oldest = timestamp
    if (timestamp < cutoff || timestamp > ceiling) continue
    if (!matches(identity, rowOperation(row))) continue
    // An identical transfer may already exist from before this attempt (for
    // example a repeated payment with the same memo). Only a row at or after
    // the attempt can prove that this broadcast landed.
    if (timestamp < attempted) {
      sawBeforeAttempt = true
      continue
    }
    if (!earliestAfterAttempt || timestamp < earliestAfterAttempt.timestamp) {
      earliestAfterAttempt = { timestamp, txId: String(row?.[1]?.trx_id || '') }
    }
  }

  if (earliestAfterAttempt) {
    return {
      verdict: 'found',
      txId: earliestAfterAttempt.txId,
      reason: 'A matching operation is already in account history.'
    }
  }

  if (sawBeforeAttempt) {
    return {
      verdict: 'uncertain',
      txId: '',
      reason: 'A matching operation predates this attempt, so it cannot prove the retry landed.'
    }
  }

  if (!sawRow) {
    const current = Number.isFinite(Number(now)) ? Number(now) : Date.now()
    if (current - attempted > RECONCILE_INDEXING_GRACE_MS) {
      // A successful but empty history after the indexing grace means the
      // account has no operation matching this attempt.
      return { verdict: 'absent', txId: '', reason: 'Account history is empty past the attempt.' }
    }
    return { verdict: 'uncertain', txId: '', reason: 'Account history has not caught up yet.' }
  }
  if (oldest > cutoff) {
    // Every returned row is newer than the attempt: the history page may have
    // skipped rows this action could be in. Absence is not proven.
    return { verdict: 'uncertain', txId: '', reason: 'Account history does not reach back to the attempt.' }
  }
  return { verdict: 'absent', txId: '', reason: 'No matching operation is in account history.' }
}

/**
 * Combine the optional transaction lookup and the history match.
 *
 * - A known block inclusion is authoritative even for an operation without a
 *   history identity.
 * - A history match at or after the attempt means the broadcast landed.
 * - A successful history read with no matching row is proof of absence.
 * - Anything else, including an `unknown` transaction lookup or unreadable
 *   history, is uncertainty and fails closed: the caller must not re-broadcast.
 *
 * @param {object} input
 * @param {Array} input.action
 * @param {number} input.attemptedAt
 * @param {{ ok: boolean, status?: object, txId?: string }|null} [input.tx]
 * @param {Array|undefined} [input.rows]
 * @returns {{ verdict: 'found'|'absent'|'uncertain'|'unsupported', txId: string, reason: string, source: string }}
 */
export function reconcileFailedBroadcast ({ action, attemptedAt, tx = null, rows, now = Date.now() }) {
  // Check a known inclusion before the operation identity: a block number is
  // proof even when this operation cannot be matched against history.
  if (tx?.ok && transactionLookupFound(tx.status)) {
    const reason = tx.status?.status === 'within_mempool'
      ? 'Transaction is still in the mempool.'
      : 'Transaction is included in a block.'
    return { verdict: 'found', txId: String(tx.txId || ''), reason, source: 'tx' }
  }

  if (tx?.ok && transactionLookupExpired(tx.status)) {
    return {
      verdict: 'absent',
      txId: String(tx.txId || ''),
      reason: 'Transaction expired without being included in a block.',
      source: 'tx'
    }
  }

  const identity = reconcileIdentity(action)
  if (!identity) {
    return {
      verdict: 'unsupported',
      txId: '',
      reason: isBatchAction(action)
        ? 'Batch broadcasts cannot be matched safely against account history.'
        : 'This operation has no safe history identity.',
      source: ''
    }
  }

  const history = reconcileHistory({ action, rows, attemptedAt, now })
  if (history.verdict === 'found') return { ...history, source: 'history' }
  if (history.verdict === 'absent') return { ...history, source: 'history' }

  // An `unknown` transaction status is not proof of absence, and history may
  // be unavailable. Leave the item failed so a later check can decide.
  return { ...history, source: '' }
}
