// Explicit, verified model downloads for the local speech engines.
//
// The manager never downloads on import or page load. Callers must ask for a
// download, and every file is cached only after its SHA-256 hash matches the
// pinned manifest. A cancelled or failed download removes its partial files.

import { bestEffort, ignoreError } from 'src/utils/bestEffort'
import { sha256 } from '@noble/hashes/sha2.js'
import { TTS_ERRORS, TtsError } from './errors'
import { manifestTotalBytes, modelFileUrl } from './modelManifests'

const DEFAULT_CACHE = 'banksia-tts-models-v1'
const VERSION_HEADER = 'x-banksia-tts-version'
const SHA_HEADER = 'x-banksia-tts-sha256'
const STREAM_THRESHOLD = 64 * 1024 * 1024
const CACHE_WRITE_TIMEOUT_MS = 15_000

function toHex (bytes) {
  let out = ''
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0')
  return out
}

function abortError () {
  return new TtsError('Download cancelled.', TTS_ERRORS.CANCELLED)
}

function fileTimeoutMs (entry) {
  const bytes = Number(entry?.bytes) || 0
  return Math.max(60_000, Math.ceil(bytes / 500_000) * 1000)
}

function abortable (promise, signal) {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(abortError())
  return new Promise((resolve, reject) => {
    const abort = () => reject(abortError())
    signal.addEventListener('abort', abort, { once: true })
    promise.then(
      value => {
        signal.removeEventListener('abort', abort)
        resolve(value)
      },
      error => {
        signal.removeEventListener('abort', abort)
        reject(error)
      }
    )
  })
}

function storageTimeoutError (entry) {
  return new TtsError(
    'Browser storage did not accept ' + entry.path + '. Try “Repair browser storage”, then download again.',
    TTS_ERRORS.MODEL_STORAGE
  )
}

function withCacheTimeout (promise, entry) {
  let timer = null
  return Promise.race([
    promise,
    new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(storageTimeoutError(entry)), CACHE_WRITE_TIMEOUT_MS)
    })
  ]).finally(() => clearTimeout(timer))
}

export function ttsDownloadProgressLabel (progress) {
  if (!progress) return ''
  if (progress.phase === 'done') return 'Downloaded and verified.'
  const verb = progress.phase === 'requesting'
    ? 'Requesting '
    : progress.phase === 'verifying'
      ? 'Verifying '
      : progress.phase === 'storing'
        ? 'Storing '
        : progress.phase === 'cached'
          ? 'Using cached '
          : 'Downloading '
  return verb + progress.file + '…'
}

function cacheStorage () {
  if (typeof caches === 'undefined') return null
  return caches
}

function isSaveData () {
  try {
    return Boolean(navigator.connection?.saveData)
  } catch {
    return false
  }
}

export class TtsModelManager {
  constructor ({
    cacheStorage: cacheStorageOverride = null,
    fetchImpl = null,
    hashFactory = () => sha256.create(),
    saveData = null,
    storage = null
  } = {}) {
    this._cacheStorage = cacheStorageOverride
    this._fetch = fetchImpl
    this._hashFactory = hashFactory
    this._saveData = saveData
    this._storage = storage
    this._active = new Map()
  }

  _caches () {
    return this._cacheStorage === null ? cacheStorage() : this._cacheStorage
  }

  async _open (manifest) {
    const cachesApi = this._caches()
    if (!cachesApi) {
      throw new TtsError('This browser does not support model storage.', TTS_ERRORS.MODEL_STORAGE)
    }
    return cachesApi.open(manifest.cacheName || DEFAULT_CACHE)
  }

  _key (manifest, entry) {
    return modelFileUrl(manifest, entry)
  }

  async _cachedFile (cache, manifest, entry) {
    try {
      const response = await cache.match(this._key(manifest, entry))
      if (!response) return null
      if (response.headers.get(VERSION_HEADER) !== manifest.version) return null
      if (response.headers.get(SHA_HEADER) !== entry.sha256) return null
      return response
    } catch {
      return null
    }
  }

  /** Cache-only status. Never performs a network request. */
  async status (manifest) {
    const empty = {
      installed: false,
      stale: false,
      bytes: 0,
      totalBytes: manifestTotalBytes(manifest),
      missing: manifest.files.length,
      version: manifest.version
    }
    let cache
    try {
      cache = await this._open(manifest)
    } catch {
      return empty
    }
    let bytes = 0
    let missing = 0
    let stale = false
    let seen = 0
    for (const entry of manifest.files) {
      const response = await this._cachedFile(cache, manifest, entry)
      if (response) {
        seen += 1
        bytes += entry.bytes
      } else {
        missing += 1
        try {
          const raw = await cache.match(this._key(manifest, entry))
          if (raw) stale = true
        } catch {
          // A cache lookup failure is equivalent to a missing file.
          ignoreError()
        }
      }
    }
    return {
      installed: missing === 0,
      stale: stale || (seen > 0 && missing > 0),
      bytes,
      totalBytes: manifestTotalBytes(manifest),
      missing,
      version: manifest.version
    }
  }

