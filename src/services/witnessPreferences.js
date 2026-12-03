// Browser-local preferences for the witness console.
//
// These are display/monitoring preferences only. They never include private
// keys and are scoped per account so one operator's cost or node URL does not
// appear under another account.

export const WITNESS_PREFERENCES_PREFIX = 'hive.witness.preferences.v1:'
export const DEFAULT_WITNESS_PREFERENCES = {
  feedTargetHours: 4,
  alertsEnabled: false,
  monthlyCostUsd: 0,
  rpcUrl: '',
  feedUseMedian: true,
  rotationChecklist: {}
}

function storageOrNull (storage) {
  if (storage) return storage
  try {
    return globalThis.localStorage || null
  } catch {
    return null
  }
}

function accountKey (account) {
  return String(account || '').trim().toLowerCase() || 'guest'
}

export function preferencesStorageKey (account) {
  return WITNESS_PREFERENCES_PREFIX + accountKey(account)
}

function clampNumber (value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

export function normalizeWitnessPreferences (preferences) {
  const source = preferences && typeof preferences === 'object' ? preferences : {}
  const checklist = source.rotationChecklist && typeof source.rotationChecklist === 'object'
    ? Object.fromEntries(
        Object.entries(source.rotationChecklist)
          .filter(([key]) => typeof key === 'string')
          .map(([key, value]) => [key, Boolean(value)])
      )
    : {}

  return {
    feedTargetHours: clampNumber(source.feedTargetHours, 1, 168, DEFAULT_WITNESS_PREFERENCES.feedTargetHours),
    alertsEnabled: Boolean(source.alertsEnabled),
    monthlyCostUsd: clampNumber(source.monthlyCostUsd, 0, 1000000, 0),
    rpcUrl: typeof source.rpcUrl === 'string' ? source.rpcUrl.trim() : '',
    feedUseMedian: source.feedUseMedian !== false,
    rotationChecklist: checklist
  }
}

export function loadWitnessPreferences (account, storage = null) {
  const store = storageOrNull(storage)
  if (!store) return { ...DEFAULT_WITNESS_PREFERENCES }
  try {
    const raw = store.getItem(preferencesStorageKey(account))
    if (!raw) return { ...DEFAULT_WITNESS_PREFERENCES }
    return normalizeWitnessPreferences(typeof raw === 'string' ? JSON.parse(raw) : raw)
  } catch {
    return { ...DEFAULT_WITNESS_PREFERENCES }
  }
}

export function saveWitnessPreferences (account, preferences, storage = null) {
  const store = storageOrNull(storage)
  const normalized = normalizeWitnessPreferences(preferences)
  if (!store) return normalized
  try {
    store.setItem(preferencesStorageKey(account), JSON.stringify(normalized))
  } catch {
    // Quota/private-mode failures leave the in-memory preferences usable.
  }
  return normalized
}

export function setWitnessPreference (account, preferences, key, value, storage = null) {
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_WITNESS_PREFERENCES, key)) {
    return normalizeWitnessPreferences(preferences)
  }
  return saveWitnessPreferences(account, { ...preferences, [key]: value }, storage)
}
