// Pocket TTS 100M worker (the model used by the Pocket TTS browser demo).
//
// This is the older four-graph export: a 100M flow language model, a one-step
// LSD flow head and the Mimi decoder. It is the "Best" Pocket preset; the 18M
// worker stays the smaller Fast/Balanced option. Both run single-threaded in a
// module worker and never send text off-device.

import * as ort from 'onnxruntime-web/wasm'
import { createSentencePiece } from '../sentencepiece'

const CACHE_FALLBACK = 'banksia-tts-models-v1'
const MAX_FRAMES = 500
const LSD_STEPS = 1
const CHUNK_GAP_SEC = 0.25
const SENTENCE_RE = /[^.!?]+[.!?]+|[^.!?]+$/g

let bundle = null
let tokenizer = null
let voiceRecords = {}
let sessions = {}
let cacheName = CACHE_FALLBACK
let sampleRate = 24_000
let latentDim = 32
let conditioningDim = 1024
let maxTokens = 50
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
  post({ type: 'error', message: String(error?.message || error), code: error?.code || 'TTS_PROVIDER_FAILED' })
}

function makeFilledArray (shape, dtype, fill) {
  const size = shape.reduce((total, value) => total * value, 1)
  if (dtype === 'int64') return new BigInt64Array(size)
  if (dtype === 'bool') return new Uint8Array(size)
  const data = new Float32Array(size)
  if (fill === 'nan') data.fill(NaN)
  else if (fill === 'ones') data.fill(1)
  return data
}

function createTensor (dtype, data, dims) {
  return new ort.Tensor(dtype, data, dims)
}

function initStateFromManifest (manifest) {
  const state = {}
  for (const entry of manifest) {
    state[entry.input_name] = createTensor(
      entry.dtype,
      makeFilledArray(entry.shape, entry.dtype, entry.fill),
      entry.shape
    )
  }
  return state
}

function updateStateFromManifestOutputs (state, result, manifest) {
  for (const entry of manifest) state[entry.input_name] = result[entry.output_name]
}

function groupVoiceRecordByModule (record) {
  const grouped = {}
  for (const [key, value] of Object.entries(record)) {
    const slash = key.indexOf('/')
    if (slash === -1) continue
    const moduleName = key.slice(0, slash)
    const tensorKey = key.slice(slash + 1)
    if (!grouped[moduleName]) grouped[moduleName] = {}
    grouped[moduleName][tensorKey] = value
  }
  return grouped
}

function adaptTypedArray (source, entry) {
  const targetShape = entry.shape
  const targetSize = targetShape.reduce((a, b) => a * b, 1)
  const target = makeFilledArray(targetShape, entry.dtype, entry.fill)
  if (source.shape.length === targetShape.length && source.shape.every((dim, idx) => dim === targetShape[idx])) {
    if (entry.dtype === 'int64') return new BigInt64Array(source.data)
    if (entry.dtype === 'bool') return new Uint8Array(source.data)
    return new Float32Array(source.data)
  }
  if (source.data.length === targetSize) {
    if (entry.dtype === 'int64') return new BigInt64Array(source.data)
    if (entry.dtype === 'bool') return new Uint8Array(source.data)
    return new Float32Array(source.data)
  }
  if (source.shape.length !== targetShape.length) return target

  const strides = []
  let stride = 1
  for (let i = source.shape.length - 1; i >= 0; i--) {
    strides[i] = stride
    stride *= source.shape[i]
  }
  const indices = new Array(source.shape.length).fill(0)
  const maxIndices = source.shape.map((dim, idx) => Math.min(dim, targetShape[idx]))
  const targetIndex = coords => {
    let index = 0
    let targetStride = 1
    for (let i = targetShape.length - 1; i >= 0; i--) {
      index += coords[i] * targetStride
      targetStride *= targetShape[i]
    }
    return index
  }
  let done = false
  while (!done) {
    let sourceIndex = 0
    for (let i = 0; i < indices.length; i++) sourceIndex += indices[i] * strides[i]
    target[targetIndex(indices)] = source.data[sourceIndex]
    for (let dim = indices.length - 1; dim >= 0; dim--) {
      indices[dim] += 1
      if (indices[dim] < maxIndices[dim]) break
      indices[dim] = 0
      if (dim === 0) done = true
    }
  }
  return target
}

