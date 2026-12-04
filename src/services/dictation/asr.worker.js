// Moonshine automatic speech recognition worker.
//
// The model is cached in `transformers-cache` by the download manager before
// this worker starts. Remote model loading is disabled here, so a missing or
// evicted file fails closed instead of silently fetching from the network.
// Audio is transferred into the worker, transcribed, and never persisted.

import { env, pipeline } from '@huggingface/transformers'

let transcriber = null
let initPromise = null

function post (message, transfer = []) {
  self.postMessage(message, transfer)
}

function configureRuntime (wasmPath, revision) {
  // Keep remote mode enabled so Transformers.js keys the browser cache by the
  // pinned Hugging Face URL the download manager already wrote. The fetch
  // override below turns a cache miss into a clear failure instead of a
  // network request, so the worker still never downloads on its own.
  env.allowLocalModels = false
  env.allowRemoteModels = true
  // File-discovery metadata probes omit the caller's revision and ask for
  // `main`. Pin the URL template itself so every URL, including those probes,
  // resolves to the immutable revision the manager cached.
  env.remotePathTemplate = '{model}/resolve/' + revision + '/'
  env.fetch = async () => {
    throw new Error('The dictation model is incomplete. Download it again.')
  }
  env.useBrowserCache = true
  env.cacheKey = 'transformers-cache'
  env.useWasmCache = false
  env.backends.onnx.wasm.numThreads = 1
  env.backends.onnx.wasm.proxy = false
  env.backends.onnx.wasm.wasmPaths = {
    mjs: wasmPath + 'ort-wasm-simd-threaded.jsep.mjs',
    wasm: wasmPath + 'ort-wasm-simd-threaded.jsep.wasm'
  }
}

async function init (payload = {}) {
  if (transcriber) return
  if (initPromise) return initPromise
  const repo = payload.repo
  const revision = payload.revision
  if (!repo || !revision) throw new Error('The dictation model manifest is incomplete.')
  configureRuntime(payload.wasmPath || '/statics/ort/', revision)
  post({ type: 'status', message: 'Preparing the speech model…' })
  initPromise = pipeline('automatic-speech-recognition', repo, {
    revision,
    dtype: 'q8',
    device: 'wasm'
  }).then(instance => {
    transcriber = instance
    post({ type: 'ready' })
    return instance
  }).finally(() => {
    initPromise = null
  })
  return initPromise
}

async function transcribe ({ id, audio, sampleRate = 16_000, language = 'en' } = {}) {
  if (!transcriber) await init()
  if (!transcriber) throw new Error('The speech model is not loaded.')
  if (!(audio instanceof Float32Array) || !audio.length) {
    throw new Error('The recording was empty.')
  }
  if (Number(sampleRate) !== 16_000) {
    throw new Error('The recorder must provide 16 kHz audio.')
  }
  const result = await transcriber(audio, {
    task: 'transcribe',
    language: language || undefined
  })
  const text = Array.isArray(result)
    ? result.map(entry => entry?.text || '').join(' ')
    : String(result?.text || '')
  post({ type: 'result', id, text: text.trim() })
}

self.onmessage = async event => {
  const { type, payload, id } = event.data || {}
  try {
    if (type === 'init') await init(payload)
    else if (type === 'transcribe') await transcribe({ ...payload, id })
    else if (type === 'dispose') {
      try { await transcriber?.dispose?.() } catch {}
      transcriber = null
      post({ type: 'disposed' })
      self.close()
    }
  } catch (error) {
    post({
      type: 'error',
      id,
      message: String(error?.message || error || 'The speech model failed.')
    })
  }
}
