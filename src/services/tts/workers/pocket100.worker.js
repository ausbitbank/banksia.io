// Pocket TTS 100M worker.
//
// The multilingual Pocket model uses the schema-3 ONNX INT8 export. It runs
// the four streaming graphs on WASM and streams 24 kHz PCM back to the page.
// Post text never leaves this worker.

import { bestEffort, ignoreError } from 'src/utils/bestEffort'
import * as ort from 'onnxruntime-web/wasm'
import { Tokenizer } from '@huggingface/tokenizers'
import { wasmThreadCount } from '../../../utils/ttsAcceleration'
import { parseVoiceBin } from './pocketVoice'
import { buildTokenChunks } from './pocketChunker'

const CACHE_FALLBACK = 'banksia-tts-pocket-100m-v1'
const DECODE_BATCH = 12
const FIRST_DECODE_BATCH = 3
const PLACEHOLDER_CHAR = '\uE000'

let bundle = null
let tokenizer = null
let isSupportedChar = () => true
let byteTokenIds = null
let placeholderId = -1
let hardBoundaryIds = null
let softBoundaryIds = null
let voiceRecords = {}
let sessions = {}
let cacheName = CACHE_FALLBACK
let ready = false
let speaking = false
let stopped = false
let disposed = false
let mimiWorker = null
let mimiReady = null
let decodeId = 0
let speakId = 0

function post (message, transfer = []) {
  self.postMessage(message, transfer)
}

function status (message, state = 'loading') {
  post({ type: 'status', message, state })
}

function fail (error) {
  post({
    type: 'error',
    message: String(error?.message || error),
    code: error?.code || 'TTS_PROVIDER_FAILED'
  })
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
  const state = {}
  for (const entry of manifest) {
    state[entry.input_name] = makeTensor(entry.dtype, filled(entry.shape, entry.dtype, entry.fill), entry.shape)
  }
  return state
}

function updateState (state, output, manifest) {
  for (const entry of manifest) {
    const value = output[entry.output_name]
    if (value) state[entry.input_name] = value
  }
}

function buildVoiceState (voice) {
  const state = initState(bundle.flow_lm_state_manifest)
  for (const entry of bundle.flow_lm_state_manifest) {
    const source = voice[entry.module + '/' + entry.key]
    if (!source) continue
    const target = state[entry.input_name]
    if (entry.key === 'cache') {
      const kv = target.dims[0]
      const batch = target.dims[1]
      const capacity = target.dims[2]
      const perFrame = target.dims[3] * target.dims[4]
      const sourceCapacity = source.shape[2]
      for (let k = 0; k < kv; k++) {
        for (let b = 0; b < batch; b++) {
          const sourceStart = ((k * batch + b) * sourceCapacity) * perFrame
          const targetStart = ((k * batch + b) * capacity) * perFrame
          target.data.set(
            source.data.subarray(sourceStart, sourceStart + sourceCapacity * perFrame),
            targetStart
          )
        }
      }
    } else if (source.data.length === target.data.length) {
      target.data.set(source.data)
    } else {
      target.data.set(source.data.subarray(0, target.data.length))
    }
  }
  return state
}

async function readCached (url) {
  const cache = await caches.open(cacheName)
  const response = await cache.match(url)
  if (!response) {
    throw new Error('The ' + url.split('/').pop() + ' file is not downloaded. Download the engine again.')
  }
  return new Uint8Array(await response.arrayBuffer())
}

function buildTokenizerSupport (tokenizerJson) {
  const bytes = {}
  const hardBoundaries = new Set(['.', '!', '?', '...', '…', '。'])
  const softBoundaries = new Set([',', ';', ':', '—', '–'])
  const hardIds = new Set()
  const softIds = new Set()
  const vocab = tokenizerJson.model?.vocab || []
  for (let index = 0; index < vocab.length; index++) {
    const token = String(vocab[index][0])
    const byte = /^<0x([0-9A-F]{2})>$/.exec(token)
    if (byte) bytes[parseInt(byte[1], 16)] = index
    if (hardBoundaries.has(token)) hardIds.add(index)
    if (softBoundaries.has(token)) softIds.add(index)
  }
  const scores = vocab.map(entry => Number(entry[1]) || 0)
  const minScore = scores.length ? Math.min(...scores) : 0
  tokenizerJson.model.vocab.push([PLACEHOLDER_CHAR, minScore - 10])
  return {
    byteTokenIds: bytes,
    placeholderId: tokenizerJson.model.vocab.length - 1,
    hardBoundaryIds: hardIds,
    softBoundaryIds: softIds
  }
}