  /**
   * Download every missing file in a manifest. Progress is reported as a
   * percentage of the whole manifest, not just the current file.
   *
   * @param {object} manifest
   * @param {{ signal?: AbortSignal, onProgress?: Function, allowMetered?: boolean }} options
   */
  async download (manifest, { signal, onProgress = null, allowMetered = false } = {}) {
    const saveData = this._saveData === null ? isSaveData() : Boolean(this._saveData)
    if (saveData && !allowMetered) {
      throw new TtsError(
        'Data Saver is on. Connect to Wi-Fi or confirm the download to continue.',
        TTS_ERRORS.SAVE_DATA
      )
    }
    if (this._active.has(manifest.id)) {
      throw new TtsError('This model is already downloading.', TTS_ERRORS.MODEL_STORAGE)
    }

    const controller = new AbortController()
    const forwardAbort = () => controller.abort()
    signal?.addEventListener('abort', forwardAbort, { once: true })
    this._active.set(manifest.id, controller)

    const total = manifestTotalBytes(manifest)
    let completed = 0
    const emit = (file, loaded, phase = 'downloading') => {
      const percent = total ? Math.min(100, Math.round(((completed + loaded) / total) * 100)) : 0
      onProgress?.({
        phase,
        manifestId: manifest.id,
        providerId: manifest.providerId,
        file: file.path,
        loaded: completed + loaded,
        total,
        percent,
        fileLoaded: loaded,
        fileTotal: file.bytes
      })
    }

    try {
      const cache = await this._open(manifest)
      for (const entry of manifest.files) {
        if (controller.signal.aborted) throw abortError()
        const cached = await this._cachedFile(cache, manifest, entry)
        if (cached) {
          completed += entry.bytes
          emit(entry, entry.bytes, 'cached')
          continue
        }

        const fileController = new AbortController()
        const onAbort = () => fileController.abort()
        signal?.addEventListener('abort', onAbort, { once: true })
        let timedOut = false
        const timer = setTimeout(() => {
          timedOut = true
          fileController.abort()
        }, fileTimeoutMs(entry))

        try {
          emit(entry, 0, 'requesting')
          const response = await this._fetchFile(manifest, entry, fileController.signal)
          const declared = Number(response.headers.get('content-length'))
          const fileTotal = Number.isFinite(declared) && declared > 0 ? declared : entry.bytes
          const responseHeaders = new Headers()
          responseHeaders.set('content-type', response.headers.get('content-type') || 'application/octet-stream')
          responseHeaders.set(VERSION_HEADER, manifest.version)
          responseHeaders.set(SHA_HEADER, entry.sha256)
          responseHeaders.set('x-banksia-tts-bytes', String(entry.bytes))

          // Small files use a buffered response. Chrome extensions and some
          // proxies can leave a tee'd stream pending without surfacing an error;
          // avoiding the stream for config/tokenizer/voice files keeps those
          // downloads deterministic.
          const useStream = entry.bytes > STREAM_THRESHOLD &&
            response.body &&
            typeof response.body.tee === 'function'

          let digest
          if (!useStream) {
            const buffer = new Uint8Array(await response.arrayBuffer())
            if (fileController.signal.aborted) throw abortError()
            emit(entry, 0, 'verifying')
            digest = toHex(this._hashFactory().update(buffer).digest())
            if (digest !== entry.sha256) {
              await cache.delete(this._key(manifest, entry))
              throw new TtsError(
                'The downloaded ' + entry.path + ' did not match its pinned checksum.',
                TTS_ERRORS.MODEL_HASH
              )
            }
            emit(entry, entry.bytes, 'storing')
            await withCacheTimeout(
              abortable(
                cache.put(this._key(manifest, entry), new Response(buffer, { headers: responseHeaders })),
                fileController.signal
              ),
              entry
            )
            completed += entry.bytes
            emit(entry, entry.bytes, 'verified')
          } else {
            const [cacheStream, hashStream] = response.body.tee()
            const hash = this._hashFactory()
            let fileLoaded = 0
            const reader = hashStream.getReader()
            const cachePromise = cache.put(
              this._key(manifest, entry),
              new Response(cacheStream, { headers: responseHeaders })
            )
            try {
              while (true) {
                const { done, value } = await abortable(reader.read(), fileController.signal)
                if (done) break
                hash.update(value)
                fileLoaded += value.byteLength
                emit(entry, Math.min(fileLoaded, fileTotal))
              }
              digest = toHex(hash.digest())
              emit(entry, entry.bytes, 'storing')
              await withCacheTimeout(abortable(cachePromise, fileController.signal), entry)
            } catch (error) {
              await bestEffort(() => reader.cancel())
              await bestEffort(() => cachePromise)
              throw error
            }

            if (digest !== entry.sha256) {
              await cache.delete(this._key(manifest, entry))
              throw new TtsError(
                'The downloaded ' + entry.path + ' did not match its pinned checksum.',
                TTS_ERRORS.MODEL_HASH
              )
            }
            completed += entry.bytes
            emit(entry, entry.bytes, 'verified')
          }
        } catch (error) {
          if (timedOut) {
            throw new TtsError(
              'The download stalled at ' + entry.path + '. Check your connection or browser extensions and try again.',
              TTS_ERRORS.MODEL_STORAGE
            )
          }
          if (signal?.aborted) throw abortError()
          throw error
        } finally {
          clearTimeout(timer)
          signal?.removeEventListener('abort', onAbort)
        }
      }
      onProgress?.({
        phase: 'done',
        manifestId: manifest.id,
        providerId: manifest.providerId,
        loaded: total,
        total,
        percent: 100
      })
      return this.status(manifest)
    } catch (error) {
      // Never let a broken Cache API keep the user on an endless cleanup.
      await Promise.race([
        this.remove(manifest).catch(() => {}),
        new Promise(resolve => setTimeout(resolve, 5_000))
      ])
      if (controller.signal.aborted && !(error instanceof TtsError)) throw abortError()
      throw error
    } finally {
      signal?.removeEventListener('abort', forwardAbort)
      this._active.delete(manifest.id)
    }
  }

