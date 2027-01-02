// Image uploads for the composer.
//
// Uploading to images.hive.blog requires a signature over
// sha256("ImageSigningChallenge" + file). The signature is produced by
// Keychain, SmartLock or HiveAuth; this module never sees a private key.

import { storageGet, storageRemove, storageSetJson as storageSet } from 'src/utils/storage'

import { t } from '../i18n'
import { safeExternalUrl } from '../utils/safeUrl'
import { ignoreError } from 'src/utils/bestEffort'

export const IMAGE_HOST = 'https://images.hive.blog'
export const IMAGE_SIGNING_CHALLENGE = 'ImageSigningChallenge'
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
export const RECOMMENDED_IMAGE_BYTES = 4 * 1024 * 1024
export const MAX_UPLOAD_HISTORY = 24

export const UPLOAD_HISTORY_PREFIX = 'composeUploads:'

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'image/avif',
  'image/bmp'
])

const ALLOWED_EXTENSIONS = /\.(?:jpe?g|png|gif|webp|svg|avif|bmp)$/i
const REJECTED_EXTENSIONS = /\.(?:heic|heif)$/i
const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/

function fileExtension (file) {
  const name = String(file?.name || '')
  const match = name.match(/\.[a-z0-9]+$/i)
  return match ? match[0].toLowerCase() : ''
}

export function validateImageFile (file, { maxBytes = MAX_IMAGE_BYTES } = {}) {
  if (!file) return { ok: false, error: t('imageHost.error.chooseImage') }
  const name = String(file.name || 'image')
  const type = String(file.type || '').toLowerCase()
  const size = Number(file.size || 0)

  if (REJECTED_EXTENSIONS.test(name) || /hei[cf]/i.test(type)) {
    return { ok: false, error: t('imageHost.error.heic') }
  }
  if (type && !ALLOWED_TYPES.has(type) && !type.startsWith('image/')) {
    return { ok: false, error: t('imageHost.error.notImage') }
  }
  if (!type && !ALLOWED_EXTENSIONS.test(name)) {
    return { ok: false, error: t('imageHost.error.formats') }
  }
  if (size <= 0) return { ok: false, error: t('imageHost.error.empty') }
  if (size > maxBytes) {
    return {
      ok: false,
      error: t('imageHost.error.sizeLimit', { max: Math.round(maxBytes / (1024 * 1024)) })
    }
  }
  return { ok: true, type: type || 'image', extension: fileExtension(file) }
}

export function buildImageSigningPayload (bytes) {
  const challenge = new TextEncoder().encode(IMAGE_SIGNING_CHALLENGE)
  const source = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || [])
  const combined = new Uint8Array(challenge.length + source.length)
  combined.set(challenge, 0)
  combined.set(source, challenge.length)
  // Keychain and SmartLock both understand the standard Buffer JSON shape.
  return JSON.stringify({ type: 'Buffer', data: Array.from(combined) })
}

/**
 * Compact payload for HiveAuth. Sending the whole file through the HAS relay
 * exceeds its ~250 KB message limit, so the image host's checksum endpoint
 * (`/cs/<account>/<signature>`) verifies sha256(challenge + sha256(file)).
 * That payload is only the 15-byte prefix plus a 32-byte digest.
 */
export async function buildImageChecksumSigningPayload (bytes) {
  if (!globalThis.crypto?.subtle) {
    throw new Error(t('imageHost.error.checksumUnavailable'))
  }
  const source = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || [])
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', source))
  const challenge = new TextEncoder().encode(IMAGE_SIGNING_CHALLENGE)
  const combined = new Uint8Array(challenge.length + digest.length)
  combined.set(challenge, 0)
  combined.set(digest, challenge.length)
  return JSON.stringify({ type: 'Buffer', data: Array.from(combined) })
}

export async function readImageBytes (file) {
  if (!file) throw new Error(t('imageHost.error.chooseImage'))
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer())
  }
  return new Promise((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      reject(new Error(t('imageHost.error.readUnavailable')))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result
      if (result instanceof ArrayBuffer) resolve(new Uint8Array(result))
      else reject(new Error(t('imageHost.error.readUnavailable')))
    }
    reader.onerror = () => reject(new Error(t('imageHost.error.readFailed')))
    reader.readAsArrayBuffer(file)
  })
}

function uploadPathParts (username, signature) {
  const account = String(username || '').trim().toLowerCase()
  const sig = String(signature || '').trim()
  if (!ACCOUNT_RE.test(account)) throw new Error(t('imageHost.error.accountRequired'))
  if (!sig) throw new Error(t('imageHost.error.signatureMissing'))
  return { account: encodeURIComponent(account), signature: encodeURIComponent(sig) }
}

export function imageUploadUrl (username, signature) {
  const { account, signature: sig } = uploadPathParts(username, signature)
  return IMAGE_HOST + '/' + account + '/' + sig
}

export function imageChecksumUploadUrl (username, signature) {
  const { account, signature: sig } = uploadPathParts(username, signature)
  return IMAGE_HOST + '/cs/' + account + '/' + sig
}