/**
 * Append any character the 4000-token Unigram vocabulary cannot encode as its
 * UTF-8 byte tokens. The JavaScript Unigram encoder does not implement byte
 * fallback, so it would otherwise emit <unk> for common letters such as `w` in
 * French or `Ä` in German. A private-use placeholder keeps the surrounding word
 * tokenisation intact, then the placeholder IDs are replaced with byte tokens.
 */
function encodeIds (text) {
  const unsupported = []
  let marked = ''
  for (const char of String(text || '')) {
    if (isSupportedChar(char)) {
      marked += char
    } else {
      marked += PLACEHOLDER_CHAR
      unsupported.push(char)
    }
  }
  const ids = tokenizer.encode(marked).ids
  const output = []
  let index = 0
  for (const id of ids) {
    if (id === placeholderId) {
      const char = unsupported[index++]
      if (!char) continue
      for (const byte of new TextEncoder().encode(char)) {
        const byteId = byteTokenIds[byte]
        if (byteId !== undefined) output.push(byteId)
      }
    } else if (id !== 0) {
      output.push(id)
    }
  }
  return output
}

function normalizeText (raw) {
  let text = String(raw || '').replace(/\r/g, ' ').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  text = text.replace(/…/g, '...')
  for (const [from, to] of Object.entries(bundle.replace_characters || {})) {
    text = text.split(from).join(to)
  }
  if (bundle.remove_semicolons) text = text.replace(/;/g, ',')
  if (bundle.capitalize_first_letter && !/[A-ZÀ-Þ]/.test(text[0])) {
    text = text[0].toUpperCase() + text.slice(1)
  }
  if (bundle.append_terminal_punctuation && /[0-9A-Za-zÀ-ÿ]$/.test(text)) text += '.'
  const words = text.split(/\s+/).filter(Boolean).length
  if (bundle.pad_with_spaces_for_short_inputs && words < 5) text = '        ' + text
  return text
}

function splitChunks (text) {
  const prepared = normalizeText(text)
  if (!prepared) return []
  const tokenIds = tokenizer.encodeIds(prepared)
  if (!tokenIds.length) return []
  return buildTokenChunks({
    tokenIds,
    tokenizer,
    hardBoundaryIds,
    softBoundaryIds,
    limit: Number(bundle.max_token_per_chunk) || 50
  }).map(chunk => ({
    text: chunk.text,
    spoken: normalizeText(chunk.text)
  }))
}

function framesAfterEos (text) {
  if (bundle.model_recommended_frames_after_eos) return Number(bundle.model_recommended_frames_after_eos)
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length
  return words <= 4 ? 5 : 3
}

function noise (size, temperature) {
  const data = new Float32Array(size)
  const std = Math.sqrt(temperature)
  for (let index = 0; index < size; index++) {
    let u = 0
    let v = 0
    while (u === 0) u = Math.random()
    while (v === 0) v = Math.random()
    data[index] = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * std
  }
  return data
}

async function runTextConditioner (tokenIds) {
  const input = makeTensor(
    'int64',
    BigInt64Array.from(tokenIds.map(token => BigInt(token))),
    [1, tokenIds.length]
  )
  const output = await sessions.textConditioner.run({ token_ids: input })
  const embeddings = output.text_embeddings || output.embeddings || output[Object.keys(output)[0]]
  if (!embeddings) throw new Error('The Pocket text encoder returned no embeddings.')
  return embeddings.dims.length === 2
    ? makeTensor('float32', new Float32Array(embeddings.data), [1, embeddings.dims[0], embeddings.dims[1]])
    : embeddings
}

async function runFlowMain (sequence, textEmbeddings, state) {
  const output = await sessions.flowMain.run({
    sequence,
    text_embeddings: textEmbeddings,
    ...state
  })
  updateState(state, output, bundle.flow_lm_state_manifest)
  return output
}

async function runFlowStep (conditioning, initialLatent) {
  const steps = Math.max(1, Number(bundle.sampler_decode_steps) || 1)
  const dt = 1 / steps
  let latent = initialLatent
  for (let step = 0; step < steps; step++) {
    const from = step / steps
    const to = from + dt
    const output = await sessions.flow.run({
      c: conditioning,
      s: makeTensor('float32', new Float32Array([from]), [1, 1]),
      t: makeTensor('float32', new Float32Array([to]), [1, 1]),
      x: makeTensor('float32', latent, [1, latent.length])
    })
    const direction = output.flow_dir || output.latent || output[Object.keys(output)[0]]
    const next = new Float32Array(latent.length)
    for (let index = 0; index < latent.length; index++) {
      next[index] = latent[index] + direction.data[index] * dt
    }
    latent = next
  }
  return latent
}

