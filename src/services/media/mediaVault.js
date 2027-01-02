// Creator media & rights vault.
//
// Originals live as Blobs in IndexedDB (never base64 in localStorage) alongside
// a versioned metadata record with alt text, credit, licence and usage notes.
// Every operation accepts an optional storage adapter so tests can use the
// in-memory adapter; the browser default opens the IndexedDB stores lazily.
//
// Deletion, manifest import preview and metadata repair are explicit: nothing
// is auto-published, auto-signed or uploaded anywhere.

import { safeExternalUrl } from 'src/utils/safeUrl'
import { sanitizeTag } from 'src/utils/hiveTag'
import { csvCell } from 'src/utils/csv'

export const MEDIA_RECORD_VERSION = 1
export const MEDIA_DB_NAME = 'banksia-media-vault'
export const MEDIA_DB_VERSION = 1

export const MEDIA_LIMITS = Object.freeze({
  maxFileBytes: 25 * 1024 * 1024,
  maxTotalBytes: 250 * 1024 * 1024,
  maxRecords: 500
})

import { t } from '../../i18n'

export const MEDIA_MANIFEST_TYPE = 'banksia-media-rights-manifest'
export const MEDIA_LICENSE_PRESETS = Object.freeze([
  { value: 'CC BY 4.0', get label () { return t('mediaVault.license.ccBy4') }, url: 'https://creativecommons.org/licenses/by/4.0/' },
  { value: 'CC BY-SA 4.0', get label () { return t('mediaVault.license.ccBySa4') }, url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  { value: 'CC BY-ND 4.0', get label () { return t('mediaVault.license.ccByNd4') }, url: 'https://creativecommons.org/licenses/by-nd/4.0/' },
  { value: 'CC BY-NC 4.0', get label () { return t('mediaVault.license.ccByNc4') }, url: 'https://creativecommons.org/licenses/by-nc/4.0/' },
  { value: 'CC BY-NC-SA 4.0', get label () { return t('mediaVault.license.ccByNcSa4') }, url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/' },
  { value: 'CC0 1.0', get label () { return t('mediaVault.license.cc0') }, url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  { value: 'All rights reserved', get label () { return t('mediaVault.license.allRightsReserved') }, url: '' }
])

const META_STORE = 'metadata'
const BLOBS_STORE = 'blobs'

export const MAX_FILENAME_CHARS = 255
export const MAX_ALT_CHARS = 500
export const MAX_CREDIT_CHARS = 200
export const MAX_LICENSE_CHARS = 120
export const MAX_URL_CHARS = 2000
export const MAX_NOTES_CHARS = 2000
export const MAX_TAGS = 20
export const MAX_USAGES = 100
export const MAX_USAGE_NOTE_CHARS = 500

const MANIFEST_COLUMNS = [
  'id',
  'filename',
  'mime',
  'size',
  'sha256',
  'width',
  'height',
  'alt',
  'credit',
  'license',
  'licenseUrl',
  'sourceUrl',
  'notes',
  'tags',
  'usages',
  'createdAt',
  'updatedAt',
  'version'
]

const EDITABLE_FIELDS = [
  'filename',
  'alt',
  'credit',
  'license',
  'licenseUrl',
  'sourceUrl',
  'notes',
  'tags',
  'usages',
  'width',
  'height'
]

const MIME_ALIASES = {
  'image/jpg': 'image/jpeg',
  'audio/mp3': 'audio/mpeg',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/x-flac': 'audio/flac'
}

const SUPPORTED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'image/avif',
  'image/bmp',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
  'audio/flac',
  'audio/aac',
  'audio/mp4',
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'application/pdf'
])

const EXTENSION_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.ogv': 'video/ogg',
  '.mov': 'video/quicktime',
  '.pdf': 'application/pdf'
}

const REJECTED_EXTENSIONS = /\.(?:heic|heif)$/i
const HASH_RE = /^[a-f0-9]{64}$/

export class MediaVaultError extends Error {
  constructor (code, message) {
    super(message)
    this.name = 'MediaVaultError'
    this.code = code
  }
}

export function isQuotaError (error) {
  if (!error) return false
  const name = String(error.name || '')
  return name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    error.code === 22 ||
    error.code === 1014
}

export function mediaErrorMessage (error) {
  if (error instanceof MediaVaultError) return error.message
  if (isQuotaError(error)) {
    return t('mediaVault.error.storageFull')
  }
  return t('mediaVault.error.storageUnavailable')
}

export function normalizeMediaLimits (limits = {}) {
  const source = limits && typeof limits === 'object' ? limits : {}
  const positive = (value, fallback) => {
    const number = Number(value)
    return Number.isFinite(number) && number >= 1 ? Math.floor(number) : fallback
  }
  return {
    maxFileBytes: positive(source.maxFileBytes, MEDIA_LIMITS.maxFileBytes),
    maxTotalBytes: positive(source.maxTotalBytes, MEDIA_LIMITS.maxTotalBytes),
    maxRecords: positive(source.maxRecords, MEDIA_LIMITS.maxRecords)
  }
}

export function formatMediaBytes (bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  if (value < 1024) return Math.round(value) + ' B'
  if (value < 1024 * 1024) {
    const kb = value / 1024
    return (kb < 10 ? kb.toFixed(1) : Math.round(kb)) + ' KB'
  }
  return (value / (1024 * 1024)).toFixed(1) + ' MB'
}

