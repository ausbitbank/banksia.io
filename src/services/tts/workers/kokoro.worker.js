// Kokoro 82M worker.
//
// Transformers.js loads the pinned q8 ONNX graph from the browser cache and a
// bundled eSpeak NG phonemiser converts text locally. No network request is
// made for post text, and the model is only present after an explicit download.

import { AutoTokenizer, StyleTextToSpeech2Model, Tensor, env } from '@huggingface/transformers'
import { phonemize } from 'phonemizer'

let tokenizer = null
let model = null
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
  env.backends.onnx.wasm.numThreads = 1
  env.backends.onnx.wasm.proxy = false
  env.backends.onnx.wasm.wasmPaths = {
    mjs: wasmPath + 'ort-wasm-simd-threaded.jsep.mjs',
    wasm: wasmPath + 'ort-wasm-simd-threaded.jsep.wasm'
  }
}

async function readCached (url) {
  const cache = await caches.open('transformers-cache')
  const response = await cache.match(url)
  if (!response) throw new Error('A Kokoro model file is missing. Download the engine again.')
  return new Float32Array(await response.arrayBuffer())
}

function splitText (text, limit = 320) {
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

function styleFor (voiceData, tokenCount) {
  const start = 256 * Math.min(Math.max(tokenCount - 2, 0), 509)
  return voiceData.slice(start, start + 256)
}

async function speak ({ text, voice, rate = 1 }) {
  if (!model || !tokenizer) throw new Error('Kokoro is not loaded.')
  if (speaking) throw new Error('Kokoro is already speaking.')
  const voiceData = await readCached(files['voices/' + voice + '.bin'])
  const chunks = splitText(text)
  speaking = true
  stopped = false
  let started = false
  try {
    for (const chunk of chunks) {
      if (stopped) break
      post({ type: 'speech-span', text: chunk })
      const words = await phonemize(chunk, 'en-us')
      const phonemes = words.join(' ').trim()
      if (!phonemes) continue
      const encoded = tokenizer(phonemes, { truncation: true })
      const inputIds = encoded.input_ids
      if (!inputIds?.dims?.length) continue
      const style = styleFor(voiceData, inputIds.dims.at(-1))
      const output = await model({
        input_ids: inputIds,
        style: new Tensor('float32', style, [1, 256]),
        speed: new Tensor('float32', [rate], [1])
      })
      if (stopped) break
      const pcm = new Float32Array(output.waveform.data)
      if (!started) {
        started = true
        post({ type: 'started', sampleRate: 24_000 })
      }
      post({ type: 'audio', sampleRate: 24_000, data: pcm }, [pcm.buffer])
    }
    post({ type: 'done' })
  } finally {
    speaking = false
  }
}

async function init (payload) {
  files = payload.files || {}
  const repo = payload.repo
  const revision = payload.revision
  configureRuntime(payload.wasmPath || '/statics/ort/', payload.baseUrl)
  post({ type: 'status', message: 'Loading Kokoro tokenizer…', state: 'preparing' })
  tokenizer = await AutoTokenizer.from_pretrained(repo, { revision })
  post({ type: 'status', message: 'Loading Kokoro model…', state: 'preparing' })
  model = await StyleTextToSpeech2Model.from_pretrained(repo, {
    revision,
    dtype: 'q8',
    device: 'wasm'
  })
  post({
    type: 'ready',
    sampleRate: 24_000,
    voices: payload.voices || []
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
      try { await model?.dispose?.() } catch {}
      model = null
      tokenizer = null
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
