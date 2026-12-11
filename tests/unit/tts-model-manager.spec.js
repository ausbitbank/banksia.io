import { describe, expect, it, vi } from 'vitest'
import { sha256 } from '@noble/hashes/sha2.js'
import { TtsModelManager, ttsDownloadProgressLabel } from '../../src/services/tts/modelManager'
import { ignoreError } from '../../src/utils/bestEffort'

function hex (bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

class FakeCache {
  constructor () {
    this.map = new Map()
  }

  async match (key) {
    return this.map.get(key) || null
  }

  async put (key, response) {
    this.map.set(key, response)
  }

  async delete (key) {
    this.map.delete(typeof key === 'string' ? key : key.url)
    return true
  }

  async keys () {
    return Array.from(this.map.keys(), url => ({ url }))
  }
}

function fakeCaches () {
  const cache = new FakeCache()
  return {
    cache,
    open: vi.fn(async () => cache)
  }
}

function manifestFor (data, overrides = {}) {
  return {
    id: 'test:model',
    providerId: 'test',
    version: 'test-v1',
    cacheName: 'test-cache',
    repo: 'owner/repo',
    revision: 'a'.repeat(40),
    root: '',
    files: [{
      path: 'model.bin',
      bytes: data.byteLength,
      sha256: hex(sha256(data))
    }],
    ...overrides
  }
}

describe('TTS model manager', () => {
  it('downloads with progress, verifies the hash and reports ready', async () => {
    const data = new TextEncoder().encode('banksia speech model')
    const manifest = manifestFor(data)
    const caches = fakeCaches()
    const manager = new TtsModelManager({
      cacheStorage: caches,
      fetchImpl: async () => new Response(data, { headers: { 'content-length': String(data.byteLength) } })
    })
    const progress = []
    const status = await manager.download(manifest, { onProgress: event => progress.push(event) })

    expect(status.installed).toBe(true)
    expect(status.bytes).toBe(data.byteLength)
    expect(progress.at(-1)).toMatchObject({ phase: 'done', percent: 100 })
    expect(progress.some(event => event.phase === 'requesting')).toBe(true)
    expect(progress.some(event => event.phase === 'verifying')).toBe(true)
    expect(progress.some(event => event.phase === 'storing')).toBe(true)
    expect(await manager.status(manifest)).toMatchObject({ installed: true, stale: false })
  })

  it('formats the download phase for the dialog', () => {
    expect(ttsDownloadProgressLabel({ phase: 'requesting', file: 'config.json' })).toBe('Requesting config.json…')
    expect(ttsDownloadProgressLabel({ phase: 'verifying', file: 'config.json' })).toBe('Verifying config.json…')
    expect(ttsDownloadProgressLabel({ phase: 'storing', file: 'config.json' })).toBe('Storing config.json…')
    expect(ttsDownloadProgressLabel({ phase: 'done', file: 'config.json' })).toBe('Downloaded and verified.')
  })

  it('returns not installed without a network request', async () => {
    const data = new TextEncoder().encode('x')
    const manifest = manifestFor(data)
    const caches = fakeCaches()
    const fetchImpl = vi.fn()
    const manager = new TtsModelManager({ cacheStorage: caches, fetchImpl })

    expect(await manager.status(manifest)).toMatchObject({ installed: false, missing: 1 })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('removes a partial download when the checksum does not match', async () => {
    const data = new TextEncoder().encode('tampered')
    const manifest = manifestFor(data, {
      files: [{ path: 'model.bin', bytes: data.byteLength, sha256: '0'.repeat(64) }]
    })
    const caches = fakeCaches()
    const manager = new TtsModelManager({
      cacheStorage: caches,
      fetchImpl: async () => new Response(data)
    })

    await expect(manager.download(manifest)).rejects.toMatchObject({ code: 'TTS_MODEL_HASH_MISMATCH' })
    expect(caches.cache.map.size).toBe(0)
  })

  it('times out when browser storage stops responding', async () => {
    vi.useFakeTimers()
    const data = new TextEncoder().encode('stored model')
    const manifest = manifestFor(data)
    const caches = fakeCaches()
    caches.cache.put = vi.fn(() => new Promise(() => {}))
    const manager = new TtsModelManager({
      cacheStorage: caches,
      fetchImpl: async () => new Response(data)
    })

    const promise = manager.download(manifest)
    const expectation = expect(promise).rejects.toMatchObject({
      code: 'TTS_MODEL_STORAGE',
      message: /Browser storage did not accept model\.bin/
    })
    await vi.advanceTimersByTimeAsync(15_100)
    await expectation
    vi.useRealTimers()
  })

  it('cancels cleanly and leaves no cached files', async () => {
    const data = new TextEncoder().encode('first chunk')
    let streamController
    const stream = new ReadableStream({
      start (controller) {
        streamController = controller
        controller.enqueue(data)
      }
    })
    const manifest = manifestFor(data, {
      files: [{ path: 'model.bin', bytes: 70 * 1024 * 1024, sha256: hex(sha256(data)) }]
    })
    const caches = fakeCaches()
    const manager = new TtsModelManager({
      cacheStorage: caches,
      fetchImpl: async (url, { signal }) => {
        signal.addEventListener('abort', () => {
          try { streamController.close() } catch { ignoreError() }
        })
        return new Response(stream)
      }
    })
    const abort = new AbortController()
    await expect(manager.download(manifest, {
      signal: abort.signal,
      onProgress: event => {
        if (event.fileLoaded > 0) abort.abort()
      }
    })).rejects.toMatchObject({ code: 'TTS_CANCELLED' })
    expect(caches.cache.map.size).toBe(0)
  })

  it('refuses to download while Data Saver is on unless confirmed', async () => {
    const data = new TextEncoder().encode('x')
    const manifest = manifestFor(data)
    const manager = new TtsModelManager({
      cacheStorage: fakeCaches(),
      saveData: true,
      fetchImpl: vi.fn()
    })
    await expect(manager.download(manifest)).rejects.toMatchObject({ code: 'TTS_SAVE_DATA' })
    expect(manager._fetch).not.toHaveBeenCalled()
  })

  it('marks a cached model from another manifest version as stale', async () => {
    const data = new TextEncoder().encode('old model')
    const manifest = manifestFor(data)
    const caches = fakeCaches()
    await caches.cache.put(
      'https://huggingface.co/owner/repo/resolve/' + manifest.revision + '/model.bin',
      new Response(data, {
        headers: {
          'x-banksia-tts-version': 'older',
          'x-banksia-tts-sha256': manifest.files[0].sha256
        }
      })
    )
    const manager = new TtsModelManager({ cacheStorage: caches })
    expect(await manager.status(manifest)).toMatchObject({ installed: false, stale: true })
  })
})