function cleanInline (value, max = 500) {
  if (value === null || value === undefined) return ''
  return String(value)
    .replace(/\u00a0/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function cleanMultiline (value, max = MAX_NOTES_CHARS) {
  if (value === null || value === undefined) return ''
  return String(value)
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim()
    .slice(0, max)
}

function positiveInt (value) {
  const number = Math.floor(Number(value))
  return Number.isFinite(number) && number > 0 ? number : 0
}

function timestamp (value, fallback = 0) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback
}

function optionNow (value) {
  return timestamp(value, Date.now())
}

function normalizeMime (value) {
  const raw = cleanInline(value, 100).toLowerCase()
  return MIME_ALIASES[raw] || raw
}

function normalizeUrl (value) {
  const text = cleanInline(value, MAX_URL_CHARS)
  return text ? (safeExternalUrl(text) || '') : ''
}

function normalizeHash (value) {
  const text = cleanInline(value, 128).toLowerCase()
  return HASH_RE.test(text) ? text : ''
}

function normalizeTags (value) {
  const source = Array.isArray(value)
    ? value
    : (typeof value === 'string' ? value.split(/[\s,]+/) : [])
  const out = []
  for (const entry of source) {
    const raw = entry && typeof entry === 'object' ? (entry.name || entry.tag || '') : entry
    const tag = sanitizeTag(raw)
    if (!tag || out.includes(tag)) continue
    out.push(tag)
    if (out.length >= MAX_TAGS) break
  }
  return out
}

function normalizeUsage (entry, fallbackNow, { strict = false } = {}) {
  if (entry === null || entry === undefined) {
    if (strict) throw new MediaVaultError('invalid', 'Add a note or URL for where this media is used.')
    return null
  }
  if (typeof entry === 'string') {
    const note = cleanInline(entry, MAX_USAGE_NOTE_CHARS)
    if (!note) {
      if (strict) throw new MediaVaultError('invalid', 'Add a note or URL for where this media is used.')
      return null
    }
    return { note, addedAt: fallbackNow }
  }
  if (typeof entry !== 'object' || Array.isArray(entry)) {
    if (strict) throw new MediaVaultError('invalid', 'A usage entry needs a note or URL.')
    return null
  }
  const rawUrl = cleanInline(entry.url, MAX_URL_CHARS)
  const url = rawUrl ? safeExternalUrl(rawUrl) : ''
  if (strict && rawUrl && !url) {
    throw new MediaVaultError('invalid', 'Usage URLs must be http(s) links.')
  }
  const note = cleanInline(entry.note, MAX_USAGE_NOTE_CHARS)
  if (!url && !note) {
    if (strict) throw new MediaVaultError('invalid', 'Add a note or URL for where this media is used.')
    return null
  }
  const addedAt = timestamp(entry.addedAt, fallbackNow) || fallbackNow
  const usage = { note, addedAt }
  if (url) usage.url = url
  return usage
}

function normalizeUsages (value, fallbackNow) {
  if (!Array.isArray(value)) return []
  const out = []
  for (const entry of value) {
    const usage = normalizeUsage(entry, fallbackNow)
    if (!usage) continue
    out.push(usage)
    if (out.length >= MAX_USAGES) break
  }
  return out
}

function extensionType (name) {
  const match = String(name || '').match(/\.[a-z0-9]+$/i)
  if (!match) return ''
  return EXTENSION_TYPES[match[0].toLowerCase()] || ''
}

/**
 * Normalise one metadata record. Returns null for non-objects, missing ids or
 * unsupported record versions so corrupt imports cannot masquerade as valid.
 */
export function normalizeMediaMetadata (record, options = {}) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null
  const rawVersion = record.version
  const version = rawVersion === undefined || rawVersion === null || rawVersion === ''
    ? MEDIA_RECORD_VERSION
    : Number(rawVersion)
  if (!Number.isInteger(version) || version !== MEDIA_RECORD_VERSION) return null

  const id = cleanInline(record.id, 80)
  if (!id) return null

  const now = optionNow(options.now)
  const createdAt = timestamp(record.createdAt, now) || now
  const updatedAt = Math.max(createdAt, timestamp(record.updatedAt, createdAt) || createdAt)
  const meta = {
    version: MEDIA_RECORD_VERSION,
    id,
    filename: cleanInline(record.filename, MAX_FILENAME_CHARS) || 'untitled',
    mime: normalizeMime(record.mime) || 'application/octet-stream',
    size: Math.max(0, Math.floor(Number(record.size) || 0)),
    sha256: normalizeHash(record.sha256),
    alt: cleanInline(record.alt, MAX_ALT_CHARS),
    credit: cleanInline(record.credit, MAX_CREDIT_CHARS),
    license: cleanInline(record.license, MAX_LICENSE_CHARS),
    licenseUrl: normalizeUrl(record.licenseUrl),
    sourceUrl: normalizeUrl(record.sourceUrl),
    notes: cleanMultiline(record.notes, MAX_NOTES_CHARS),
    createdAt,
    updatedAt,
    tags: normalizeTags(record.tags),
    usages: normalizeUsages(record.usages, now)
  }
  const width = positiveInt(record.width)
  const height = positiveInt(record.height)
  if (width) meta.width = width
  if (height) meta.height = height
  return meta
}

function recordVersionInfo (record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return { version: null, explicit: false, supported: false }
  }
  const rawVersion = record.version
  if (rawVersion === undefined || rawVersion === null || rawVersion === '') {
    return { version: MEDIA_RECORD_VERSION, explicit: false, supported: true }
  }
  const version = Number(rawVersion)
  return {
    version: Number.isFinite(version) ? version : rawVersion,
    explicit: true,
    supported: Number.isInteger(version) && version === MEDIA_RECORD_VERSION
  }
}

function salvageMediaRecord (record, now) {
  const source = record && typeof record === 'object' && !Array.isArray(record) ? record : {}
  const id = cleanInline(source.id, 80)
  const normalized = normalizeMediaMetadata({
    ...source,
    version: MEDIA_RECORD_VERSION,
    id: id || 'broken-record'
  }, { now })
  if (normalized) normalized.id = id
  return normalized
}