function deriveStep (moduleState) {
  if (moduleState.step) return { data: BigInt64Array.from([BigInt(moduleState.step.data[0])]), shape: [1], dtype: 'int64' }
  if (moduleState.offset && !moduleState.end_offset) return { data: BigInt64Array.from([BigInt(moduleState.offset.data[0])]), shape: [1], dtype: 'int64' }
  if (moduleState.current_end) return { data: BigInt64Array.from([BigInt(moduleState.current_end.shape[0])]), shape: [1], dtype: 'int64' }
  return { data: BigInt64Array.from([0n]), shape: [1], dtype: 'int64' }
}

function stateFromVoiceRecord (record) {
  const grouped = groupVoiceRecordByModule(record)
  const state = initStateFromManifest(bundle.flow_lm_state_manifest)
  for (const entry of bundle.flow_lm_state_manifest) {
    const moduleState = grouped[entry.module] || {}
    let source = moduleState[entry.key]
    if (!source && entry.key === 'step') source = deriveStep(moduleState)
    if (!source) continue
    state[entry.input_name] = createTensor(entry.dtype, adaptTypedArray(source, entry), entry.shape)
  }
  return state
}

async function readCached (url) {
  const cache = await caches.open(cacheName)
  const response = await cache.match(url)
  if (!response) throw new Error('The ' + url.split('/').pop() + ' file is not downloaded. Download the engine again.')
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

function prepareText (text) {
  let prompt = String(text || '').replace(/\r/g, ' ').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim()
  if (!prompt) return { text: '', framesAfterEos: 1 }
  if (bundle.remove_semicolons) prompt = prompt.replace(/;/g, ',')
  const wordCount = prompt.split(/\s+/).filter(Boolean).length
  let framesAfterEos = wordCount <= 4 ? 3 : 1
  if (bundle.model_recommended_frames_after_eos != null) framesAfterEos = Number(bundle.model_recommended_frames_after_eos)
  if (!/[A-ZÀ-Þ]/.test(prompt[0])) prompt = prompt[0].toUpperCase() + prompt.slice(1)
  if (/[0-9A-Za-zÀ-ÿ]$/.test(prompt)) prompt += '.'
  if (bundle.pad_with_spaces_for_short_inputs && wordCount < 5) prompt = '        ' + prompt
  return { text: prompt, framesAfterEos }
}

function splitTokenIdsIntoChunks (tokenIds, limit) {
  const chunks = []
  for (let index = 0; index < tokenIds.length; index += limit) {
    const text = tokenizer.decodeIds(tokenIds.slice(index, index + limit)).trim()
    if (text) chunks.push(text)
  }
  return chunks
}

function splitIntoBestSentences (text) {
  const prepared = prepareText(text)
  if (!prepared.text) return { chunks: [], framesAfterEos: prepared.framesAfterEos }
  const sentences = prepared.text.match(SENTENCE_RE)?.map(value => value.trim()).filter(Boolean) || []
  if (!sentences.length) return { chunks: [prepared.text], framesAfterEos: prepared.framesAfterEos }
  const chunks = []
  let current = ''
  for (const sentence of sentences) {
    const ids = tokenizer.encodeIds(sentence)
    if (ids.length > maxTokens) {
      if (current) {
        chunks.push(current.trim())
        current = ''
      }
      for (const part of splitTokenIdsIntoChunks(ids, maxTokens)) chunks.push(part.trim())
      continue
    }
    if (!current) {
      current = sentence
      continue
    }
    const combined = current + ' ' + sentence
    if (tokenizer.encodeIds(combined).length > maxTokens) {
      chunks.push(current.trim())
      current = sentence
    } else {
      current = combined
    }
  }
  if (current) chunks.push(current.trim())
  return { chunks, framesAfterEos: prepared.framesAfterEos }
}

async function generate (text, voiceName) {
  const voice = voiceRecords[voiceName] || voiceRecords[bundle.predefined_voices?.[0]] || Object.values(voiceRecords)[0]
  if (!voice) throw new Error('No Pocket TTS voice is available.')
  const { chunks, framesAfterEos } = splitIntoBestSentences(text)
  if (!chunks.length) {
    post({ type: 'done' })
    return
  }
  const emptySeq = createTensor('float32', new Float32Array(0), [1, 0, latentDim])
  const emptyText = createTensor('float32', new Float32Array(0), [1, 0, conditioningDim])
  let started = false

  for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
    if (stopped) break
    status('Synthesising ' + (chunkIndex + 1) + ' of ' + chunks.length + '…', 'speaking')
    let flowState = stateFromVoiceRecord(voice)
    let mimiState = initStateFromManifest(bundle.mimi_state_manifest)
    const tokenIds = tokenizer.encodeIds(chunks[chunkIndex])
    const textResult = await sessions.textConditioner.run({
      token_ids: createTensor('int64', BigInt64Array.from(tokenIds.map(token => BigInt(token))), [1, tokenIds.length])
    })
    const textEmb = textResult[sessions.textConditioner.outputNames[0]]
    const condition = await sessions.flowMain.run({
      sequence: emptySeq,
      text_embeddings: textEmb.dims.length === 2
        ? createTensor('float32', new Float32Array(textEmb.data), [1, textEmb.dims[0], textEmb.dims[1]])
        : textEmb,
      ...flowState
    })
    updateStateFromManifestOutputs(flowState, condition, bundle.flow_lm_state_manifest)

    const pending = []
    let decodedFrames = 0
    let currentLatent = createTensor('float32', new Float32Array(latentDim).fill(NaN), [1, 1, latentDim])
    let eosStep = null
    let isFirstAudioChunk = true
    const flush = async force => {
      const available = pending.length - decodedFrames
      let size = 0
      if (force) size = available
      else if (isFirstAudioChunk && available >= 3) size = 3
      else if (available >= 12) size = 12
      if (size <= 0) return
      const latents = new Float32Array(size * latentDim)
      for (let frame = 0; frame < size; frame++) latents.set(pending[decodedFrames + frame], frame * latentDim)
      decodedFrames += size
      const result = await sessions.mimiDecoder.run({
        latent: createTensor('float32', latents, [1, size, latentDim]),
        ...mimiState
      })
      const outputName = sessions.mimiDecoder.outputNames[0]
      for (const entry of bundle.mimi_state_manifest) mimiState[entry.input_name] = result[entry.output_name]
      const pcm = new Float32Array(result[outputName].data)
      if (!started) {
        started = true
        post({ type: 'started', sampleRate })
      }
      post({ type: 'audio', sampleRate, data: pcm }, [pcm.buffer])
      isFirstAudioChunk = false
    }

    for (let step = 0; step < MAX_FRAMES; step++) {
      if (stopped) break
      const arResult = await sessions.flowMain.run({
        sequence: currentLatent,
        text_embeddings: emptyText,
        ...flowState
      })
      const eosLogit = Number(arResult.eos_logit.data[0])
      if (eosLogit > -4.0 && eosStep === null) eosStep = step
      const shouldStop = eosStep !== null && step >= eosStep + framesAfterEos
      const latentData = new Float32Array(latentDim)
      const std = Math.sqrt(0.7)
      for (let index = 0; index < latentDim; index++) {
        let u = 0
        let v = 0
        while (u === 0) u = Math.random()
        while (v === 0) v = Math.random()
        latentData[index] = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * std
      }
      const dt = 1 / LSD_STEPS
      for (let lsd = 0; lsd < LSD_STEPS; lsd++) {
        const flow = await sessions.flow.run({
          c: arResult.conditioning,
          s: createTensor('float32', new Float32Array([lsd / LSD_STEPS]), [1, 1]),
          t: createTensor('float32', new Float32Array([(lsd + 1) / LSD_STEPS]), [1, 1]),
          x: createTensor('float32', latentData, [1, latentDim])
        })
        const direction = flow.flow_dir.data
        for (let index = 0; index < latentDim; index++) latentData[index] += direction[index] * dt
      }
      pending.push(new Float32Array(latentData))
      currentLatent = createTensor('float32', latentData, [1, 1, latentDim])
      updateStateFromManifestOutputs(flowState, arResult, bundle.flow_lm_state_manifest)
      await flush(shouldStop)
      if (shouldStop) break
      if (step > 0 && step % 16 === 0) await new Promise(resolve => setTimeout(resolve, 0))
    }
    await flush(true)

    if (chunkIndex < chunks.length - 1 && !stopped) {
      const silence = new Float32Array(Math.max(1, Math.floor(CHUNK_GAP_SEC * sampleRate)))
      post({ type: 'audio', sampleRate, data: silence }, [silence.buffer])
    }
  }
  post({ type: 'done' })
}

