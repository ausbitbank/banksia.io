// Local topic follows for the front page.
//
// A guest can follow tags and communities without an account. The list lives
// in the browser only and is deliberately separate from chain follows: reading
// and curating a feed never requires a key, and signing in never broadcasts a
// follow on the reader's behalf. The payload is versioned and portable so it
// can be exported as JSON or OPML.

import { BRAND } from '../config/brand'
import { isValidTag } from '../utils/hiveTag'
import { isCommunityName, normalizeCommunityName } from './community/communityIdentity'
import { isValidHiveAccountName } from './blog/blogHost'

export const LOCAL_SUBSCRIPTIONS_STORAGE_KEY = 'localSubscriptions'
export const LOCAL_SUBSCRIPTIONS_EXPORT_TYPE = 'hive-local-subscriptions'
export const LOCAL_SUBSCRIPTIONS_VERSION = 2
export const MAX_LOCAL_TAGS = 50
export const MAX_LOCAL_COMMUNITIES = 50
export const MAX_LOCAL_BLOGS = 50

/** The empty payload returned for missing, corrupt or signed-out storage. */
export function emptyLocalSubscriptions () {
  return { version: LOCAL_SUBSCRIPTIONS_VERSION, tags: [], communities: [], blogs: [], updatedAt: 0 }
}

/** Normalize one tag for storage. Invalid Hivemind tags are dropped. */
export function normalizeLocalTag (value) {
  const tag = String(value ?? '')
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
  return isValidTag(tag) ? tag : ''
}

/** Normalize one community id for storage. */
export function normalizeLocalCommunity (value) {
  const name = normalizeCommunityName(value)
  return isCommunityName(name) ? name : ''
}

