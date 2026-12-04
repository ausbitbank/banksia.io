// Pocket TTS 18M worker.
//
// ONNX Runtime Web runs the four streaming graphs on a single WASM thread so
// the page keeps scrolling and voting. The main thread receives 24 kHz PCM
// chunks and schedules them with Web Audio. No post text leaves this worker.

import * as ort from 'onnxruntime-web/wasm'
import { createSentencePiece } from '../sentencepiece'

const CACHE_FALLBACK = 'banksia-tts-models-v1'
const CHUNK_TOKENS = 50
const DECODE_BATCH = 12
const FIRST_DECODE_BATCH = 3
const SENTENCE_RE = /[^.!?]+[.!?]+|[^.!?]+$/g

let bundle = null
let tokenizer = null
let voiceRecords = {}
let sessions = {}
let cacheName = CACHE_FALLBACK
let ready = false
let speaking = false
let stopped = false
let disposed = false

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

function filled (shape, dtype, fill = 0) {
  const size = shape.reduce((total, value) => total * value, 1)
  if (dtype === 'int64') return new BigInt64Array(size)
  if (dtype === 'bool') return new Uint8Array(size)
  const data = new Float32Array(size)
  if (fill === 'nan') data.fill(NaN)
  else if (fill === 'ones') data.fill(1)
  return data
}

function stateEntries (graph) {
  return graph.states.map(entry => ({
    name: entry.name,
    output: entry.output,
    shape: entry.shape,
    dtype: entry.dtype,
    dynamic: entry.dynamic || {}
  }))
}