/** Human-readable byte size, or an empty string for unknown/zero sizes. */
export function formatUploadBytes (bytes) {
  const size = Number(bytes)
  if (!Number.isFinite(size) || size <= 0) return ''
  const units = ['B', 'KB', 'MB', 'GB']
  let value = size
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const rounded = unit === 0 || value >= 10 ? Math.round(value) : value.toFixed(1)
  return rounded + ' ' + units[unit]
}

/** Compact relative time for recent uploads. Deterministic for tests. */
export function formatUploadAge (uploadedAt, now = Date.now()) {
  const time = Number(uploadedAt)
  if (!Number.isFinite(time) || time <= 0) return ''
  const minutes = Math.floor(Math.max(0, Number(now) - time) / 60000)
  if (minutes < 1) return t('imageHost.age.justNow')
  if (minutes < 60) return t('imageHost.age.minutes', { count: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('imageHost.age.hours', { count: hours })
  const days = Math.floor(hours / 24)
  if (days < 30) return t('imageHost.age.days', { count: days })
  const months = Math.floor(days / 30)
  if (months < 12) return t('imageHost.age.months', { count: months })
  const years = Math.floor(days / 365)
  return t('imageHost.age.years', { count: years })
}

/**
 * Build the local upload queue shown in the upload dialog. The File object stays
 * in component memory only; it is never serialised into a draft or local storage.
 */
export function createUploadQueue (files, { now = Date.now(), target = 'body' } = {}) {
  const list = Array.from(files || [])
  const visible = target === 'cover' ? list.slice(0, 1) : list
  return visible.map((file, index) => ({
    id: target + ':' + now + ':' + index + ':' + String(file?.name || 'image'),
    file,
    name: String(file?.name || 'image'),
    size: Number(file?.size) || 0,
    type: String(file?.type || ''),
    status: 'queued',
    progress: 0,
    error: '',
    url: '',
    alt: ''
  }))
}

/** Counts for the upload summary and the dialog's close/retry decisions. */
export function uploadQueueSummary (items) {
  const summary = {
    total: 0,
    queued: 0,
    signing: 0,
    uploading: 0,
    done: 0,
    failed: 0,
    cancelled: 0
  }
  for (const item of items || []) {
    summary.total += 1
    if (item?.status === 'queued') summary.queued += 1
    else if (item?.status === 'signing') summary.signing += 1
    else if (item?.status === 'uploading') summary.uploading += 1
    else if (item?.status === 'done') summary.done += 1
    else if (item?.status === 'error') summary.failed += 1
    else if (item?.status === 'cancelled') summary.cancelled += 1
  }
  summary.active = summary.queued + summary.signing + summary.uploading
  summary.finished = summary.active === 0
  return summary
}

export function isUploadAborted (error) {
  return error?.code === 'aborted' || error?.name === 'AbortError'
}

function errorFromResponse (status, data) {
  const error = new Error(
    data?.error?.name ||
    data?.message ||
    t('imageHost.error.http', { status })
  )
  error.code = data?.error?.name || 'upload_failed'
  error.info = data?.error?.info || null
  error.status = status
  return error
}

export function imageHostErrorMessage (error) {
  const code = String(error?.code || '').toLowerCase()
  if (code.includes('signature')) return t('imageHost.error.rejectedSignature')
  if (code.includes('rate') || code.includes('limit')) return t('imageHost.error.rateLimited')
  if (code.includes('size') || code.includes('large')) return t('imageHost.error.tooLarge')
  if (code.includes('type') || code.includes('format')) return t('imageHost.error.unsupportedFormat')
  if (code.includes('reputation')) return t('imageHost.error.reputation')
  return error?.message || t('imageHost.error.uploadFailed')
}

function parseResponseJson (text) {
  try {
    return JSON.parse(String(text || 'null'))
  } catch {
    return null
  }
}

function uploadWithXhr ({ url, file, onProgress, signal, xhrFactory }) {
  return new Promise((resolve, reject) => {
    let xhr
    try {
      xhr = xhrFactory ? xhrFactory() : new XMLHttpRequest()
    } catch {
      reject(new Error(t('imageHost.error.uploadsUnavailable')))
      return
    }
    if (!xhr || typeof xhr.open !== 'function') {
      reject(new Error(t('imageHost.error.uploadsUnavailable')))
      return
    }

    let settled = false
    const settle = (callback, value) => {
      if (settled) return
      settled = true
      if (signal) signal.removeEventListener('abort', abortUpload)
      callback(value)
    }
    const abortError = () => {
      const error = new Error(t('imageHost.error.cancelled'))
      error.code = 'aborted'
      error.name = 'AbortError'
      return error
    }
    function abortUpload () {
      try { xhr.abort() } catch { /* already closed */ ignoreError() }
      settle(reject, abortError())
    }

    if (signal?.aborted) {
      settle(reject, abortError())
      return
    }
    signal?.addEventListener('abort', abortUpload, { once: true })

    xhr.open('POST', url)
    if (typeof onProgress === 'function') {
      xhr.upload.onprogress = event => {
        if (!event?.lengthComputable || !event.total) return
        onProgress(Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100))))
      }
    }
    xhr.onerror = () => settle(reject, new Error(t('imageHost.error.network')))
    xhr.ontimeout = () => settle(reject, new Error(t('imageHost.error.timeout')))
    xhr.onabort = () => settle(reject, abortError())
    xhr.onload = () => {
      const data = parseResponseJson(xhr.responseText)
      if (xhr.status < 200 || xhr.status >= 300) {
        settle(reject, errorFromResponse(xhr.status, data))
        return
      }
      const uploaded = safeExternalUrl(data?.url)
      if (!uploaded) {
        settle(reject, new Error(t('imageHost.error.invalidUrl')))
        return
      }
      if (typeof onProgress === 'function') onProgress(100)
      settle(resolve, uploaded)
    }

    const form = new FormData()
    form.append('file', file, file.name || 'image')
    try {
      xhr.send(form)
    } catch (error) {
      const wrapped = new Error(t('imageHost.error.network'))
      wrapped.cause = error
      settle(reject, wrapped)
    }
  })
}

