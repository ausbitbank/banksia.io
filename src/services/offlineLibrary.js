// Explicit offline reading library.
//
// Posts are rendered and sanitized on this device, then stored in IndexedDB
// (with a clearly-marked in-memory fallback when IndexedDB cannot be opened).
// Storage is scoped to the signed-in viewer just like bookmarks, and records
// are versioned so older or future formats can be handled honestly.

import { reactive } from 'vue'
import { bookmarkKey, bookmarkScope } from 'src/services/bookmarks'
import { sanitizeRichHtml } from 'src/utils/safeRichHtml'
import { stripTags } from 'src/utils/safeHtml'
import { renderDetailsAware } from 'src/utils/postDetails'
import { ignoreError } from 'src/utils/bestEffort'

export const OFFLINE_RECORD_VERSION = 1
export const OFFLINE_DB_NAME = 'banksia-offline-library'
export const OFFLINE_DB_VERSION = 1

const POSTS_STORE = 'posts'
const BODIES_STORE = 'bodies'

export const OFFLINE_LIMITS = Object.freeze({
  maxPosts: 100,
  maxTotalBytes: 20 * 1024 * 1024,
  maxBodyBytes: 1536 * 1024
})

export class OfflineLibraryError extends Error {
  constructor (code, message) {
    super(message)
    this.name = 'OfflineLibraryError'
    this.code = code
  }
}

export function offlineErrorMessage (error) {
  if (error instanceof OfflineLibraryError) return error.message
  if (isQuotaError(error)) return 'Browser storage is full. Remove some offline copies or free up space, then try again.'
  return 'Offline storage is unavailable right now. Please try again.'
}

export function isQuotaError (error) {
  if (!error) return false
  const name = String(error.name || '')
  return name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    error.code === 22 ||
    error.code === 1014
}

export function normalizeOfflineLimits (limits = {}) {
  const source = limits && typeof limits === 'object' ? limits : {}
  const positive = (value, fallback) => {
    const number = Number(value)
    return Number.isFinite(number) && number >= 1 ? Math.floor(number) : fallback
  }
  return {
    maxPosts: positive(source.maxPosts, OFFLINE_LIMITS.maxPosts),
    maxTotalBytes: positive(source.maxTotalBytes, OFFLINE_LIMITS.maxTotalBytes),
    maxBodyBytes: positive(source.maxBodyBytes, OFFLINE_LIMITS.maxBodyBytes)
  }
}

let textEncoder = null

export function utf8ByteLength (value) {
  const text = String(value ?? '')
  if (!text) return 0
  if (!textEncoder && typeof TextEncoder !== 'undefined') textEncoder = new TextEncoder()
  if (textEncoder) return textEncoder.encode(text).length
  return text.length
}

export function formatOfflineBytes (bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  if (value < 1024) return Math.round(value) + ' B'
  if (value < 1024 * 1024) {
    const kb = value / 1024
    return (kb < 10 ? kb.toFixed(1) : Math.round(kb)) + ' KB'
  }
  return (value / (1024 * 1024)).toFixed(1) + ' MB'
}

function cleanText (value, max) {
  const text = typeof value === 'string' ? value : (value === null || value === undefined ? '' : String(value))
  return stripTags(text)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim()
    .slice(0, max)
}

