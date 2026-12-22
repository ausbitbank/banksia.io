// Per-community last-visit timestamps for "new since last visit" badges.
//
// Visits are tracked locally in the browser, bounded and versioned. A missing
// entry means the community has never been opened here, so callers can show a
// first-visit state without inventing new posts.

import { isCommunityName, normalizeCommunityName } from './community/communityIdentity'

export const LOCAL_VISITS_STORAGE_KEY = 'localVisits'
export const LOCAL_VISITS_VERSION = 1
export const MAX_LOCAL_VISITS = 100

export function emptyLocalVisits () {
  return { version: LOCAL_VISITS_VERSION, communities: {}, updatedAt: 0 }
}

function normalizeVisitName (value) {
  const name = normalizeCommunityName(value)
  return isCommunityName(name) ? name : ''
}

/** Prune malformed entries, keep the most recent visits and cap storage. */
export function normalizeLocalVisits (raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const mapSource = source.communities && typeof source.communities === 'object' && !Array.isArray(source.communities)
    ? source.communities
    : (source.visits && typeof source.visits === 'object' ? source.visits : {})
  const entries = []
  for (const [rawName, rawStamp] of Object.entries(mapSource)) {
    const name = normalizeVisitName(rawName)
    const stamp = Number(rawStamp)
    if (!name || !Number.isFinite(stamp) || stamp <= 0) continue
    entries.push([name, stamp])
  }
  entries.sort((a, b) => b[1] - a[1])
  const communities = {}
  for (const [name, stamp] of entries.slice(0, MAX_LOCAL_VISITS)) communities[name] = stamp
  const updatedAt = Number(source.updatedAt)
  return {
    version: LOCAL_VISITS_VERSION,
    communities,
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : 0
  }
}

export function getCommunityLastVisited (state, community) {
  const clean = normalizeLocalVisits(state)
  const name = normalizeVisitName(community)
  if (!name) return 0
  return clean.communities[name] || 0
}

/** Mark a community as visited now and return the bounded payload. */
export function markCommunityVisited (state, community, now = Date.now()) {
  const clean = normalizeLocalVisits(state)
  const name = normalizeVisitName(community)
  if (!name) return clean
  const communities = { ...clean.communities, [name]: now }
  return normalizeLocalVisits({ communities, updatedAt: now })
}

export function clearLocalVisits (now = Date.now()) {
  return { version: LOCAL_VISITS_VERSION, communities: {}, updatedAt: now }
}

/** Parse a post's creation time into ms; Hive's space-separated UTC is handled. */
export function visitPostTimestamp (post) {
  const raw = String(post?.created || post?.last_update || '').trim()
  if (!raw) return 0
  const text = raw.includes('T') ? raw : raw.replace(' ', 'T')
  const parsed = Date.parse(/[zZ]$|[+-][0-9]{2}:?[0-9]{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * Posts newer than the last visit. On a first visit (no stored timestamp)
 * returns `firstVisit: true` with no "new" posts.
 */
export function postsSinceVisit (state, community, posts, now = Date.now()) {
  const visitedAt = getCommunityLastVisited(state, community)
  const list = Array.isArray(posts) ? posts : []
  if (!visitedAt) {
    return {
      firstVisit: true,
      visitedAt: 0,
      count: 0,
      hasNew: false,
      newPosts: []
    }
  }
  const fresh = list.filter(post => {
    const stamp = visitPostTimestamp(post)
    return stamp > visitedAt && stamp <= now
  })
  return {
    firstVisit: false,
    visitedAt,
    count: fresh.length,
    hasNew: fresh.length > 0,
    newPosts: fresh
  }
}

function parseStored (stored) {
  if (stored === null || stored === undefined || stored === '') return null
  if (typeof stored === 'object') return stored
  try {
    return JSON.parse(String(stored).replace(/^__q_objt\|/, ''))
  } catch {
    return null
  }
}

function readRaw (storage) {
  if (!storage) return null
  try {
    if (typeof storage.getItem === 'function') return storage.getItem(LOCAL_VISITS_STORAGE_KEY)
    if (typeof storage.get === 'function') return storage.get(LOCAL_VISITS_STORAGE_KEY)
  } catch {
    return null
  }
  return null
}

export function readLocalVisits (storage) {
  return normalizeLocalVisits(parseStored(readRaw(storage)))
}

export function writeLocalVisits (storage, state) {
  if (!storage) return false
  const clean = normalizeLocalVisits(state)
  const payload = {
    version: LOCAL_VISITS_VERSION,
    updatedAt: Date.now(),
    communities: clean.communities
  }
  try {
    if (typeof storage.set === 'function') {
      storage.set(LOCAL_VISITS_STORAGE_KEY, payload)
      return true
    }
    if (typeof storage.setItem === 'function') {
      storage.setItem(LOCAL_VISITS_STORAGE_KEY, JSON.stringify(payload))
      return true
    }
  } catch {
    return false
  }
  return false
}

const visitListeners = new Set()

export function subscribeLocalVisits (listener) {
  if (typeof listener !== 'function') return () => {}
  visitListeners.add(listener)
  return () => visitListeners.delete(listener)
}

function notifyLocalVisits () {
  for (const listener of [...visitListeners]) {
    try {
      listener()
    } catch {
      // Ignore a failing listener; visit storage is already written.
    }
  }
}

function browserStorage () {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function readBrowserVisits () {
  return readLocalVisits(browserStorage())
}

export function markCommunityVisitedInBrowser (community, now = Date.now()) {
  const current = readBrowserVisits()
  const next = markCommunityVisited(current, community, now)
  const name = normalizeVisitName(community)
  if (!name) return current
  writeLocalVisits(browserStorage(), next)
  notifyLocalVisits()
  return next
}
