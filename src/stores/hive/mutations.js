import { LocalStorage, SessionStorage } from 'quasar'
import { t } from '../../i18n'
import { persistQueueEntries, readSettingsFor, restoreQueueState, scopedSessionKey, settingsStorageKey } from './state'
import { createQueueMeta, isBatchAction, normalizeQueueAction, normalizeQueueMetaEntry, QUEUE_STATUS } from '../../services/queue/queue'
import { queueAuthorityError, requiredAuthority } from '../../services/queueAuthority'
import { isOnline, notifyOfflineSigningBlocked, notifyQueueStorageFailed } from '../../services/connectivity'
import { resetTelemetry } from '../../services/telemetry'
import { setImageProxyMode } from '../../services/imageProxy'
import {
  endRecoveryMode as clearRecoveryModeFlag,
  readRecoveryMode,
  startRecoveryMode as writeRecoveryModeFlag
} from '../../services/recovery/recoveryMode'

function sessionKeyFor (state, base) {
  return scopedSessionKey(base, state.user?.username || '')
}


export function updateLoggedInUser (username) {
  const previous = this.user.username
  this.user.username = username
  SessionStorage.set('loggedInUser', username)
  if (previous !== username) this.user.settings = readSettingsFor(username)
  if (previous !== username) resetTelemetry()
  if (previous !== username) {
    // Do not carry one account's queue or community list into another account.
    // Queues are stored per owner, so restore the incoming account's pending
    // actions instead of deleting both accounts' work.
    const restored = restoreQueueState(username || '')
    this.queueEntries = restored.entries
    this.queueRestored = restored.meta.some(entry => entry.status !== QUEUE_STATUS.SENT)
  }
  if (previous !== username) {
    // Community records carry a viewer-specific role/subscribed context. Never
    // carry one identity's context into the next account.
    this.communityInfo = {}
  }
  if (previous !== username && previous) {
    this.user.communities = []
    SessionStorage.remove('communitySubscriptions')
    this.user.notifications = []
    this.user.unreadNotificationCount = 0
    this.user.notificationsLastRead = null
    SessionStorage.remove('notifications')
    SessionStorage.remove('unreadNotificationCount')
    SessionStorage.remove('notificationsLastRead')
  }
  // Each account has its own dashboard; reload when the identity changes so
  // signing in shows the account layout and signing out returns to the guest's.
  if (previous !== username && typeof this.loadDashboard === 'function') {
    this.loadDashboard(username || null)
  }
  // Recovery mode is scoped to the tab and the account. Switching identity must
  // not carry an incident flag (or its paused sending) into another account.
  this.recoveryMode = username ? readRecoveryMode(username) : { active: false, startedAt: 0, note: '' }
}

export function startRecoveryMode (note = '') {
  const account = this.user?.username
  if (!account) return false
  const saved = writeRecoveryModeFlag(account, { note })
  this.recoveryMode = saved ? readRecoveryMode(account) : { active: false, startedAt: 0, note: '' }
  return saved
}

export function endRecoveryMode () {
  const account = this.user?.username
  if (!account) return false
  const cleared = clearRecoveryModeFlag(account)
  this.recoveryMode = { active: false, startedAt: 0, note: '' }
  return cleared
}

export function refreshRecoveryMode () {
  const account = this.user?.username
  this.recoveryMode = account ? readRecoveryMode(account) : { active: false, startedAt: 0, note: '' }
  return this.recoveryMode
}

export function updateLoginType (type) {
  this.user.loginType = type
  SessionStorage.set('loginType', type)
}

export function updateNotifications (notifications) {
  this.user.notifications = notifications
  SessionStorage.set(sessionKeyFor(this, 'notifications'), notifications)
}

export function updateUnreadNotificationCount (count) {
  this.user.unreadNotificationCount = count
  SessionStorage.set(sessionKeyFor(this, 'unreadNotificationCount'), count)
}

export function updateNotificationsLastRead (value) {
  this.user.notificationsLastRead = value || null
  if (value) SessionStorage.set(sessionKeyFor(this, 'notificationsLastRead'), value)
  else SessionStorage.remove(sessionKeyFor(this, 'notificationsLastRead'))
}

/** Apply a successful `notify` setLastRead broadcast without another API call. */
export function markNotificationsReadLocally () {
  this.user.unreadNotificationCount = 0
  SessionStorage.set(sessionKeyFor(this, 'unreadNotificationCount'), 0)
  const now = new Date().toISOString()
  updateNotificationsLastRead.call(this, now)
}

export function clearNotificationsState () {
  this.user.notifications = []
  this.user.unreadNotificationCount = 0
  this.user.notificationsLastRead = null
  SessionStorage.remove(sessionKeyFor(this, 'notifications'))
  SessionStorage.remove(sessionKeyFor(this, 'unreadNotificationCount'))
  SessionStorage.remove(sessionKeyFor(this, 'notificationsLastRead'))
}

export function updateAccountData (accountData) {
  this.accounts[accountData.name] = accountData
}

export function updateGlobalProps (props) {
  this.globalProps = props
}

export function updateCommunityInfo (communityInfo) {
  this.communityInfo[communityInfo.name] = communityInfo
}

export function updateCommunitySubscriptions (communitySubscriptions) {
  this.user.communities = communitySubscriptions
  SessionStorage.set(sessionKeyFor(this, 'communitySubscriptions'), communitySubscriptions)
}

export function updateSettings (settings) {
  this.user.settings = settings
  LocalStorage.set(settingsStorageKey(this.user.username), settings)
  setImageProxyMode(settings?.imageProxy)
}

