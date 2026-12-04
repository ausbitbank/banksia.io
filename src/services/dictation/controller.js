// Local dictation controller.
//
// State is reactive because the composer toolbar and the download dialog are
// separate components. The controller never downloads a model on import: the
// writer must confirm the download, and the VAD only opens the microphone after
// an explicit click.

import { reactive } from 'vue'
import { TTS_ERRORS } from 'src/services/tts/errors'
import { prepareAsr, transcribeAudio, disposeAsr } from './asrClient'
import { dictationModelManager } from './modelManager'
import { DICTATION_MODEL, dictationTotalBytes } from './modelManifests'

const MAX_UTTERANCE_MS = 30_000

export function createDictationState () {
  return reactive({
    status: 'idle',
    error: '',
    progress: 0,
    progressText: '',
    installed: null,
    downloadPrompt: false,
    level: 0,
    transcript: ''
  })
}

export const dictationState = createDictationState()

function messageFor (error) {
  const text = String(error?.message || error || 'Dictation could not start.')
  if (/permission|notallowed/i.test(text)) {
    return 'Microphone access was blocked. Allow the microphone for banksia.io and try again.'
  }
  if (/notfound|devicesnotfound/i.test(text)) {
    return 'No microphone was found on this device.'
  }
  return text
}

export class DictationController {
  constructor ({
    state = dictationState,
    manifest = DICTATION_MODEL,
    modelManager = dictationModelManager,
    vadFactory = null,
    asr = { prepare: prepareAsr, transcribe: transcribeAudio, dispose: disposeAsr },
    wasmPath = '/statics/ort/'
  } = {}) {
    this.state = state
    this.manifest = manifest
    this.modelManager = modelManager
    this.vadFactory = vadFactory
    this.asr = asr
    this.wasmPath = wasmPath
    this._vad = null
    this._vadPromise = null
    this._token = 0
    this._active = null
    this._resolve = null
    this._reject = null
    this._ending = false
    this._speechSeen = false
    this._limitTimer = null
  }

  get totalBytes () {
    return dictationTotalBytes()
  }

  async refreshInstalled () {
    const status = await this.modelManager.status(this.manifest)
    this.state.installed = status
    return status
  }

  requestDownload () {
    this.state.downloadPrompt = true
    return true
  }

  clearDownloadPrompt () {
    this.state.downloadPrompt = false
  }

  async download ({ signal = null, allowMetered = false, onProgress = null } = {}) {
    this.state.status = 'downloading'
    this.state.progress = 0
    this.state.progressText = 'Starting download…'
    try {
      const status = await this.modelManager.download(this.manifest, {
        signal,
        allowMetered,
        onProgress: progress => {
          this.state.progress = progress.percent || 0
          this.state.progressText = progress.phase === 'done'
            ? 'Downloaded and verified.'
            : 'Downloading ' + progress.file + '…'
          onProgress?.(progress)
        }
      })
      this.state.installed = status
      this.state.status = 'idle'
      this.state.progress = 100
      return status
    } catch (error) {
      this.state.status = 'idle'
      this.state.progress = 0
      this.state.progressText = error?.code === TTS_ERRORS.CANCELLED
        ? 'Download cancelled.'
        : ''
      throw error
    }
  }

  async remove () {
    this.stop()
    const removed = await this.modelManager.remove(this.manifest)
    await this.refreshInstalled()
    return removed
  }

  async storageUsage () {
    return this.modelManager.storageUsage ? this.modelManager.storageUsage() : null
  }

  async _ensureVad () {
    if (this._vad) return this._vad
    if (this._vadPromise) return this._vadPromise
    const factory = this.vadFactory || (await import('./vad')).createDictationVad
    this._vadPromise = Promise.resolve(factory({
      onSpeechStart: () => this._onSpeechStart(),
      onSpeechEnd: audio => this._onSpeechEnd(audio),
      onFrameProcessed: probs => this._onFrameProcessed(probs),
      onVADMisfire: () => this._onVADMisfire()
    })).then(vad => {
      this._vad = vad
      this._vadPromise = null
      return vad
    }).catch(error => {
      this._vadPromise = null
      throw error
    })
    return this._vadPromise
  }

