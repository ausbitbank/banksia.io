// Default-on local safety floor for known phishing and compromised accounts.
//
// The floor reads two documented public lists: the @hiveio account blacklist and
// the @hive.blog phishing/hacked-account mute list. Both are chain data, read
// with bridge.get_follow_list, and both produce the same safety-floor decision:
// collapsed content, links and media disabled, and a per-item reveal.
//
// Refreshes are coordinated across tabs. The small @hiveio list is checked about
// once a minute while a tab is visible; the large @hive.blog list every five
// minutes. A shared timestamp keeps a single tab from stampeding the API, the
// merged snapshot is shared through localStorage, and every tab rehydrates on
// the storage event. Hidden tabs do not poll.

import { reactive } from 'vue'
import { bridgeRequest } from './api'
import { loadCached } from './cache'
import { normalizeName } from './moderation/moderationPolicy'
import { ignoreError } from 'src/utils/bestEffort'

export const SAFETY_FLOOR_MAX = 10000
export const SAFETY_FLOOR_STORAGE_KEY = 'hive:safety-floor:v2'
export const SAFETY_FLOOR_STORAGE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
export const SAFETY_FLOOR_REFRESH_TICK_MS = 60 * 1000
export const SAFETY_FLOOR_REFRESH_MIN_MS = 45 * 1000
export const SAFETY_FLOOR_REFRESH_KEY = 'hive:safety-floor:last-refresh'
export const SAFETY_FLOOR_LEGACY_STORAGE_KEYS = Object.freeze({
  'hive-blog-phishing': 'hive:safety-floor:v1',
  'hiveio-blacklist': 'hive:default-blacklist:v1'
})

const ACCOUNT_NAME = /^[a-z][a-z0-9.-]{2,15}$/

// The small @hiveio list is the active campaign list. It is bundled as a seed so
// the first render, a cold cache or a failed fetch still protects the accounts
// we know about; a successful live read replaces the seed completely, including
// removals. Keep the seed in sync when the list changes.
export const SAFETY_FLOOR_SOURCES = Object.freeze([
  {
    id: 'hiveio-blacklist',
    owner: 'hiveio',
    followType: 'blacklisted',
    listType: 'blacklist',
    title: 'Hive.io account blacklist',
    asOf: '2026-12-12',
    caution: 'Small official warning list for impersonation and airdrop-scam accounts.',
    url: '/@hiveio',
    ttlMs: 60 * 1000,
    seed: Object.freeze([
      'airdrop-notice',
      'airdrop.notice',
      'airdroprewards',
      'akinventor',
      'alol',
      'bemybaby',
      'bunker.hive',
      'communityrewards',
      'daimusic95',
      'danielito19',
      'der.prophet',
      'devid.araf',
      'dianypds',
      'dreeyorr',
      'grecki-bazar-ewy',
      'hellene8',
      'hive-notice',
      'hive-reward',
      'hive.airdrop',
      'hive.airdrops',
      'hive.blog.reward',
      'hive.notice',
      'hiveblock.reward',
      'iscrak',
      'jessica-khol',
      'juanvelez',
      'juwel2018',
      'juzuka',
      'karenb54',
      'kcd',
      'king.saviour',
      'laestacion',
      'loyalty.reward',
      'mencho',
      'paul.robert',
      'smogg',
      'sps.airdrop',
      'sps.rewards',
      'stefany0720',
      'wahacoce'
    ])
  },
  {
    id: 'hive-blog-phishing',
    owner: 'hive.blog',
    followType: 'muted',
    listType: 'mute',
    title: 'hive.blog phishing and hacked-account list',
    asOf: '2026-12-12',
    caution: 'Narrow phishing and compromised-account list.',
    url: '/@hive.blog',
    ttlMs: 5 * 60 * 1000,
    seed: Object.freeze([])
  }
])

export const SAFETY_FLOOR_SOURCE = SAFETY_FLOOR_SOURCES.find(source => source.id === 'hive-blog-phishing')

export const safetyFloorState = reactive({
  status: 'idle',
  names: [],
  sources: [],
  total: 0,
  truncated: false,
  error: '',
  loadedAt: 0,
  source: SAFETY_FLOOR_SOURCE
})

let refreshStarted = false
let refreshTimer = null
const inflight = new Map()

function storage () {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    // Private mode or blocked storage.
    ignoreError()
  }
  return null
}

function validCachedNames (value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const names = []
  for (const item of value) {
    const raw = String(item ?? '').trim().replace(/^@+/, '').toLowerCase()
    if (!ACCOUNT_NAME.test(raw)) continue
    const name = normalizeName(raw)
    if (!name || seen.has(name)) continue
    seen.add(name)
    names.push(name)
    if (names.length >= SAFETY_FLOOR_MAX) break
  }
  return names
}

