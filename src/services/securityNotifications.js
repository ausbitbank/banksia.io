// Optional browser notifications for recovery-relevant public changes.
//
// This never talks to a server and never contains key material. Alerts are
// derived from public chain reads and stored locally. The in-app list is always
// written; the operating-system notification is an extra and is skipped when
// the tab is visible (the page already shows the banner), when permission is
// denied, or when the user has not opted in.

import { ignoreError } from 'src/utils/bestEffort'

export const SECURITY_NOTIFICATION_STORAGE_KEY = 'banksiaSecurityAlerts'
export const MAX_SECURITY_ALERTS = 20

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

export function notificationAccountKey (account) {
  return String(account || '').trim().replace(/^@/, '').toLowerCase()
}

function readState (target) {
  if (!target) return {}
  try {
    const parsed = JSON.parse(target.getItem(SECURITY_NOTIFICATION_STORAGE_KEY) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeState (target, state) {
  if (!target) return false
  try {
    target.setItem(SECURITY_NOTIFICATION_STORAGE_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

export function loadSecurityNotificationState (account, storage) {
  const name = notificationAccountKey(account)
  if (!name) return null
  const row = readState(storageTarget(storage))[name]
  return {
    enabled: Boolean(row?.enabled),
    alerts: Array.isArray(row?.alerts) ? row.alerts.filter(item => item && typeof item === 'object') : [],
    lastFingerprint: String(row?.lastFingerprint || ''),
    lastCheckedAt: Number(row?.lastCheckedAt) || 0,
    lastRequestKey: String(row?.lastRequestKey || '')
  }
}

export function saveSecurityNotificationPrefs (account, { enabled = false } = {}, storage) {
  const name = notificationAccountKey(account)
  const target = storageTarget(storage)
  if (!name || !target) return false
  const state = readState(target)
  const previous = state[name] && typeof state[name] === 'object' ? state[name] : {}
  state[name] = { ...previous, enabled: Boolean(enabled) }
  return writeState(target, state)
}

/**
 * Record a completed check. The request key and fingerprint are the dedupe
 * anchors: a page reload cannot turn the same public state into a new alert.
 */
export function recordSecurityCheck (account, { fingerprint = '', requestKey = '', at = Date.now() } = {}, storage) {
  const name = notificationAccountKey(account)
  const target = storageTarget(storage)
  if (!name || !target) return false
  const state = readState(target)
  const previous = state[name] && typeof state[name] === 'object' ? state[name] : {}
  state[name] = {
    ...previous,
    lastFingerprint: String(fingerprint || previous.lastFingerprint || ''),
    lastRequestKey: String(requestKey || previous.lastRequestKey || ''),
    lastCheckedAt: Number(at) || Date.now()
  }
  return writeState(target, state)
}

export function recoveryRequestAlertKey (request) {
  if (!request) return ''
  const authority = JSON.stringify(request.new_owner_authority || {})
  return [request.account_to_recover || '', request.expires || '', authority].join('|')
}

export function recoveryRequestIsActive (request, now = Date.now()) {
  if (!request) return false
  const expires = Date.parse(String(request.expires || ''))
  if (!Number.isFinite(expires)) return true
  return expires > Number(now)
}

/**
 * Compare the current public state with the last recorded check.
 *
 * Baseline mismatch is reported separately because it is the user's own
 * trusted mark, not merely "something changed since last visit".
 */
export function detectSecurityAlerts ({
  account,
  fingerprint = '',
  baseline = null,
  request = null,
  previous = null,
  now = Date.now()
} = {}) {
  const name = notificationAccountKey(account)
  if (!name) return []
  const alerts = []
  const requestKey = recoveryRequestAlertKey(request)
  if (recoveryRequestIsActive(request, now) && requestKey && requestKey !== String(previous?.lastRequestKey || '')) {
    alerts.push({
      id: 'recovery-request',
      severity: 'critical',
      key: requestKey,
      title: 'Recovery request on @' + name,
      message: 'A recovery account filed an owner recovery request. Review the recovery console.',
      at: Number(now) || Date.now()
    })
  }

  const current = String(fingerprint || '')
  const last = String(previous?.lastFingerprint || '')
  const trusted = String(baseline?.hash || '')
  if (current && last && current !== last) {
    alerts.push({
      id: 'authority-change',
      severity: 'warning',
      key: last + '>' + current,
      title: 'Authorities changed on @' + name,
      message: 'The owner, active, posting or memo authority changed since the last check.',
      at: Number(now) || Date.now()
    })
  }
  if (current && trusted && current !== trusted && (!last || last === trusted)) {
    alerts.push({
      id: 'baseline-mismatch',
      severity: 'critical',
      key: trusted + '>' + current,
      title: 'Trusted baseline mismatch on @' + name,
      message: 'The current authorities no longer match the fingerprint you marked as trusted.',
      at: Number(now) || Date.now()
    })
  }
  return alerts
}

/** Append deduplicated alerts and keep the newest rows. */
export function appendSecurityAlerts (account, alerts, storage) {
  const name = notificationAccountKey(account)
  const target = storageTarget(storage)
  if (!name || !target) return []
  const state = readState(target)
  const previous = state[name] && typeof state[name] === 'object' ? state[name] : {}
  const rows = Array.isArray(previous.alerts) ? [...previous.alerts] : []
  for (const alert of Array.isArray(alerts) ? alerts : []) {
    if (!alert?.id) continue
    if (rows.some(row => row.id === alert.id && row.key === alert.key)) continue
    rows.push({
      id: String(alert.id),
      key: String(alert.key || ''),
      severity: alert.severity === 'critical' ? 'critical' : 'warning',
      title: String(alert.title || ''),
      message: String(alert.message || ''),
      at: Number(alert.at) || Date.now()
    })
  }
  state[name] = { ...previous, alerts: rows.slice(-MAX_SECURITY_ALERTS) }
  writeState(target, state)
  return rows.slice(-MAX_SECURITY_ALERTS)
}

export function clearSecurityAlerts (account, storage) {
  const name = notificationAccountKey(account)
  const target = storageTarget(storage)
  if (!name || !target) return false
  const state = readState(target)
  if (!state[name]) return false
  state[name] = { ...state[name], alerts: [] }
  return writeState(target, state)
}

export function securityNotificationSupport ({
  NotificationCtor = typeof globalThis !== 'undefined' ? globalThis.Notification : null,
  documentRef = typeof document !== 'undefined' ? document : null
} = {}) {
  return {
    supported: typeof NotificationCtor === 'function',
    permission: typeof NotificationCtor?.permission === 'string' ? NotificationCtor.permission : 'unsupported',
    hidden: documentRef ? Boolean(documentRef.hidden) : false
  }
}

export async function requestSecurityNotificationPermission ({
  NotificationCtor = typeof globalThis !== 'undefined' ? globalThis.Notification : null
} = {}) {
  if (typeof NotificationCtor !== 'function' || typeof NotificationCtor.requestPermission !== 'function') {
    return 'unsupported'
  }
  try {
    return await NotificationCtor.requestPermission()
  } catch {
    return 'denied'
  }
}

/**
 * Should a browser notification be shown for this alert?
 *
 * A visible tab already renders the in-app banner and list, so the OS-level
 * notification only fires while the tab is hidden. `force` exists for an
 * explicit test notification, which is still user-initiated.
 */
export function shouldDeliverNotification ({
  enabled = false,
  permission = 'default',
  visibility = 'visible',
  force = false
} = {}) {
  if (!enabled) return false
  if (permission !== 'granted') return false
  if (force) return true
  return visibility === 'hidden'
}

/** Deliver one alert. Returns true only when the browser accepted it. */
export function deliverSecurityNotification (alert, {
  NotificationCtor = typeof globalThis !== 'undefined' ? globalThis.Notification : null,
  enabled = false,
  permission = 'default',
  visibility = 'visible',
  force = false
} = {}) {
  if (!alert?.title) return false
  if (!shouldDeliverNotification({ enabled, permission, visibility, force })) return false
  if (typeof NotificationCtor !== 'function') return false
  try {
    const notification = new NotificationCtor(alert.title, {
      body: alert.message || '',
      tag: 'banksia-' + (alert.id || 'security') + '-' + (alert.key || ''),
      silent: false
    })
    notification.onclick = () => {
      try {
        if (typeof globalThis !== 'undefined' && typeof globalThis.focus === 'function') globalThis.focus()
        notification.close()
      } catch {
        // Focus is best-effort.
        ignoreError()
      }
    }
    return true
  } catch {
    return false
  }
}