export function addToQueue (newItem, options = {}) {
  const normalized = normalizeQueueAction(newItem)
  const batch = isBatchAction(normalized)
  // Atomic batches need individual review by default: one mistaken approval
  // could move funds or place several orders in one transaction.
  const manualOnly = options.manualOnly !== undefined ? options.manualOnly : batch
  const meta = createQueueMeta(Date.now(), { ...options, manualOnly })
  // Derive the key type at the boundary: the tuple label is convenient for the
  // UI but a builder bug must not be able to ask for the wrong key.
  const required = Array.isArray(normalized) && normalized.length === 3 ? requiredAuthority(normalized) : null
  const canonical = (required === 'posting' || required === 'active') && required !== normalized[1]
    ? [normalized[0], required, normalized[2]]
    : normalized
  const authorityError = queueAuthorityError(canonical, this.user?.username)
  if (!isOnline()) {
    // Keep the intent, but mark it failed so nothing can be signed until the
    // connection returns. Send-all resets failed items when the user retries.
    meta.status = QUEUE_STATUS.FAILED
    meta.error = t('hiveStore.offlineSigningBlocked')
    meta.updatedAt = Date.now()
    notifyOfflineSigningBlocked()
  } else if (authorityError) {
    // Fail closed: the item stays visible, but it can never request the wrong
    // key or sign as another account.
    meta.status = QUEUE_STATUS.FAILED
    meta.error = authorityError
    meta.updatedAt = Date.now()
  }
  this.queueEntries.push({ action: canonical, meta })
  // Only the initial add warns: every later status update would repeat it.
  if (persistQueueEntries(this.queueEntries, this.user?.username || '') === false) {
    notifyQueueStorageFailed()
  }
  // Keep the canonical tuple return for existing callers (queue removal and
  // receipts match it by reference) while exposing the metadata we just
  // created. Array JSON serialization ignores these named properties.
  if (canonical && typeof canonical === 'object') {
    try {
      Object.defineProperties(canonical, {
        action: { value: canonical, enumerable: false, configurable: true },
        meta: { value: meta, enumerable: false, configurable: true },
        status: { value: meta.status, enumerable: false, configurable: true },
        ok: { value: meta.status !== QUEUE_STATUS.FAILED, enumerable: false, configurable: true },
        error: { value: meta.error || '', enumerable: false, configurable: true }
      })
    } catch {
      // A frozen caller-provided item still remains queued; callers can read
      // the status from the store view instead.
    }
  }
  return canonical
}

export function removeFromQueue (itemToRemove) {
  const index = this.queueEntries.findIndex(entry => entry.action === itemToRemove)
  if (index === -1) return
  this.queueEntries.splice(index, 1)
  persistQueueEntries(this.queueEntries, this.user?.username || '')
}

export function removeQueueItemAt (index) {
  if (index < 0 || index >= this.queueEntries.length) return
  this.queueEntries.splice(index, 1)
  persistQueueEntries(this.queueEntries, this.user?.username || '')
}

export function setQueueStatus (index, status, error = '') {
  if (index < 0 || index >= this.queueEntries.length) return
  const entry = this.queueEntries[index]
  const current = normalizeQueueMetaEntry(entry.meta)
  const updatedAt = Date.now()
  entry.meta = {
    ...current,
    status,
    error: typeof error === 'string' ? error : '',
    updatedAt,
    ...(status === QUEUE_STATUS.BROADCASTING ? { attemptedAt: updatedAt, attempted: true } : {})
  }
  persistQueueEntries(this.queueEntries, this.user?.username || '')
}

export function setQueueTxId (index, txId) {
  if (index < 0 || index >= this.queueEntries.length) return
  const entry = this.queueEntries[index]
  entry.meta = { ...normalizeQueueMetaEntry(entry.meta), txId: txId || '', updatedAt: Date.now() }
  persistQueueEntries(this.queueEntries, this.user?.username || '')
}

export function resetFailedQueueStatuses () {
  this.queueEntries.forEach(entry => {
    const action = entry.action
    const active = Array.isArray(action) && action[1] === 'active'
    // Retrying an active-key action can double-spend if the first broadcast was
    // accepted but the response was lost. Leave active failures for an explicit
    // per-item retry; send-all only resumes posting failures.
    if (entry.meta.status === QUEUE_STATUS.FAILED && !active) {
      entry.meta = { ...entry.meta, status: QUEUE_STATUS.PENDING, error: '', updatedAt: Date.now() }
    }
  })
  persistQueueEntries(this.queueEntries, this.user?.username || '')
}

export function clearCompletedQueue () {
  this.queueEntries = this.queueEntries.filter(entry => entry.meta.status !== QUEUE_STATUS.SENT)
  persistQueueEntries(this.queueEntries, this.user?.username || '')
}

export function clearQueue () {
  this.queueEntries = []
  persistQueueEntries(this.queueEntries, this.user?.username || '')
}

/** Re-normalise stored metadata after an external queue change. */
export function refreshQueueMeta () {
  this.queueEntries.forEach(entry => { entry.meta = normalizeQueueMetaEntry(entry.meta) })
  persistQueueEntries(this.queueEntries, this.user?.username || '')
}

export function acknowledgeQueueRestored () {
  this.queueRestored = false
  this.restoredQueueCount = 0
}

export function updateFollowCount (followCount) {
  if (!followCount?.account) return
  const { account, ...counts } = followCount
  this.followCounts[account] = counts
}