function readSourceCache (id, entry, now = Date.now()) {
  if (!entry || typeof entry !== 'object' || !Array.isArray(entry.names)) return null
  const savedAt = Number(entry.savedAt)
  if (!Number.isFinite(savedAt) || now - savedAt > SAFETY_FLOOR_STORAGE_MAX_AGE_MS) return null
  const names = validCachedNames(entry.names)
  // An empty list is valid and authoritative. A non-empty list with no valid
  // names is a malformed snapshot, not an empty list.
  if (entry.names.length && !names.length) return null
  return {
    names,
    total: Math.max(0, Number(entry.total) || 0),
    truncated: entry.truncated === true,
    savedAt
  }
}

function readLegacySource (id, now = Date.now()) {
  const key = SAFETY_FLOOR_LEGACY_STORAGE_KEYS[id]
  const store = storage()
  if (!key || !store) return null
  try {
    const parsed = JSON.parse(store.getItem(key) || 'null')
    if (!parsed || typeof parsed !== 'object') return null
    if (parsed.sourceId !== id) return null
    return readSourceCache(id, parsed, now)
  } catch {
    return null
  }
}

/** Latest cached snapshot, used to protect repeat visits before the refresh. */
export function readSafetyFloorCache ({ now = Date.now() } = {}) {
  const store = storage()
  if (!store) return null
  try {
    const parsed = JSON.parse(store.getItem(SAFETY_FLOOR_STORAGE_KEY) || 'null')
    const sources = {}
    let savedAt = 0
    for (const source of SAFETY_FLOOR_SOURCES) {
      const entry = readSourceCache(
        source.id,
        parsed && typeof parsed === 'object' && parsed.sources ? parsed.sources[source.id] : null,
        now
      ) || readLegacySource(source.id, now)
      if (!entry) continue
      sources[source.id] = entry
      savedAt = Math.max(savedAt, entry.savedAt)
    }
    if (!Object.keys(sources).length) return null
    return { sources, savedAt }
  } catch {
    return null
  }
}

function initialSourceState (source) {
  return {
    ...source,
    status: source.seed.length ? 'seed' : 'idle',
    error: '',
    names: [...source.seed],
    total: source.seed.length,
    truncated: false,
    loadedAt: 0
  }
}

function syncAggregate () {
  const names = new Set()
  let total = 0
  let truncated = false
  let loadedAt = 0
  let pending = 0
  let ready = 0
  let error = ''
  for (const source of safetyFloorState.sources) {
    for (const name of source.names || []) names.add(name)
    total += Number(source.total) || 0
    if (source.truncated) truncated = true
    if (source.loadedAt) loadedAt = Math.max(loadedAt, source.loadedAt)
    if (source.status === 'loading') pending += 1
    if (source.status === 'ready' || source.status === 'seed') ready += 1
    if (!error && source.error) error = source.error
  }
  safetyFloorState.names = [...names]
  safetyFloorState.total = total
  safetyFloorState.truncated = truncated
  safetyFloorState.loadedAt = loadedAt
  safetyFloorState.error = error
  safetyFloorState.status = pending
    ? 'loading'
    : (names.size || ready ? 'ready' : (error ? 'error' : 'idle'))
}

function hydrate (cache) {
  const sources = []
  for (const source of SAFETY_FLOOR_SOURCES) {
    const cached = cache?.sources?.[source.id]
    if (!cached) {
      sources.push(initialSourceState(source))
      continue
    }
    sources.push({
      ...source,
      status: 'ready',
      error: '',
      names: cached.names,
      total: Math.max(cached.names.length, cached.total),
      truncated: cached.truncated,
      loadedAt: cached.savedAt
    })
  }
  safetyFloorState.sources = sources
  syncAggregate()
}

/** Re-read the shared snapshot, for another tab's storage event. */
export function hydrateSafetyFloorFromCache () {
  const cache = readSafetyFloorCache()
  if (cache) hydrate(cache)
  return safetyFloorState
}

function writeSafetyFloorCache () {
  const store = storage()
  if (!store) return false
  const sources = {}
  for (const source of safetyFloorState.sources) {
    if (!source.loadedAt) continue
    sources[source.id] = {
      names: source.names,
      total: source.total,
      truncated: source.truncated === true,
      savedAt: source.loadedAt
    }
  }
  if (!Object.keys(sources).length) return false
  try {
    store.setItem(SAFETY_FLOOR_STORAGE_KEY, JSON.stringify({
      savedAt: Date.now(),
      sources
    }))
    return true
  } catch {
    return false
  }
}

/**
 * Normalize a bridge.get_follow_list response into the bounded set the policy
 * checks. A list above the cap is partial and must be visible as such.
 */
export function normalizeSafetyFloorResponse (response) {
  if (!Array.isArray(response)) {
    throw new Error('Unexpected safety floor response')
  }
  const seen = new Set()
  const names = []
  let truncated = false
  for (const row of response) {
    const raw = String(row && typeof row === 'object' ? row.name : row)
      .trim()
      .replace(/^@+/, '')
      .toLowerCase()
    if (!ACCOUNT_NAME.test(raw)) continue
    const name = normalizeName(raw)
    if (!name || seen.has(name)) continue
    if (names.length >= SAFETY_FLOOR_MAX) {
      truncated = true
      break
    }
    seen.add(name)
    names.push(name)
  }
  return {
    names,
    total: response.length,
    truncated
  }
}

