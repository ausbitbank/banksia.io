// Bounded local seen-post tracking for long-form feeds.
//
// A guest can mark long-form posts as opened without an account. The set lives
// in the browser only, expires old entries and never syncs anywhere. The
// default feed filter leaves seen posts visible; hiding them is opt-in.

import { isValidHiveAccountName } from './blog/blogHost'

export const LOCAL_SEEN_STORAGE_KEY = 'localSeenPosts'
export const LOCAL_SEEN_VERSION = 1
export const MAX_LOCAL_SEEN = 500
export const LOCAL_SEEN_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const SEEN_QUERY_KEY = 'seen'

const ACCOUNT_TAB_SEGMENTS = new Set([
  'communities', 'feed', 'posts', 'blog', 'wallet', 'settings', 'comments',
  'replies', 'followers', 'following', 'transfers', 'vault', 'drafts', 'bookmarks'
])

/** Empty payload for missing or corrupt storage. */
export function emptyLocalSeen () {
  return { version: LOCAL_SEEN_VERSION, seen: {}, updatedAt: 0 }
}

/** Normalize one post into `author/permlink`, or '' when invalid. */
export function normalizeSeenKey (value) {
  const raw = String(value ?? '').trim().replace(/^@+/, '')
  const slash = raw.indexOf('/')
  if (slash <= 0) return ''
  const author = raw.slice(0, slash).trim().toLowerCase()
  const permlink = raw.slice(slash + 1).trim().toLowerCase()
  if (!isValidHiveAccountName(author)) return ''
  if (!/^[a-z0-9][a-z0-9-]{0,255}$/.test(permlink)) return ''
  return author + '/' + permlink
}

/** Derive the seen key from a post object or author/permlink arguments. */
export function seenPostKey (postOrAuthor, permlink) {
  if (postOrAuthor && typeof postOrAuthor === 'object') {
    return normalizeSeenKey((postOrAuthor.author || '') + '/' + (postOrAuthor.permlink || ''))
  }
  if (permlink !== undefined) return normalizeSeenKey(String(postOrAuthor ?? '') + '/' + String(permlink ?? ''))
  return normalizeSeenKey(postOrAuthor)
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

/**
 * Prune expired/malformed keys, keep newest entries and cap the set.
 */
export function normalizeLocalSeen (raw, { now = Date.now(), ttlMs = LOCAL_SEEN_TTL_MS, max = MAX_LOCAL_SEEN } = {}) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const seenSource = source.seen && typeof source.seen === 'object' && !Array.isArray(source.seen)
    ? source.seen
    : source
  const horizon = Number(now) - Math.max(0, Number(ttlMs) || 0)
  const limit = Math.max(1, Number(max) || MAX_LOCAL_SEEN)
  const entries = []
  for (const [rawKey, rawStamp] of Object.entries(seenSource)) {
    const key = normalizeSeenKey(rawKey)
    const stamp = Number(rawStamp)
    if (!key || !Number.isFinite(stamp) || stamp <= 0) continue
    if (horizon > 0 && stamp < horizon) continue
    entries.push([key, stamp])
  }
  entries.sort((a, b) => b[1] - a[1])
  const seen = {}
  for (const [key, stamp] of entries.slice(0, limit)) seen[key] = stamp
  const updatedAt = Number(source.updatedAt)
  return {
    version: LOCAL_SEEN_VERSION,
    seen,
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : 0
  }
}

export function isPostSeen (state, postOrKey, now = Date.now()) {
  const key = seenPostKey(postOrKey)
  if (!key) return false
  const clean = normalizeLocalSeen(state, { now })
  return Object.prototype.hasOwnProperty.call(clean.seen, key)
}

/** Mark a post seen and return the bounded payload. */
export function markPostSeen (state, postOrKey, now = Date.now()) {
  const key = seenPostKey(postOrKey)
  const clean = normalizeLocalSeen(state, { now })
  if (!key) return clean
  const seen = { ...clean.seen, [key]: now }
  return normalizeLocalSeen({ seen, updatedAt: now }, { now })
}

