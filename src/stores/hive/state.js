import { bestEffort } from 'src/utils/bestEffort'
import { LocalStorage, SessionStorage } from 'quasar'
import { normalizeQueueAction, normalizeQueueMeta, normalizeQueueMetaEntry, QUEUE_STATUSES } from '../../services/queue'
import { DEFAULT_HIVE_ENGINE_NODE, DEFAULT_MAGI_NODE } from '../../services/hiveNodes'
import { DEFAULT_IMAGE_PROXY } from '../../services/imageProxy'
import { BRAND } from '../../config/brand'
import dashboardState from './dashboard'
import { readStoredSettings, settingsStorageKey } from '../../services/userSettings'
import { readRecoveryMode } from '../../services/recoveryMode'

export { settingsStorageKey }

export const DEFAULT_BENEFICIARY_WEIGHT = 1000

export const DEFAULT_SETTINGS = {
  voteWeightPost: 100,
  beneficiary: [{ account: BRAND.beneficiaryAccount, weight: DEFAULT_BENEFICIARY_WEIGHT }],
  apiNode: 'https://api.hive.blog',
  ahNode: 'https://api.hive.blog',
  heApiNode: DEFAULT_HIVE_ENGINE_NODE,
  magiApiNode: DEFAULT_MAGI_NODE,
  imageProxy: DEFAULT_IMAGE_PROXY,
  smartlockSessionMinutes: 15,
  // Poll results come from a third-party indexer that learns which post (and,
  // for the voter list, which account) is being read. On by default; the
  // setting lets a reader keep that lookup off this device.
  pollsRemoteResults: true
}

export const QUEUE_STORAGE_KEY = 'queuedActions'
export const QUEUE_TTL_MS = 24 * 60 * 60 * 1000

/**
 * Queues are owner-scoped so switching identities cannot overwrite another
 * account's pending actions. The unsuffixed key is the legacy/guest slot.
 */
export function queueStorageKey (username) {
  const name = String(username || '').trim().toLowerCase()
  return name ? QUEUE_STORAGE_KEY + ':' + name : QUEUE_STORAGE_KEY
}

const BENEFICIARY_MIGRATION_KEY_PREFIX = 'settings:beneficiary-default-v1:'

function beneficiaryMigrationKey (username) {
  const name = String(username || '').trim().toLowerCase()
  return BENEFICIARY_MIGRATION_KEY_PREFIX + (name || 'guest')
}

function hasMigratedBeneficiaryDefault (username) {
  try {
    return LocalStorage.getItem(beneficiaryMigrationKey(username)) === true
  } catch {
    return false
  }
}

function markBeneficiaryDefaultMigrated (username) {
  bestEffort(() => LocalStorage.set(beneficiaryMigrationKey(username), true))
}

function isLegacyDefaultBeneficiary (beneficiary) {
  if (!Array.isArray(beneficiary) || beneficiary.length !== 1) return false
  const entry = beneficiary[0]
  if (!entry || typeof entry !== 'object') return false
  const account = String(entry.account || '').trim().toLowerCase()
  return BRAND.legacyBeneficiaryAccounts.includes(account) &&
    Number(entry.weight) === DEFAULT_BENEFICIARY_WEIGHT
}

function defaultBeneficiary () {
  return [{ account: BRAND.beneficiaryAccount, weight: DEFAULT_BENEFICIARY_WEIGHT }]
}

/**
 * Replace the unused legacy default with the Banksia account exactly once.
 * A beneficiary list the user edited is left alone, and the marker stops an
 * account that later chooses the legacy account on purpose from being rewritten.
 */
