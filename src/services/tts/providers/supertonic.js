// Supertonic 3 provider wrapper.

import { TTS_ERRORS, TtsError } from '../errors'
import { TTS_MODEL_BASE_URL, modelFileUrl } from '../modelManifests'
import { ttsProvider } from '../registry'

const STEPS = Object.freeze({ balanced: 5, best: 8 })

export class SupertonicProvider {
  constructor ({ manifest, quality = 'balanced' }) {
    this.id = 'supertonic-3'
    this.kind = 'local'
    this.manifest = manifest
    this.quality = quality
    this.sampleRate = 44_100
    this.appliesRate = true
    this.minLead = 1.5
    this.backend = 'wasm'
    this.threads = 1
    this._worker = null
    this._ready = null
    this._speakResolve = null
    this._speakReject = null
    this._onAudio = null
    this._onStatus = null
    this._segment = null
    this._segmentId = 0
  }

  async load ({ onStatus = null } = {}) {
    this._onStatus = onStatus
    this._worker = new Worker(new URL('../workers/supertonic.worker.js', import.meta.url), { type: 'module' })
    const files = Object.fromEntries(this.manifest.files.map(entry => [entry.path, modelFileUrl(this.manifest, entry)]))
    this._ready = new Promise((resolve, reject) => {
      const onMessage = event => {
        const message = event.data || {}
        if (message.type === 'ready') {
          this.sampleRate = Number(message.sampleRate) || 44_100
          this.backend = message.backend || 'wasm'
          this.threads = Number(message.threads) || 1
          resolve(this.listVoices())
        } else if (message.type === 'webgpu-failed') {
          try { sessionStorage.setItem('banksia.tts.supertonic.webgpuFailed', '1') } catch {}
        } else if (message.type === 'status') {
          this._onStatus?.(message.message, message.state)
        } else if (message.type === 'error') {
          reject(new TtsError(message.message, TTS_ERRORS.PROVIDER_FAILED))
        }
      }
      this._worker.addEventListener('message', onMessage)
      this._worker.addEventListener('error', event => {
        reject(new TtsError(event.message || 'The Supertonic worker failed to start.', TTS_ERRORS.PROVIDER_FAILED))
      }, { once: true })
      this._worker.addEventListener('message', event => this._handleMessage(event))
    })

    this._worker.postMessage({
      type: 'init',
      payload: {
        files,
        repo: this.manifest.repo,
        revision: this.manifest.revision,
        baseUrl: TTS_MODEL_BASE_URL,
        voices: ttsProvider(this.id).voices.map(voice => voice.id),
        wasmPath: '/statics/ort/',
        preferWebGPU: (() => {
          try { return sessionStorage.getItem('banksia.tts.supertonic.webgpuFailed') !== '1' } catch { return true }
        })()
      }
    })
    return this._ready
  }

  _handleMessage (event) {
    const message = event.data || {}
    if (message.type === 'speech-span') {
      this._segmentId += 1
      this._segment = { id: this._segmentId, text: message.text, complete: true }
    } else if (message.type === 'audio' && this._onAudio) {
      this._onAudio(new Float32Array(message.data), message.sampleRate, this._segment)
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
    return ttsProvider(this.id).voices
  }

  async speak ({ text, voice, rate = 1, language = 'auto', onAudio, signal }) {
    if (!this._worker) throw new TtsError('Supertonic is not loaded.', TTS_ERRORS.PROVIDER_FAILED)
    this._onAudio = onAudio
    this._segment = null
    this._segmentId = 0
    return new Promise((resolve, reject) => {
      this._speakResolve = resolve
      this._speakReject = reject
      const abort = () => {
        this.stop()
        resolve()
      }
      signal?.addEventListener('abort', abort, { once: true })
      this._worker.postMessage({
        type: 'speak',
        payload: {
          text,
          voice,
          rate,
          language,
          steps: STEPS[this.quality] || STEPS.balanced
        }
      })
    })
  }

  stop () {
    this._worker?.postMessage({ type: 'stop' })
  }

  dispose () {
    this.stop()
    try { this._worker?.postMessage({ type: 'dispose' }) } catch {}
    setTimeout(() => {
      try { this._worker?.terminate() } catch {}
    }, 50)
    this._worker = null
    this._onAudio = null
    this._speakResolve = null
    this._speakReject = null
  }
}