  /**
   * Start listening. Resolves with `{ text }` after the VAD closes an
   * utterance, `null` when cancelled, or `{ needsDownload: true }` when the
   * model is not installed.
   */
  async start () {
    if (this._active) return this._active
    this.state.error = ''
    this.state.transcript = ''
    const installed = await this.refreshInstalled()
    if (!installed?.installed) {
      this.requestDownload()
      return { needsDownload: true }
    }

    const token = ++this._token
    this._speechSeen = false
    this._ending = false
    this.state.status = 'requesting'
    this.state.progressText = 'Waiting for the microphone…'
    this.state.level = 0
    const active = new Promise((resolve, reject) => {
      this._resolve = resolve
      this._reject = reject
    })
    this._active = active

    try {
      const vad = await this._ensureVad()
      if (token !== this._token) return active
      await vad.start()
      if (token !== this._token) {
        try { await vad.pause?.() } catch {}
        return active
      }
      this.state.status = 'listening'
      this.state.progressText = 'Listening…'
      this._armLimit(token)
    } catch (error) {
      this._fail(error, token)
    }
    return active
  }

  stop () {
    this._token += 1
    this._clearLimit()
    this._ending = true
    this.state.level = 0
    if (this.state.status !== 'error') {
      this.state.status = 'idle'
      this.state.progressText = ''
    }
    try { this._vad?.pause?.() } catch {}
    this._settle(null)
  }

  dispose () {
    this.stop()
    const vad = this._vad
    this._vad = null
    this._vadPromise = null
    try { vad?.destroy?.() } catch {}
    try { this.asr.dispose?.() } catch {}
  }

  _armLimit (token) {
    this._clearLimit()
    this._limitTimer = setTimeout(() => {
      if (token !== this._token) return
      if (!this._speechSeen) {
        this._fail(new Error('No speech detected. Try again and speak a little closer to the microphone.'), token)
        return
      }
      // Let the VAD submit the partial utterance through onSpeechEnd.
      try { this._vad?.pause?.() } catch {}
    }, MAX_UTTERANCE_MS)
  }

  _clearLimit () {
    if (this._limitTimer) clearTimeout(this._limitTimer)
    this._limitTimer = null
  }

  _onSpeechStart () {
    if (!this._active) return
    if (this.state.status !== 'requesting' && this.state.status !== 'listening') return
    this._speechSeen = true
    this.state.status = 'listening'
    this.state.progressText = 'Listening…'
  }

  _onFrameProcessed (probs) {
    const level = Number(probs?.isSpeech)
    this.state.level = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0
  }

  _onVADMisfire () {
    if (this.state.status === 'listening') this.state.progressText = 'Listening…'
  }

  async _onSpeechEnd (audio) {
    if (this._ending || !this._active) return
    if (this.state.status !== 'listening' && this.state.status !== 'requesting') return
    // Copy before pausing: the VAD may reuse its frame buffer.
    const pcm = audio instanceof Float32Array ? new Float32Array(audio) : null
    this._ending = true
    const token = this._token
    this._clearLimit()
    this.state.status = 'transcribing'
    this.state.progressText = 'Transcribing…'
    this.state.level = 0
    try { await this._vad?.pause?.() } catch {}
    if (token !== this._token) return
    if (!pcm || !pcm.length) {
      this._fail(new Error('No speech was recorded. Try again and speak a little closer to the microphone.'), token)
      return
    }

    try {
      await this.asr.prepare({
        repo: this.manifest.repo,
        revision: this.manifest.revision,
        wasmPath: this.wasmPath
      })
      if (token !== this._token) return
      const text = String(await this.asr.transcribe(pcm) || '').trim()
      if (token !== this._token) return
      this.state.transcript = text
      this.state.status = 'idle'
      this.state.progressText = ''
      this._settle(text ? { text } : { text: '', empty: true })
    } catch (error) {
      this._fail(error, token)
    }
  }

  _fail (error, token) {
    if (token !== undefined && token !== this._token) return
    this._clearLimit()
    const vad = this._vad
    this._vad = null
    this._vadPromise = null
    try { vad?.pause?.() } catch {}
    try { vad?.destroy?.() } catch {}
    const message = messageFor(error)
    this.state.status = 'error'
    this.state.error = message
    this.state.progressText = ''
    this.state.level = 0
    this._settle(null, new Error(message))
  }

  _settle (result, error = null) {
    const resolve = this._resolve
    const reject = this._reject
    this._resolve = null
    this._reject = null
    this._active = null
    this._ending = false
    if (error) reject?.(error)
    else resolve?.(result)
  }
}

export const dictationController = new DictationController()