function normalizeTags (value) {
  const source = Array.isArray(value)
    ? value
    : (typeof value === 'string' ? value.split(/[\s,]+/) : [])
  const out = []
  for (const entry of source) {
    const raw = entry && typeof entry === 'object' ? (entry.name || entry.tag || '') : entry
    const tag = cleanText(raw, 32).toLowerCase().replace(/^#/, '').replace(/\s+/g, '-')
    if (!tag || out.includes(tag)) continue
    out.push(tag)
    if (out.length >= 10) break
  }
  return out
}

export function offlineRecordId (scope, key) {
  return bookmarkScope(scope) + '|' + key
}

export function normalizeOfflineMetadata (record) {
  if (!record || typeof record !== 'object') return null
  const version = record.version === undefined || record.version === null
    ? OFFLINE_RECORD_VERSION
    : Number(record.version)
  if (!Number.isInteger(version) || version < 0 || version > OFFLINE_RECORD_VERSION) return null

  const keyHint = bookmarkKey(record) || bookmarkKey(typeof record.key === 'string' ? record.key : '')
  if (!keyHint) return null
  const split = keyHint.split('/')
  const author = cleanText(record.author || split[0], 64).replace(/^@/, '')
  const permlink = cleanText(record.permlink || split[1], 256)
  const key = bookmarkKey(author, permlink)
  if (!key) return null

  const savedAt = Math.max(0, Number(record.savedAt) || 0)
  const updatedAt = Math.max(savedAt, Number(record.updatedAt) || 0)
  return {
    version: OFFLINE_RECORD_VERSION,
    id: offlineRecordId(record.scope || record.viewer || 'guest', key),
    scope: bookmarkScope(record.scope || record.viewer || 'guest'),
    key,
    author: author.toLowerCase(),
    permlink: permlink.toLowerCase(),
    title: cleanText(record.title, 220) || 'Untitled post',
    created: typeof record.created === 'string' ? record.created.slice(0, 40) : '',
    community: cleanText(record.community_title || record.community, 120),
    tags: normalizeTags(record.tags),
    bodyBytes: Math.max(0, Math.floor(Number(record.bodyBytes) || 0)),
    savedAt,
    updatedAt
  }
}

export function sanitizeOfflineBody (html) {
  if (typeof html !== 'string' || !html.trim()) return ''
  return String(sanitizeRichHtml(html))
}

export function normalizeOfflineRecord (record) {
  const meta = normalizeOfflineMetadata(record)
  if (!meta) return null
  const bodyHtml = sanitizeOfflineBody(record.bodyHtml)
  if (!bodyHtml.trim()) return null
  return {
    ...meta,
    bodyBytes: utf8ByteLength(bodyHtml),
    bodyHtml
  }
}

function metadataFromRecord (record) {
  const { bodyHtml: _bodyHtml, ...metadata } = record
  return metadata
}

let renderHelperPromise = null

function loadRenderHelper () {
  if (!renderHelperPromise) renderHelperPromise = import('@ecency/render-helper')
  return renderHelperPromise
}

/**
 * Render a post body with the site's existing renderer, lift <details> blocks
 * and sanitize the result with the existing DOMPurify allow-list. Returns only
 * a plain string (never TrustedHTML) so it is safe to persist and re-sanitize.
 */
export async function renderOfflineBody (source, { renderPostBody = null, maxBodyBytes = OFFLINE_LIMITS.maxBodyBytes } = {}) {
  const text = typeof source === 'string' ? source : ''
  if (!text.trim()) throw new OfflineLibraryError('empty', 'This post has no readable content to save offline.')
  if (utf8ByteLength(text) > maxBodyBytes) {
    throw new OfflineLibraryError('too-large', `This post is too large to keep offline (limit ${formatOfflineBytes(maxBodyBytes)}).`)
  }
  let render = renderPostBody
  if (typeof render !== 'function') {
    try {
      const helper = await loadRenderHelper()
      render = helper.renderPostBody
    } catch {
      throw new OfflineLibraryError('render', 'The post renderer could not be loaded. Try saving again while online.')
    }
  }
  if (typeof render !== 'function') {
    throw new OfflineLibraryError('render', 'The post renderer could not be loaded. Try saving again while online.')
  }
  let html
  try {
    html = renderDetailsAware(text, input => render(input, false, false))
  } catch {
    throw new OfflineLibraryError('render', 'This post could not be prepared for offline reading.')
  }
  const safe = sanitizeOfflineBody(String(html || '')
    .replace(/<h1(\s[^>]*)?>/gi, '<h2$1>')
    .replace(/<\/h1>/gi, '</h2>'))
  if (!safe.trim()) throw new OfflineLibraryError('empty', 'This post has no readable content to save offline.')
  const bytes = utf8ByteLength(safe)
  if (bytes > maxBodyBytes) {
    throw new OfflineLibraryError('too-large', `This post is too large to keep offline (limit ${formatOfflineBytes(maxBodyBytes)}).`)
  }
  return safe
}

export async function prepareOfflineRecord (post, { viewer = '', now = Date.now(), renderPostBody = null, limits = OFFLINE_LIMITS } = {}) {
  if (!post || typeof post !== 'object') {
    throw new OfflineLibraryError('invalid', 'Only posts can be saved offline.')
  }
  const key = bookmarkKey(post)
  if (!key) throw new OfflineLibraryError('invalid', 'Only posts with an author and permlink can be saved offline.')
  const effective = normalizeOfflineLimits(limits)
  const maxBody = Math.min(effective.maxBodyBytes, effective.maxTotalBytes)
  const source = typeof post.body === 'string'
    ? post.body
    : (typeof post.bodyHtml === 'string' ? post.bodyHtml : '')
  const bodyHtml = await renderOfflineBody(source, { renderPostBody, maxBodyBytes: maxBody })
  const timestamp = Number(now) || Date.now()
  const meta = normalizeOfflineMetadata({
    version: OFFLINE_RECORD_VERSION,
    scope: viewer,
    author: post.author,
    permlink: post.permlink,
    title: post.title,
    created: post.created,
    community: post.community_title || post.community,
    tags: post.tags,
    bodyBytes: utf8ByteLength(bodyHtml),
    savedAt: timestamp,
    updatedAt: timestamp
  })
  if (!meta) throw new OfflineLibraryError('invalid', 'Only posts with an author and permlink can be saved offline.')
  return { ...meta, bodyHtml }
}

/**
 * Choose oldest copies to evict so the new record stays within the count and
 * byte limits. Pure helper: callers do the actual deletes.
 */
export function planOfflineEvictions (items, incoming, limits = OFFLINE_LIMITS) {
  const effective = normalizeOfflineLimits(limits)
  const incomingBytes = Math.max(0, Number(incoming?.bodyBytes) || 0)
  const maxBody = Math.min(effective.maxBodyBytes, effective.maxTotalBytes)
  if (incomingBytes > maxBody) {
    return { evicted: [], totalBytes: incomingBytes, tooLarge: true }
  }
  const sorted = [...(Array.isArray(items) ? items : [])]
    .sort((a, b) => (Number(a.savedAt) || 0) - (Number(b.savedAt) || 0) || String(a.key || '').localeCompare(String(b.key || '')))
  let total = incomingBytes + sorted.reduce((sum, item) => sum + (Number(item.bodyBytes) || 0), 0)
  let remaining = sorted.length
  const evicted = []
  const takeOldest = () => {
    const victim = sorted.shift()
    if (!victim) return
    remaining -= 1
    evicted.push(victim)
    total -= Number(victim.bodyBytes) || 0
  }
  while (remaining > 0 && remaining + 1 > effective.maxPosts) takeOldest()
  while (remaining > 0 && total > effective.maxTotalBytes) takeOldest()
  return { evicted, totalBytes: total, tooLarge: total > effective.maxTotalBytes }
}

export function createMemoryOfflineAdapter () {
  const metadata = new Map()
  const bodies = new Map()
  const cloneMeta = item => ({ ...item, tags: Array.isArray(item.tags) ? [...item.tags] : [] })
  return {
    async listMetadata (scope) {
      return Array.from(metadata.values())
        .filter(item => item.scope === scope)
        .map(cloneMeta)
    },
    async get (id) {
      const meta = metadata.get(id)
      const bodyHtml = bodies.get(id)
      if (!meta || typeof bodyHtml !== 'string') return null
      return { ...cloneMeta(meta), bodyHtml }
    },
    async put (record) {
      const { bodyHtml, ...meta } = record
      metadata.set(record.id, cloneMeta(meta))
      bodies.set(record.id, bodyHtml)
    },
    async delete (id) {
      metadata.delete(id)
      bodies.delete(id)
    },
    async clear (scope) {
      const ids = []
      for (const [id, meta] of metadata) {
        if (meta.scope === scope) ids.push(id)
      }
      for (const id of ids) {
        metadata.delete(id)
        bodies.delete(id)
      }
    }
  }
}

function requestResult (request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Offline storage request failed.'))
  })
}

