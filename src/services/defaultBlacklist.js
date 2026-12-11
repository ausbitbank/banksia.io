// Default-on warning list.
//
// `@hiveio` publishes a small on-chain blacklist (a `follow` relationship with
// `blacklist` in `what`). It is read-only, visible in the moderation panel and
// applied locally as a warning label. This module never writes a follow and
// never mutes: a match is a label, exactly like a viewed blacklist.

import { reactive } from 'vue'
import { bridgeRequest } from './api'
import { loadCached } from './cache'
import { normalizeName } from './moderation/moderationPolicy'
import { ignoreError } from 'src/utils/bestEffort'

export const DEFAULT_BLACKLIST_MAX = 10000
export const DEFAULT_BLACKLIST_TTL_MS = 5 * 60 * 1000
export const DEFAULT_BLACKLIST_CACHE_KEY = 'moderation:default-blacklist:hiveio'
export const DEFAULT_BLACKLIST_STORAGE_KEY = 'hive:default-blacklist:v1'
export const DEFAULT_BLACKLIST_STORAGE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

const ACCOUNT_NAME = /^[a-z][a-z0-9.-]{2,15}$/

export const DEFAULT_BLACKLIST_SOURCE = Object.freeze({
  id: 'hiveio-blacklist',
  owner: 'hiveio',
  followType: 'blacklisted',
  listType: 'blacklist',
  title: 'Hive.io account blacklist',
  asOf: '2026-12-07',
  caution: 'A small warning list of impersonation and airdrop-scam accounts. Labels only; never a mute.',
  url: '/@hiveio'
})

export const defaultBlacklistState = reactive({
  status: 'idle',
  names: [],
  total: 0,
  truncated: false,
  error: '',
  loadedAt: 0,
  source: DEFAULT_BLACKLIST_SOURCE
})

let inflight = null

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
    if (names.length >= DEFAULT_BLACKLIST_MAX) break
  }
  return names
}

/** Latest cached list, used to protect repeat visits before the refresh. */
export function readDefaultBlacklistCache ({ now = Date.now() } = {}) {
  const store = storage()
  if (!store) return null
  try {
    const parsed = JSON.parse(store.getItem(DEFAULT_BLACKLIST_STORAGE_KEY) || 'null')
    if (!parsed || typeof parsed !== 'object') return null
    if (parsed.sourceId !== DEFAULT_BLACKLIST_SOURCE.id) return null
    const savedAt = Number(parsed.savedAt)
    if (!Number.isFinite(savedAt) || now - savedAt > DEFAULT_BLACKLIST_STORAGE_MAX_AGE_MS) return null
    const names = validCachedNames(parsed.names)
    if (!names.length) return null
    return {
      names,
      total: Math.max(names.length, Number(parsed.total) || 0),
      truncated: parsed.truncated === true,
      savedAt
    }
  } catch {
    return null
  }
}

function writeDefaultBlacklistCache (snapshot) {
  const store = storage()
  if (!store) return false
  try {
    store.setItem(DEFAULT_BLACKLIST_STORAGE_KEY, JSON.stringify({
      sourceId: DEFAULT_BLACKLIST_SOURCE.id,
      savedAt: Date.now(),
      names: snapshot.names,
      total: snapshot.total,
      truncated: snapshot.truncated === true
    }))
    return true
  } catch {
    return false
  }
}

const cachedAtBoot = readDefaultBlacklistCache()
if (cachedAtBoot) {
  defaultBlacklistState.names = cachedAtBoot.names
  defaultBlacklistState.total = cachedAtBoot.total
  defaultBlacklistState.truncated = cachedAtBoot.truncated
  defaultBlacklistState.status = 'ready'
  defaultBlacklistState.loadedAt = cachedAtBoot.savedAt
}

/**
 * Normalize a `bridge.get_follow_list` response into the bounded set the
 * policy checks. A list above the cap is partial and must be visible as such.
 */
export function normalizeDefaultBlacklistResponse (response) {
  if (!Array.isArray(response)) {
    throw new Error('Unexpected default blacklist response')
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
    if (names.length >= DEFAULT_BLACKLIST_MAX) {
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

export function resetDefaultBlacklistState () {
  inflight = null
  defaultBlacklistState.status = 'idle'
  defaultBlacklistState.names = []
  defaultBlacklistState.total = 0
  defaultBlacklistState.truncated = false
  defaultBlacklistState.error = ''
  defaultBlacklistState.loadedAt = 0
  defaultBlacklistState.source = DEFAULT_BLACKLIST_SOURCE
  const store = storage()
  if (store) {
    try {
      store.removeItem(DEFAULT_BLACKLIST_STORAGE_KEY)
    } catch {
      // Private mode or blocked storage.
      ignoreError()
    }
  }
}

/**
 * Load the default warning list once per cache window. The promise never
 * rejects: a failure leaves the state available so content can fail open with
 * a visible explanation instead of disappearing.
 */
export function ensureDefaultBlacklist ({ force = false } = {}) {
  if (inflight) return inflight
  if (defaultBlacklistState.status !== 'ready') defaultBlacklistState.status = 'loading'

  const request = loadCached(DEFAULT_BLACKLIST_CACHE_KEY, async () => {
    const response = await bridgeRequest('get_follow_list', {
      observer: DEFAULT_BLACKLIST_SOURCE.owner,
      follow_type: DEFAULT_BLACKLIST_SOURCE.followType
    })
    return normalizeDefaultBlacklistResponse(response)
  }, {
    ttl: DEFAULT_BLACKLIST_TTL_MS,
    force
  })
    .then(snapshot => {
      defaultBlacklistState.names = snapshot.names
      defaultBlacklistState.total = snapshot.total
      defaultBlacklistState.truncated = snapshot.truncated === true
      defaultBlacklistState.status = 'ready'
      defaultBlacklistState.error = ''
      defaultBlacklistState.loadedAt = Date.now()
      writeDefaultBlacklistCache(snapshot)
      return defaultBlacklistState
    })
    .catch(error => {
      defaultBlacklistState.error = error?.message || 'The default warning list could not be loaded'
      if (!defaultBlacklistState.loadedAt) {
        defaultBlacklistState.names = []
        defaultBlacklistState.total = 0
        defaultBlacklistState.truncated = false
        defaultBlacklistState.status = 'error'
      }
      return defaultBlacklistState
    })
    .finally(() => {
      if (inflight === request) inflight = null
    })

  inflight = request
  return request
}