async function generateChunk (chunk, voice, sampleRate, segmentId) {
  const tokenIds = tokenizer.encodeIds(chunk)
  if (!tokenIds.length) return
  const frameRate = Number(bundle.frame_rate) || 12.5
  const maxFrames = Math.max(8, Math.ceil((tokenIds.length / 3 + 2) * frameRate))
  const state = buildVoiceState(voice)
  const embeddings = await runTextConditioner(tokenIds)
  const emptySequence = makeTensor('float32', new Float32Array(0), [1, 0, 32])
  const emptyText = makeTensor('float32', new Float32Array(0), [1, 0, Number(bundle.conditioning_dim) || 1024])
  await runFlowMain(emptySequence, embeddings, state)

  const pending = []
  let decodedFrames = 0
  let sequence = makeTensor('float32', new Float32Array(32).fill(NaN), [1, 1, 32])
  let eosStep = null
  const afterEos = framesAfterEos(chunk.spoken)
  const threshold = Number(bundle.eos_threshold ?? -4)
  const minFrames = Number(bundle.min_frames_before_eos ?? 6)
  let started = false

  const flush = force => {
    const available = pending.length - decodedFrames
    let size = 0
    if (force) size = available
    else if (!started && available >= FIRST_DECODE_BATCH) size = FIRST_DECODE_BATCH
    else if (available >= DECODE_BATCH) size = DECODE_BATCH
    if (size <= 0) return
    const slice = pending.slice(decodedFrames, decodedFrames + size)
    decodedFrames += size
    const data = new Float32Array(size * 32)
    for (let index = 0; index < size; index++) data.set(slice[index], index * 32)
    decodeId += 1
    mimiWorker.postMessage({
      type: 'decode',
      payload: {
        id: decodeId,
        speakId,
        segmentId,
        frames: size,
        data
      }
    }, [data.buffer])
    if (!started) {
      started = true
      post({ type: 'started', sampleRate })
    }
  }

  for (let step = 0; step < maxFrames; step++) {
    if (stopped) return
    const output = await runFlowMain(sequence, emptyText, state)
    const eosLogit = Number(output.eos_logit.data[0])
    if (step >= minFrames && eosStep === null && eosLogit > threshold) eosStep = step
    const shouldStop = eosStep !== null && step >= eosStep + afterEos
    const latent = await runFlowStep(
      output.conditioning,
      noise(32, Number(bundle.temperature) || 0.3)
    )
    pending.push(latent)
    sequence = makeTensor('float32', new Float32Array(latent), [1, 1, 32])
    flush(shouldStop)
    if (shouldStop) break
    if (step > 0 && step % 16 === 0) await new Promise(resolve => setTimeout(resolve, 0))
  }
  flush(true)
}

async function speak ({ text, voice = 'alba' }) {
  if (!ready) throw new Error('The Pocket TTS model is not ready.')
  if (speaking) throw new Error('Pocket TTS is already speaking.')
  const selected = voiceRecords[voice] || voiceRecords[bundle.predefined_voices?.[0]] || Object.values(voiceRecords)[0]
  if (!selected) throw new Error('No Pocket TTS voice is available.')
  const chunks = splitChunks(text)
  if (!chunks.length) {
    post({ type: 'done' })
    return
  }
  speaking = true
  stopped = false
  speakId += 1
  mimiWorker.postMessage({ type: 'reset' })
  mimiWorker.postMessage({ type: 'start' })
  let segmentId = 0
  try {
    for (let index = 0; index < chunks.length; index++) {
      if (stopped) break
      segmentId += 1
      status('Synthesising ' + (index + 1) + ' of ' + chunks.length + '…', 'speaking')
      post({ type: 'speech-span', id: segmentId, text: chunks[index].text })
      await generateChunk(chunks[index].spoken, selected, Number(bundle.sample_rate) || 24_000, segmentId)
      post({ type: 'speech-span-end', id: segmentId })
    }
    post({ type: 'done' })
  } finally {
    speaking = false
  }
}

