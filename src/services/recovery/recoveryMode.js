// Recovery mode: an incident session flag.
//
// While an account is in recovery mode the signing queue never auto-sends.
// Each queued action must be opened and confirmed explicitly. This does not
// change the authority checks: an owner-only operation still fails closed and
// an operation still needs the key type its on-chain permission requires.

import { ignoreError } from 'src/utils/bestEffort'

export const RECOVERY_MODE_KEY_PREFIX = 'banksiaRecoveryMode:'
export const RECOVERY_MODE_NOTE_MAX = 200

function storageTarget (storage) {
  if (storage) return storage
  try {
    if (typeof sessionStorage !== 'undefined') return sessionStorage
  } catch {
    // Private mode or blocked storage.
    ignoreError()
  }
  return null
}

export function recoveryModeAccountKey (account) {
  return String(account || '').trim().replace(/^@/, '').toLowerCase()
}

function storageKey (account) {
  const name = recoveryModeAccountKey(account)
  return name ? RECOVERY_MODE_KEY_PREFIX + name : ''
}

export function readRecoveryMode (account, storage) {
  const key = storageKey(account)
  const target = storageTarget(storage)
  if (!key || !target) return { active: false, startedAt: 0, note: '' }
  try {
    const raw = target.getItem(key)
    if (!raw) return { active: false, startedAt: 0, note: '' }
    const parsed = JSON.parse(raw)
    return {
      active: Boolean(parsed?.active),
      startedAt: Number(parsed?.startedAt) || 0,
      note: String(parsed?.note || '').slice(0, RECOVERY_MODE_NOTE_MAX)
    }
  } catch {
    return { active: false, startedAt: 0, note: '' }
  }
}

export function startRecoveryMode (account, { note = '', now = Date.now() } = {}, storage) {
  const key = storageKey(account)
  const target = storageTarget(storage)
  if (!key || !target) return false
  try {
    target.setItem(key, JSON.stringify({
      active: true,
      startedAt: Number(now) || Date.now(),
      note: String(note || '').trim().replace(/\s+/g, ' ').slice(0, RECOVERY_MODE_NOTE_MAX)
    }))
    return true
  } catch {
    return false
  }
}

export function endRecoveryMode (account, storage) {
  const key = storageKey(account)
  const target = storageTarget(storage)
  if (!key || !target) return false
  try {
    target.removeItem(key)
    return true
  } catch {
    return false
  }
}

/**
 * Decide whether one queued item may reach a signer.
 *
 * `auto: true` is the timer / send-all path. Recovery mode always refuses that
 * path, even for posting actions. `auto: false` still requires the caller to
 * show the transaction before it asks the wallet, and the queue's normal
 * `queueAuthorityError` check runs before this decision.
 */
export function recoveryModeSendDecision ({ active = false, auto = false, status = '' } = {}) {
  if (!active) return { allowed: true, requiresReview: false, reason: '' }
  if (status === 'sent') return { allowed: false, requiresReview: false, reason: 'This action was already sent.' }
  if (auto) {
    return {
      allowed: false,
      requiresReview: false,
      reason: 'Recovery mode is active. Auto-send is paused; open the queue and send each action explicitly.'
    }
  }
  return {
    allowed: true,
    requiresReview: true,
    reason: 'Recovery mode is active. Confirm the exact operation before signing.'
  }
}

export function recoveryModeSummary (mode) {
  if (!mode?.active) return null
  return {
    active: true,
    startedAt: Number(mode.startedAt) || 0,
    note: String(mode.note || ''),
    label: 'Recovery mode',
    detail: 'Auto-send is paused and every queued action needs explicit review.'
  }
}
