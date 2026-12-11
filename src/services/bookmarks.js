// Local-first reading list.
//
// Bookmarks never touch the chain. They are scoped to the account signed in on
// this device (or `guest` for a signed-out reader), stored in localStorage and
// exposed through one reactive snapshot so every card and page updates at once.

import { reactive } from 'vue'
import { ignoreError } from 'src/utils/bestEffort'

const STORAGE_PREFIX = 'banksia.bookmarks.v1:'
const MAX_BOOKMARKS = 500
const GUEST_SCOPE = 'guest'

export const bookmarkState = reactive({
  scope: '',
  items: []
})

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

function readScope (scope) {
  if (typeof localStorage === 'undefined') return []
  try {
    return cleanItems(JSON.parse(localStorage.getItem(storageKey(scope)) || '[]'))
  } catch {
    return []
  }
}

function writeScope (scope, items) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(storageKey(scope), JSON.stringify(items.slice(0, MAX_BOOKMARKS)))
  } catch {
    // A full or blocked store still leaves the in-memory list usable.
    ignoreError()
  }
}

/** Load one viewer's list into the shared snapshot. */
export function setBookmarkScope (viewer) {
  const scope = bookmarkScope(viewer)
  if (bookmarkState.scope === scope) return bookmarkState.items
  const items = readScope(scope)
  bookmarkState.scope = scope
  bookmarkState.items = items
  return items
}

/** The current viewer's list, loading the scope on first use. */
export function bookmarksFor (viewer) {
  setBookmarkScope(viewer)
  return bookmarkState.items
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
  const items = setBookmarkScope(viewer)
  const index = items.findIndex(item => item.key === record.key)
  let next
  if (index === -1) {
    next = [record, ...items].slice(0, MAX_BOOKMARKS)
  } else {
    next = items.filter(item => item.key !== record.key)
  }
  bookmarkState.items = next
  writeScope(bookmarkState.scope, next)
  return index === -1
}

export function removeBookmark (viewer, keyOrPost) {
  const key = bookmarkKey(keyOrPost)
  if (!key) return false
  const items = setBookmarkScope(viewer)
  const next = items.filter(item => item.key !== key)
  if (next.length === items.length) return false
  bookmarkState.items = next
  writeScope(bookmarkState.scope, next)
  return true
}

export function clearBookmarks (viewer) {
  setBookmarkScope(viewer)
  bookmarkState.items = []
  writeScope(bookmarkState.scope, [])
}