async function init (payload) {
  cacheName = payload.cacheName || CACHE_FALLBACK
  disposed = false
  ready = false
  status('Loading Pocket TTS…', 'preparing')
  const threads = wasmThreadCount({
    isolated: Boolean(self.crossOriginIsolated),
    cores: self.navigator?.hardwareConcurrency
  })
  ort.env.wasm.wasmPaths = payload.wasmPath || '/statics/ort/'
  ort.env.wasm.numThreads = threads
  ort.env.wasm.simd = true
  ort.env.wasm.proxy = false
  const graphs = payload.graphs || {}
  const tokenizerFile = payload.tokenizerFile || 'tokenizer.json'
  const [bundleBytes, tokenizerBytes, voiceBytes] = await Promise.all([
    readCached(payload.files['bundle.json']),
    readCached(payload.files[tokenizerFile]),
    readCached(payload.files['voices.bin'])
  ])
  bundle = JSON.parse(new TextDecoder().decode(bundleBytes))
  const tokenizerJson = JSON.parse(new TextDecoder().decode(tokenizerBytes))
  const support = buildTokenizerSupport(tokenizerJson)
  byteTokenIds = support.byteTokenIds
  placeholderId = support.placeholderId
  hardBoundaryIds = support.hardBoundaryIds
  softBoundaryIds = support.softBoundaryIds
  const hfTokenizer = new Tokenizer(tokenizerJson, {})
  const supportCache = new Map()
  isSupportedChar = char => {
    if (/\s/u.test(char)) return true
    const cached = supportCache.get(char)
    if (cached !== undefined) return cached
    let supported = false
    try {
      const ids = hfTokenizer.encode(char).ids
      supported = ids.length > 0 && !ids.includes(0)
    } catch {
      // Keep the byte fallback for characters the tokenizer cannot inspect.
      ignoreError()
    }
    supportCache.set(char, supported)
    return supported
  }
  tokenizer = {
    encode (text) {
      return hfTokenizer.encode(text)
    },
    encodeIds,
    decodeIds (ids) {
      return hfTokenizer.decode(ids)
    }
  }
  voiceRecords = parseVoiceBin(voiceBytes.buffer.slice(voiceBytes.byteOffset, voiceBytes.byteOffset + voiceBytes.byteLength))

  mimiWorker = new Worker(new URL('./pocket100Mimi.worker.js', import.meta.url), { type: 'module' })
  mimiReady = new Promise((resolve, reject) => {
    let settled = false
    const finish = (callback, value) => {
      if (settled) return
      settled = true
      callback(value)
    }
    mimiWorker.addEventListener('message', event => {
      const message = event.data || {}
      if (message.type === 'ready') {
        finish(resolve)
      } else if (message.type === 'audio') {
        if (message.speakId !== speakId) return
        post({
          type: 'audio',
          id: message.id,
          segmentId: message.segmentId,
          sampleRate: message.sampleRate,
          data: message.data
        }, [message.data.buffer])
      } else if (message.type === 'error') {
        if (!settled) finish(reject, new Error(message.message))
        else post({ type: 'error', message: message.message, code: message.code })
      }
    })
    mimiWorker.addEventListener('error', event => {
      finish(reject, new Error(event.message || 'The Pocket audio decoder failed to start.'))
    })
  })
  mimiWorker.postMessage({
    type: 'init',
    payload: {
      files: payload.files,
      graphFile: graphs.mimiDecoder,
      cacheName,
      stateManifest: bundle.mimi_state_manifest,
      wasmPath: payload.wasmPath,
      sampleRate: Number(bundle.sample_rate) || 24_000
    }
  })

  const sessionOptions = {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all'
  }
  status('Preparing text encoder…', 'preparing')
  sessions.textConditioner = await ort.InferenceSession.create(
    await readCached(payload.files[graphs.textConditioner]),
    sessionOptions
  )
  status('Preparing speech model…', 'preparing')
  sessions.flowMain = await ort.InferenceSession.create(
    await readCached(payload.files[graphs.flowMain]),
    sessionOptions
  )
  status('Preparing sampler…', 'preparing')
  sessions.flow = await ort.InferenceSession.create(
    await readCached(payload.files[graphs.flow]),
    sessionOptions
  )
  status('Preparing audio decoder…', 'preparing')
  await mimiReady

  ready = true
  post({
    type: 'ready',
    sampleRate: Number(bundle.sample_rate) || 24_000,
    voices: bundle.predefined_voices || Object.keys(voiceRecords),
    quality: payload.quality || 'en'
  })
}

self.onmessage = async event => {
  const { type, payload } = event.data || {}
  if (disposed && type !== 'init') return
  try {
    if (type === 'init') await init(payload)
    else if (type === 'speak') await speak(payload)
    else if (type === 'stop') {
      stopped = true
      mimiWorker?.postMessage({ type: 'stop' })
      if (!speaking) post({ type: 'done', stopped: true })
    } else if (type === 'dispose') {
      disposed = true
      stopped = true
      mimiWorker?.postMessage({ type: 'dispose' })
      setTimeout(() => { bestEffort(() => mimiWorker?.terminate()) }, 50)
      mimiWorker = null
      for (const session of Object.values(sessions)) {
        await bestEffort(() => session.release?.())
      }
      sessions = {}
      ready = false
      post({ type: 'disposed' })
      self.close()
    }
  } catch (error) {
    speaking = false
    fail(error)
  }
}