function transactionDone (transaction) {
  return new Promise((resolve, reject) => {
    let settled = false
    const done = (fn, value) => {
      if (settled) return
      settled = true
      fn(value)
    }
    transaction.oncomplete = () => done(resolve)
    transaction.onerror = () => done(reject, transaction.error || new Error('Offline storage transaction failed.'))
    transaction.onabort = () => done(reject, transaction.error || new Error('Offline storage transaction was aborted.'))
  })
}

export function openOfflineDatabase (indexedDbFactory) {
  return new Promise((resolve, reject) => {
    if (!indexedDbFactory || typeof indexedDbFactory.open !== 'function') {
      reject(new Error('IndexedDB is not available.'))
      return
    }
    let request
    try {
      request = indexedDbFactory.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION)
    } catch {
      reject(new Error('Could not open offline storage.'))
      return
    }
    let settled = false
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      fn(value)
    }
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(POSTS_STORE)) {
        const store = db.createObjectStore(POSTS_STORE, { keyPath: 'id' })
        store.createIndex('scope', 'scope', { unique: false })
      }
      if (!db.objectStoreNames.contains(BODIES_STORE)) {
        db.createObjectStore(BODIES_STORE, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => {
      const db = request.result
      if (settled) {
        try { db.close() } catch { ignoreError() }
        return
      }
      db.onversionchange = () => db.close()
      finish(resolve, db)
    }
    request.onerror = () => finish(reject, request.error || new Error('Could not open offline storage.'))
    request.onblocked = () => finish(reject, new Error('Offline storage is blocked by another tab.'))
  })
}

