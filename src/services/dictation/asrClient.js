// Main-thread client for the Moonshine worker. The worker is created lazily on
// the first dictation request and kept warm for subsequent utterances.

import { bestEffort, ignoreError } from 'src/utils/bestEffort'

let worker = null
let configKey = ''
let ready = false
let readyPromise = null
let readyResolve = null
let readyReject = null
let nextId = 1
const pending = new Map()

function workerFactory () {
  return new Worker(new URL('./asr.worker.js', import.meta.url), { type: 'module' })
}

function settleReady (error = null) {
  if (error) readyReject?.(error)
  else readyResolve?.()
  readyResolve = null
  readyReject = null
  readyPromise = null
}

function rejectPending (error) {
  for (const entry of pending.values()) {
    clearTimeout(entry.timer)
    entry.reject(error)
  }
  pending.clear()
}

function handleMessage (event) {
  const message = event.data || {}
  if (message.type === 'ready') {
    ready = true
    settleReady()
    return
  }
  if (message.type === 'status') return
  if (message.type === 'error') {
    const error = new Error(message.message || 'The speech model failed.')
    if (!ready) {
      ready = false
      settleReady(error)
      return
    }
    const entry = pending.get(message.id)
    if (entry) {
      clearTimeout(entry.timer)
      pending.delete(message.id)
      entry.reject(error)
    }
    return
  }
  const entry = pending.get(message.id)
  if (!entry) return
  clearTimeout(entry.timer)
  pending.delete(message.id)
  if (message.type === 'result') entry.resolve(String(message.text || ''))
}

function handleError (event) {
  const error = new Error(event.message || 'The speech worker failed to start.')
  ready = false
  settleReady(error)
  rejectPending(error)
}

function ensureWorker () {
  if (worker) return worker
  worker = workerFactory()
  worker.addEventListener('message', handleMessage)
  worker.addEventListener('error', handleError)
  return worker
}

async function waitForReady (timeoutMs = 120_000) {
  if (ready) return
  if (!readyPromise) {
    readyPromise = new Promise((resolve, reject) => {
      readyResolve = resolve
      readyReject = reject
    })
  }
  let timer
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('The speech model took too long to load.')), timeoutMs)
  })
  try {
    await Promise.race([readyPromise, timeout])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Load the pinned model into the worker. Safe to call repeatedly; a matching
 * worker is reused.
 */
export async function prepareAsr ({ repo, revision, wasmPath = '/statics/ort/' } = {}) {
  const key = repo + '@' + revision
  if (worker && configKey === key) {
    if (ready) return
    if (readyPromise) return waitForReady()
  }
  if (worker && configKey !== key) disposeAsr()
  configKey = key
  ready = false
  ensureWorker()
  worker.postMessage({ type: 'init', payload: { repo, revision, wasmPath } })
  await waitForReady()
}

/** Transcribe a 16 kHz mono Float32Array. Returns plain text. */
export async function transcribeAudio (audio, { timeoutMs = 90_000 } = {}) {
  if (!worker) throw new Error('The speech model is not loaded.')
  const id = nextId++
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('Transcription took too long.'))
    }, timeoutMs)
    pending.set(id, { resolve, reject, timer })
    worker.postMessage({ type: 'transcribe', id, payload: { audio, sampleRate: 16_000 } })
  })
}

export function disposeAsr () {
  const current = worker
  worker = null
  configKey = ''
  ready = false
  readyPromise = null
  readyResolve = null
  readyReject = null
  rejectPending(new Error('The speech worker was disposed.'))
  if (!current) return
  try { current.postMessage({ type: 'dispose' }) } catch { ignoreError() }
  setTimeout(() => {
    bestEffort(() => current.terminate())
  }, 50)
}
