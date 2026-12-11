// Pocket TTS 18M provider wrapper. The worker owns ONNX inference; this file
// only moves messages and exposes the common provider surface.

import { bestEffort, ignoreError } from 'src/utils/bestEffort'
import { TTS_ERRORS, TtsError } from '../errors'
import { modelFileUrl } from '../modelManifests'
import { ttsProvider } from '../registry'

export class PocketProvider {
  constructor ({ manifest, quality = 'balanced' }) {
    this.id = manifest?.providerId || 'pocket-18m'
    this.kind = 'local'
    this.manifest = manifest
    this.quality = quality
    this.sampleRate = 24_000
    this.appliesRate = false
    this.minLead = 0.5
    this._worker = null
    this._ready = null
    this._speakResolve = null
    this._speakReject = null
    this._onAudio = null
    this._onStatus = null
    this._onSegmentEnd = null
    this._stopped = false
    this._segment = null
    this._segmentId = 0
    this._segments = new Map()
  }

  async load ({ onStatus = null } = {}) {
    this._onStatus = onStatus
    this._worker = this.manifest.engine === 'pocket-100m'
      ? new Worker(new URL('../workers/pocket100.worker.js', import.meta.url), { type: 'module' })
      : new Worker(new URL('../workers/pocket.worker.js', import.meta.url), { type: 'module' })
    const files = Object.fromEntries(this.manifest.files.map(entry => [entry.path, modelFileUrl(this.manifest, entry)]))
    const find = pattern => this.manifest.files.find(entry => pattern.test(entry.path))?.path || ''
    const flowFile = find(/^flow_lm_main/)
    if (!flowFile) throw new TtsError('Pocket TTS manifest is missing the flow model.', TTS_ERRORS.MODEL_MISSING)
    const graphs = {
      textConditioner: find(/^text_conditioner/),
      flowMain: flowFile,
      flow: find(/^flow_lm_flow/),
      mimiDecoder: find(/^mimi_decoder/)
    }
    const tokenizerFile = find(/^tokenizer\.(model|json)$/)
    if (!graphs.textConditioner || !graphs.flow || !graphs.mimiDecoder || !tokenizerFile) {
      throw new TtsError('Pocket TTS manifest is incomplete.', TTS_ERRORS.MODEL_MISSING)
    }

    this._ready = new Promise((resolve, reject) => {
      const onMessage = event => {
        const message = event.data || {}
        if (message.type === 'ready') {
          this.sampleRate = Number(message.sampleRate) || 24_000
          resolve(this._voicesFrom(message.voices || []))
        } else if (message.type === 'status') {
          this._onStatus?.(message.message, message.state)
        } else if (message.type === 'error') {
          reject(new TtsError(message.message, TTS_ERRORS.PROVIDER_FAILED))
        }
      }
      this._worker.addEventListener('message', onMessage)
      this._worker.addEventListener('error', event => {
        reject(new TtsError(event.message || 'The Pocket TTS worker failed to start.', TTS_ERRORS.PROVIDER_FAILED))
      }, { once: true })
      this._worker.addEventListener('message', event => this._handleMessage(event))
    })

    this._worker.postMessage({
      type: 'init',
      payload: {
        files,
        graphs,
        tokenizerFile,
        flowFile,
        engine: this.manifest.engine || 'pocket-18m',
        cacheName: this.manifest.cacheName,
        quality: this.quality,
        wasmPath: '/statics/ort/'
      }
    })
    return this._ready
  }

  _voicesFrom (ids) {
    const meta = ttsProvider(this.id)
    return ids.map(id => {
      const known = meta.voices.find(voice => voice.id === id)
      return known || { id, label: id, language: 'en' }
    })
  }

  _handleMessage (event) {
    const message = event.data || {}
    if (message.type === 'speech-span') {
      const id = message.id ?? (this._segmentId + 1)
      this._segmentId = Math.max(this._segmentId, id)
      const segment = { id, text: message.text, complete: false }
      this._segments.set(id, segment)
      this._segment = segment
    } else if (message.type === 'speech-span-end') {
      const id = message.id ?? this._segment?.id
      const segment = this._segments.get(id) || this._segment
      if (segment) segment.complete = true
      this._onSegmentEnd?.(id)
    } else if (message.type === 'audio' && this._onAudio) {
      const segment = (message.segmentId != null ? this._segments.get(message.segmentId) : null) || this._segment
      this._onAudio(new Float32Array(message.data), message.sampleRate, segment)
    } else if (message.type === 'done') {
      this._speakResolve?.()
      this._speakResolve = null
      this._speakReject = null
    } else if (message.type === 'error' && this._speakReject) {
      this._speakReject(new TtsError(message.message, message.code || TTS_ERRORS.PROVIDER_FAILED))
      this._speakResolve = null
      this._speakReject = null
    } else if (message.type === 'status') {
      this._onStatus?.(message.message, message.state)
    }
  }

  listVoices () {
    return this._voicesFrom(ttsProvider(this.id).voices.map(voice => voice.id))
  }

  async speak ({ text, voice, onAudio, onSegmentEnd, signal }) {
    if (!this._worker) throw new TtsError('Pocket TTS is not loaded.', TTS_ERRORS.PROVIDER_FAILED)
    this._onAudio = onAudio
    this._onSegmentEnd = onSegmentEnd || null
    this._stopped = false
    this._segment = null
    this._segmentId = 0
    this._segments.clear()
    return new Promise((resolve, reject) => {
      this._speakResolve = resolve
      this._speakReject = reject
      const abort = () => {
        this.stop()
        resolve()
      }
      signal?.addEventListener('abort', abort, { once: true })
      this._worker.postMessage({ type: 'speak', payload: { text, voice } })
    })
  }

  stop () {
    this._stopped = true
    this._worker?.postMessage({ type: 'stop' })
  }

  dispose () {
    this.stop()
    try { this._worker?.postMessage({ type: 'dispose' }) } catch { ignoreError() }
    setTimeout(() => {
      bestEffort(() => this._worker?.terminate())
    }, 50)
    this._worker = null
    this._onAudio = null
    this._speakResolve = null
    this._speakReject = null
  }
}
