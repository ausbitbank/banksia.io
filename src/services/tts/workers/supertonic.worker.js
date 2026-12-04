// Supertonic 3 worker.
//
// The official ONNX graphs were repackaged for Transformers.js. Inference is
// local, single-threaded WASM by default; WebGPU is deliberately not required.

import { env, pipeline } from '@huggingface/transformers'
import { wasmThreadCount } from '../../../utils/ttsAcceleration'

let synthesizer = null
let files = {}
let speaking = false
let stopped = false

function post (message, transfer = []) {
  self.postMessage(message, transfer)
}

function configureRuntime (wasmPath, baseUrl) {
  env.allowLocalModels = false
  env.allowRemoteModels = true
  env.remoteHost = baseUrl || env.remoteHost
  env.useBrowserCache = true
  // Import the ONNX factory from our own origin. Transformers.js would
  // otherwise wrap it in a blob: URL, which the production script-src
  // deliberately does not allow.
  env.useWasmCache = false
  const threads = wasmThreadCount({
    isolated: Boolean(self.crossOriginIsolated),
    cores: self.navigator?.hardwareConcurrency
  })
  env.backends.onnx.wasm.numThreads = threads
  env.backends.onnx.wasm.proxy = false
  env.backends.onnx.wasm.wasmPaths = {
    mjs: wasmPath + 'ort-wasm-simd-threaded.jsep.mjs',
    wasm: wasmPath + 'ort-wasm-simd-threaded.jsep.wasm'
  }
  return threads
}

async function canUseWebGPU () {
  try {
    if (!self.navigator?.gpu?.requestAdapter) return false
    const adapter = await self.navigator.gpu.requestAdapter()
    return Boolean(adapter)
  } catch {
    return false
  }
}

async function readCached (url) {
  const cache = await caches.open('transformers-cache')
  const response = await cache.match(url)
  if (!response) throw new Error('A Supertonic model file is missing. Download the engine again.')
  return new Float32Array(await response.arrayBuffer())
}

function splitText (text, limit = 300) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const chunks = []
  let rest = clean
  while (rest.length > limit) {
    let cut = rest.lastIndexOf('. ', limit)
    if (cut < limit * 0.45) cut = rest.lastIndexOf('? ', limit)
    if (cut < limit * 0.45) cut = rest.lastIndexOf('! ', limit)
    if (cut < limit * 0.45) cut = rest.lastIndexOf(' ', limit)
    if (cut < limit * 0.45) cut = limit
    chunks.push(rest.slice(0, cut + 1).trim())
    rest = rest.slice(cut + 1).trim()
  }
  if (rest) chunks.push(rest)
  return chunks.filter(Boolean)
}

async function speak ({ text, voice, rate = 1, language = 'auto', steps = 5 }) {
  if (!synthesizer) throw new Error('Supertonic is not loaded.')
  if (speaking) throw new Error('Supertonic is already speaking.')
  const voiceData = await readCached(files['voices/' + voice + '.bin'])
  const tag = language && language !== 'auto' ? language : 'na'
  const chunks = splitText(text, tag === 'ja' || tag === 'ko' ? 120 : 300)
  speaking = true
  stopped = false
  let started = false
  try {
    for (const chunk of chunks) {
      if (stopped) break
      post({ type: 'speech-span', text: chunk })
      const output = await synthesizer('<' + tag + '>' + chunk + '</' + tag + '>', {
        speaker_embeddings: voiceData,
        num_inference_steps: steps,
        speed: rate
      })
      if (stopped) break
      const pcm = new Float32Array(output.audio.data ?? output.audio)
      const sampleRate = output.sampling_rate || 44_100
      if (!started) {
        started = true
        post({ type: 'started', sampleRate })
      }
      post({ type: 'audio', sampleRate, data: pcm }, [pcm.buffer])
    }
    post({ type: 'done' })
  } finally {
    speaking = false
  }
}

async function init (payload) {
  files = payload.files || {}
  const threads = configureRuntime(payload.wasmPath || '/statics/ort/', payload.baseUrl)
  let backend = 'wasm'
  let useWebGPU = payload.preferWebGPU !== false

  if (useWebGPU) {
    post({ type: 'status', message: 'Checking WebGPU acceleration…', state: 'preparing' })
    useWebGPU = await canUseWebGPU()
  }

  if (useWebGPU) {
    post({ type: 'status', message: 'Loading Supertonic on WebGPU…', state: 'preparing' })
    try {
      synthesizer = await pipeline('text-to-speech', payload.repo, {
        revision: payload.revision,
        dtype: 'fp32',
        device: 'webgpu'
      })
      backend = 'webgpu'
    } catch {
      post({ type: 'webgpu-failed' })
      post({ type: 'status', message: 'WebGPU could not run this model; using CPU…', state: 'preparing' })
      synthesizer = null
    }
  }

  if (!synthesizer) {
    post({
      type: 'status',
      message: threads > 1
        ? 'Loading Supertonic on CPU (' + threads + ' threads)…'
        : 'Loading Supertonic on CPU…',
      state: 'preparing'
    })
    synthesizer = await pipeline('text-to-speech', payload.repo, {
      revision: payload.revision,
      dtype: 'fp32',
      device: 'wasm'
    })
    backend = 'wasm'
  }

  post({
    type: 'ready',
    sampleRate: 44_100,
    voices: payload.voices || [],
    backend,
    threads
  })
}

self.onmessage = async event => {
  const { type, payload } = event.data || {}
  try {
    if (type === 'init') await init(payload)
    else if (type === 'speak') await speak(payload)
    else if (type === 'stop') {
      stopped = true
      if (!speaking) post({ type: 'done', stopped: true })
    } else if (type === 'dispose') {
      stopped = true
      try { await synthesizer?.dispose?.() } catch {}
      synthesizer = null
      post({ type: 'disposed' })
      self.close()
    }
  } catch (error) {
    speaking = false
    post({
      type: 'error',
      message: String(error?.message || error),
      code: error?.code || 'TTS_PROVIDER_FAILED'
    })
  }
}