function mediaRecordProblems (record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return ['Record is not a metadata object.']
  }
  const problems = []
  if (!cleanInline(record.id, 80)) problems.push('Record id is missing.')
  if (!cleanInline(record.filename, MAX_FILENAME_CHARS)) problems.push('Filename is missing.')
  const mime = normalizeMime(record.mime)
  if (!mime || mime === 'application/octet-stream' || !SUPPORTED_MIME_TYPES.has(mime)) {
    problems.push('MIME type is missing or unsupported.')
  }
  const size = Number(record.size)
  if (!Number.isFinite(size) || size <= 0) problems.push('Original file size is missing or invalid.')
  const hash = cleanInline(record.sha256, 128).toLowerCase()
  if (!HASH_RE.test(hash)) problems.push('SHA-256 hash is missing or invalid.')
  return problems
}

/**
 * Inspect a raw stored record. Valid records are returned normalised; corrupt
 * or future-version records are preserved as fallback records with an explicit
 * `broken` or `unsupported` status so they never disappear from the vault,
 * audit or repair UI.
 */
function inspectMediaRecord (record, options = {}) {
  const now = optionNow(options.now)
  const versionInfo = recordVersionInfo(record)
  const meta = normalizeMediaMetadata(record, { now })
  const version = versionInfo.version ?? MEDIA_RECORD_VERSION
  const status = versionInfo.explicit && !versionInfo.supported ? 'unsupported' : 'broken'

  if (meta) {
    const problems = status === 'unsupported'
      ? [`Record version ${version} is not supported by this app.`]
      : mediaRecordProblems(record)
    if (!problems.length) return { status: 'valid', record: meta, raw: record }
    return {
      status,
      record: { ...meta, version, status, problems, raw: record },
      raw: record
    }
  }

  const fallback = salvageMediaRecord(record, now)
  if (!fallback) return { status, record: null, raw: record }
  fallback.version = version
  fallback.status = status
  const problems = status === 'unsupported'
    ? [`Record version ${version} is not supported by this app.`]
    : (mediaRecordProblems(record).length
        ? mediaRecordProblems(record)
        : ['Record metadata is damaged.'])
  fallback.problems = problems
  fallback.raw = record
  return { status, record: fallback, raw: record }
}

export function validateMediaFile (file, options = {}) {
  const maxFileBytes = Number(options.maxFileBytes) >= 1
    ? Math.floor(Number(options.maxFileBytes))
    : MEDIA_LIMITS.maxFileBytes
  if (!file || typeof file !== 'object') {
    return { ok: false, code: 'invalid', error: 'Choose a file to add.' }
  }
  const name = cleanInline(file.name, MAX_FILENAME_CHARS) || ''
  const declaredType = normalizeMime(file.type)
  if (REJECTED_EXTENSIONS.test(name) || /hei[cf]/.test(declaredType)) {
    return { ok: false, code: 'unsupported', error: 'HEIC/HEIF files are not supported. Convert them to JPEG or PNG before adding.' }
  }
  let mime = declaredType
  if (!mime || mime === 'application/octet-stream') mime = extensionType(name)
  if (!mime || !SUPPORTED_MIME_TYPES.has(mime)) {
    return { ok: false, code: 'unsupported', error: 'That file type is not supported. Add an image, audio, video or PDF original.' }
  }
  const size = Number(file.size)
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, code: 'empty', error: 'That file is empty. Choose a non-empty original.' }
  }
  if (size > maxFileBytes) {
    return { ok: false, code: 'too-large', error: 'Files are limited to ' + formatMediaBytes(maxFileBytes) + '.' }
  }
  return { ok: true, mime, size: Math.floor(size), name: name || 'untitled' }
}

async function readFileBytes (file) {
  if (!file || typeof file !== 'object') {
    throw new MediaVaultError('invalid', 'Choose a file to add.')
  }
  if (typeof file.arrayBuffer === 'function') {
    try {
      return new Uint8Array(await file.arrayBuffer())
    } catch {
      throw new MediaVaultError('read', 'That file could not be read in this browser.')
    }
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        if (reader.result instanceof ArrayBuffer) resolve(new Uint8Array(reader.result))
        else reject(new MediaVaultError('read', 'That file could not be read in this browser.'))
      }
      reader.onerror = () => reject(new MediaVaultError('read', 'That file could not be read in this browser.'))
      try {
        reader.readAsArrayBuffer(file)
      } catch {
        reject(new MediaVaultError('read', 'That file could not be read in this browser.'))
      }
    })
  }
  throw new MediaVaultError('read', 'That file could not be read in this browser.')
}

/**
 * SHA-256 hex digest via WebCrypto. Accepts a File/Blob, bytes or a string.
 */
export async function computeFileHash (input) {
  let bytes
  if (typeof input === 'string') {
    bytes = new TextEncoder().encode(input)
  } else if (input instanceof ArrayBuffer) {
    bytes = new Uint8Array(input)
  } else if (ArrayBuffer.isView(input)) {
    bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  } else if (input && typeof input === 'object' && (typeof input.arrayBuffer === 'function' || typeof input.size === 'number')) {
    bytes = await readFileBytes(input)
  } else {
    throw new MediaVaultError('invalid', 'Choose a file to hash.')
  }
  const subtle = globalThis.crypto && globalThis.crypto.subtle
  if (!subtle || typeof subtle.digest !== 'function') {
    throw new MediaVaultError('crypto', 'SHA-256 is not available in this browser.')
  }
  let digest
  try {
    digest = await subtle.digest('SHA-256', bytes)
  } catch {
    throw new MediaVaultError('crypto', 'SHA-256 could not be computed for this file.')
  }
  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')
}

function newMediaId (now = Date.now()) {
  const random = Math.random().toString(36).slice(2, 10)
  return 'media-' + now.toString(36) + '-' + random
}