export function removePostSeen (state, postOrKey, now = Date.now()) {
  const key = seenPostKey(postOrKey)
  const clean = normalizeLocalSeen(state, { now })
  if (!key) return clean
  if (!Object.prototype.hasOwnProperty.call(clean.seen, key)) return clean
  const seen = { ...clean.seen }
  delete seen[key]
  return { ...clean, seen }
}

export function clearLocalSeen (now = Date.now()) {
  return { version: LOCAL_SEEN_VERSION, seen: {}, updatedAt: now }
}

/** Non-expired seen keys as a Set for feed filtering. */
export function seenKeySet (state, now = Date.now()) {
  const clean = normalizeLocalSeen(state, { now })
  return new Set(Object.keys(clean.seen))
}

export function localSeenCount (state, now = Date.now()) {
  return seenKeySet(state, now).size
}

function readRaw (storage) {
  if (!storage) return null
  try {
    if (typeof storage.getItem === 'function') return storage.getItem(LOCAL_SEEN_STORAGE_KEY)
    if (typeof storage.get === 'function') return storage.get(LOCAL_SEEN_STORAGE_KEY)
  } catch {
    return null
  }
  return null
}

export function readLocalSeen (storage, now = Date.now()) {
  return normalizeLocalSeen(parseStored(readRaw(storage)), { now })
}

export function writeLocalSeen (storage, state, now = Date.now()) {
  if (!storage) return false
  const clean = normalizeLocalSeen(state, { now })
  const payload = {
    version: LOCAL_SEEN_VERSION,
    updatedAt: now,
    seen: clean.seen
  }
  try {
    if (typeof storage.set === 'function') {
      storage.set(LOCAL_SEEN_STORAGE_KEY, payload)
      return true
    }
    if (typeof storage.setItem === 'function') {
      storage.setItem(LOCAL_SEEN_STORAGE_KEY, JSON.stringify(payload))
      return true
    }
  } catch {
    return false
  }
  return false
}

/**
 * Resolve the post key behind a clicked link. Only full post paths and peek
 * query links count; account tabs and tag links are ignored.
 */
export function seenKeyFromHref (href) {
  const raw = String(href ?? '').trim()
  if (!raw) return ''
  let url
  try {
    url = new URL(raw, 'https://banksia.local')
  } catch {
    return ''
  }
  const peek = url.searchParams.get('peek')
  if (peek) {
    const key = seenPostKey(peek)
    if (key) return key
  }
  const match = url.pathname.match(/^\/@([^/]+)\/([^/]+)\/?$/)
  if (!match) return ''
  const author = match[1].toLowerCase()
  const permlink = match[2]
  if (ACCOUNT_TAB_SEGMENTS.has(permlink.toLowerCase())) return ''
  return seenPostKey(author, permlink)
}

const seenListeners = new Set()

/** Subscribe to in-page seen changes. Returns an unsubscribe function. */
export function subscribeLocalSeen (listener) {
  if (typeof listener !== 'function') return () => {}
  seenListeners.add(listener)
  return () => seenListeners.delete(listener)
}

function notifyLocalSeen () {
  for (const listener of [...seenListeners]) {
    try {
      listener()
    } catch {
      // A broken listener must not stop other surfaces from updating.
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

export function readBrowserSeen (now = Date.now()) {
  return readLocalSeen(browserStorage(), now)
}

export function markPostSeenInBrowser (postOrAuthor, permlinkOrNow, maybeNow) {
  const stamp = typeof permlinkOrNow === 'number'
    ? permlinkOrNow
    : (typeof maybeNow === 'number' ? maybeNow : Date.now())
  const key = typeof permlinkOrNow === 'number'
    ? seenPostKey(postOrAuthor)
    : (permlinkOrNow === undefined ? seenPostKey(postOrAuthor) : seenPostKey(postOrAuthor, permlinkOrNow))
  if (!key) return readBrowserSeen(stamp)
  const next = markPostSeen(readBrowserSeen(stamp), key, stamp)
  writeLocalSeen(browserStorage(), next, stamp)
  notifyLocalSeen()
  return next
}

export function clearBrowserSeen (now = Date.now()) {
  const next = clearLocalSeen(now)
  writeLocalSeen(browserStorage(), next, now)
  notifyLocalSeen()
  return next
}
