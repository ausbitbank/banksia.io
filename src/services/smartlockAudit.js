// Metadata-only review of the SmartLock accounts stored on this device.
//
// The locker only ever holds encrypted key blobs. This module reads the account
// names and which roles are present; it never returns, logs or compares the
// ciphertext, and it never has access to an unlocked private key.
import { publicPasskeySlots } from './smartlockPasskey'

export const SMARTLOCK_PERMISSION_LABELS = {
  posting: 'Posting',
  active: 'Active',
  memo: 'Memo'
}

function normaliseName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

/**
 * Summarise the locker.
 *
 * `locker` is the parsed `ausbitdev_peaklock_v2` object. Values are treated as
 * opaque: only their presence matters. `session` maps an unlocked account to
 * the last activity timestamp (from the in-memory store), not to a key.
 */
export function summariseSmartlockAccounts ({
  locker = {},
  session = {},
  now = Date.now(),
  timeoutMs = 15 * 60 * 1000
} = {}) {
  const at = Number(now) || Date.now()
  const idleLimit = Math.max(0, Number(timeoutMs) || 0)
  const rows = []
  for (const [rawName, record] of Object.entries(locker && typeof locker === 'object' ? locker : {})) {
    const account = normaliseName(rawName)
    if (!account || !record || typeof record !== 'object') continue
    const permissions = ['posting', 'active', 'memo'].filter(role => Boolean(record[role]))
    const passkeys = publicPasskeySlots(record.passkey)
    const lastActiveAt = Number(session?.[account]) || 0
    const unlocked = lastActiveAt > 0 && (idleLimit <= 0 || at - lastActiveAt <= idleLimit)
    rows.push({
      account,
      permissions,
      permissionLabels: permissions.map(role => SMARTLOCK_PERMISSION_LABELS[role] || role),
      hasPosting: permissions.includes('posting'),
      hasActive: permissions.includes('active'),
      hasMemo: permissions.includes('memo'),
      hasPasskeys: passkeys.length > 0,
      passkeys,
      unlocked,
      lastActiveAt,
      idleMinutes: lastActiveAt ? Math.max(0, Math.floor((at - lastActiveAt) / 60000)) : null
    })
  }
  rows.sort((a, b) => a.account.localeCompare(b.account))
  return {
    rows,
    count: rows.length,
    unlockedCount: rows.filter(row => row.unlocked).length,
    hasAccounts: rows.length > 0,
    note: 'SmartLock stores encrypted key blobs in this browser. Banksia shows only which permissions are present, never a key.'
  }
}

/** Human session label for one account row. */
export function smartlockSessionLabel (row) {
  if (!row?.unlocked) return 'Locked'
  const minutes = Number(row.idleMinutes)
  if (!Number.isFinite(minutes)) return 'Unlocked'
  if (minutes < 1) return 'Unlocked just now'
  return 'Unlocked, idle ' + minutes + ' min'
}