function applyEditablePatch (record, patch) {
  const next = {
    ...record,
    tags: Array.isArray(record.tags) ? [...record.tags] : [],
    usages: Array.isArray(record.usages) ? record.usages.map(usage => ({ ...usage })) : []
  }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return next
  for (const field of EDITABLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(patch, field)) next[field] = patch[field]
  }
  return next
}

/**
 * Apply an explicit patch to a metadata record without touching the blob.
 * Missing rights fields stay empty: this helper never invents alt, credit or
 * a licence on the creator's behalf. Missing identity fields (mime, size,
 * sha256) can only be filled when the current record has none, or when
 * `options.replaceOriginal` explicitly allows a re-imported original's
 * identity to replace them.
 */
export function repairMediaMetadata (record, patch = {}, options = {}) {
  const now = optionNow(options.now)
  const current = normalizeMediaMetadata(record, { now })
  if (!current) return null
  const source = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {}
  const replaceOriginal = options && options.replaceOriginal === true
  const merged = applyEditablePatch(current, source)

  const nextMime = normalizeMime(source.mime)
  if (
    nextMime &&
    SUPPORTED_MIME_TYPES.has(nextMime) &&
    (replaceOriginal || current.mime === 'application/octet-stream')
  ) {
    merged.mime = nextMime
  }
  const nextSize = Number(source.size)
  if (
    Number.isFinite(nextSize) &&
    nextSize > 0 &&
    (replaceOriginal || current.size <= 0)
  ) {
    merged.size = Math.floor(nextSize)
  }
  const nextHash = normalizeHash(source.sha256)
  if (nextHash && (replaceOriginal || !HASH_RE.test(current.sha256))) {
    merged.sha256 = nextHash
  }
  const nextFilename = cleanInline(source.filename, MAX_FILENAME_CHARS)
  if (nextFilename && (replaceOriginal || !cleanInline(current.filename, MAX_FILENAME_CHARS) || current.filename === 'untitled')) {
    merged.filename = nextFilename
  }

  const hasPatch = Object.keys(source).some(key =>
    EDITABLE_FIELDS.includes(key) ||
    ['mime', 'size', 'sha256'].includes(key)
  )
  return normalizeMediaMetadata({
    ...merged,
    version: MEDIA_RECORD_VERSION,
    id: current.id,
    createdAt: current.createdAt,
    updatedAt: hasPatch ? now : current.updatedAt
  }, { now })
}

export function createMemoryMediaAdapter () {
  const metadata = new Map()
  const blobs = new Map()
  const cloneMeta = item => ({
    ...item,
    tags: Array.isArray(item.tags) ? [...item.tags] : [],
    usages: Array.isArray(item.usages) ? item.usages.map(usage => ({ ...usage })) : []
  })
  return {
    async list () {
      return Array.from(metadata.values()).map(cloneMeta)
    },
    async get (id) {
      const meta = metadata.get(id)
      if (!meta) return null
      return { metadata: cloneMeta(meta), blob: blobs.has(id) ? blobs.get(id) : null }
    },
    async put (record, blob) {
      const copy = cloneMeta(record)
      metadata.set(copy.id, copy)
      if (blob !== undefined) blobs.set(copy.id, blob)
    },
    async delete (id) {
      const existed = metadata.has(id) || blobs.has(id)
      metadata.delete(id)
      blobs.delete(id)
      return existed
    }
  }
}

function requestResult (request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Media vault storage request failed.'))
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
    transaction.onerror = () => done(reject, transaction.error || new Error('Media vault storage transaction failed.'))
    transaction.onabort = () => done(reject, transaction.error || new Error('Media vault storage transaction was aborted.'))
  })
}

export function openMediaDatabase (indexedDbFactory) {
  return new Promise((resolve, reject) => {
    if (!indexedDbFactory || typeof indexedDbFactory.open !== 'function') {
      reject(new MediaVaultError('storage', 'Media vault storage is unavailable in this browser.'))
      return
    }
    let request
    try {
      request = indexedDbFactory.open(MEDIA_DB_NAME, MEDIA_DB_VERSION)
    } catch {
      reject(new MediaVaultError('storage', 'Media vault storage could not be opened.'))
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
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(BLOBS_STORE)) {
        db.createObjectStore(BLOBS_STORE)
      }
    }
    request.onsuccess = () => {
      const db = request.result
      if (settled) {
        try { db.close() } catch { /* already closing */ }
        return
      }
      db.onversionchange = () => db.close()
      finish(resolve, db)
    }
    request.onerror = () => finish(reject, request.error || new MediaVaultError('storage', 'Media vault storage could not be opened.'))
    request.onblocked = () => finish(reject, new MediaVaultError('storage', 'Media vault storage is blocked by another tab.'))
  })
}

export function createIndexedDbMediaAdapter (db) {
  return {
    async list () {
      const tx = db.transaction(META_STORE, 'readonly')
      return requestResult(tx.objectStore(META_STORE).getAll())
    },
    async get (id) {
      const tx = db.transaction([META_STORE, BLOBS_STORE], 'readonly')
      const metaRequest = tx.objectStore(META_STORE).get(id)
      const blobRequest = tx.objectStore(BLOBS_STORE).get(id)
      const [metadata, blob] = await Promise.all([requestResult(metaRequest), requestResult(blobRequest)])
      if (!metadata) return null
      return { metadata, blob: blob === undefined ? null : blob }
    },
    async put (metadata, blob) {
      if (blob === undefined) {
        const tx = db.transaction(META_STORE, 'readwrite')
        const done = transactionDone(tx)
        tx.objectStore(META_STORE).put(metadata)
        await done
        return
      }
      const tx = db.transaction([META_STORE, BLOBS_STORE], 'readwrite')
      const done = transactionDone(tx)
      tx.objectStore(META_STORE).put(metadata)
      tx.objectStore(BLOBS_STORE).put(blob, metadata.id)
      await done
    },
    async delete (id) {
      const tx = db.transaction([META_STORE, BLOBS_STORE], 'readwrite')
      const done = transactionDone(tx)
      tx.objectStore(META_STORE).delete(id)
      tx.objectStore(BLOBS_STORE).delete(id)
      await done
      return true
    }
  }
}