function initState (entries, overrides = {}) {
  const state = {}
  for (const entry of entries) {
    const shape = entry.shape.map((value, index) => {
      if (value !== -1) return value
      return overrides[index] ?? 0
    })
    state[entry.name] = makeTensor(entry.dtype, filled(shape, entry.dtype), shape)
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

function parseVoiceBin (buffer) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 0
  const magic = new TextDecoder().decode(bytes.subarray(0, 5))
  offset += 5
  if (magic !== 'PTVB1') throw new Error('Unsupported Pocket TTS voice bundle')
  const count = view.getUint32(offset, true)
  offset += 4
  const voices = {}

  for (let voiceIndex = 0; voiceIndex < count; voiceIndex++) {
    const nameLength = view.getUint16(offset, true)
    offset += 2
    const name = new TextDecoder().decode(bytes.subarray(offset, offset + nameLength))
    offset += nameLength
    const tensorCount = view.getUint16(offset, true)
    offset += 2
    const tensors = {}

    for (let tensorIndex = 0; tensorIndex < tensorCount; tensorIndex++) {
      const keyLength = view.getUint16(offset, true)
      offset += 2
      const key = new TextDecoder().decode(bytes.subarray(offset, offset + keyLength))
      offset += keyLength
      const dtypeCode = view.getUint8(offset)
      offset += 1
      const rank = view.getUint8(offset)
      offset += 1
      const shape = []
      for (let dim = 0; dim < rank; dim++) {
        shape.push(view.getUint32(offset, true))
        offset += 4
      }
      const byteLength = view.getUint32(offset, true)
      offset += 4
      let data
      if (dtypeCode === 0) data = new Float32Array(bytes.buffer.slice(bytes.byteOffset + offset, bytes.byteOffset + offset + byteLength))
      else if (dtypeCode === 1) data = new BigInt64Array(bytes.buffer.slice(bytes.byteOffset + offset, bytes.byteOffset + offset + byteLength))
      else if (dtypeCode === 2) data = new Uint8Array(bytes.buffer.slice(bytes.byteOffset + offset, bytes.byteOffset + offset + byteLength))
      else throw new Error('Unsupported Pocket TTS voice tensor dtype ' + dtypeCode)
      offset += byteLength
      tensors[key] = { data, shape, dtype: dtypeCode === 0 ? 'float32' : dtypeCode === 1 ? 'int64' : 'bool' }
    }
    voices[name] = tensors
  }
  return voices
}

function buildFlowState (voice, capacity) {
  const entries = stateEntries(bundle.graphs.flow_lm_main)
  const state = {}
  const voiceLength = Number(voice.state_offset.data[0])
  for (const entry of entries) {
    if (entry.name === 'state_offset') {
      state[entry.name] = makeTensor('int64', BigInt64Array.from([BigInt(voiceLength)]), [1])
      continue
    }
    const source = voice[entry.name]
    if (!source) throw new Error('Voice bundle is missing ' + entry.name)
    const shape = source.shape.slice()
    shape[2] = capacity
    const data = new Float32Array(shape.reduce((total, value) => total * value, 1))
    const perFrame = shape[3] * shape[4]
    for (let kv = 0; kv < shape[0]; kv++) {
      const sourceStart = kv * source.shape[2] * perFrame
      const targetStart = kv * capacity * perFrame
      data.set(source.data.subarray(sourceStart, sourceStart + source.shape[2] * perFrame), targetStart)
    }
    state[entry.name] = makeTensor('float32', data, shape)
  }
  return state
}

function updateFlowState (state, output) {
  for (const entry of stateEntries(bundle.graphs.flow_lm_main)) {
    const value = output[entry.output]
    if (value) state[entry.name] = value
  }
}

function prepareText (text) {
  let prompt = String(text || '').replace(/\r/g, ' ').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim()
  if (!prompt) return ''
  const wordCount = prompt.split(/\s+/).filter(Boolean).length
  if (!/[A-ZÀ-Þ]/.test(prompt[0])) prompt = prompt[0].toUpperCase() + prompt.slice(1)
  if (/[0-9A-Za-zÀ-ÿ]$/.test(prompt)) prompt += '.'
  if (wordCount < 5) prompt = '        ' + prompt
  return prompt
}

function splitChunks (text) {
  const prompt = prepareText(text)
  if (!prompt) return []
  const sentences = prompt.match(SENTENCE_RE)?.map(value => value.trim()).filter(Boolean) || [prompt]
  const chunks = []
  let current = ''
  for (const sentence of sentences) {
    const sentenceIds = tokenizer.encodeIds(sentence)
    if (sentenceIds.length > CHUNK_TOKENS) {
      if (current) {
        chunks.push(current)
        current = ''
      }
      for (let index = 0; index < sentenceIds.length; index += CHUNK_TOKENS) {
        const part = tokenizer.decodeIds(sentenceIds.slice(index, index + CHUNK_TOKENS)).trim()
        if (part) chunks.push(part)
      }
      continue
    }
    if (!current) {
      current = sentence
      continue
    }
    const combined = current + ' ' + sentence
    if (tokenizer.encodeIds(combined).length > CHUNK_TOKENS) {
      chunks.push(current)
      current = sentence
    } else {
      current = combined
    }
  }
  if (current) chunks.push(current)
  return chunks.map(chunk => prepareText(chunk)).filter(Boolean)
}

function framesAfterEos (text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length
  const config = bundle.eos?.frames_after_eos || {}
  return words <= (config.max_short_words ?? 4)
    ? Number(config.short ?? 4)
    : Number(config.long ?? 3)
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
  const embeddings = output.embeddings
  return embeddings.dims.length === 2
    ? makeTensor('float32', new Float32Array(embeddings.data), [1, embeddings.dims[0], embeddings.dims[1]])
    : embeddings
}

async function runFlow (sequence, textEmbeddings, state) {
  const output = await sessions.flowMain.run({
    sequence,
    text_embeddings: textEmbeddings,
    ...state
  })
  updateFlowState(state, output)
  return output
}

async function decodeLatents (latents, mimiState) {
  const frames = latents.length
  if (!frames) return null
  const latentData = new Float32Array(frames * 32)
  for (let index = 0; index < frames; index++) latentData.set(latents[index], index * 32)
  const output = await sessions.mimiDecoder.run({
    latent: makeTensor('float32', latentData, [1, frames, 32]),
    ...mimiState
  })
  for (const entry of stateEntries(bundle.graphs.mimi_decoder)) {
    const value = output[entry.output]
    if (value) mimiState[entry.name] = value
  }
  return new Float32Array(output.audio.data)
}

async function generateChunk (chunk, voice, sampleRate) {
  const tokenIds = tokenizer.encodeIds(chunk)
  if (!tokenIds.length) return
  const maxFrames = Math.max(
    8,
    Math.ceil((tokenIds.length / (bundle.max_gen?.tokens_per_second || 3) + (bundle.max_gen?.padding_seconds || 2)) * (bundle.frame_rate || 12.5))
  )
  const capacity = Number(voice.state_offset.data[0]) + tokenIds.length + maxFrames + 8
  const state = buildFlowState(voice, capacity)
  const emptyText = makeTensor('float32', new Float32Array(0), [1, 0, 512])
  const embeddings = await runTextConditioner(tokenIds)
  await runFlow(makeTensor('float32', new Float32Array(0), [1, 0, 32]), embeddings, state)

  const mimiState = initState(stateEntries(bundle.graphs.mimi_decoder))
  const pending = []
  let decodedFrames = 0
  let sequence = makeTensor('float32', new Float32Array(32).fill(NaN), [1, 1, 32])
  let eosStep = null
  const afterEos = framesAfterEos(chunk)
  const threshold = bundle.eos?.threshold ?? -1
  const minFrames = bundle.eos?.min_frames ?? 6
  let started = false

  const flush = async force => {
    const available = pending.length - decodedFrames
    let size = 0
    if (force) size = available
    else if (!started && available >= FIRST_DECODE_BATCH) size = FIRST_DECODE_BATCH
    else if (available >= DECODE_BATCH) size = DECODE_BATCH
    if (size <= 0) return
    const slice = pending.slice(decodedFrames, decodedFrames + size)
    decodedFrames += size
    const pcm = await decodeLatents(slice, mimiState)
    if (!pcm) return
    if (!started) {
      started = true
      post({ type: 'started', sampleRate })
    }
    post({ type: 'audio', sampleRate, data: pcm }, [pcm.buffer])
  }

  for (let step = 0; step < maxFrames; step++) {
    if (stopped) return
    const output = await runFlow(sequence, emptyText, state)
    const eosLogit = Number(output.eos_logit.data[0])
    if (step >= minFrames && eosStep === null && eosLogit > threshold) eosStep = step
    const shouldStop = eosStep !== null && step >= eosStep + afterEos

    const flow = await sessions.flow.run({
      c: output.conditioning,
      x: makeTensor('float32', noise(32, bundle.temperature ?? 0.3), [1, 32])
    })
    const latent = new Float32Array(flow.latent.data)
    pending.push(latent)
    sequence = makeTensor('float32', new Float32Array(latent), [1, 1, 32])
    await flush(shouldStop)
    if (shouldStop) break
    if (step > 0 && step % 16 === 0) await new Promise(resolve => setTimeout(resolve, 0))
  }
  await flush(true)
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
  try {
    for (let index = 0; index < chunks.length; index++) {
      if (stopped) break
      status('Synthesising ' + (index + 1) + ' of ' + chunks.length + '…', 'speaking')
      post({ type: 'speech-span', text: chunks[index] })
      await generateChunk(chunks[index], selected, bundle.sample_rate)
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
  ort.env.wasm.wasmPaths = payload.wasmPath || '/statics/ort/'
  ort.env.wasm.numThreads = 1
  ort.env.wasm.simd = true
  ort.env.wasm.proxy = false

  const [bundleBytes, tokenizerBytes, voiceBytes] = await Promise.all([
    readCached(payload.files['bundle.json']),
    readCached(payload.files['tokenizer.model']),
    readCached(payload.files['voices.bin'])
  ])
  bundle = JSON.parse(new TextDecoder().decode(bundleBytes))
  tokenizer = createSentencePiece(tokenizerBytes.buffer.slice(tokenizerBytes.byteOffset, tokenizerBytes.byteOffset + tokenizerBytes.byteLength))
  voiceRecords = parseVoiceBin(voiceBytes.buffer.slice(voiceBytes.byteOffset, voiceBytes.byteOffset + voiceBytes.byteLength))

  const sessionOptions = {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all'
  }
  status('Preparing text encoder…', 'preparing')
  sessions.textConditioner = await ort.InferenceSession.create(await readCached(payload.files['text_conditioner.onnx']), sessionOptions)
  status('Preparing speech model…', 'preparing')
  sessions.flowMain = await ort.InferenceSession.create(await readCached(payload.files[payload.flowFile]), sessionOptions)
  status('Preparing sampler…', 'preparing')
  sessions.flow = await ort.InferenceSession.create(await readCached(payload.files['flow_lm_flow.onnx']), sessionOptions)
  status('Preparing audio decoder…', 'preparing')
  sessions.mimiDecoder = await ort.InferenceSession.create(await readCached(payload.files['mimi_decoder.onnx']), sessionOptions)

  ready = true
  post({
    type: 'ready',
    sampleRate: Number(bundle.sample_rate) || 24_000,
    voices: bundle.predefined_voices || Object.keys(voiceRecords),
    quality: payload.quality || 'balanced'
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
      if (!speaking) post({ type: 'done', stopped: true })
    } else if (type === 'dispose') {
      disposed = true
      stopped = true
      for (const session of Object.values(sessions)) {
        try { await session.release?.() } catch {}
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
