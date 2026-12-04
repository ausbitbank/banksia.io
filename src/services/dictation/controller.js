// Local dictation controller.
//
// A session keeps the microphone open across pauses so a writer can dictate a
// whole post. Each completed utterance is queued and transcribed in order, and
// subscribers receive the text as soon as it is ready. The writer can pause the
// mic without ending the session, and nothing is inserted until a subscriber
// handles the segment.

import { reactive } from 'vue'
import { TTS_ERRORS } from 'src/services/tts/errors'
import { prepareAsr, transcribeAudio, disposeAsr } from './asrClient'
import { dictationModelManager } from './modelManager'
import { DICTATION_MODEL, DICTATION_LEGACY_MODELS, dictationTotalBytes } from './modelManifests'
import { readDictationLanguage, writeDictationLanguage } from './languages'
import { cleanTranscript } from './cleanup'

// Flush a single non-stop utterance so it fits Whisper's 30 s window and the
// queue cannot grow without bound.
const MAX_UTTERANCE_MS = 25_000
// After this long without speech, reassure the writer instead of failing.
const IDLE_HINT_MS = 30_000
const TICK_MS = 500

export function createDictationState () {
  return reactive({
    status: 'idle',
    error: '',
    progress: 0,
    progressText: '',
    installed: null,
    downloadPrompt: false,
    panelOpen: false,
    level: 0,
    transcript: '',
    liveText: '',
    liveActive: false,
    modelLoading: false,
    language: readDictationLanguage(),
    segments: [],
    startedAt: null,
    elapsedMs: 0,
    emptySegments: 0
  })
}

export const dictationState = createDictationState()

function messageFor (error) {
  const text = String(error?.message || error || 'Dictation could not start.')
  if (/permission|notallowed/i.test(text)) {
    return 'Microphone access was blocked. Allow the microphone for this site and try again.'
  }
  if (/notfound|devicesnotfound/i.test(text)) {
    return 'No microphone was found on this device.'
  }
  return text
}

function joinTranscript (current, next) {
  const left = String(current || '')
  const right = String(next || '')
  if (!left) return right
  if (!right) return left
  return /[\s]$/.test(left) ? left + right : left + ' ' + right
}

function concatFrames (frames) {
  const total = frames.reduce((sum, frame) => sum + frame.length, 0)
  const audio = new Float32Array(total)
  let offset = 0
  for (const frame of frames) {
    audio.set(frame, offset)
    offset += frame.length
  }
  return audio
}

export class DictationController {
  constructor ({
    state = dictationState,
    manifest = DICTATION_MODEL,
    modelManager = dictationModelManager,
    vadFactory = null,
    asr = { prepare: prepareAsr, transcribe: transcribeAudio, dispose: disposeAsr },
    wasmPath = '/statics/ort/',
    partialIntervalMs = 1600,
    partialMinMs = 900,
    partialMaxMs = 20_000
  } = {}) {
    this.state = state
    this.manifest = manifest
    this.modelManager = modelManager
    this.vadFactory = vadFactory
    this.asr = asr
    this.wasmPath = wasmPath
    this.partialIntervalMs = partialIntervalMs
    this.partialMinMs = partialMinMs
    this.partialMaxMs = partialMaxMs
    this._vad = null
    this._vadPromise = null
    this._token = 0
    this._session = null
    this._limitTimer = null
    this._ticker = null
    this._listeners = new Set()
    this._startPromise = null
    this._preRoll = []
    this._asrWarm = false
  }

  get totalBytes () {
    return dictationTotalBytes()
  }

  get active () {
    return Boolean(this._session)
  }

  /** Subscribe to transcript segments. Returns an unsubscribe function. */
  subscribe (listener) {
    if (typeof listener !== 'function') return () => {}
    this._listeners.add(listener)
    return () => this._listeners.delete(listener)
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
      await this._pruneLegacy()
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
    this._asrWarm = false
    try { this.asr.dispose?.() } catch {}
    await this.refreshInstalled()
    return removed
  }

  async storageUsage () {
    return this.modelManager.storageUsage ? this.modelManager.storageUsage() : null
  }

  async _pruneLegacy () {
    for (const manifest of DICTATION_LEGACY_MODELS) {
      try {
        await this.modelManager.remove(manifest)
      } catch {
        // Storage may be unavailable; the current model is already installed.
      }
    }
  }

