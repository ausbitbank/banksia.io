// Supertonic 3 provider wrapper.

import { TTS_ERRORS, TtsError } from '../errors'
import { TTS_MODEL_BASE_URL, modelFileUrl } from '../modelManifests'
import { ttsProvider } from '../registry'

const STEPS = Object.freeze({ balanced: 5, best: 8 })
const WEBGPU_TIMEOUT_MS = 30_000
const CPU_TIMEOUT_MS = 120_000

export class SupertonicProvider {
  constructor ({ manifest, quality = 'balanced', webgpu = false }) {
    this.id = 'supertonic-3'
    this.kind = 'local'
    this.manifest = manifest
    this.quality = quality
    this.webgpu = Boolean(webgpu)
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

  _preferWebGPU () {
    if (!this.webgpu) return false
    try { return sessionStorage.getItem('banksia.tts.supertonic.webgpuFailed') !== '1' } catch { return true }
  }

  _markWebgpuFailed () {
    try { sessionStorage.setItem('banksia.tts.supertonic.webgpuFailed', '1') } catch {}
  }

  async load ({ onStatus = null } = {}) {
    this._onStatus = onStatus
    const preferWebGPU = this._preferWebGPU()
    try {
      return await this._startWorker({
        preferWebGPU,
        timeoutMs: preferWebGPU ? WEBGPU_TIMEOUT_MS : CPU_TIMEOUT_MS
      })
    } catch (error) {
      if (!preferWebGPU) throw error
      try { this._worker?.terminate() } catch {}
      this._worker = null
      this._markWebgpuFailed()
      this._onStatus?.('WebGPU did not finish; retrying on CPU…', 'preparing')
      return this._startWorker({ preferWebGPU: false, timeoutMs: CPU_TIMEOUT_MS })
    }
  }

  _startWorker ({ preferWebGPU, timeoutMs }) {
    const worker = new Worker(new URL('../workers/supertonic.worker.js', import.meta.url), { type: 'module' })
    this._worker = worker
    const files = Object.fromEntries(this.manifest.files.map(entry => [entry.path, modelFileUrl(this.manifest, entry)]))
    this._ready = new Promise((resolve, reject) => {
      let settled = false
      let timer = null
      const onReady = event => {
        const message = event.data || {}
        if (message.type === 'ready') {
          if (this._worker !== worker) return
          this.sampleRate = Number(message.sampleRate) || 44_100
          this.backend = message.backend || 'wasm'
          this.threads = Number(message.threads) || 1
          finish(resolve, this.listVoices())
        } else if (message.type === 'webgpu-failed') {
          this._markWebgpuFailed()
        } else if (message.type === 'status') {
          this._onStatus?.(message.message, message.state)
        } else if (message.type === 'error') {
          finish(reject, new TtsError(message.message, TTS_ERRORS.PROVIDER_FAILED))
        }
      }
      const onError = event => {
        finish(reject, new TtsError(event.message || 'The Supertonic worker failed to start.', TTS_ERRORS.PROVIDER_FAILED))
      }
      const cleanup = () => {
        clearTimeout(timer)
        worker.removeEventListener('message', onReady)
        worker.removeEventListener('error', onError)
      }
      const finish = (callback, value) => {
        if (settled) return
        settled = true
        cleanup()
        callback(value)
      }
      worker.addEventListener('message', onReady)
      worker.addEventListener('error', onError)
      worker.addEventListener('message', event => this._handleMessage(event))
      timer = setTimeout(() => {
        if (settled) return
        try { worker.terminate() } catch {}
        if (this._worker === worker) this._worker = null
        finish(reject, new TtsError(
          preferWebGPU
            ? 'WebGPU did not finish preparing Supertonic.'
            : 'Supertonic took too long to prepare.',
          TTS_ERRORS.PROVIDER_FAILED
        ))
      }, timeoutMs)
      worker.postMessage({
        type: 'init',
        payload: {
          files,
          repo: this.manifest.repo,
          revision: this.manifest.revision,
          baseUrl: TTS_MODEL_BASE_URL,
          voices: ttsProvider(this.id).voices.map(voice => voice.id),
          wasmPath: '/statics/ort/',
          preferWebGPU
        }
      })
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
