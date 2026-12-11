// Bounded local snapshots for the owner witness console.
//
// Hive exposes the current witness row and cumulative counters, not historical
// per-witness state. Recording a small snapshot per account lets the console
// show "since your last visit" deltas and a short trend without a backend.
// Snapshots are capped and written at most once every six hours.

import { ignoreError } from 'src/utils/bestEffort'

export const MONITOR_HISTORY_PREFIX = 'hive.witness.monitor.v1:'
export const MAX_MONITOR_SNAPSHOTS = 30
export const MONITOR_INTERVAL_MS = 6 * 60 * 60 * 1000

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

export function monitorStorageKey (account) {
  return MONITOR_HISTORY_PREFIX + accountKey(account)
}

function safeNumber (value, fallback = 0) {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function normalizeSnapshot (snapshot) {
  if (!snapshot || !Number.isFinite(Number(snapshot.at))) return null
  return {
    at: Number(snapshot.at),
    approvalHp: safeNumber(snapshot.approvalHp),
    rank: safeNumber(snapshot.rank, 0),
    totalMissed: safeNumber(snapshot.totalMissed),
    lastConfirmed: safeNumber(snapshot.lastConfirmed),
    feedAt: typeof snapshot.feedAt === 'string' ? snapshot.feedAt : '',
    feedRate: safeNumber(snapshot.feedRate),
    version: typeof snapshot.version === 'string' ? snapshot.version : '',
    signingKey: typeof snapshot.signingKey === 'string' ? snapshot.signingKey : '',
    producerRewards: safeNumber(snapshot.producerRewards),
    voterCount: safeNumber(snapshot.voterCount)
  }
}

export function loadMonitorHistory (account, storage = null) {
  const store = storageOrNull(storage)
  if (!store) return []
  try {
    const raw = store.getItem(monitorStorageKey(account))
    if (!raw) return []
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!Array.isArray(parsed)) return []
    return parsed
      .map(normalizeSnapshot)
      .filter(Boolean)
      .sort((a, b) => a.at - b.at)
      .slice(-MAX_MONITOR_SNAPSHOTS)
  } catch {
    return []
  }
}

export function saveMonitorHistory (account, history, storage = null) {
  const store = storageOrNull(storage)
  if (!store) return []
  const normalized = (Array.isArray(history) ? history : [])
    .map(normalizeSnapshot)
    .filter(Boolean)
    .sort((a, b) => a.at - b.at)
    .slice(-MAX_MONITOR_SNAPSHOTS)
  try {
    store.setItem(monitorStorageKey(account), JSON.stringify(normalized))
  } catch {
    // Quota/private-mode failures leave the in-memory history usable.
    ignoreError()
  }
  return normalized
}

export function snapshotWitnessState ({ witness, rankInfo, feed, producerRewards, voterCount, at = Date.now() } = {}) {
  if (!witness?.owner) return null
  return {
    at: Number(at),
    approvalHp: safeNumber(rankInfo?.approvalHp),
    rank: safeNumber(rankInfo?.activeRank),
    totalMissed: safeNumber(witness.total_missed),
    lastConfirmed: safeNumber(witness.last_confirmed_block_num),
    feedAt: witness.last_hbd_exchange_update || '',
    feedRate: safeNumber(feed?.rate),
    version: witness.running_version || '',
    signingKey: witness.signing_key || '',
    producerRewards: safeNumber(producerRewards),
    voterCount: safeNumber(voterCount)
  }
}

/**
 * Record a snapshot. A visit inside the interval replaces the newest entry so a
 * page refresh does not create a flat point in the trend.
 */
export function recordMonitorSnapshot (account, snapshot, {
  storage = null,
  now = Date.now(),
  force = false
} = {}) {
  const normalized = normalizeSnapshot({ ...snapshot, at: snapshot?.at || now })
  if (!normalized) return loadMonitorHistory(account, storage)
  const history = loadMonitorHistory(account, storage)
  const last = history[history.length - 1]
  if (last && !force && normalized.at - last.at < MONITOR_INTERVAL_MS) {
    history[history.length - 1] = normalized
  } else {
    history.push(normalized)
  }
  return saveMonitorHistory(account, history, storage)
}

export function clearMonitorHistory (account, storage = null) {
  const store = storageOrNull(storage)
  if (!store) return
  try {
    store.removeItem(monitorStorageKey(account))
  } catch {
    // Ignore storage failures.
    ignoreError()
  }
}

/** The most recent snapshot before `current`, for a "since last visit" card. */
export function previousSnapshot (history, current) {
  const list = Array.isArray(history) ? history : []
  const before = current?.at ? current.at : Date.now()
  for (let index = list.length - 1; index >= 0; index -= 1) {
    if (list[index].at < before) return list[index]
  }
  return null
}

export function monitorSinceLastVisit (history, current) {
  const previous = previousSnapshot(history, current)
  if (!previous || !current) {
    return {
      available: false,
      previousAt: previous?.at || null,
      currentAt: current?.at || null,
      approvalDeltaHp: 0,
      rankDelta: 0,
      missedDelta: 0,
      voterDelta: 0,
      feedChanged: false,
      versionChanged: false,
      keyChanged: false
    }
  }

  return {
    available: true,
    previousAt: previous.at,
    currentAt: current.at,
    approvalDeltaHp: safeNumber(current.approvalHp) - safeNumber(previous.approvalHp),
    // Positive means the witness moved up (a smaller rank number).
    rankDelta: safeNumber(previous.rank) && safeNumber(current.rank)
      ? safeNumber(previous.rank) - safeNumber(current.rank)
      : 0,
    missedDelta: Math.max(0, safeNumber(current.totalMissed) - safeNumber(previous.totalMissed)),
    voterDelta: safeNumber(current.voterCount) > 0 && safeNumber(previous.voterCount) > 0
      ? safeNumber(current.voterCount) - safeNumber(previous.voterCount)
      : 0,
    feedChanged: Boolean(previous.feedAt && current.feedAt && previous.feedAt !== current.feedAt),
    versionChanged: Boolean(previous.version && current.version && previous.version !== current.version),
    keyChanged: Boolean(previous.signingKey && current.signingKey && previous.signingKey !== current.signingKey)
  }
}

export function monitorTrend (history) {
  const points = (Array.isArray(history) ? history : [])
    .map(normalizeSnapshot)
    .filter(Boolean)
    .sort((a, b) => a.at - b.at)
  const first = points[0] || null
  const last = points[points.length - 1] || null
  return {
    available: points.length >= 2,
    points,
    snapshots: points.length,
    firstAt: first?.at || null,
    lastAt: last?.at || null,
    approvalDeltaHp: first && last ? last.approvalHp - first.approvalHp : 0,
    rankDelta: first && last ? first.rank - last.rank : 0,
    missedDelta: first && last ? Math.max(0, last.totalMissed - first.totalMissed) : 0
  }
}