function isAdapter (value) {
  return Boolean(value && typeof value === 'object' &&
    typeof value.list === 'function' &&
    typeof value.get === 'function' &&
    typeof value.put === 'function' &&
    typeof value.delete === 'function')
}

function resolveOptions (value) {
  if (isAdapter(value)) return { adapter: value }
  if (!value || typeof value !== 'object') return {}
  return { ...value }
}

function storageFailure (error) {
  if (error instanceof MediaVaultError) return error
  if (isQuotaError(error)) {
    return new MediaVaultError('quota', t('mediaVault.error.storageFull'))
  }
  return new MediaVaultError('storage', t('mediaVault.error.storageUnavailable'))
}

let defaultAdapterPromise = null

function defaultAdapter () {
  if (!defaultAdapterPromise) {
    const factory = typeof globalThis !== 'undefined' ? globalThis.indexedDB : null
    defaultAdapterPromise = openMediaDatabase(factory)
      .then(db => createIndexedDbMediaAdapter(db))
      .catch(error => {
        defaultAdapterPromise = null
        throw storageFailure(error)
      })
  }
  return defaultAdapterPromise
}

async function resolveAdapter (options = {}) {
  if (options.adapter !== undefined && options.adapter !== null) {
    if (!isAdapter(options.adapter)) {
      throw new MediaVaultError('invalid', 'The media storage adapter is not valid.')
    }
    return options.adapter
  }
  return defaultAdapter()
}

async function listRaw (adapter) {
  try {
    const items = await adapter.list()
    return Array.isArray(items) ? items : []
  } catch (error) {
    throw storageFailure(error)
  }
}

async function getRaw (adapter, id) {
  try {
    return await adapter.get(id)
  } catch (error) {
    throw storageFailure(error)
  }
}

async function putRaw (adapter, metadata, blob) {
  try {
    if (blob === undefined) await adapter.put(metadata)
    else await adapter.put(metadata, blob)
  } catch (error) {
    throw storageFailure(error)
  }
}

function cleanId (value) {
  return cleanInline(value, 80)
}

async function loadExistingMetadata (adapter, id, now) {
  const raw = await getRaw(adapter, id)
  if (!raw) {
    throw new MediaVaultError('not-found', 'That media item is no longer in the vault.')
  }
  const meta = normalizeMediaMetadata(raw.metadata || raw, { now })
  if (!meta) {
    throw new MediaVaultError('invalid', 'This media metadata is damaged and needs an explicit repair before it can be edited.')
  }
  return meta
}

/**
 * Store one original file and its metadata.
 *
 * Returns `{ record, duplicateOf, warnings }`. A matching SHA-256 is reported
 * as a warning (and the explicit duplicate-hash audit issue) rather than
 * silently discarding the creator's file.
 */
export async function addMedia (file, metadata = {}, rawOptions = {}) {
  const options = resolveOptions(rawOptions)
  const now = optionNow(options.now)
  const limits = normalizeMediaLimits({ ...MEDIA_LIMITS, ...(options.limits || {}) })
  const validation = validateMediaFile(file, { maxFileBytes: limits.maxFileBytes })
  if (!validation.ok) throw new MediaVaultError(validation.code, validation.error)

  const sha256 = await computeFileHash(file)
  const adapter = await resolveAdapter(options)
  const existingRaw = await listRaw(adapter)
  const existingEntries = existingRaw.map(item => inspectMediaRecord(item, { now }))
  const existing = existingEntries
    .map(entry => entry.status === 'valid' ? entry.record : null)
    .filter(Boolean)

  if (existingRaw.length >= limits.maxRecords) {
    throw new MediaVaultError('limit', `The vault holds at most ${limits.maxRecords} originals. Delete an original before adding another.`)
  }
  const usedBytes = existingEntries.reduce((sum, entry) => {
    const size = entry.record ? Number(entry.record.size) : 0
    return sum + (Number.isFinite(size) && size > 0 ? size : 0)
  }, 0)
  if (usedBytes + validation.size > limits.maxTotalBytes) {
    throw new MediaVaultError('quota', `Adding this file would exceed the ${formatMediaBytes(limits.maxTotalBytes)} vault quota. Delete an original before adding more.`)
  }

  const input = metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : {}
  const record = normalizeMediaMetadata({
    ...input,
    version: MEDIA_RECORD_VERSION,
    id: newMediaId(now),
    filename: input.filename || validation.name || 'untitled',
    mime: validation.mime,
    size: validation.size,
    sha256,
    createdAt: now,
    updatedAt: now
  }, { now })
  if (!record) throw new MediaVaultError('invalid', 'The media metadata could not be prepared.')

  await putRaw(adapter, record, file)

  const duplicate = sha256 ? existing.find(item => item.sha256 === sha256) : null
  const warnings = duplicate
    ? [`This file has the same SHA-256 as "${duplicate.filename}" already in the vault.`]
    : []
  return { record, duplicateOf: duplicate ? duplicate.id : null, warnings }
}

export async function listMedia (rawOptions = {}) {
  const options = resolveOptions(rawOptions)
  const adapter = await resolveAdapter(options)
  const rawItems = await listRaw(adapter)
  return rawItems
    .map(item => inspectMediaRecord(item).record)
    .filter(Boolean)
    .sort((a, b) =>
      (b.createdAt - a.createdAt) ||
      (b.updatedAt - a.updatedAt) ||
      a.filename.localeCompare(b.filename) ||
      a.id.localeCompare(b.id))
}

