// Pocket TTS 100M Mimi decoder worker.
//
// The flow model and the Mimi decoder are independent after the flow produces
// latents. Running the decoder in its own worker lets it overlap with flow
// generation on another CPU core, which keeps 100M playback ahead of real time
// on ordinary multi-core machines.

import { bestEffort } from 'src/utils/bestEffort'

import * as ort from 'onnxruntime-web/wasm'

const CACHE_FALLBACK = 'banksia-tts-pocket-100m-v1'

let session = null
let stateManifest = []
let state = {}
let cacheName = CACHE_FALLBACK
let sampleRate = 24_000
let stopped = false
let disposed = false

function post (message, transfer = []) {
  self.postMessage(message, transfer)
}

function makeTensor (dtype, data, shape) {
  return new ort.Tensor(dtype, data, shape)
}

function filled (shape, dtype, fill = 'zeros') {
  const size = shape.reduce((total, value) => total * value, 1)
  if (dtype === 'int64') return new BigInt64Array(size)
  if (dtype === 'bool') return new Uint8Array(size)
  const data = new Float32Array(size)
  if (fill === 'nan') data.fill(NaN)
  else if (fill === 'ones') data.fill(1)
  return data
}

function initState (manifest) {
  const next = {}
  for (const entry of manifest) {
    next[entry.input_name] = makeTensor(entry.dtype, filled(entry.shape, entry.dtype, entry.fill), entry.shape)
  }
  return next
}

function updateState (output) {
  for (const entry of stateManifest) {
    const value = output[entry.output_name]
    if (value) state[entry.input_name] = value
  }
}

async function readCached (url) {
  const cache = await caches.open(cacheName)
  const response = await cache.match(url)
  if (!response) {
    throw new Error('The ' + url.split('/').pop() + ' file is not downloaded. Download the engine again.')
  }
  return new Uint8Array(await response.arrayBuffer())
}

async function init (payload) {
  cacheName = payload.cacheName || CACHE_FALLBACK
  sampleRate = Number(payload.sampleRate) || 24_000
  stateManifest = payload.stateManifest || []
  ort.env.wasm.wasmPaths = payload.wasmPath || '/statics/ort/'
  ort.env.wasm.numThreads = 1
  ort.env.wasm.simd = true
  ort.env.wasm.proxy = false
  session = await ort.InferenceSession.create(
    await readCached(payload.files[payload.graphFile]),
    { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }
  )
  state = initState(stateManifest)
  post({ type: 'ready' })
}

async function decode (payload) {
  if (!session) throw new Error('The Pocket audio decoder is not ready.')
  const frames = Number(payload.frames) || 0
  if (!frames) return
  const data = payload.data instanceof Float32Array ? payload.data : new Float32Array(payload.data)
  const output = await session.run({
    latent: makeTensor('float32', data, [1, frames, 32]),
    ...state
  })
  updateState(output)
  if (stopped) return
  const audio = output.audio || output[Object.keys(output)[0]]
  const pcm = new Float32Array(audio.data)
  post({
    type: 'audio',
    id: payload.id,
    speakId: payload.speakId,
    segmentId: payload.segmentId,
    sampleRate,
    data: pcm
  }, [pcm.buffer])
}

self.onmessage = async event => {
  const { type, payload } = event.data || {}
  if (disposed && type !== 'init') return
  try {
    if (type === 'init') {
      stopped = false
      disposed = false
      await init(payload)
    } else if (type === 'reset') {
      state = initState(stateManifest)
    } else if (type === 'start') {
      stopped = false
    } else if (type === 'stop') {
      stopped = true
    } else if (type === 'decode') {
      await decode(payload)
    } else if (type === 'dispose') {
      disposed = true
      stopped = true
      await bestEffort(() => session?.release?.())
      session = null
      state = {}
      post({ type: 'disposed' })
      self.close()
    }
  } catch (error) {
    post({
      type: 'error',
      message: String(error?.message || error),
      code: error?.code || 'TTS_PROVIDER_FAILED'
    })
  }
}