function sourceCacheKey (id) {
  return 'moderation:safety-floor:' + id
}

async function refreshSource (source, force) {
  if (inflight.has(source.id)) return inflight.get(source.id)
  const request = loadCached(sourceCacheKey(source.id), async () => {
    const response = await bridgeRequest('get_follow_list', {
      observer: source.owner,
      follow_type: source.followType
    })
    return normalizeSafetyFloorResponse(response)
  }, {
    ttl: source.ttlMs,
    force
  })
    .then(snapshot => {
      source.names = snapshot.names
      source.total = Math.max(snapshot.names.length, Number(snapshot.total) || 0)
      source.truncated = snapshot.truncated === true
      source.status = 'ready'
      source.error = ''
      source.loadedAt = Date.now()
      return snapshot
    })
    .catch(error => {
      source.error = error?.message || 'The safety floor list could not be loaded'
      // Keep the seed or last snapshot; only a cold source becomes an error.
      source.status = source.names.length ? 'ready' : 'error'
      return null
    })
    .finally(() => {
      if (inflight.get(source.id) === request) inflight.delete(source.id)
    })
  inflight.set(source.id, request)
  return request
}

/**
 * Refresh the safety-floor sources that are due. The promise never rejects: a
 * failure leaves the last snapshot available so content fails open with a
 * visible explanation instead of disappearing.
 */
export function ensureSafetyFloor ({ force = false, sources = null } = {}) {
  const wanted = Array.isArray(sources) && sources.length
    ? new Set(sources)
    : null
  const due = safetyFloorState.sources.filter(source => {
    if (wanted && !wanted.has(source.id)) return false
    if (force) return true
    return source.status !== 'ready' || !source.loadedAt || (Date.now() - source.loadedAt) >= source.ttlMs
  })
  if (!due.length) return Promise.resolve(safetyFloorState)

  for (const source of due) source.status = source.names.length ? 'ready' : 'loading'
  syncAggregate()

  return Promise.all(due.map(source => refreshSource(source, force)))
    .then(() => {
      syncAggregate()
      writeSafetyFloorCache()
      return safetyFloorState
    })
}

export function refreshSafetyFloor () {
  return ensureSafetyFloor({ force: true })
}

export function resetSafetyFloorState () {
  for (const request of inflight.values()) {
    // Let in-flight reads settle harmlessly.
    Promise.resolve(request).catch(() => {})
  }
  inflight.clear()
  const store = storage()
  if (store) {
    try {
      store.removeItem(SAFETY_FLOOR_STORAGE_KEY)
      for (const key of Object.values(SAFETY_FLOOR_LEGACY_STORAGE_KEYS)) store.removeItem(key)
      store.removeItem(SAFETY_FLOOR_REFRESH_KEY)
    } catch {
      ignoreError()
    }
  }
  safetyFloorState.status = 'idle'
  safetyFloorState.names = []
  safetyFloorState.sources = []
  safetyFloorState.total = 0
  safetyFloorState.truncated = false
  safetyFloorState.error = ''
  safetyFloorState.loadedAt = 0
  safetyFloorState.source = SAFETY_FLOOR_SOURCE
  hydrate(null)
}

function readRefreshAt () {
  try {
    const store = storage()
    return Number(store?.getItem(SAFETY_FLOOR_REFRESH_KEY)) || 0
  } catch {
    return 0
  }
}

function writeRefreshAt (value) {
  try {
    storage()?.setItem(SAFETY_FLOOR_REFRESH_KEY, String(value))
  } catch {
    ignoreError()
  }
}

/**
 * Start the shared, visibility-aware refresh loop. A visible tab refreshes the
 * small list at most once a minute; the large list is limited by its own TTL.
 * The shared timestamp and the localStorage snapshot keep multiple tabs from
 * fetching the same lists in parallel.
 */
export function startSafetyFloorRefresh () {
  if (refreshStarted || typeof window === 'undefined' || typeof document === 'undefined') return
  refreshStarted = true
  ensureSafetyFloor()

  const canRefresh = () => document.visibilityState !== 'hidden'
  const tick = ({ force = false } = {}) => {
    if (!force && !canRefresh()) return
    if (!force) {
      const last = readRefreshAt()
      if (last && Date.now() - last < SAFETY_FLOOR_REFRESH_MIN_MS) return
      writeRefreshAt(Date.now())
    }
    ensureSafetyFloor({ force })
  }

  refreshTimer = setInterval(() => tick(), SAFETY_FLOOR_REFRESH_TICK_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick()
  })
  window.addEventListener('focus', () => tick())
  window.addEventListener('online', () => tick())
  window.addEventListener('storage', event => {
    if (event.key === SAFETY_FLOOR_STORAGE_KEY) hydrateSafetyFloorFromCache()
  })
}

export function stopSafetyFloorRefresh () {
  if (refreshTimer) clearInterval(refreshTimer)
  refreshTimer = null
  refreshStarted = false
}

// Seed or hydrate synchronously so the first component render is protected.
hydrate(readSafetyFloorCache())