export async function getMedia (id, rawOptions = {}) {
  const options = resolveOptions(rawOptions)
  const mediaId = cleanId(id)
  if (!mediaId) return null
  const adapter = await resolveAdapter(options)
  const raw = await getRaw(adapter, mediaId)
  if (!raw) return null
  const inspected = inspectMediaRecord(raw.metadata || raw)
  if (!inspected.record) return null
  return { ...inspected.record, blob: raw.blob || null }
}

export async function updateMediaMetadata (id, patch = {}, rawOptions = {}) {
  const options = resolveOptions(rawOptions)
  const now = optionNow(options.now)
  const mediaId = cleanId(id)
  if (!mediaId) throw new MediaVaultError('invalid', 'A media id is required.')
  const adapter = await resolveAdapter(options)
  const current = await loadExistingMetadata(adapter, mediaId, now)
  const merged = applyEditablePatch(current, patch)
  const next = normalizeMediaMetadata({
    ...merged,
    version: MEDIA_RECORD_VERSION,
    id: current.id,
    mime: current.mime,
    size: current.size,
    sha256: current.sha256,
    createdAt: current.createdAt,
    updatedAt: now
  }, { now })
  if (!next) throw new MediaVaultError('invalid', 'The media metadata could not be saved.')
  await putRaw(adapter, next)
  return next
}

/**
 * Explicitly repair a stored metadata record in place. Corrupt current-version
 * records can be rebuilt from a patch (and optionally a re-imported original
 * blob); future-version records fail closed instead of being downgraded.
 */
export async function repairStoredMediaMetadata (id, patch = {}, rawOptions = {}) {
  const options = resolveOptions(rawOptions)
  const now = optionNow(options.now)
  const mediaId = cleanId(id)
  if (!mediaId) throw new MediaVaultError('invalid', 'A media id is required to repair this record.')
  const adapter = await resolveAdapter(options)
  const raw = await getRaw(adapter, mediaId)
  if (!raw) throw new MediaVaultError('not-found', 'That media item is no longer in the vault.')
  const current = raw.metadata || raw
  const original = options.file || options.blob
  let filePatch = patch
  let replaceOriginal = options.replaceOriginal === true
  if (options.file) {
    const limits = normalizeMediaLimits({ ...MEDIA_LIMITS, ...(options.limits || {}) })
    const validation = validateMediaFile(options.file, { maxFileBytes: limits.maxFileBytes })
    if (!validation.ok) throw new MediaVaultError(validation.code, validation.error)
    const sha256 = await computeFileHash(options.file)
    filePatch = {
      ...(patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {}),
      filename: (patch && patch.filename) || validation.name || 'untitled',
      mime: validation.mime,
      size: validation.size,
      sha256
    }
    replaceOriginal = true
  }
  const repaired = repairMediaMetadata(current, filePatch, { now, replaceOriginal })
  if (!repaired) {
    throw new MediaVaultError('invalid', 'This media record uses an unsupported version and cannot be repaired in place. Delete or replace it instead.')
  }
  const remaining = mediaRecordProblems(repaired)
  if (remaining.length) {
    throw new MediaVaultError('invalid', `Re-import the original file to restore this record (${remaining.join(' ')}).`)
  }
  if (original === undefined) await putRaw(adapter, repaired)
  else await putRaw(adapter, repaired, original)
  return repaired
}

export async function deleteMedia (id, rawOptions = {}) {
  const options = resolveOptions(rawOptions)
  const mediaId = cleanId(id)
  if (!mediaId) return false
  const adapter = await resolveAdapter(options)
  const existing = await getRaw(adapter, mediaId)
  if (!existing) return false
  try {
    await adapter.delete(mediaId)
  } catch (error) {
    throw storageFailure(error)
  }
  return true
}

export async function addUsage (id, usage = {}, rawOptions = {}) {
  const options = resolveOptions(rawOptions)
  const now = optionNow(options.now)
  const mediaId = cleanId(id)
  if (!mediaId) throw new MediaVaultError('invalid', 'A media id is required.')
  const adapter = await resolveAdapter(options)
  const current = await loadExistingMetadata(adapter, mediaId, now)
  if (current.usages.length >= MAX_USAGES) {
    throw new MediaVaultError('limit', `This media item already has ${MAX_USAGES} usage entries. Remove one before adding another.`)
  }
  const entry = normalizeUsage(usage, now, { strict: true })
  const next = normalizeMediaMetadata({
    ...current,
    version: MEDIA_RECORD_VERSION,
    usages: [...current.usages, entry],
    updatedAt: now
  }, { now })
  if (!next) throw new MediaVaultError('invalid', 'The usage entry could not be saved.')
  await putRaw(adapter, next)
  return next
}

export async function removeUsage (id, target, rawOptions = {}) {
  const options = resolveOptions(rawOptions)
  const now = optionNow(options.now)
  const mediaId = cleanId(id)
  if (!mediaId) throw new MediaVaultError('invalid', 'A media id is required.')
  const adapter = await resolveAdapter(options)
  const current = await loadExistingMetadata(adapter, mediaId, now)
  const usages = current.usages
  let index = -1
  if (typeof target === 'number') {
    if (Number.isInteger(target) && target >= 0 && target < usages.length) index = target
  } else if (typeof target === 'string' && target.trim()) {
    const needle = target.trim()
    index = usages.findIndex(usage => usage.url === needle || usage.note === needle)
  } else if (target && typeof target === 'object' && !Array.isArray(target)) {
    const hasAdded = Object.prototype.hasOwnProperty.call(target, 'addedAt')
    const hasUrl = Object.prototype.hasOwnProperty.call(target, 'url')
    const hasNote = Object.prototype.hasOwnProperty.call(target, 'note')
    if (hasAdded || hasUrl || hasNote) {
      index = usages.findIndex(usage => {
        if (hasAdded && usage.addedAt !== Number(target.addedAt)) return false
        if (hasUrl && usage.url !== target.url) return false
        if (hasNote && usage.note !== target.note) return false
        return true
      })
    }
  }
  if (index === -1) throw new MediaVaultError('not-found', 'That usage entry is no longer listed.')
  const nextUsages = [...usages.slice(0, index), ...usages.slice(index + 1)]
  const next = normalizeMediaMetadata({
    ...current,
    version: MEDIA_RECORD_VERSION,
    usages: nextUsages,
    updatedAt: now
  }, { now })
  if (!next) throw new MediaVaultError('invalid', 'The usage entry could not be removed.')
  await putRaw(adapter, next)
  return next
}

