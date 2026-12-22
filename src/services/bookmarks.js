// Local-first reading list.
//
// Bookmarks never touch the chain. They are scoped to the account signed in on
// this device (or `guest` for a signed-out reader), stored in localStorage and
// exposed through one reactive snapshot so every card and page updates at once.
// Open tabs keep the list in sync through storage events and BroadcastChannel.

import { reactive } from 'vue'
import { ignoreError } from 'src/utils/bestEffort'

const STORAGE_PREFIX = 'banksia.bookmarks.v1:'
const MAX_BOOKMARKS = 500
const GUEST_SCOPE = 'guest'
const SYNC_TYPE = 'bookmarks-sync'
const TAB_ID = 'tab-' + Math.random().toString(36).slice(2, 10)

export const BOOKMARK_SYNC_CHANNEL = 'banksia:bookmarks'

export const bookmarkState = reactive({
  scope: '',
  items: []
})

let currentRevision = 0
let currentWriter = ''
let syncAttached = false
let syncChannel = null

/** Normalise a viewer name into a storage scope. */
export function bookmarkScope (viewer) {
  const name = String(viewer || '').trim().replace(/^@/, '').toLowerCase()
  return name || GUEST_SCOPE
}

function storageKey (scope) {
  return STORAGE_PREFIX + scope
}

/** Stable `author/permlink` key for a post or pair of strings. */
export function bookmarkKey (authorOrPost, permlink = '') {
  if (typeof authorOrPost === 'string' && !permlink) {
    const raw = authorOrPost.trim().replace(/^@/, '')
    const slash = raw.indexOf('/')
    if (slash > 0 && slash < raw.length - 1) {
      return raw.slice(0, slash).toLowerCase() + '/' + raw.slice(slash + 1).toLowerCase()
    }
  }
  const author = typeof authorOrPost === 'object' && authorOrPost !== null
    ? authorOrPost.author
    : authorOrPost
  const link = typeof authorOrPost === 'object' && authorOrPost !== null
    ? authorOrPost.permlink
    : permlink
  const cleanAuthor = String(author || '').trim().replace(/^@/, '').toLowerCase()
  const cleanPermlink = String(link || '').trim().toLowerCase()
  if (!cleanAuthor || !cleanPermlink) return ''
  return cleanAuthor + '/' + cleanPermlink
}

/** Compact record stored in the reading list. */
export function bookmarkRecord (post, now = Date.now()) {
  const key = bookmarkKey(post)
  if (!key) return null
  return {
    key,
    author: String(post.author || '').trim().replace(/^@/, ''),
    permlink: String(post.permlink || '').trim(),
    title: String(post.title || '').trim().slice(0, 220),
    created: post.created || '',
    community: String(post.community_title || post.community || '').trim().slice(0, 120),
    savedAt: Number(now) || Date.now()
  }
}

function cleanItems (value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const out = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const key = bookmarkKey(entry)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push({
      key,
      author: String(entry.author || '').trim().replace(/^@/, ''),
      permlink: String(entry.permlink || '').trim(),
      title: String(entry.title || '').trim().slice(0, 220),
      created: entry.created || '',
      community: String(entry.community || '').trim().slice(0, 120),
      savedAt: Number(entry.savedAt) || 0
    })
  }
  return out.sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_BOOKMARKS)
}

function parseStoredPayload (raw) {
  if (raw === null || raw === undefined) return null
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return { items: cleanItems(parsed), updatedAt: 0, writer: '', legacy: true }
    }
    if (parsed && typeof parsed === 'object') {
      return {
        items: cleanItems(parsed.items),
        updatedAt: Number(parsed.updatedAt) || 0,
        writer: typeof parsed.writer === 'string' ? parsed.writer : '',
        legacy: false
      }
    }
  } catch {
    // Corrupt storage behaves like an empty list.
  }
  return null
}

function readPayload (scope) {
  if (typeof localStorage === 'undefined') return null
  try {
    return parseStoredPayload(localStorage.getItem(storageKey(scope)))
  } catch {
    return null
  }
}

function writeScope (scope, items, updatedAt) {
  const next = items.slice(0, MAX_BOOKMARKS)
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(storageKey(scope), JSON.stringify({
      version: 1,
      items: next,
      updatedAt,
      writer: TAB_ID
    }))
  } catch {
    // A full or blocked store still leaves the in-memory list usable.
    ignoreError()
  }
}

function isNewerRevision (updatedAt, writer, revision, activeWriter) {
  if (updatedAt !== revision) return updatedAt > revision
  if (!writer || writer === activeWriter) return false
  return writer > activeWriter
}

function applyRemote (scope, items, updatedAt, writer) {
  if (bookmarkState.scope !== scope) return false
  if (!isNewerRevision(updatedAt, writer, currentRevision, currentWriter)) return false
  bookmarkState.items = items
  currentRevision = updatedAt
  currentWriter = writer
  return true
}

function broadcastBookmarks (scope, items, updatedAt) {
  if (!syncChannel) return
  try {
    syncChannel.postMessage({
      type: SYNC_TYPE,
      scope,
      items,
      updatedAt,
      writer: TAB_ID
    })
  } catch {
    ignoreError()
  }
}

