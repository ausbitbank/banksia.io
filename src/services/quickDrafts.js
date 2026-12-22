// Local, device-only drafts for short posts, comments and replies.
//
// Quick drafts are content-only: only the body text and a timestamp are kept,
// never keys, signatures or account credentials. They live in their own
// localStorage entry (separate from the long-form composer drafts) behind pure
// normalise/read/write helpers so autosave and tests share the same bounded
// behaviour.

import { readStoredJson, storageRemove, storageSetJson } from 'src/utils/storage'

export const QUICK_DRAFT_STORAGE_KEY = 'shorts:quickDrafts:v1'
export const MAX_QUICK_DRAFTS = 24
export const MAX_QUICK_DRAFT_CHARS = 8000
export const MAX_QUICK_DRAFT_SCOPE_CHARS = 160

function browserStorage () {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

function cleanPart (value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-')
}

function cleanKey (value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9._:/-]+/g, '-').slice(0, MAX_QUICK_DRAFT_SCOPE_CHARS)
}

/**
 * Stable storage key for one draft target.
 *
 * Short posts are scoped by account and format; comments and replies by
 * account and the exact parent post/reply being answered. Editing an existing
 * comment gets its own scope so an edit draft can never overwrite a reply
 * draft for the same parent.
 */
export function quickDraftScope ({
  kind = 'short',
  account = '',
  format = '',
  author = '',
  permlink = '',
  parentAuthor = '',
  parentPermlink = '',
  mode = 'create'
} = {}) {
  const user = cleanPart(account) || 'guest'
  if (kind === 'comment') {
    const targetAuthor = cleanPart(author || parentAuthor)
    const targetPermlink = cleanPart(permlink || parentPermlink)
    if (!targetAuthor || !targetPermlink) return ''
    return cleanKey((mode === 'edit' ? 'comment:edit:' : 'comment:') + user + ':' + targetAuthor + '/' + targetPermlink)
  }
  return cleanKey('short:' + user + ':' + (cleanPart(format) || 'unknown'))
}

/** Coerce one stored draft into `{ body, updatedAt }`, or null when empty. */
export function normalizeQuickDraft (raw) {
  const source = typeof raw === 'string' ? { body: raw } : raw
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null
  const text = typeof source.body === 'string' ? source.body : ''
  if (!text.trim()) return null
  const body = text.length > MAX_QUICK_DRAFT_CHARS ? text.slice(0, MAX_QUICK_DRAFT_CHARS) : text
  const time = Number(source.updatedAt)
  return {
    body,
    updatedAt: Number.isFinite(time) && time > 0 ? time : 0
  }
}

/** Coerce the stored map into a bounded `{ [scope]: draft }` object. */
export function normalizeQuickDrafts (raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const entries = []
  for (const [rawKey, rawValue] of Object.entries(source)) {
    const scope = cleanKey(rawKey)
    if (!scope) continue
    const draft = normalizeQuickDraft(rawValue)
    if (!draft) continue
    entries.push([scope, draft])
  }
  entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt)
  const out = {}
  for (const [scope, draft] of entries.slice(0, MAX_QUICK_DRAFTS)) {
    out[scope] = draft
  }
  return out
}

export function readQuickDrafts (storage = browserStorage(), key = QUICK_DRAFT_STORAGE_KEY) {
  return normalizeQuickDrafts(readStoredJson(storage, key, {}))
}

export function writeQuickDrafts (drafts, storage = browserStorage(), key = QUICK_DRAFT_STORAGE_KEY) {
  const normalized = normalizeQuickDrafts(drafts)
  if (!Object.keys(normalized).length) {
    storageRemove(storage, key)
    return {}
  }
  storageSetJson(storage, key, normalized)
  return normalized
}

export function readQuickDraft (scope, { storage = browserStorage(), key = QUICK_DRAFT_STORAGE_KEY } = {}) {
  const scopeKey = cleanKey(scope)
  if (!scopeKey) return null
  return readQuickDrafts(storage, key)[scopeKey] || null
}

export function writeQuickDraft (scope, body, { storage = browserStorage(), key = QUICK_DRAFT_STORAGE_KEY, now = Date.now() } = {}) {
  const scopeKey = cleanKey(scope)
  if (!scopeKey) return null
  const drafts = readQuickDrafts(storage, key)
  const draft = normalizeQuickDraft({ body, updatedAt: now })
  if (!draft) {
    delete drafts[scopeKey]
    writeQuickDrafts(drafts, storage, key)
    return null
  }
  drafts[scopeKey] = draft
  const saved = writeQuickDrafts(drafts, storage, key)
  return saved[scopeKey] || draft
}

export function clearQuickDraft (scope, { storage = browserStorage(), key = QUICK_DRAFT_STORAGE_KEY } = {}) {
  const scopeKey = cleanKey(scope)
  if (!scopeKey) return
  const drafts = readQuickDrafts(storage, key)
  if (!Object.prototype.hasOwnProperty.call(drafts, scopeKey)) return
  delete drafts[scopeKey]
  writeQuickDrafts(drafts, storage, key)
}

export function clearQuickDrafts (storage = browserStorage(), key = QUICK_DRAFT_STORAGE_KEY) {
  storageRemove(storage, key)
}