/**
 * Pure rights and health checks. Returns issue counts and a flat issue list
 * suitable for filtering in the vault page.
 */
export function mediaHealthAudit (records, options = {}) {
  const source = Array.isArray(records) ? records : []
  const limitsSource = options && typeof options === 'object'
    ? (options.limits || options)
    : {}
  const limits = normalizeMediaLimits({ ...MEDIA_LIMITS, ...limitsSource })
  const now = options && typeof options === 'object' && options.now ? options.now : undefined
  const issues = []
  const counts = {
    total: source.length,
    issues: 0,
    missingAlt: 0,
    missingCredit: 0,
    missingLicense: 0,
    duplicateHash: 0,
    oversized: 0,
    missingUsages: 0,
    brokenMetadata: 0
  }
  const countKey = {
    'missing-alt': 'missingAlt',
    'missing-credit': 'missingCredit',
    'missing-license': 'missingLicense',
    'duplicate-hash': 'duplicateHash',
    oversized: 'oversized',
    'missing-usages': 'missingUsages',
    'broken-metadata': 'brokenMetadata'
  }
  const push = (code, raw, message, extra = {}) => {
    const mediaId = extra.mediaId !== undefined
      ? extra.mediaId
      : (raw && typeof raw === 'object' && typeof raw.id === 'string' ? raw.id : '')
    issues.push({
      code,
      severity: extra.severity || 'warning',
      mediaId: mediaId || null,
      filename: extra.filename || (raw && typeof raw === 'object' ? cleanInline(raw.filename, MAX_FILENAME_CHARS) : ''),
      message,
      ...extra.extra
    })
    counts[countKey[code]] += 1
  }

  const normalised = []
  for (const raw of source) {
    const explicitStatus = raw && typeof raw === 'object' &&
      (raw.status === 'broken' || raw.status === 'unsupported')
    const inspected = inspectMediaRecord(
      explicitStatus && Object.prototype.hasOwnProperty.call(raw, 'raw') ? raw.raw : raw,
      { now }
    )
    const meta = inspected.status === 'valid' ? inspected.record : null
    const rawRecord = explicitStatus && Object.prototype.hasOwnProperty.call(raw, 'raw') ? raw.raw : raw
    const rawFilename = rawRecord && typeof rawRecord === 'object'
      ? cleanInline(rawRecord.filename, MAX_FILENAME_CHARS)
      : ''
    const rawMime = rawRecord && typeof rawRecord === 'object' ? normalizeMime(rawRecord.mime) : ''
    const rawHash = rawRecord && typeof rawRecord === 'object' ? cleanInline(rawRecord.sha256, 128).toLowerCase() : ''
    const rawSize = rawRecord && typeof rawRecord === 'object' ? Number(rawRecord.size) : 0
    const broken = !meta || !rawFilename || !rawMime || !HASH_RE.test(rawHash) || !Number.isFinite(rawSize) || rawSize <= 0
    if (broken) {
      const status = inspected.status === 'unsupported' ? 'unsupported' : 'broken'
      push('broken-metadata', rawRecord || {}, status === 'unsupported'
        ? 'Metadata uses an unsupported record version and is preserved read-only.'
        : 'Metadata is incomplete or invalid.', {
        severity: 'error',
        mediaId: meta ? meta.id : (rawRecord && typeof rawRecord === 'object' && typeof rawRecord.id === 'string' ? rawRecord.id : null),
        filename: rawFilename || (meta ? meta.filename : ''),
        extra: { status }
      })
    }
    if (!meta) continue
    normalised.push({ raw: rawRecord, meta })
    if (!meta.alt) push('missing-alt', meta, 'Alt text is missing.', { mediaId: meta.id, filename: meta.filename })
    if (!meta.credit) push('missing-credit', meta, 'Credit is missing.', { mediaId: meta.id, filename: meta.filename })
    if (!meta.license) push('missing-license', meta, 'License is missing.', { mediaId: meta.id, filename: meta.filename })
    if (meta.size > limits.maxFileBytes) {
      push('oversized', meta, `File is larger than the ${formatMediaBytes(limits.maxFileBytes)} original limit.`, {
        severity: 'error',
        mediaId: meta.id,
        filename: meta.filename
      })
    }
    if (!meta.usages.length) push('missing-usages', meta, 'No usage is recorded.', { mediaId: meta.id, filename: meta.filename })
  }

  const byHash = new Map()
  for (const entry of normalised) {
    const hash = entry.meta.sha256
    if (!HASH_RE.test(hash)) continue
    const first = byHash.get(hash)
    if (!first) {
      byHash.set(hash, entry.meta)
      continue
    }
    push('duplicate-hash', entry.meta, `Same SHA-256 as "${first.filename}".`, {
      mediaId: entry.meta.id,
      filename: entry.meta.filename,
      extra: { relatedId: first.id }
    })
  }

  counts.issues = issues.length
  return {
    checked: source.length,
    healthy: issues.length === 0,
    issues,
    counts
  }
}