  setLanguage (code) {
    this.state.language = writeDictationLanguage(code)
    if (this._session) {
      this._session.partialSeq += 1
      this.state.liveText = ''
    }
    return this.state.language
  }

  async _prepareAsr () {
    if (this._asrWarm) return
    this.state.modelLoading = true
    try {
      await this.asr.prepare({
        repo: this.manifest.repo,
        revision: this.manifest.revision,
        wasmPath: this.wasmPath
      })
      this._asrWarm = true
    } finally {
      this.state.modelLoading = false
    }
  }

  async _ensureVad () {
    if (this._vad) return this._vad
    if (this._vadPromise) return this._vadPromise
    const factory = this.vadFactory || (await import('./vad')).createDictationVad
    this._vadPromise = Promise.resolve(factory({
      onSpeechStart: () => this._onSpeechStart(),
      onSpeechEnd: audio => this._onSpeechEnd(audio),
      onFrameProcessed: (probs, frame) => this._onFrameProcessed(probs, frame),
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
   * Start a continuous dictation session. Resolves once the microphone is
   * open, or with `{ needsDownload: true }` when the model is not installed.
   * Text arrives through `subscribe()` and `state.segments`.
   */
  startSession (options = {}) {
    if (this._session) {
      if (options.panel !== false) this.state.panelOpen = true
      return Promise.resolve({ started: true })
    }
    if (this._startPromise) return this._startPromise
    this._startPromise = this._beginSession(options).finally(() => {
      this._startPromise = null
    })
    return this._startPromise
  }

  async _beginSession ({ panel = true } = {}) {
    this.state.error = ''
    const token = ++this._token
    const installed = await this.refreshInstalled()
    if (token !== this._token) return { started: false, cancelled: true }
    if (!installed?.installed) {
      this.requestDownload()
      return { needsDownload: true }
    }

    const session = {
      token,
      queue: [],
      draining: false,
      paused: false,
      stopped: false,
      needsRestart: false,
      speaking: false,
      liveFrames: [],
      liveSamples: 0,
      partialBusy: false,
      partialSeq: 0,
      lastPartialAt: 0,
      oneShot: null
    }
    this._session = session
    this._preRoll = []
    this.state.segments = []
    this.state.transcript = ''
    this.state.liveText = ''
    this.state.liveActive = false
    this.state.emptySegments = 0
    this.state.startedAt = Date.now()
    this.state.elapsedMs = 0
    if (panel) this.state.panelOpen = true
    this.state.status = 'requesting'
    this.state.progressText = 'Waiting for the microphone…'
    this.state.level = 0
    this._startTicker()
    // Warm the ASR graph while the writer gets ready; the first load can take
    // several seconds for the 61M-parameter model.
    void this._prepareAsr().catch(() => {})

    try {
      const vad = await this._ensureVad()
      if (session.stopped) return { started: true }
      await vad.start()
      if (session.stopped) return { started: true }
      this.state.status = 'listening'
      this.state.progressText = 'Listening…'
      this._armIdleHint(session)
      return { started: true }
    } catch (error) {
      this._teardown(error, session)
      throw new Error(this.state.error || messageFor(error), { cause: error })
    }
  }

  /**
   * One-shot dictation used by older callers and tests. Resolves with
   * `{ text }`, `{ text: '', empty: true }`, `null` when cancelled, or
   * `{ needsDownload: true }`.
   */
  async start () {
    const started = await this.startSession({ panel: false })
    if (started?.needsDownload) return started
    const session = this._session
    if (!session) return null
    return new Promise((resolve, reject) => {
      session.oneShot = { resolve, reject }
    })
  }

  /** Pause the microphone but keep the session and its text. */
  async pause () {
    const session = this._session
    if (!session || session.paused) return false
    session.paused = true
    session.speaking = false
    session.partialSeq += 1
    session.liveFrames = []
    session.liveSamples = 0
    this._preRoll = []
    this._clearLimit()
    this.state.liveActive = false
    this.state.liveText = ''
    if (this.state.status !== 'error') {
      this.state.status = 'paused'
      this.state.progressText = 'Paused. The microphone is off.'
    }
    this.state.level = 0
    try { await this._vad?.pause?.() } catch {}
    return true
  }

  /** Re-open the microphone for an existing session. */
  async resume () {
    const session = this._session
    if (!session || !session.paused) return false
    session.paused = false
    this.state.error = ''
    this.state.status = 'requesting'
    this.state.progressText = 'Waiting for the microphone…'
    try {
      const vad = await this._ensureVad()
      if (session.stopped) return false
      await vad.start()
      if (session.stopped) return false
      this.state.status = 'listening'
      this.state.progressText = 'Listening…'
      this._armIdleHint(session)
      return true
    } catch (error) {
      this._teardown(error, session)
      throw new Error(this.state.error || messageFor(error), { cause: error })
    }
  }

  /** End the session and release the microphone. */
  stop () {
    const session = this._session
    this._token += 1
    this._clearLimit()
    this._stopTicker()
    this._preRoll = []
    this.state.level = 0
    this.state.liveActive = false
    this.state.liveText = ''
    this.state.panelOpen = false
    if (this.state.status !== 'error') {
      this.state.status = 'idle'
      this.state.progressText = ''
    }
    if (!session) return null
    session.stopped = true
    session.queue.length = 0
    this._session = null
    try { this._vad?.pause?.() } catch {}
    const result = session.oneShot
      ? null
      : { text: this.state.transcript, segments: [...this.state.segments] }
    session.oneShot?.resolve?.(null)
    return result
  }

  dispose () {
    this.stop()
    this._listeners.clear()
    this._asrWarm = false
    const vad = this._vad
    this._vad = null
    this._vadPromise = null
    try { vad?.destroy?.() } catch {}
    try { this.asr.dispose?.() } catch {}
  }

  _emitSegment (text, session) {
    for (const listener of [...this._listeners]) {
      try { listener(text, { session: session.token }) } catch (error) {
        console.error('Dictation listener failed', error)
      }
    }
  }

  _startTicker () {
    this._stopTicker()
    this._ticker = setInterval(() => {
      if (this.state.startedAt) {
        this.state.elapsedMs = Date.now() - this.state.startedAt
      }
    }, TICK_MS)
  }

  _stopTicker () {
    if (this._ticker) clearInterval(this._ticker)
    this._ticker = null
  }

  _armIdleHint (session) {
    this._clearLimit()
    this._limitTimer = setTimeout(() => {
      if (this._session !== session || session.paused || session.queue.length) return
      if (this.state.status === 'listening') {
        this.state.progressText = 'Mic is live — take your time.'
      }
    }, IDLE_HINT_MS)
  }

  _armUtteranceLimit (session) {
    this._clearLimit()
    this._limitTimer = setTimeout(() => {
      if (this._session !== session || session.paused) return
      // Submit a long, pause-free utterance so it is transcribed in chunks.
      // The VAD stops itself when paused, so the drain loop restarts it.
      session.needsRestart = true
      try { this._vad?.pause?.() } catch {}
    }, MAX_UTTERANCE_MS)
  }

  _clearLimit () {
    if (this._limitTimer) clearTimeout(this._limitTimer)
    this._limitTimer = null
  }

  _onSpeechStart () {
    const session = this._session
    if (!session || session.paused) return
    if (this.state.status !== 'requesting' && this.state.status !== 'listening') return
    session.speaking = true
    session.partialSeq += 1
    session.liveFrames = this._preRoll.slice()
    session.liveSamples = session.liveFrames.reduce((total, frame) => total + frame.length, 0)
    session.lastPartialAt = 0
    this.state.liveActive = true
    this.state.liveText = ''
    this.state.status = 'listening'
    this.state.progressText = 'Listening…'
    this._armUtteranceLimit(session)
  }

  _onFrameProcessed (probs, frame) {
    const level = Number(probs?.isSpeech)
    this.state.level = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0
    this._captureFrame(frame)
  }

  _captureFrame (frame) {
    if (!(frame instanceof Float32Array) || !frame.length) return
    const session = this._session
    if (!session || session.paused) return
    const copy = new Float32Array(frame)
    if (session.speaking) {
      session.liveFrames.push(copy)
      session.liveSamples += copy.length
      this._maybePreview(session)
      return
    }
    // Keep enough pre-speech audio to avoid clipping the first syllable.
    this._preRoll.push(copy)
    if (this._preRoll.length > 10) this._preRoll.shift()
  }

  _maybePreview (session) {
    if (session.partialBusy) return
    if (session.liveSamples < this.partialMinMs * 16) return
    if (session.liveSamples > this.partialMaxMs * 16) return
    const now = Date.now()
    if (now - session.lastPartialAt < this.partialIntervalMs) return
    session.lastPartialAt = now
    const pcm = concatFrames(session.liveFrames)
    const id = ++session.partialSeq
    session.partialBusy = true
    Promise.resolve()
      .then(() => this._prepareAsr())
      .then(() => this.asr.transcribe(pcm, { language: this.state.language }))
      .then(text => {
        if (this._session !== session || id !== session.partialSeq || !session.speaking) return
        this.state.liveText = cleanTranscript(String(text || ''))
      })
      .catch(() => {})
      .finally(() => {
        session.partialBusy = false
      })
  }

  _onVADMisfire () {
    const session = this._session
    if (!session || session.paused) return
    session.speaking = false
    session.partialSeq += 1
    session.liveFrames = []
    session.liveSamples = 0
    this.state.liveActive = false
    this._armIdleHint(session)
  }

  _onSpeechEnd (audio) {
    const session = this._session
    if (!session || session.stopped) return
    this._clearLimit()
    session.speaking = false
    session.partialSeq += 1
    session.liveFrames = []
    session.liveSamples = 0
    this.state.liveActive = false
    const pcm = audio instanceof Float32Array ? new Float32Array(audio) : null
    if (!pcm || !pcm.length) return
    session.queue.push(pcm)
    this.state.level = 0
    void this._drain(session)
  }

  async _drain (session) {
    if (session.draining) return
    session.draining = true
    try {
      while (session.queue.length && !session.stopped) {
        const pcm = session.queue.shift()
        if (!session.paused) {
          this.state.status = 'transcribing'
          this.state.progressText = 'Transcribing…'
        }
        await this._prepareAsr()
        if (session.stopped) return
        const text = cleanTranscript(String(await this.asr.transcribe(pcm, { language: this.state.language }) || ''))
        if (session.stopped) return
        this.state.liveText = ''
        if (text) {
          this.state.segments.push(text)
          this.state.transcript = joinTranscript(this.state.transcript, text)
          this._emitSegment(text, session)
          if (session.oneShot) {
            this._finishOneShot(session, { text })
            return
          }
        } else {
          this.state.emptySegments += 1
          if (session.oneShot) {
            this._finishOneShot(session, { text: '', empty: true })
            return
          }
        }
      }
    } catch (error) {
      if (!session.stopped) this._teardown(error, session)
      return
    } finally {
      session.draining = false
    }
    if (session.stopped || session.oneShot || this._session !== session) return
    if (session.queue.length) {
      void this._drain(session)
      return
    }
    if (session.needsRestart && !session.paused) {
      session.needsRestart = false
      try {
        await this._ensureVad()
        await this._vad?.start?.()
      } catch (error) {
        this._teardown(error, session)
        return
      }
      if (session.stopped) return
    }
    this.state.level = 0
    if (session.paused) {
      this.state.status = 'paused'
      this.state.progressText = 'Paused. The microphone is off.'
    } else {
      this.state.status = 'listening'
      this.state.progressText = 'Listening…'
      this._armIdleHint(session)
    }
  }

  _finishOneShot (session, result) {
    const resolve = session.oneShot?.resolve
    session.oneShot = null
    session.stopped = true
    if (this._session === session) this._session = null
    this._clearLimit()
    this._stopTicker()
    this.state.level = 0
    this.state.status = 'idle'
    this.state.progressText = ''
    try { this._vad?.pause?.() } catch {}
    resolve?.(result)
  }

  _teardown (error, session) {
    if (session && this._session === session) {
      session.stopped = true
      session.queue.length = 0
      session.speaking = false
      session.partialSeq += 1
      this._session = null
    }
    this._clearLimit()
    this._stopTicker()
    this._preRoll = []
    this.state.liveActive = false
    this.state.liveText = ''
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
    session?.oneShot?.reject?.(new Error(message))
  }
}

export const dictationController = new DictationController()
