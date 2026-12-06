// Locally stored preferences for the unified short-form feed.
//
// These are deliberately device-local: muting an author or hiding a post is a
// reader preference, not an on-chain action. The module is pure apart from the
// small read/write helpers, so the filtering rules can be tested with a fake
// storage object.

import { SHORT_FORM_FORMATS } from './shortForm'

export const SHORT_FORM_PREFS_VERSION = 1
export const SHORT_FORM_PREFS_KEY = 'shorts:feed:prefs:v1'
export const SHORT_FORM_SEEN_LIMIT = 600
export const SHORT_FORM_HIDDEN_LIMIT = 500
export const SHORT_FORM_MUTE_LIMIT = 200
export const SHORT_FORM_KEYWORD_LIMIT = 60

export function shortFormPrefsKey (account = '') {
  const name = String(account || '').trim().toLowerCase()
  return SHORT_FORM_PREFS_KEY + ':' + (name || 'guest')
}

export function defaultShortFormPrefs () {
  return {
    version: SHORT_FORM_PREFS_VERSION,
    mode: 'following',
    hideSeen: false,
    hideGameApps: true,
    formats: SHORT_FORM_FORMATS.slice(),
    mutedAuthors: [],
    mutedApps: [],
    mutedKeywords: [],
    hidden: [],
    seen: []
  }
}

function asArray (value) {
  return Array.isArray(value) ? value : []
}

function cleanList (value, { limit = SHORT_FORM_MUTE_LIMIT, lower = true } = {}) {
  const seen = new Set()
  const out = []
  for (const item of asArray(value)) {
    const text = String(item || '').trim()
    const normalised = lower ? text.toLowerCase() : text
    if (!normalised || seen.has(normalised)) continue
    seen.add(normalised)
    out.push(normalised)
    if (out.length >= limit) break
  }
  return out
}

function prependList (value, additions, { limit = SHORT_FORM_MUTE_LIMIT, lower = true } = {}) {
  const next = Array.isArray(additions) ? additions : [additions]
  return cleanList([...next, ...asArray(value)], { limit, lower })
}

function keyOf (postOrKey) {
  if (typeof postOrKey === 'string') return postOrKey.trim().toLowerCase()
  if (!postOrKey || typeof postOrKey !== 'object') return ''
  const author = String(postOrKey.author || '').trim().toLowerCase()
  const permlink = String(postOrKey.permlink || '').trim().toLowerCase()
  return author && permlink ? author + '/' + permlink : ''
}

/** Coerce stored data into a complete, bounded preference object. */
export function normalizeShortFormPrefs (raw) {
  const defaults = defaultShortFormPrefs()
  const source = raw && typeof raw === 'object' ? raw : {}
  const mode = source.mode === 'discover' ? 'discover' : 'following'
  const formats = Array.isArray(source.formats)
    ? cleanList(source.formats, { limit: SHORT_FORM_FORMATS.length, lower: true }).filter(id => SHORT_FORM_FORMATS.includes(id))
    : defaults.formats
  return {
    version: SHORT_FORM_PREFS_VERSION,
    mode,
    hideSeen: Boolean(source.hideSeen),
    hideGameApps: source.hideGameApps === undefined ? true : Boolean(source.hideGameApps),
    formats,
    mutedAuthors: cleanList(source.mutedAuthors, { limit: SHORT_FORM_MUTE_LIMIT }),
    mutedApps: cleanList(source.mutedApps, { limit: SHORT_FORM_MUTE_LIMIT }),
    mutedKeywords: cleanList(source.mutedKeywords, { limit: SHORT_FORM_KEYWORD_LIMIT }),
    hidden: cleanList(source.hidden, { limit: SHORT_FORM_HIDDEN_LIMIT }),
    seen: cleanList(source.seen, { limit: SHORT_FORM_SEEN_LIMIT })
  }
}

function update (prefs, patch) {
  return normalizeShortFormPrefs({ ...normalizeShortFormPrefs(prefs), ...patch })
}