function migrateBeneficiaryDefault (settings, username) {
  if (!settings || typeof settings !== 'object') return settings
  if (hasMigratedBeneficiaryDefault(username)) return settings
  if (!isLegacyDefaultBeneficiary(settings.beneficiary)) {
    markBeneficiaryDefaultMigrated(username)
    return settings
  }

  const next = { ...settings, beneficiary: defaultBeneficiary() }
  try {
    LocalStorage.set(settingsStorageKey(username), next)
    // Mark only after the migrated settings are stored, so an unavailable
    // storage write is retried on the next read instead of silently skipped.
    markBeneficiaryDefaultMigrated(username)
  } catch {}
  return next
}

export function readSettingsFor (username) {
  const stored = readStoredSettings(username)
  if (!stored) {
    markBeneficiaryDefaultMigrated(username)
    return { ...DEFAULT_SETTINGS, beneficiary: defaultBeneficiary() }
  }
  return migrateBeneficiaryDefault(stored, username)
}

export function scopedSessionKey (base, username) {
  return String(base) + ':' + (String(username || '').trim().toLowerCase() || 'guest')
}

function readScopedSession (base, username, fallback) {
  try {
    const scoped = SessionStorage.getItem(scopedSessionKey(base, username))
    if (scoped !== null && scoped !== undefined) return scoped
    // Only a named account may adopt the pre-scoping key; a guest/boot read
    // must not claim another identity's inbox or subscriptions.
    const legacy = username ? SessionStorage.getItem(base) : null
    if (legacy !== null && legacy !== undefined) {
      SessionStorage.set(scopedSessionKey(base, username), legacy)
      SessionStorage.remove(base)
      return legacy
    }
  } catch {}
  return fallback
}

function isValidQueueItem (item) {
  return Array.isArray(item) &&
    item.length === 3 &&
    typeof item[0] === 'string' &&
    (item[1] === 'posting' || item[1] === 'active') &&
    Array.isArray(item[2]) &&
    typeof item[2][0] === 'string'
}

function isValidMetaEntry (entry) {
  return entry &&
    typeof entry === 'object' &&
    QUEUE_STATUSES.includes(entry.status)
}

/**
 * Restore the queue together with its per-item status metadata. Legacy queues
 * have no metadata, so aligned pending entries are synthesised for them.
 */
export function restoreQueueState (currentUsername) {
  const empty = { queue: [], meta: [] }
  const owner = String(currentUsername || '').trim().toLowerCase()
  const ownKey = queueStorageKey(owner)
  let readKey = ownKey
  try {
    let stored = LocalStorage.getItem(ownKey)
    let migratedFromLegacy = false

    // Adopt the pre-scoping queue for its owner once. A guest or a different
    // owner must not claim and delete it.
    if (!stored && owner) {
      const legacy = LocalStorage.getItem(QUEUE_STORAGE_KEY)
      if (legacy && typeof legacy === 'object' && String(legacy.owner || '').trim().toLowerCase() === owner) {
        stored = legacy
        readKey = QUEUE_STORAGE_KEY
        migratedFromLegacy = true
      }
    }

    if (!stored) return empty

    const savedAt = Number(stored.savedAt)
    const items = stored.items
    if (!Array.isArray(items) || !Number.isFinite(savedAt) || Date.now() - savedAt > QUEUE_TTL_MS) {
      LocalStorage.remove(readKey)
      return empty
    }

    if (stored.owner && String(stored.owner).toLowerCase() !== owner) {
      // A guest or another account must not delete a legacy queue that still
      // belongs to a different owner; that owner will adopt it on next login.
      if (readKey !== QUEUE_STORAGE_KEY) LocalStorage.remove(readKey)
      return empty
    }

    const validItems = items.filter(isValidQueueItem).map(normalizeQueueAction)
    if (validItems.length !== items.length) {
      LocalStorage.remove(readKey)
      if (validItems.length === 0) return empty
    }

    const storedMeta = Array.isArray(stored.meta) ? stored.meta : []
    const alignedMeta = validItems.map((_, index) => {
      const entry = storedMeta[index]
      const normalized = isValidMetaEntry(entry) ? normalizeQueueMetaEntry(entry) : normalizeQueueMetaEntry(null)
      // A page reload can interrupt a broadcast. Keep the action but make the
      // interruption visible and retryable rather than leaving it stuck.
      if (normalized.status === 'broadcasting') {
        normalized.status = 'failed'
        normalized.error = 'Broadcast was interrupted by a page reload. Retry to send.'
        normalized.attempted = true
        normalized.attemptedAt = normalized.attemptedAt || normalized.updatedAt || savedAt || Date.now()
        normalized.updatedAt = Date.now()
      }
      return normalized
    })

    if (migratedFromLegacy) {
      try {
        LocalStorage.set(ownKey, { savedAt, owner, items: validItems, meta: alignedMeta })
        LocalStorage.remove(QUEUE_STORAGE_KEY)
      } catch {}
    }

    return { queue: validItems, meta: alignedMeta }
  } catch {
    // Corrupt or unavailable storage should never prevent the store loading.
    bestEffort(() => LocalStorage.remove(readKey))
    return empty
  }
}

