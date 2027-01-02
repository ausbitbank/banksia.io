// Key-age and rotation reminders.
//
// Hive does not expose a per-permission "last changed" timestamp. The authority
// history already fetched by the recovery page does, so this module derives the
// newest owner/active/posting/memo change from those events and falls back to
// account fields only where they are meaningful. It never rotates anything:
// every result is a recommendation for the user to review.

import { ignoreError } from 'src/utils/bestEffort'
import { t } from '../i18n'

export const KEY_AGE_STORAGE_KEY = 'banksiaKeyAgeReminders'
export const DAY_MS = 24 * 60 * 60 * 1000
export const KEY_AGE_REVIEW_DAYS = 365
export const KEY_AGE_STALE_DAYS = 730
export const KEY_AGE_SNOOZE_DAYS = 30

const PERMISSIONS = [
  { id: 'owner', get label () { return t('accountAuthorities.permissionOwner') } },
  { id: 'active', get label () { return t('queue.key.active.short') } },
  { id: 'posting', get label () { return t('queue.key.posting.short') } },
  { id: 'memo_key', get label () { return t('subscribePage.memoLabel') } },
  { id: 'witness', get label () { return t('witnessSigningKeyDialog.eyebrow') } }
]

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

function accountKey (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function parseTime (value) {
  const text = String(value || '').trim()
  if (!text) return null
  const normalised = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(text) ? text + 'Z' : text
  const parsed = Date.parse(normalised)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function readState (target) {
  if (!target) return {}
  try {
    const parsed = JSON.parse(target.getItem(KEY_AGE_STORAGE_KEY) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeState (target, state) {
  if (!target) return false
  try {
    target.setItem(KEY_AGE_STORAGE_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

function newestAuthorityEvent (timeline, permission) {
  const rows = Array.isArray(timeline) ? timeline : []
  return rows
    .filter(event => event?.kind === 'authority' && Array.isArray(event.fields) && event.fields.includes(permission))
    .sort((a, b) => Number(b.timestampMs) - Number(a.timestampMs))[0] || null
}

function statusFor (ageDays, { reviewDays, staleDays }) {
  if (ageDays === null) return 'unknown'
  if (ageDays >= staleDays) return 'stale'
  if (ageDays >= reviewDays) return 'review'
  return 'fresh'
}

function adviceFor (permission, status, ageDays) {
  if (status === 'unknown') {
    return t('keyAge.advice.unknown')
  }
  const years = Math.floor(ageDays / 365)
  const ageLabel = years >= 1
    ? t('keyAge.age.years', { count: years })
    : t('keyAge.age.days', { count: Math.floor(ageDays) })
  if (permission === 'witness') {
    return status === 'fresh'
      ? t('keyAge.advice.witnessFresh')
      : t('keyAge.advice.witnessStale', { age: ageLabel })
  }
  if (permission === 'owner') {
    return status === 'fresh'
      ? t('keyAge.advice.ownerFresh')
      : t('keyAge.advice.ownerStale', { age: ageLabel })
  }
  return status === 'fresh'
    ? t('keyAge.advice.noRotation')
    : t('keyAge.advice.permissionStale', { permission, age: ageLabel })
}

/**
 * Build the per-permission key-age report.
 *
 * `timeline` is the output of `summariseAuthorityHistory` (newest first is not
 * required). `witness` is `get_witness_by_account` when the account is a
 * witness.
 */
export function keyAgeReport ({
  account = null,
  timeline = [],
  witness = null,
  now = Date.now(),
  reviewDays = KEY_AGE_REVIEW_DAYS,
  staleDays = KEY_AGE_STALE_DAYS
} = {}) {
  const at = Number(now) || Date.now()
  const thresholds = {
    reviewDays: Math.max(1, Number(reviewDays) || KEY_AGE_REVIEW_DAYS),
    staleDays: Math.max(1, Number(staleDays) || KEY_AGE_STALE_DAYS)
  }
  const accountCreated = parseTime(account?.created)
  const ownerUpdate = parseTime(account?.last_owner_update)
  const witnessUpdate = parseTime(witness?.last_signing_key_update)

  const rows = PERMISSIONS.map(permission => {
    let event = null
    let changedAt
    if (permission.id === 'witness') {
      if (!witness) return null
      changedAt = witnessUpdate
    } else {
      event = newestAuthorityEvent(timeline, permission.id)
      changedAt = event ? Number(event.timestampMs) : permission.id === 'owner' ? ownerUpdate : null
      // A brand-new account with one authority history entry is better dated
      // from creation than reported as unknown.
      if (!changedAt && !event) changedAt = accountCreated
    }
    const ageDays = changedAt ? Math.max(0, (at - changedAt) / DAY_MS) : null
    const status = statusFor(ageDays, thresholds)
    return {
      id: permission.id,
      label: permission.label,
      changedAt,
      changedAtIso: changedAt ? new Date(changedAt).toISOString() : '',
      txId: event?.txId || '',
      ageDays,
      ageLabel: ageDays === null
        ? t('queue.key.unknownShort')
        : ageDays < 1
          ? t('keyAge.age.today')
          : t('keyAge.age.days', { count: Math.floor(ageDays) }),
      status,
      advice: adviceFor(permission.id, status, ageDays ?? 0)
    }
  }).filter(Boolean)

  const attention = rows.filter(row => row.status === 'stale' || row.status === 'review')
  return {
    rows,
    attention,
    hasAttention: attention.length > 0,
    hasUnknown: rows.some(row => row.status === 'unknown'),
    reviewDays: thresholds.reviewDays,
    staleDays: thresholds.staleDays,
    note: t('keyAge.note')
  }
}

export function loadKeyAgeReminder (account, storage) {
  const name = accountKey(account)
  if (!name) return null
  const row = readState(storageTarget(storage))[name]
  if (!row || typeof row !== 'object') {
    return { snoozedUntil: 0, dismissedFingerprint: '', reviewedAt: 0 }
  }
  return {
    snoozedUntil: Number(row.snoozedUntil) || 0,
    dismissedFingerprint: String(row.dismissedFingerprint || ''),
    reviewedAt: Number(row.reviewedAt) || 0
  }
}

function writeReminder (account, patch, storage) {
  const name = accountKey(account)
  const target = storageTarget(storage)
  if (!name || !target) return false
  const state = readState(target)
  const previous = state[name] && typeof state[name] === 'object' ? state[name] : {}
  state[name] = { ...previous, ...patch }
  return writeState(target, state)
}

export function snoozeKeyAgeReminders (account, { days = KEY_AGE_SNOOZE_DAYS, now = Date.now() } = {}, storage) {
  const span = Math.max(1, Number(days) || KEY_AGE_SNOOZE_DAYS) * DAY_MS
  return writeReminder(account, { snoozedUntil: Number(now) + span }, storage)
}

export function dismissKeyAgeReminders (account, fingerprint = '', storage) {
  return writeReminder(account, { dismissedFingerprint: String(fingerprint || '') }, storage)
}

export function markKeyAgeReviewed (account, fingerprint = '', { now = Date.now() } = {}, storage) {
  return writeReminder(account, {
    reviewedAt: Number(now) || Date.now(),
    dismissedFingerprint: String(fingerprint || '')
  }, storage)
}

export function clearKeyAgeReminder (account, storage) {
  const name = accountKey(account)
  const target = storageTarget(storage)
  if (!name || !target) return false
  const state = readState(target)
  if (!state[name]) return false
  delete state[name]
  return writeState(target, state)
}

/** Should the page surface the reminder banner/card at all? */
export function keyAgeNeedsAttention (report, reminder, { fingerprint = '', now = Date.now() } = {}) {
  if (!report?.hasAttention) return false
  const snoozedUntil = Number(reminder?.snoozedUntil) || 0
  if (snoozedUntil > Number(now)) return false
  const dismissed = String(reminder?.dismissedFingerprint || '')
  if (dismissed && fingerprint && dismissed === String(fingerprint)) return false
  return true
}