export function createIndexedDbAdapter (db) {
  return {
    async listMetadata (scope) {
      const tx = db.transaction(POSTS_STORE, 'readonly')
      const index = tx.objectStore(POSTS_STORE).index('scope')
      return requestResult(index.getAll(scope))
    },
    async get (id) {
      const tx = db.transaction([POSTS_STORE, BODIES_STORE], 'readonly')
      const metaRequest = tx.objectStore(POSTS_STORE).get(id)
      const bodyRequest = tx.objectStore(BODIES_STORE).get(id)
      const [meta, body] = await Promise.all([requestResult(metaRequest), requestResult(bodyRequest)])
      if (!meta || !body || typeof body.bodyHtml !== 'string') return null
      return { ...meta, bodyHtml: body.bodyHtml }
    },
    async put (record) {
      const tx = db.transaction([POSTS_STORE, BODIES_STORE], 'readwrite')
      const done = transactionDone(tx)
      const { bodyHtml, ...meta } = record
      tx.objectStore(POSTS_STORE).put(meta)
      tx.objectStore(BODIES_STORE).put({ id: record.id, bodyHtml })
      await done
    },
    async delete (id) {
      const tx = db.transaction([POSTS_STORE, BODIES_STORE], 'readwrite')
      const done = transactionDone(tx)
      tx.objectStore(POSTS_STORE).delete(id)
      tx.objectStore(BODIES_STORE).delete(id)
      await done
    },
    async clear (scope) {
      const tx = db.transaction([POSTS_STORE, BODIES_STORE], 'readwrite')
      const done = transactionDone(tx)
      const posts = tx.objectStore(POSTS_STORE)
      const bodies = tx.objectStore(BODIES_STORE)
      const request = posts.index('scope').openCursor(scope)
      const cursorDone = new Promise((resolve, reject) => {
        request.onerror = () => reject(request.error || new Error('Could not clear offline copies.'))
        request.onsuccess = () => {
          const cursor = request.result
          if (!cursor) {
            resolve()
            return
          }
          const id = cursor.primaryKey
          cursor.delete()
          bodies.delete(id)
          cursor.continue()
        }
      })
      await Promise.all([cursorDone, done])
    }
  }
}

function memoryBackend (warning) {
  return {
    adapter: createMemoryOfflineAdapter(),
    backend: 'memory',
    durable: false,
    warning
  }
}

function createDefaultBackend (indexedDbFactory) {
  if (!indexedDbFactory || typeof indexedDbFactory.open !== 'function') {
    return Promise.resolve(memoryBackend('Offline storage is not available in this browser. Saved copies last until this tab closes.'))
  }
  return openOfflineDatabase(indexedDbFactory)
    .then(db => ({
      adapter: createIndexedDbAdapter(db),
      backend: 'indexeddb',
      durable: true,
      warning: ''
    }))
    .catch(() => memoryBackend('Offline storage could not be opened in this browser. Saved copies last until this tab closes.'))
}

function storageFailure (error) {
  if (error instanceof OfflineLibraryError) return error
  if (isQuotaError(error)) {
    return new OfflineLibraryError('quota', 'Browser storage is full. Remove some offline copies or free up space, then try again.')
  }
  return new OfflineLibraryError('storage', 'Offline storage is unavailable right now. Please try again.')
}

function inputKey (keyOrPost) {
  return bookmarkKey(keyOrPost)
}