async function speak ({ text, voice }) {
  if (!ready) throw new Error('The Pocket TTS model is not ready.')
  if (speaking) throw new Error('Pocket TTS is already speaking.')
  speaking = true
  stopped = false
  try {
    await generate(text, voice)
  } finally {
    speaking = false
  }
}

async function init (payload) {
  cacheName = payload.cacheName || CACHE_FALLBACK
  stopped = false
  disposed = false
  ready = false
  ort.env.wasm.wasmPaths = payload.wasmPath || '/statics/ort/'
  ort.env.wasm.numThreads = 1
  ort.env.wasm.simd = true
  ort.env.wasm.proxy = false

  const files = payload.files || {}
  const fileUrl = name => files[name] || Object.entries(files).find(([key]) => key === name || key.endsWith('/' + name))?.[1]
  const read = name => {
    const url = fileUrl(name)
    if (!url) throw new Error('The ' + name + ' file is missing from the model manifest.')
    return readCached(url)
  }
  bundle = JSON.parse(new TextDecoder().decode(await read('bundle.json')))
  sampleRate = Number(bundle.sample_rate) || 24_000
  latentDim = Number(bundle.latent_dim) || 32
  conditioningDim = Number(bundle.conditioning_dim) || 1024
  maxTokens = Number(bundle.max_token_per_chunk) || 50
  tokenizer = createSentencePiece((await read(bundle.tokenizer_file || 'tokenizer.model')).buffer)
  voiceRecords = parseVoiceBin((await read('voices.bin')).buffer)

  const sessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }
  status('Preparing text encoder…', 'preparing')
  sessions.textConditioner = await ort.InferenceSession.create(await read('text_conditioner_int8.onnx'), sessionOptions)
  status('Preparing speech model…', 'preparing')
  sessions.flowMain = await ort.InferenceSession.create(await read('flow_lm_main_int8.onnx'), sessionOptions)
  status('Preparing sampler…', 'preparing')
  sessions.flow = await ort.InferenceSession.create(await read('flow_lm_flow_int8.onnx'), sessionOptions)
  status('Preparing audio decoder…', 'preparing')
  sessions.mimiDecoder = await ort.InferenceSession.create(await read('mimi_decoder_int8.onnx'), sessionOptions)

  ready = true
  post({
    type: 'ready',
    sampleRate,
    voices: bundle.predefined_voices || Object.keys(voiceRecords),
    quality: 'best'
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