function browserStorage () {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function readShortFormPrefs (storage = browserStorage(), key = SHORT_FORM_PREFS_KEY) {
  if (!storage || typeof storage.getItem !== 'function') return defaultShortFormPrefs()
  try {
    const raw = storage.getItem(key)
    if (!raw) return defaultShortFormPrefs()
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    return normalizeShortFormPrefs(parsed)
  } catch {
    return defaultShortFormPrefs()
  }
}

export function writeShortFormPrefs (prefs, storage = browserStorage(), key = SHORT_FORM_PREFS_KEY) {
  const normalised = normalizeShortFormPrefs(prefs)
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(key, JSON.stringify(normalised))
    } catch {
      // A full or disabled localStorage must not break reading.
    }
  }
  return normalised
}

export function resetShortFormPrefs (storage = browserStorage(), key = SHORT_FORM_PREFS_KEY) {
  if (storage && typeof storage.removeItem === 'function') {
    try {
      storage.removeItem(key)
    } catch {
      // Ignore.
    }
  }
  return defaultShortFormPrefs()
}

/** Convenience wrappers for components: one account, one device. */
export function loadShortFormPrefs (account = '') {
  return readShortFormPrefs(browserStorage(), shortFormPrefsKey(account))
}

export function saveShortFormPrefs (prefs, account = '') {
  return writeShortFormPrefs(prefs, browserStorage(), shortFormPrefsKey(account))
}

export function markSeen (prefs, postOrKey, { limit = SHORT_FORM_SEEN_LIMIT } = {}) {
  const keys = Array.isArray(postOrKey) ? postOrKey.map(keyOf) : [keyOf(postOrKey)]
  return update(prefs, { seen: prependList(prefs && prefs.seen, keys, { limit }) })
}

export function hidePost (prefs, postOrKey) {
  const key = keyOf(postOrKey)
  if (!key) return normalizeShortFormPrefs(prefs)
  return update(prefs, { hidden: prependList(prefs && prefs.hidden, [key], { limit: SHORT_FORM_HIDDEN_LIMIT }) })
}

export function unhidePost (prefs, postOrKey) {
  const key = keyOf(postOrKey)
  return update(prefs, {
    hidden: asArray(prefs && prefs.hidden).filter(item => String(item).toLowerCase() !== key)
  })
}

export function muteAuthor (prefs, author) {
  return update(prefs, {
    mutedAuthors: prependList(prefs && prefs.mutedAuthors, [author], { limit: SHORT_FORM_MUTE_LIMIT })
  })
}

export function unmuteAuthor (prefs, author) {
  const name = String(author || '').trim().toLowerCase()
  return update(prefs, {
    mutedAuthors: asArray(prefs && prefs.mutedAuthors).filter(item => String(item).toLowerCase() !== name)
  })
}

export function muteApp (prefs, app) {
  return update(prefs, {
    mutedApps: prependList(prefs && prefs.mutedApps, [app], { limit: SHORT_FORM_MUTE_LIMIT })
  })
}

export function unmuteApp (prefs, app) {
  const name = String(app || '').trim().toLowerCase()
  return update(prefs, {
    mutedApps: asArray(prefs && prefs.mutedApps).filter(item => String(item).toLowerCase() !== name)
  })
}

export function addKeyword (prefs, keyword) {
  return update(prefs, {
    mutedKeywords: prependList(prefs && prefs.mutedKeywords, [keyword], { limit: SHORT_FORM_KEYWORD_LIMIT })
  })
}

export function removeKeyword (prefs, keyword) {
  const needle = String(keyword || '').trim().toLowerCase()
  return update(prefs, {
    mutedKeywords: asArray(prefs && prefs.mutedKeywords).filter(item => String(item).toLowerCase() !== needle)
  })
}

export function toggleFormat (prefs, formatId) {
  const id = String(formatId || '').trim().toLowerCase()
  if (!SHORT_FORM_FORMATS.includes(id)) return normalizeShortFormPrefs(prefs)
  const current = normalizeShortFormPrefs(prefs).formats
  const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id]
  return update(prefs, { formats: next })
}

export function clearHidden (prefs) {
  return update(prefs, { hidden: [] })
}

export function clearSeen (prefs) {
  return update(prefs, { seen: [] })
}