export function createOfflineLibrary (options = {}) {
  const limits = normalizeOfflineLimits({ ...OFFLINE_LIMITS, ...(options.limits || {}) })
  const state = reactive({
    scope: '',
    items: [],
    loaded: false,
    loading: false,
    backend: 'unknown',
    durable: true,
    warning: '',
    error: '',
    bytes: 0,
    usage: null,
    quota: null,
    persisted: false
  })

  let backendPromise = null
  let loadToken = 0

  const indexedDbFactory = options.indexedDB !== undefined
    ? options.indexedDB
    : (typeof globalThis !== 'undefined' ? globalThis.indexedDB : null)
  const storageManager = options.storageManager !== undefined
    ? options.storageManager
    : (typeof navigator !== 'undefined' && navigator.storage ? navigator.storage : null)

  function resolveBackend () {
    if (backendPromise) return backendPromise
    if (options.adapter) {
      backendPromise = Promise.resolve({
        adapter: options.adapter,
        backend: options.backend || 'memory',
        durable: options.durable === true,
        warning: typeof options.warning === 'string' ? options.warning : ''
      })
    } else {
      backendPromise = createDefaultBackend(indexedDbFactory)
    }
    return backendPromise
  }

  function applyBackendInfo (resolved) {
    state.backend = resolved.backend
    state.durable = resolved.durable
    state.warning = resolved.warning || ''
  }

  async function updateStorageInfo () {
    let usage = null
    let quota = null
    let persisted = false
    try {
      if (storageManager && typeof storageManager.estimate === 'function') {
        const estimate = await storageManager.estimate()
        if (Number.isFinite(estimate?.usage)) usage = estimate.usage
        if (Number.isFinite(estimate?.quota)) quota = estimate.quota
      }
    } catch {
      ignoreError()
    }
    try {
      if (storageManager && typeof storageManager.persisted === 'function') {
        persisted = (await storageManager.persisted()) === true
      }
    } catch {
      ignoreError()
    }
    state.usage = usage
    state.quota = quota
    state.persisted = persisted
  }

  async function load (viewer) {
    const scope = bookmarkScope(viewer)
    const token = ++loadToken
    if (state.scope !== scope) {
      state.scope = scope
      state.items = []
      state.bytes = 0
      state.loaded = false
    }
    state.loading = true
    state.error = ''
    try {
      const resolved = await resolveBackend()
      const rawItems = await resolved.adapter.listMetadata(scope)
      const items = rawItems
        .map(normalizeOfflineMetadata)
        .filter(Boolean)
        .sort((a, b) => b.savedAt - a.savedAt)
      const bytes = items.reduce((sum, item) => sum + item.bodyBytes, 0)
      if (token !== loadToken) return items
      applyBackendInfo(resolved)
      state.items = items
      state.bytes = bytes
      state.loaded = true
      await updateStorageInfo()
      return items
    } catch (error) {
      if (token === loadToken) {
        state.error = offlineErrorMessage(error)
        state.loaded = true
      }
      return []
    } finally {
      if (token === loadToken) state.loading = false
    }
  }

  async function refreshStatus () {
    const resolved = await resolveBackend()
    applyBackendInfo(resolved)
    await updateStorageInfo()
    return state
  }

  async function save (viewer, post, saveOptions = {}) {
    const scope = bookmarkScope(viewer)
    const now = Number(saveOptions.now) || Date.now()
    const effectiveLimits = normalizeOfflineLimits({ ...limits, ...(saveOptions.limits || {}) })
    const prepared = await prepareOfflineRecord(post, {
      viewer: scope,
      now,
      renderPostBody: saveOptions.renderPostBody || null,
      limits: effectiveLimits
    })
    const maxBody = Math.min(effectiveLimits.maxBodyBytes, effectiveLimits.maxTotalBytes)
    if (prepared.bodyBytes > maxBody) {
      throw new OfflineLibraryError('too-large', `This post is too large to keep offline (limit ${formatOfflineBytes(maxBody)}).`)
    }

    const resolved = await resolveBackend()
    const adapter = resolved.adapter
    applyBackendInfo(resolved)

    let existing
    try {
      existing = (await adapter.listMetadata(scope)).map(normalizeOfflineMetadata).filter(Boolean)
    } catch (error) {
      throw storageFailure(error)
    }
    const previous = existing.find(item => item.key === prepared.key)
    const record = previous
      ? { ...prepared, savedAt: previous.savedAt || prepared.savedAt, updatedAt: now }
      : prepared
    const current = existing.filter(item => item.key !== record.key)
    const plan = planOfflineEvictions(current, record, effectiveLimits)
    if (plan.tooLarge) {
      throw new OfflineLibraryError('too-large', `This post is too large to keep offline (limit ${formatOfflineBytes(maxBody)}).`)
    }

    const removed = []
    const removedIds = new Set()
    let putError = null
    try {
      await adapter.put(record)
    } catch (error) {
      putError = error
    }

    if (putError && isQuotaError(putError)) {
      const backups = []
      const victims = [...current].sort((a, b) => a.savedAt - b.savedAt)
      while (victims.length) {
        const victim = victims.shift()
        if (removedIds.has(victim.id)) continue
        let backup
        try {
          backup = await adapter.get(victim.id)
        } catch {
          backup = null
        }
        if (backup) backups.push(backup)
        try {
          await adapter.delete(victim.id)
        } catch {
          continue
        }
        removedIds.add(victim.id)
        removed.push(victim)
        try {
          await adapter.put(record)
          putError = null
          break
        } catch (error) {
          putError = error
          if (!isQuotaError(error)) break
        }
      }
      if (putError) {
        for (const backup of backups.reverse()) {
          try { await adapter.put(backup) } catch { ignoreError() }
        }
        throw storageFailure(putError)
      }
    } else if (putError) {
      throw storageFailure(putError)
    }

    for (const item of plan.evicted) {
      if (removedIds.has(item.id)) continue
      try {
        await adapter.delete(item.id)
        removedIds.add(item.id)
        removed.push(item)
      } catch {
        ignoreError()
      }
    }

    const metadata = metadataFromRecord(record)
    if (state.scope === scope) {
      const kept = current.filter(item => !removedIds.has(item.id))
      state.items = [metadata, ...kept].sort((a, b) => b.savedAt - a.savedAt)
      state.bytes = state.items.reduce((sum, item) => sum + item.bodyBytes, 0)
      state.loaded = true
      await updateStorageInfo()
    }
    return { record: metadata, evicted: removed }
  }

  async function get (viewer, keyOrPost) {
    const scope = bookmarkScope(viewer)
    const key = inputKey(keyOrPost)
    if (!key) return null
    const resolved = await resolveBackend()
    const raw = await resolved.adapter.get(offlineRecordId(scope, key))
    if (!raw) return null
    return normalizeOfflineRecord(raw)
  }

  async function remove (viewer, keyOrPost) {
    const scope = bookmarkScope(viewer)
    const key = inputKey(keyOrPost)
    if (!key) return false
    const resolved = await resolveBackend()
    const id = offlineRecordId(scope, key)
    try {
      const existing = await resolved.adapter.get(id)
      if (!existing) return false
      await resolved.adapter.delete(id)
    } catch (error) {
      throw storageFailure(error)
    }
    if (state.scope === scope) {
      state.items = state.items.filter(item => item.key !== key)
      state.bytes = state.items.reduce((sum, item) => sum + item.bodyBytes, 0)
      await updateStorageInfo()
    }
    return true
  }

  async function clear (viewer) {
    const scope = bookmarkScope(viewer)
    const resolved = await resolveBackend()
    try {
      await resolved.adapter.clear(scope)
    } catch (error) {
      throw storageFailure(error)
    }
    if (state.scope === scope) {
      state.items = []
      state.bytes = 0
      await updateStorageInfo()
    }
  }

  return {
    state,
    load,
    refreshStatus,
    save,
    get,
    remove,
    clear
  }
}

export const offlineLibrary = createOfflineLibrary()
export const offlineLibraryState = offlineLibrary.state
export const loadOfflineLibrary = (...args) => offlineLibrary.load(...args)
export const refreshOfflineStatus = (...args) => offlineLibrary.refreshStatus(...args)
export const saveOfflinePost = (...args) => offlineLibrary.save(...args)
export const getOfflinePost = (...args) => offlineLibrary.get(...args)
export const removeOfflinePost = (...args) => offlineLibrary.remove(...args)
export const clearOfflinePosts = (...args) => offlineLibrary.clear(...args)