/**
 * Upload one image. `signature` is the posting-key signature over the signed
 * challenge payload. Returns the public image URL.
 *
 * Production uses XMLHttpRequest for upload progress and cancellation; passing
 * `fetchImpl` keeps the smaller fetch path for tests and non-browser callers.
 * Fetch does not expose upload progress, so it reports 0 then 100.
 */
export async function uploadImage ({
  username,
  signature,
  file,
  checksum = false,
  fetchImpl = null,
  xhrFactory = null,
  onProgress = null,
  signal = null
} = {}) {
  const validation = validateImageFile(file)
  if (!validation.ok) throw new Error(validation.error)
  if (signal?.aborted) {
    const error = new Error(t('imageHost.error.cancelled'))
    error.code = 'aborted'
    error.name = 'AbortError'
    throw error
  }

  const url = checksum
    ? imageChecksumUploadUrl(username, signature)
    : imageUploadUrl(username, signature)
  if (typeof onProgress === 'function') onProgress(0)

  if (typeof fetchImpl !== 'function') {
    return uploadWithXhr({ url, file, onProgress, signal, xhrFactory })
  }

  const form = new FormData()
  form.append('file', file, file.name || 'image')

  let response
  try {
    response = await fetchImpl(url, { method: 'POST', body: form, signal })
  } catch (error) {
    if (error?.name === 'AbortError' || signal?.aborted) {
      const aborted = new Error(t('imageHost.error.cancelled'))
      aborted.code = 'aborted'
      aborted.name = 'AbortError'
      throw aborted
    }
    const wrapped = new Error(t('imageHost.error.network'))
    wrapped.cause = error
    throw wrapped
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    // Non-JSON error pages still produce the HTTP status below.
    ignoreError()
  }

  if (!response.ok) throw errorFromResponse(response.status, data)
  const uploaded = safeExternalUrl(data?.url)
  if (!uploaded) throw new Error(t('imageHost.error.invalidUrl'))
  if (typeof onProgress === 'function') onProgress(100)
  return uploaded
}

function historyKey (owner) {
  const account = String(owner || '').trim().toLowerCase()
  return UPLOAD_HISTORY_PREFIX + (ACCOUNT_RE.test(account) ? account : 'guest')
}

function parseHistory (raw) {
  if (!raw) return []
  if (typeof raw === 'object') return Array.isArray(raw.items) ? raw.items : []
  try {
    const parsed = JSON.parse(String(raw).replace(/^__q_objt\|/, ''))
    return Array.isArray(parsed?.items) ? parsed.items : []
  } catch {
    return []
  }
}

function normalizeHistoryEntry (entry) {
  const url = safeExternalUrl(entry?.url)
  if (!url) return null
  return {
    url,
    alt: String(entry?.alt || '').slice(0, 200),
    name: String(entry?.name || '').slice(0, 200),
    size: Number(entry?.size) || 0,
    type: String(entry?.type || '').slice(0, 80),
    uploadedAt: Number(entry?.uploadedAt) || Date.now()
  }
}

export function readUploadHistory (storage, owner = null) {
  return parseHistory(storageGet(storage, historyKey(owner)))
    .map(normalizeHistoryEntry)
    .filter(Boolean)
    .sort((a, b) => b.uploadedAt - a.uploadedAt)
    .slice(0, MAX_UPLOAD_HISTORY)
}

export function appendUploadHistory (storage, owner, entry, now = Date.now()) {
  const normalized = normalizeHistoryEntry({ ...entry, uploadedAt: entry?.uploadedAt || now })
  if (!normalized) return readUploadHistory(storage, owner)
  const list = [
    normalized,
    ...readUploadHistory(storage, owner).filter(item => item.url !== normalized.url)
  ].slice(0, MAX_UPLOAD_HISTORY)
  storageSet(storage, historyKey(owner), { version: 1, items: list })
  return list
}

export function clearUploadHistory (storage, owner = null) {
  storageRemove(storage, historyKey(owner))
  return []
}