  async _fetchFile (manifest, entry, signal) {
    const fetchImpl = this._fetch || (typeof fetch !== 'undefined' ? fetch : null)
    if (!fetchImpl) throw new TtsError('Network access is unavailable.', TTS_ERRORS.MODEL_STORAGE)
    let response
    try {
      response = await fetchImpl(this._key(manifest, entry), {
        signal,
        cache: 'no-store',
        credentials: 'omit'
      })
    } catch (error) {
      if (signal?.aborted) throw abortError()
      throw new TtsError('Could not download ' + entry.path + ': ' + error.message, TTS_ERRORS.MODEL_STORAGE, { cause: error })
    }
    if (!response.ok) {
      throw new TtsError(
        'Could not download ' + entry.path + ' (HTTP ' + response.status + ').',
        TTS_ERRORS.MODEL_STORAGE
      )
    }
    return response
  }

  /** Remove every cached file for this model, including older revisions. */
  async remove (manifest) {
    let cache
    try {
      cache = await this._open(manifest)
    } catch {
      return false
    }
    const keys = await cache.keys()
    const needle = '/' + manifest.repo + '/'
    const legacyNeedle = '/' + manifest.repo + '/resolve/'
    let removed = false
    for (const request of keys) {
      const url = request.url || ''
      if (!url.includes(needle) && !url.includes(legacyNeedle)) continue
      if (manifest.root && !url.includes('/' + manifest.root + '/') && !url.includes(manifest.root)) {
        // A repo may hold more than one bundle. Only touch paths this provider owns.
        const owned = manifest.files.some(entry => url.endsWith('/' + manifest.root + '/' + entry.path))
        if (!owned) continue
      }
      await cache.delete(request)
      removed = true
    }
    return removed
  }

  async readFile (manifest, path) {
    const entry = manifest.files.find(file => file.path === path)
    if (!entry) throw new TtsError('Unknown model file: ' + path, TTS_ERRORS.MODEL_MISSING)
    const cache = await this._open(manifest)
    const response = await cache.match(this._key(manifest, entry))
    if (!response) throw new TtsError('The model file is not downloaded.', TTS_ERRORS.MODEL_MISSING)
    return response.arrayBuffer()
  }

  async storageUsage () {
    try {
      const estimate = this._storage || (typeof navigator !== 'undefined' ? navigator.storage : null)
      if (!estimate?.estimate) return null
      return await estimate.estimate()
    } catch {
      return null
    }
  }
}

export const ttsModelManager = new TtsModelManager()
