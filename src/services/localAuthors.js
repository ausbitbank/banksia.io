// Local author follows for the front page People lane.
//
// Author follows live in the browser only, just like local topic follows:
// reading a timeline never requires a key and following someone locally never
// broadcasts a follow transaction. The list is bounded and versioned so it can
// be exported, imported and safely read back from corrupt storage.

import { BRAND } from '../config/brand'
import { isValidHiveAccountName } from './blog/blogHost'

export const LOCAL_AUTHORS_STORAGE_KEY = 'localAuthors'
export const LOCAL_AUTHORS_EXPORT_TYPE = 'hive-local-authors'
export const LOCAL_AUTHORS_VERSION = 1
export const MAX_LOCAL_AUTHORS = 50

/** The empty payload returned for missing, corrupt or signed-out storage. */
export function emptyLocalAuthors () {
  return { version: LOCAL_AUTHORS_VERSION, authors: [], updatedAt: 0 }
}

/** Normalize one Hive account for storage. Invalid names are dropped. */
export function normalizeLocalAuthor (value) {
  const account = String(value ?? '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
  return isValidHiveAccountName(account) ? account : ''
}

function uniqueAuthors (list, cap = MAX_LOCAL_AUTHORS) {
  const seen = new Set()
  const out = []
  for (const item of Array.isArray(list) ? list : []) {
    const value = normalizeLocalAuthor(item)
    if (!value || seen.has(value)) continue
    seen.add(value)
    out.push(value)
    if (out.length >= cap) break
  }
  return out
}

/**
 * Normalize an arbitrary payload into the current shape.
 *
 * Accepts the export envelope (`{ authors: { authors: [] } }`), the bare state
 * (`{ authors: [] }`) and a plain array.
 */
export function normalizeLocalAuthors (raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const nested = source.authors && typeof source.authors === 'object' && !Array.isArray(source.authors)
    ? source.authors.authors
    : source.authors
  const list = Array.isArray(raw) ? raw : nested
  const updatedAt = Number(source.updatedAt)
  return {
    version: LOCAL_AUTHORS_VERSION,
    authors: uniqueAuthors(list),
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : 0
  }
}

export function localAuthorCount (state) {
  return normalizeLocalAuthors(state).authors.length
}

/** `[{ type: 'author', value }]`, the shape mergedFeed expects. */
export function localAuthorSources (state) {
  return normalizeLocalAuthors(state).authors.map(value => ({ type: 'author', value }))
}

export function addLocalAuthor (state, author, now = Date.now()) {
  const clean = normalizeLocalAuthors(state)
  const value = normalizeLocalAuthor(author)
  if (!value) return clean
  return {
    ...clean,
    authors: uniqueAuthors([...clean.authors, value]),
    updatedAt: now
  }
}

export function removeLocalAuthor (state, author) {
  const clean = normalizeLocalAuthors(state)
  const value = normalizeLocalAuthor(author)
  return { ...clean, authors: clean.authors.filter(item => item !== value) }
}

export function toggleLocalAuthor (state, author, now = Date.now()) {
  const clean = normalizeLocalAuthors(state)
  const value = normalizeLocalAuthor(author)
  if (!value) return clean
  return clean.authors.includes(value)
    ? removeLocalAuthor(clean, value)
    : addLocalAuthor(clean, value, now)
}

/** Union two author sets, deduped and capped. */
export function mergeLocalAuthors (base, incoming, now = Date.now()) {
  const left = normalizeLocalAuthors(base)
  const right = normalizeLocalAuthors(incoming)
  return {
    version: LOCAL_AUTHORS_VERSION,
    authors: uniqueAuthors([...left.authors, ...right.authors]),
    updatedAt: now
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
    if (typeof storage.getItem === 'function') return storage.getItem(LOCAL_AUTHORS_STORAGE_KEY)
    if (typeof storage.get === 'function') return storage.get(LOCAL_AUTHORS_STORAGE_KEY)
  } catch {
    return null
  }
  return null
}

/** Read and normalize the stored payload. Never throws. */
export function readLocalAuthors (storage) {
  return normalizeLocalAuthors(parseStored(readRaw(storage)))
}

/** Persist the payload. Returns false when storage is missing or blocked. */
export function writeLocalAuthors (storage, state) {
  if (!storage) return false
  const clean = normalizeLocalAuthors(state)
  const payload = {
    version: LOCAL_AUTHORS_VERSION,
    updatedAt: Date.now(),
    authors: clean.authors
  }
  try {
    if (typeof storage.set === 'function') {
      storage.set(LOCAL_AUTHORS_STORAGE_KEY, payload)
      return true
    }
    if (typeof storage.setItem === 'function') {
      storage.setItem(LOCAL_AUTHORS_STORAGE_KEY, JSON.stringify(payload))
      return true
    }
  } catch {
    return false
  }
  return false
}

/** Versioned JSON export for backup and moving between browsers. */
export function serializeLocalAuthors (state) {
  return JSON.stringify({
    app: BRAND.appId,
    type: LOCAL_AUTHORS_EXPORT_TYPE,
    version: LOCAL_AUTHORS_VERSION,
    exportedAt: new Date().toISOString(),
    authors: normalizeLocalAuthors(state)
  }, null, 2)
}

/** Parse an export file. Returns `{ state, skipped, error }`. */
export function importLocalAuthors (text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { state: emptyLocalAuthors(), skipped: 0, error: 'The file is empty.' }
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return { state: emptyLocalAuthors(), skipped: 0, error: 'This file is not valid JSON.' }
  }
  const source = parsed && typeof parsed === 'object' ? parsed : {}
  const nested = source.authors && typeof source.authors === 'object' && !Array.isArray(source.authors)
    ? source.authors.authors
    : source.authors
  const list = Array.isArray(parsed) ? parsed : (Array.isArray(nested) ? nested : [])
  const state = normalizeLocalAuthors({ authors: list })
  const found = state.authors.length
  if (!found) {
    return {
      state,
      skipped: list.length,
      error: 'No valid Hive accounts were found in this file.'
    }
  }
  return {
    state,
    skipped: Math.max(0, list.length - found),
    error: ''
  }
}