/** Normalize one blog account for storage. Invalid Hive accounts are dropped. */
export function normalizeLocalBlog (value) {
  const account = String(value ?? '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
  return isValidHiveAccountName(account) ? account : ''
}

function uniqueList (list, normalize, cap) {
  const seen = new Set()
  const out = []
  for (const item of Array.isArray(list) ? list : []) {
    const value = normalize(item)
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
 * Accepts the app envelope (`{ subscriptions: { tags, communities } }`), the
 * bare state (`{ tags, communities }`) and legacy arrays. The result is always
 * safe to render and write back.
 */
export function normalizeLocalSubscriptions (raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const nested = source.subscriptions && typeof source.subscriptions === 'object'
    ? source.subscriptions
    : source
  const updatedAt = Number(source.updatedAt)
  return {
    version: LOCAL_SUBSCRIPTIONS_VERSION,
    tags: uniqueList(nested.tags, normalizeLocalTag, MAX_LOCAL_TAGS),
    communities: uniqueList(nested.communities, normalizeLocalCommunity, MAX_LOCAL_COMMUNITIES),
    blogs: uniqueList(nested.blogs, normalizeLocalBlog, MAX_LOCAL_BLOGS),
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : 0
  }
}

/** Total follows, used for badges and empty states. */
export function localSubscriptionCount (state) {
  const clean = normalizeLocalSubscriptions(state)
  return clean.tags.length + clean.communities.length + clean.blogs.length
}

/** `[{ type: 'tag'|'community'|'blog', value }]`, the shape the merge service expects. */
export function localSubscriptionSources (state) {
  const clean = normalizeLocalSubscriptions(state)
  return [
    ...clean.tags.map(value => ({ type: 'tag', value })),
    ...clean.communities.map(value => ({ type: 'community', value })),
    ...clean.blogs.map(value => ({ type: 'blog', value }))
  ]
}

function withUpdatedAt (state, now = Date.now()) {
  const clean = normalizeLocalSubscriptions(state)
  return { ...clean, updatedAt: now }
}

export function addLocalTag (state, tag, now = Date.now()) {
  const clean = normalizeLocalSubscriptions(state)
  const value = normalizeLocalTag(tag)
  if (!value) return clean
  return withUpdatedAt({ ...clean, tags: uniqueList([...clean.tags, value], normalizeLocalTag, MAX_LOCAL_TAGS) }, now)
}

export function removeLocalTag (state, tag) {
  const clean = normalizeLocalSubscriptions(state)
  const value = normalizeLocalTag(tag)
  return { ...clean, tags: clean.tags.filter(item => item !== value) }
}

export function addLocalCommunity (state, community, now = Date.now()) {
  const clean = normalizeLocalSubscriptions(state)
  const value = normalizeLocalCommunity(community)
  if (!value) return clean
  return withUpdatedAt({
    ...clean,
    communities: uniqueList([...clean.communities, value], normalizeLocalCommunity, MAX_LOCAL_COMMUNITIES)
  }, now)
}

export function removeLocalCommunity (state, community) {
  const clean = normalizeLocalSubscriptions(state)
  const value = normalizeLocalCommunity(community)
  return { ...clean, communities: clean.communities.filter(item => item !== value) }
}

export function addLocalBlog (state, blog, now = Date.now()) {
  const clean = normalizeLocalSubscriptions(state)
  const value = normalizeLocalBlog(blog)
  if (!value) return clean
  return withUpdatedAt({
    ...clean,
    blogs: uniqueList([...clean.blogs, value], normalizeLocalBlog, MAX_LOCAL_BLOGS)
  }, now)
}

export function removeLocalBlog (state, blog) {
  const clean = normalizeLocalSubscriptions(state)
  const value = normalizeLocalBlog(blog)
  return { ...clean, blogs: clean.blogs.filter(item => item !== value) }
}

/** Union two follow sets, deduped and capped. Used by OPML import. */
export function mergeLocalSubscriptions (base, incoming, now = Date.now()) {
  const left = normalizeLocalSubscriptions(base)
  const right = normalizeLocalSubscriptions(incoming)
  return {
    version: LOCAL_SUBSCRIPTIONS_VERSION,
    tags: uniqueList([...left.tags, ...right.tags], normalizeLocalTag, MAX_LOCAL_TAGS),
    communities: uniqueList([...left.communities, ...right.communities], normalizeLocalCommunity, MAX_LOCAL_COMMUNITIES),
    blogs: uniqueList([...left.blogs, ...right.blogs], normalizeLocalBlog, MAX_LOCAL_BLOGS),
    updatedAt: now
  }
}

export function toggleLocalTag (state, tag, now = Date.now()) {
  const clean = normalizeLocalSubscriptions(state)
  const value = normalizeLocalTag(tag)
  if (!value) return clean
  return clean.tags.includes(value) ? removeLocalTag(clean, value) : addLocalTag(clean, value, now)
}

export function toggleLocalCommunity (state, community, now = Date.now()) {
  const clean = normalizeLocalSubscriptions(state)
  const value = normalizeLocalCommunity(community)
  if (!value) return clean
  return clean.communities.includes(value)
    ? removeLocalCommunity(clean, value)
    : addLocalCommunity(clean, value, now)
}

export function toggleLocalBlog (state, blog, now = Date.now()) {
  const clean = normalizeLocalSubscriptions(state)
  const value = normalizeLocalBlog(blog)
  if (!value) return clean
  return clean.blogs.includes(value)
    ? removeLocalBlog(clean, value)
    : addLocalBlog(clean, value, now)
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
    if (typeof storage.getItem === 'function') return storage.getItem(LOCAL_SUBSCRIPTIONS_STORAGE_KEY)
    if (typeof storage.get === 'function') return storage.get(LOCAL_SUBSCRIPTIONS_STORAGE_KEY)
  } catch {
    return null
  }
  return null
}

/** Read and normalize the stored payload. Never throws. */
export function readLocalSubscriptions (storage) {
  return normalizeLocalSubscriptions(parseStored(readRaw(storage)))
}

/** Persist the payload. Returns false when storage is missing or blocked. */
export function writeLocalSubscriptions (storage, state) {
  if (!storage) return false
  const clean = normalizeLocalSubscriptions(state)
  const payload = {
    version: LOCAL_SUBSCRIPTIONS_VERSION,
    updatedAt: Date.now(),
    tags: clean.tags,
    communities: clean.communities,
    blogs: clean.blogs
  }
  try {
    if (typeof storage.set === 'function') {
      storage.set(LOCAL_SUBSCRIPTIONS_STORAGE_KEY, payload)
      return true
    }
    if (typeof storage.setItem === 'function') {
      storage.setItem(LOCAL_SUBSCRIPTIONS_STORAGE_KEY, JSON.stringify(payload))
      return true
    }
  } catch {
    return false
  }
  return false
}

/** Versioned JSON export for backup and moving between browsers. */
export function serializeLocalSubscriptions (state) {
  return JSON.stringify({
    app: BRAND.appId,
    type: LOCAL_SUBSCRIPTIONS_EXPORT_TYPE,
    version: LOCAL_SUBSCRIPTIONS_VERSION,
    exportedAt: new Date().toISOString(),
    subscriptions: normalizeLocalSubscriptions(state)
  }, null, 2)
}

/** Parse an export file. Returns `{ state, skipped, error }`. */
export function importLocalSubscriptions (text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { state: emptyLocalSubscriptions(), skipped: 0, error: 'The file is empty.' }
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return { state: emptyLocalSubscriptions(), skipped: 0, error: 'This file is not valid JSON.' }
  }
  const source = parsed && typeof parsed === 'object' ? parsed : {}
  const nested = source.subscriptions && typeof source.subscriptions === 'object'
    ? source.subscriptions
    : source
  const tags = Array.isArray(nested.tags) ? nested.tags : []
  const communities = Array.isArray(nested.communities) ? nested.communities : []
  const blogs = Array.isArray(nested.blogs) ? nested.blogs : []
  const state = normalizeLocalSubscriptions({ tags, communities, blogs })
  const found = state.tags.length + state.communities.length + state.blogs.length
  if (!found) {
    return {
      state,
      skipped: tags.length + communities.length + blogs.length,
      error: 'No valid tag, community or blog follows were found in this file.'
    }
  }
  return {
    state,
    skipped: Math.max(0, tags.length + communities.length + blogs.length - found),
    error: ''
  }
}