function escapeHtmlText (value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function escapeMarkdownText (value) {
  return cleanInline(value, MAX_ALT_CHARS).replace(/([\\[\]])/g, '\\$1')
}

function escapeMarkdownUrl (url) {
  const clean = String(url || '').trim()
  if (!clean) return ''
  if (/[()\s<>]/.test(clean)) return '<' + clean.replace(/[<>]/g, '') + '>'
  return clean
}

function snippetFields (record) {
  const source = record && typeof record === 'object' ? record : {}
  const filename = cleanInline(source.filename, MAX_FILENAME_CHARS) || 'media'
  const mime = normalizeMime(source.mime)
  const alt = cleanInline(source.alt, MAX_ALT_CHARS) || filename
  const credit = cleanInline(source.credit, MAX_CREDIT_CHARS)
  const license = cleanInline(source.license, MAX_LICENSE_CHARS)
  const licenseUrl = normalizeUrl(source.licenseUrl)
  const sourceUrl = normalizeUrl(source.sourceUrl)
  return { filename, mime, alt, credit, license, licenseUrl, sourceUrl }
}

function snippetUrl (fields, options = {}) {
  return normalizeUrl(options.url) || fields.sourceUrl || fields.filename
}

function plainAttribution (fields) {
  const parts = []
  if (fields.credit) parts.push('Credit: ' + fields.credit)
  if (fields.license) parts.push('License: ' + fields.license)
  return parts.join(' · ')
}

function markdownAttribution (fields) {
  const parts = []
  if (fields.credit) parts.push('Credit: ' + escapeMarkdownText(fields.credit))
  if (fields.license) {
    const label = escapeMarkdownText(fields.license)
    parts.push('License: ' + (fields.licenseUrl ? '[' + label + '](' + escapeMarkdownUrl(fields.licenseUrl) + ')' : label))
  }
  return parts.join(' · ')
}

function htmlAttribution (fields) {
  const parts = []
  if (fields.credit) parts.push('Credit: ' + escapeHtmlText(fields.credit))
  if (fields.license) {
    const label = escapeHtmlText(fields.license)
    parts.push('License: ' + (fields.licenseUrl
      ? `<a href="${escapeHtmlText(fields.licenseUrl)}">${label}</a>`
      : label))
  }
  return parts.join(' · ')
}

function snippetMarkdown (fields, url) {
  const label = escapeMarkdownText(fields.alt)
  const href = escapeMarkdownUrl(url)
  const embed = fields.mime.startsWith('image/')
    ? `![${label}](${href})`
    : `[${label}](${href})`
  const attribution = markdownAttribution(fields)
  return attribution ? `${embed}\n\n*${attribution}*` : embed
}

function snippetHtml (fields, url) {
  const safeUrl = escapeHtmlText(url)
  const attribution = htmlAttribution(fields)
  if (fields.mime.startsWith('image/')) {
    const img = `<img src="${safeUrl}" alt="${escapeHtmlText(fields.alt)}">`
    if (!attribution) return img
    return `<figure>\n  ${img}\n  <figcaption>${attribution}</figcaption>\n</figure>`
  }
  const link = `<a href="${safeUrl}">${escapeHtmlText(fields.alt)}</a>`
  return attribution ? `<p>${link}</p>\n<p>${attribution}</p>` : `<p>${link}</p>`
}

/**
 * Markdown embed plus attribution line. Uses `options.url`, then the record's
 * `sourceUrl`, then the original filename as a relative reference.
 */
export function insertMarkdown (record, options = {}) {
  const fields = snippetFields(record)
  const url = snippetUrl(fields, { url: options && options.url })
  return snippetMarkdown(fields, url)
}

/**
 * Copy-ready snippet bundle: Markdown, safe HTML and plain attribution text.
 */
export function copySnippet (record, options = {}) {
  const fields = snippetFields(record)
  const url = snippetUrl(fields, { url: options && options.url })
  const attribution = plainAttribution(fields)
  return {
    markdown: snippetMarkdown(fields, url),
    html: snippetHtml(fields, url),
    text: [fields.alt, attribution].filter(Boolean).join('\n'),
    url,
    attribution
  }
}

function metadataOnly (record) {
  const meta = normalizeMediaMetadata(record)
  if (!meta) return null
  // Normalisation whitelists fields, so blobs, data URLs and unknown keys are
  // never included in exported manifests.
  return meta
}

function csvRow (meta) {
  return [
    meta.id,
    meta.filename,
    meta.mime,
    String(meta.size),
    meta.sha256,
    meta.width === undefined ? '' : String(meta.width),
    meta.height === undefined ? '' : String(meta.height),
    meta.alt,
    meta.credit,
    meta.license,
    meta.licenseUrl,
    meta.sourceUrl,
    meta.notes,
    meta.tags.join('; '),
    JSON.stringify(meta.usages),
    String(meta.createdAt),
    String(meta.updatedAt),
    String(meta.version)
  ].map(cell => csvCell(cell)).join(',')
}

/**
 * Export metadata only (never originals or blobs) as JSON or CSV.
 */
export function exportRightsManifest (records, options = {}) {
  const format = String((options && options.format) || 'json').toLowerCase()
  const now = optionNow(options && options.now)
  const list = (Array.isArray(records) ? records : [])
    .map(metadataOnly)
    .filter(Boolean)
  if (format === 'csv') {
    const header = MANIFEST_COLUMNS.map(column => csvCell(column)).join(',')
    return [header, ...list.map(csvRow)].join('\n') + '\n'
  }
  if (format !== 'json') {
    throw new MediaVaultError('invalid', 'Unsupported manifest format. Choose JSON or CSV.')
  }
  return JSON.stringify({
    app: 'banksia.io',
    type: MEDIA_MANIFEST_TYPE,
    version: MEDIA_RECORD_VERSION,
    exportedAt: new Date(now).toISOString(),
    count: list.length,
    records: list
  }, null, 2)
}