export function restoreQueue (currentUsername) {
  return restoreQueueState(currentUsername).queue
}

/**
 * Persist the queue. Returns `false` when storage is unavailable or the write
 * fails (quota/private mode) so the caller can warn that the in-memory queue
 * will not survive a reload.
 */
export function persistQueue (queue, meta, owner = '') {
  const ownerName = String(owner || (Array.isArray(queue) ? queue[0]?.[0] : '') || '').trim().toLowerCase()
  const key = queueStorageKey(ownerName)
  try {
    if (!Array.isArray(queue) || queue.length === 0) {
      LocalStorage.remove(key)
      return true
    }
    const payload = {
      savedAt: Date.now(),
      owner: ownerName || null,
      items: queue
    }
    if (Array.isArray(meta)) {
      payload.meta = normalizeQueueMeta(queue, meta)
    }
    LocalStorage.set(key, payload)

    // Drop a legacy copy belonging to the same owner now that the scoped queue
    // is the source of truth.
    if (key !== QUEUE_STORAGE_KEY) {
      try {
        const legacy = LocalStorage.getItem(QUEUE_STORAGE_KEY)
        if (legacy && String(legacy.owner || '').trim().toLowerCase() === ownerName) {
          LocalStorage.remove(QUEUE_STORAGE_KEY)
        }
      } catch {}
    }
    return true
  } catch {
    // Quota/private-mode failures leave the in-memory queue usable, but the
    // caller must tell the user the queue will be lost on reload.
    return false
  }
}

export default function () {
  const username = SessionStorage.getItem('loggedInUser') || null
  const restored = restoreQueueState(username)
  const activeQueueCount = restored.meta.filter(entry => entry.status !== 'sent').length
  return {
    user: {
      username,
      loginType: SessionStorage.getItem('loginType') || null,
      lastUpdateTime: null,
      following: [],
      followers: [],
      communities: readScopedSession('communitySubscriptions', username, []),
      state: {},
      notifications: readScopedSession('notifications', username, []),
      unreadNotificationCount: Number(readScopedSession('unreadNotificationCount', username, 0)) || 0,
      notificationsLastRead: readScopedSession('notificationsLastRead', username, null),
      settings: readSettingsFor(username)
    },
    queue: restored.queue,
    queueMeta: restored.meta,
    queueRestored: activeQueueCount > 0,
    restoredQueueCount: activeQueueCount,
    // Recovery mode is a session flag. It pauses automatic queue sending while
    // an incident is being handled; it is not persisted outside the tab.
    recoveryMode: username ? readRecoveryMode(username) : { active: false, startedAt: 0, note: '' },
    accounts: {},
    followCounts: {},
    posts: {},
    communityInfo: {},
    globalProps: {
      empty: true
    },
    // Resolved for the signed-in user (or the guest layout) at boot, so a
    // returning user sees their own dashboard without a flash of the default.
    ...dashboardState(SessionStorage.getItem('loggedInUser') || null)
  }
}