function handleStorageEvent (event) {
  if (!event) return
  if (event.key === null) {
    bookmarkState.items = []
    currentRevision = Math.max(Date.now(), currentRevision + 1)
    currentWriter = ''
    return
  }
  if (typeof event.key !== 'string' || !event.key.startsWith(STORAGE_PREFIX)) return
  const scope = event.key.slice(STORAGE_PREFIX.length)
  if (scope !== bookmarkState.scope) return
  if (event.newValue === null) {
    applyRemote(scope, [], Math.max(Date.now(), currentRevision + 1), '')
    return
  }
  const payload = parseStoredPayload(event.newValue)
  if (!payload || payload.writer === TAB_ID) return
  const updatedAt = payload.legacy ? Math.max(Date.now(), currentRevision + 1) : payload.updatedAt
  applyRemote(scope, payload.items, updatedAt, payload.writer)
}

function handleSyncMessage (event) {
  const data = event?.data
  if (!data || data.type !== SYNC_TYPE) return
  const scope = bookmarkScope(data.scope)
  if (scope !== bookmarkState.scope) return
  if (data.writer === TAB_ID) return
  const updatedAt = Number(data.updatedAt)
  if (!Number.isFinite(updatedAt)) return
  applyRemote(scope, cleanItems(data.items), updatedAt, typeof data.writer === 'string' ? data.writer : '')
}

function ensureBookmarkSync () {
  if (syncAttached) return
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
  syncAttached = true
  window.addEventListener('storage', handleStorageEvent)
  if (typeof BroadcastChannel === 'function') {
    try {
      syncChannel = new BroadcastChannel(BOOKMARK_SYNC_CHANNEL)
      syncChannel.onmessage = handleSyncMessage
    } catch {
      syncChannel = null
    }
  }
}

/** Detach cross-tab listeners (used by tests and hot teardown). */
export function cleanupBookmarkSync () {
  if (syncAttached && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
    window.removeEventListener('storage', handleStorageEvent)
  }
  syncAttached = false
  if (syncChannel) {
    try {
      syncChannel.onmessage = null
      syncChannel.close()
    } catch {
      ignoreError()
    }
    syncChannel = null
  }
}

/** Load one viewer's list into the shared snapshot. */
export function setBookmarkScope (viewer) {
  const scope = bookmarkScope(viewer)
  ensureBookmarkSync()
  if (bookmarkState.scope === scope) return bookmarkState.items
  const stored = readPayload(scope)
  bookmarkState.scope = scope
  bookmarkState.items = stored ? stored.items : []
  currentRevision = stored ? stored.updatedAt : 0
  currentWriter = stored ? stored.writer : ''
  return bookmarkState.items
}

/** The current viewer's list, loading the scope on first use. */
export function bookmarksFor (viewer) {
  setBookmarkScope(viewer)
  return bookmarkState.items
}

/**
 * Read the newest persisted list before a local mutation so a tab that missed
 * a remote event still applies its edit on top of the other tab's changes.
 */
function baseForMutation (scope) {
  ensureBookmarkSync()
  const stored = readPayload(scope)
  const sameScope = bookmarkState.scope === scope
  if (!sameScope) {
    bookmarkState.scope = scope
    bookmarkState.items = stored ? stored.items : []
    currentRevision = stored ? stored.updatedAt : 0
    currentWriter = stored ? stored.writer : ''
    return { items: bookmarkState.items, revision: currentRevision }
  }
  if (stored && (stored.legacy || isNewerRevision(stored.updatedAt, stored.writer, currentRevision, currentWriter))) {
    bookmarkState.items = stored.items
    currentRevision = stored.legacy ? Math.max(Date.now(), currentRevision + 1) : stored.updatedAt
    currentWriter = stored.legacy ? '' : stored.writer
  }
  return { items: bookmarkState.items, revision: currentRevision }
}

function persistNext (scope, items, baseRevision) {
  const next = items.slice(0, MAX_BOOKMARKS)
  const updatedAt = Math.max(Date.now(), baseRevision + 1, currentRevision + 1)
  bookmarkState.scope = scope
  bookmarkState.items = next
  currentRevision = updatedAt
  currentWriter = TAB_ID
  writeScope(scope, next, updatedAt)
  broadcastBookmarks(scope, next, updatedAt)
  return next
}

export function isBookmarked (viewer, post) {
  const key = bookmarkKey(post)
  if (!key) return false
  return bookmarksFor(viewer).some(item => item.key === key)
}

/** Save or remove one post. Returns true when the post is now saved. */
export function toggleBookmark (viewer, post, now = Date.now()) {
  const record = bookmarkRecord(post, now)
  if (!record) return false
  const scope = bookmarkScope(viewer)
  const base = baseForMutation(scope)
  const index = base.items.findIndex(item => item.key === record.key)
  let next
  if (index === -1) {
    next = [record, ...base.items]
  } else {
    next = base.items.filter(item => item.key !== record.key)
  }
  persistNext(scope, next, base.revision)
  return index === -1
}

export function removeBookmark (viewer, keyOrPost) {
  const key = bookmarkKey(keyOrPost)
  if (!key) return false
  const scope = bookmarkScope(viewer)
  const base = baseForMutation(scope)
  const next = base.items.filter(item => item.key !== key)
  if (next.length === base.items.length) return false
  persistNext(scope, next, base.revision)
  return true
}

export function clearBookmarks (viewer) {
  const scope = bookmarkScope(viewer)
  const base = baseForMutation(scope)
  persistNext(scope, [], base.revision)
}
