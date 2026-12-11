// Shared text-to-speech controller.
//
// The controller is deliberately provider-agnostic. Provider modules are
// imported through the registry only when the reader prepares an engine, so
// selecting an engine or opening the post page never pulls in a runtime or a
// model. The current state is reactive because ReaderTools and the engine
// picker are separate components.

import { bestEffort, ignoreError } from 'src/utils/bestEffort'
import { reactive } from 'vue'
import { readerPrefs, setReaderPref } from 'src/services/readerPrefs'
import { normalizeSpeechText, speechUnavailableReason, wordRangeAt } from 'src/utils/speech'
import { TtsAudioPlayer } from './audioPlayer'
import { TTS_ERRORS, TtsError, isAbortError } from './errors'
import { getModelManifest, manifestTotalBytes } from './modelManifests'
import { ttsDownloadProgressLabel, ttsModelManager } from './modelManager'
import { TTS_PROVIDERS } from './registry'
import { registerTtsController } from './runtime'

const SYSTEM = 'system'

function voiceId (voice) {
  return voice.voiceURI || voice.name
}

function mapSystemVoices (voices) {
  return voices.map(voice => ({
    id: voiceId(voice),
    label: voice.name,
    language: voice.lang,
    default: Boolean(voice.default),
    localService: Boolean(voice.localService),
    voice
  }))
}

/**
 * Local engines split their own text; map each reported segment back to the
 * source so the audio player can interpolate a word position while it plays.
 */
function segmentMapper (text) {
  const source = normalizeSpeechText(text)
  const lower = source.toLowerCase()
  let cursor = 0

  return segment => {
    const raw = normalizeSpeechText(segment?.text)
    if (!raw) return null
    const needle = raw.toLowerCase()
    let start = lower.indexOf(needle, cursor)
    if (start === -1) start = lower.indexOf(needle)
    if (start === -1) {
      const trimmed = needle.replace(/[.!?…]+$/, '').trim()
      if (trimmed) {
        start = lower.indexOf(trimmed, cursor)
        if (start === -1) start = lower.indexOf(trimmed)
      }
    }
    if (start === -1) {
      const prefix = needle.split(' ').slice(0, 6).join(' ')
      if (prefix) {
        start = lower.indexOf(prefix, cursor)
        if (start === -1) start = lower.indexOf(prefix)
      }
    }
    if (start === -1) start = Math.min(cursor, source.length)
    const end = Math.min(source.length, start + raw.length)
    if (end <= start) return null
    cursor = end
    return { id: segment.id, start, end, text: source.slice(start, end) }
  }
}

export function createTtsState () {
  return reactive({
    providerId: SYSTEM,
    quality: 'balanced',
    voice: '',
    rate: 1,
    status: 'idle',
    error: '',
    progress: 0,
    progressText: '',
    voices: [],
    systemVoices: [],
    installed: {},
    downloadPrompt: null,
    systemSupported: false,
    providerLoaded: false,
    modelReady: false,
    warming: false,
    backend: '',
    threads: 1
  })
}

export const ttsState = createTtsState()

export class TtsController {
  constructor ({
    state = ttsState,
    registry = TTS_PROVIDERS,
    modelManager = ttsModelManager,
    playerFactory = options => new TtsAudioPlayer(options),
    prefs = readerPrefs,
    persist = setReaderPref,
    system = null
  } = {}) {
    this.state = state
    this.registry = registry
    this.modelManager = modelManager
    this.playerFactory = playerFactory
    this.prefs = prefs
    this.persist = persist
    this._system = system || (typeof window !== 'undefined' ? window : null)
    this._provider = null
    this._providerKey = ''
    this._player = null
    this._enqueueChain = Promise.resolve()
    this._token = 0
    this._voiceTimer = null
    this._abort = null
    this._synced = false
    this._warmPromise = null
    this._warmKey = ''
    this._warmToken = 0
  }

  get currentProvider () {
    return this._providerMeta(this.state.providerId)
  }

  get currentQuality () {
    return this._qualityMeta(this.state.providerId, this.state.quality)
  }

  _providerMeta (id) {
    return this.registry.find(provider => provider.id === id) ||
      this.registry.find(provider => provider.id === SYSTEM) ||
      this.registry[0]
  }

  _qualityMeta (providerId, qualityId) {
    const provider = this._providerMeta(providerId)
    return provider.qualities.find(quality => quality.id === qualityId) || provider.qualities[0]
  }

  get currentManifest () {
    const manifestId = this.currentQuality.manifestId
    return manifestId ? getModelManifest(manifestId) : null
  }

  get isLocal () {
    return this.currentProvider.kind === 'local'
  }

  get installedStatus () {
    const manifest = this.currentManifest
    return manifest ? this.state.installed[manifest.id] || null : null
  }

  syncFromPrefs () {
    if (this._synced) return
    this._synced = true
    const providerId = this.registry.some(provider => provider.id === this.prefs.ttsProvider) ? this.prefs.ttsProvider : SYSTEM
    const provider = this._providerMeta(providerId)
    const quality = provider.qualities.some(entry => entry.id === this.prefs.ttsQuality)
      ? this.prefs.ttsQuality
      : provider.qualities[0].id
    this.state.providerId = providerId
    this.state.quality = quality
    this.state.voice = this._preferredVoice(providerId)
    this.state.rate = Number(this.prefs.ttsRate) || 1
    this.state.systemSupported = this._speechSupported()
    this.state.systemVoices = mapSystemVoices(this._systemVoices())
    this.state.voices = provider.kind === 'system'
      ? this.state.systemVoices
      : provider.voices.slice()
    this._ensureVoice()
    this.refreshVoices()
  }

  _speechSupported () {
    return Boolean(this._system?.speechSynthesis && this._system?.SpeechSynthesisUtterance)
  }

  _systemVoices () {
    try {
      return this._speechSupported() ? this._system.speechSynthesis.getVoices() : []
    } catch {
      return []
    }
  }

  _preferredVoice (providerId) {
    const saved = this.prefs.ttsVoices?.[providerId] || this.prefs.ttsVoice || ''
    return providerId === SYSTEM ? saved : saved
  }

  _setState (patch) {
    Object.assign(this.state, patch)
  }

  _setError (error) {
    this.state.error = String(error?.message || error || 'Speech could not start.')
  }

  async refreshVoices ({ retry = false } = {}) {
    const requestedProvider = this.state.providerId
    if (requestedProvider !== SYSTEM) {
      this.state.voices = this._provider?.listVoices?.() || this.currentProvider.voices.slice()
      return this.state.voices
    }
    this.state.systemSupported = this._speechSupported()
    if (!this.state.systemSupported) {
      this._setState({ status: 'unavailable', error: speechUnavailableReason(false, []), voices: [], systemVoices: [] })
      return []
    }
    const immediate = mapSystemVoices(this._systemVoices())
    if (immediate.length) {
      const busy = ['speaking', 'preparing', 'downloading'].includes(this.state.status)
      this._setState({
        status: busy ? this.state.status : 'idle',
        error: busy ? this.state.error : '',
        voices: immediate,
        systemVoices: immediate
      })
      return immediate
    }
    if (retry) this._setState({ status: 'loading', error: '' })
    const voices = await this._waitForSystemVoices(retry ? 2600 : 1800)
    if (this.state.providerId !== SYSTEM) return this.state.voices
    if (voices.length) {
      const mapped = mapSystemVoices(voices)
      const busy = ['speaking', 'preparing', 'downloading'].includes(this.state.status)
      this._setState({
        status: busy ? this.state.status : 'idle',
        error: busy ? this.state.error : '',
        voices: mapped,
        systemVoices: mapped
      })
      return this.state.voices
    }
    if (this.state.providerId === SYSTEM && !['speaking', 'preparing', 'downloading'].includes(this.state.status)) {
      this._setState({
        status: 'unavailable',
        error: speechUnavailableReason(true, []),
        voices: [],
        systemVoices: []
      })
    }
    return []
  }

  _waitForSystemVoices (timeoutMs) {
    if (!this._speechSupported()) return Promise.resolve([])
    const immediate = this._systemVoices()
    if (immediate.length) return Promise.resolve(immediate)
    return new Promise(resolve => {
      let done = false
      const finish = voices => {
        if (done) return
        done = true
        clearTimeout(this._voiceTimer)
        this._system.speechSynthesis.removeEventListener?.('voiceschanged', onChange)
        resolve(voices || [])
      }
      const onChange = () => {
        const voices = this._systemVoices()
        if (voices.length) finish(voices)
      }
      this._system.speechSynthesis.addEventListener?.('voiceschanged', onChange)
      this._voiceTimer = setTimeout(() => finish(this._systemVoices()), timeoutMs)
    })
  }

  async refreshInstalled (providerId = null) {
    const providers = providerId ? [this._providerMeta(providerId)] : this.registry
    for (const provider of providers) {
      if (provider.kind !== 'local') continue
      const seen = new Set()
      for (const quality of provider.qualities) {
        if (!quality.manifestId || seen.has(quality.manifestId)) continue
        seen.add(quality.manifestId)
        const manifest = getModelManifest(quality.manifestId)
        if (!manifest) continue
        const status = await this.modelManager.status(manifest)
        this.state.installed = {
          ...this.state.installed,
          [manifest.id]: status
        }
      }
    }
    return this.state.installed
  }

  async checkInstalled (providerId = this.state.providerId, quality = this.state.quality) {
    const entry = this._qualityMeta(providerId, quality)
    const manifest = entry.manifestId ? getModelManifest(entry.manifestId) : null
    if (!manifest) return null
    const status = await this.modelManager.status(manifest)
    this.state.installed = { ...this.state.installed, [manifest.id]: status }
    return status
  }

  _persistProvider (providerId, quality = this.state.quality) {
    this.persist('ttsProvider', providerId)
    this.persist('ttsQuality', quality)
  }

  _persistVoice (voice) {
    this.persist('ttsVoice', voice)
    if (this.state.providerId !== SYSTEM) {
      const map = { ...(this.prefs.ttsVoices || {}), [this.state.providerId]: voice }
      this.persist('ttsVoices', map)
    }
  }

  async setProvider (providerId, { persist = true } = {}) {
    const provider = this._providerMeta(providerId)
    if (provider.id === this.state.providerId && !persist) return
    this.stop()
    this._cancelWarm()
    this._disposeProvider()
    const quality = provider.qualities.some(entry => entry.id === this.state.quality)
      ? this.state.quality
      : provider.qualities[0].id
    this._setState({
      providerId: provider.id,
      quality,
      voice: provider.kind === 'system' ? this._preferredVoice(provider.id) : this._preferredVoice(provider.id),
      status: 'idle',
      error: '',
      progress: 0,
      progressText: '',
      systemVoices: mapSystemVoices(this._systemVoices()),
      voices: provider.kind === 'system'
        ? mapSystemVoices(this._systemVoices())
        : provider.voices.slice()
    })
    if (persist) this._persistProvider(provider.id, quality)
    this._ensureVoice()
    if (provider.kind === 'system') await this.refreshVoices()
    else {
      await this.refreshInstalled(provider.id)
      this.warm()
    }
    return provider
  }

  async setQuality (quality) {
    const provider = this.currentProvider
    if (!provider.qualities.some(entry => entry.id === quality)) return false
    if (quality === this.state.quality) return true
    this.stop()
    this._cancelWarm()
    this._disposeProvider()
    this.state.quality = quality
    this.state.status = 'idle'
    this.state.error = ''
    this.persist('ttsQuality', quality)
    await this.refreshInstalled(this.state.providerId)
    this.warm()
    return true
  }

  setVoice (voice) {
    this.state.voice = String(voice || '')
    this._persistVoice(this.state.voice)
  }

  setRate (rate) {
    const value = Number(rate) || 1
    this.state.rate = value
    this.persist('ttsRate', value)
  }

  requestDownload (providerId = this.state.providerId, quality = this.state.quality) {
    const provider = this._providerMeta(providerId)
    if (provider.kind !== 'local') return null
    this.state.downloadPrompt = {
      providerId: provider.id,
      quality,
      nonce: Date.now()
    }
    return this.state.downloadPrompt
  }

  clearDownloadPrompt () {
    this.state.downloadPrompt = null
  }

  async download ({ providerId = this.state.providerId, quality = this.state.quality, onProgress = null, signal = null, allowMetered = false } = {}) {
    const entry = this._qualityMeta(providerId, quality)
    const manifest = entry.manifestId ? getModelManifest(entry.manifestId) : null
    if (!manifest) throw new TtsError('The selected engine has no downloadable model.', TTS_ERRORS.MODEL_MISSING)
    this._setState({ status: 'downloading', error: '', progress: 0, progressText: 'Starting download…' })
    try {
      const status = await this.modelManager.download(manifest, {
        signal,
        allowMetered,
        onProgress: progress => {
          this.state.progress = progress.percent || 0
          this.state.progressText = ttsDownloadProgressLabel(progress)
          onProgress?.(progress)
        }
      })
      this.state.installed = { ...this.state.installed, [manifest.id]: status }
      this._setState({ status: 'idle', progress: 100, progressText: 'Downloaded.' })
      return status
    } catch (error) {
      if (isAbortError(error)) {
        this._setState({ status: 'idle', progress: 0, progressText: 'Download cancelled.' })
      } else {
        this._setState({ status: 'error', progress: 0 })
        this._setError(error)
      }
      throw error
    }
  }

  async storageUsage () {
    return this.modelManager.storageUsage ? this.modelManager.storageUsage() : null
  }

  async remove ({ providerId = this.state.providerId, quality = this.state.quality } = {}) {
    const entry = this._qualityMeta(providerId, quality)
    const manifest = entry.manifestId ? getModelManifest(entry.manifestId) : null
    if (!manifest) return false
    if (this.state.providerId === providerId) {
      this._cancelWarm()
      this._disposeProvider()
    }
    const removed = await this.modelManager.remove(manifest)
    const status = await this.modelManager.status(manifest)
    this.state.installed = { ...this.state.installed, [manifest.id]: status }
    if (this.state.providerId === providerId) {
      this._setState({ status: 'idle', error: '', progress: 0, progressText: '' })
    }
    return removed
  }

  /**
   * Clear cached files and the service worker when a browser's storage is
   * wedged. Deliberately leaves localStorage and IndexedDB alone: Vault reader
   * keys, drafts and reader preferences must survive a TTS repair.
   */
  async repairStorage () {
    this.stop()
    this._cancelWarm()
    this._disposeProvider()
    const timeout = (label) => new TtsError(
      'Browser storage did not respond while ' + label + '. A full site-data reset may be required, but that also deletes local Vault reader keys and settings; back them up first.',
      TTS_ERRORS.MODEL_STORAGE
    )
    const withTimeout = (promise, label) => new Promise((resolve, reject) => {
      let settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        reject(timeout(label))
      }, 10_000)
      promise.then(
        value => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          resolve(value)
        },
        error => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          reject(error)
        }
      )
    })

    let cachesCleared = 0
    if (typeof caches !== 'undefined') {
      const names = await withTimeout(caches.keys(), 'listing caches')
      for (const name of names) {
        await withTimeout(caches.delete(name), 'deleting cache ' + name)
        cachesCleared += 1
      }
    }

    let serviceWorkersCleared = 0
    if (typeof navigator !== 'undefined' && navigator.serviceWorker?.getRegistrations) {
      const registrations = await withTimeout(
        navigator.serviceWorker.getRegistrations(),
        'reading service workers'
      )
      for (const registration of registrations) {
        try {
          if (await registration.unregister()) serviceWorkersCleared += 1
        } catch {
          // The reload still re-registers a fresh worker.
          ignoreError()
        }
      }
    }

    this.state.installed = {}
    await this.refreshInstalled()
    this._setState({ status: 'idle', error: '', progress: 0, progressText: '' })
    return { caches: cachesCleared, serviceWorkers: serviceWorkersCleared }
  }

  _disposeProvider () {
    bestEffort(() => this._provider?.dispose?.())
    this._provider = null
    this._providerKey = ''
    this.state.providerLoaded = false
    this.state.modelReady = false
    this.state.backend = ''
    this.state.threads = 1
  }

  _cancelWarm () {
    this._warmToken += 1
    this._warmPromise = null
    this._warmKey = ''
    this.state.warming = false
  }

  _providerModuleClass (module) {
    return module.SystemSpeechProvider ||
      module.PocketProvider ||
      module.default
  }

  _providerLoadKey () {
    const provider = this.currentProvider
    const manifest = this.currentManifest
    return provider.id + ':' + (manifest?.id || 'system')
  }

  async _loadProvider ({ background = false } = {}) {
    const provider = this.currentProvider
    const manifest = this.currentManifest
    const key = provider.id + ':' + (manifest?.id || 'system')
    if (this._provider && this._providerKey === key) return this._provider

    this._disposeProvider()
    const module = await provider.load()
    const Provider = this._providerModuleClass(module)
    if (!Provider) throw new TtsError('The speech provider could not be loaded.', TTS_ERRORS.PROVIDER_FAILED)

    if (provider.kind === 'system') {
      const instance = new Provider()
      await instance.init()
      if (this._providerLoadKey() !== key) {
        bestEffort(() => instance.dispose?.())
        return null
      }
      this._provider = instance
      this._providerKey = key
      this.state.providerLoaded = true
      this.state.modelReady = true
      this.state.backend = 'system'
      this.state.threads = 1
      this.state.voices = instance.listVoices()
      return instance
    }

    const installed = await this.checkInstalled(provider.id, this.state.quality)
    if (!installed?.installed) {
      throw new TtsError('Download this voice engine before listening.', TTS_ERRORS.MODEL_MISSING)
    }
    if (this._providerLoadKey() !== key) return null
    const instance = new Provider({ manifest, quality: this.state.quality })
    await instance.load({
      onStatus: background ? null : (message, state) => {
        if (message) this.state.progressText = message
        if (state === 'preparing') this.state.status = 'preparing'
      }
    })
    if (this._providerLoadKey() !== key) {
      bestEffort(() => instance.dispose?.())
      return null
    }
    this._provider = instance
    this._providerKey = key
    this.state.providerLoaded = true
    this.state.modelReady = true
    this.state.backend = instance.backend || 'wasm'
    this.state.threads = Number(instance.threads) || 1
    this.state.voices = instance.listVoices()
    this._ensureVoice()
    return instance
  }

  /**
   * Load an installed local engine while the reader is still choosing settings
   * or reading the post. The first Listen then does not pay the full model load.
   */
  async warm () {
    if (!this.isLocal || this.state.providerLoaded || this.state.warming) return null
    if (!['idle', 'error'].includes(this.state.status)) return null
    const providerId = this.state.providerId
    const key = this._providerLoadKey()
    const installed = await this.checkInstalled(providerId, this.state.quality)
    if (!installed?.installed) return null
    if (this.state.providerId !== providerId || this._providerLoadKey() !== key) return null

    const token = ++this._warmToken
    this.state.warming = true
    this._warmKey = key
    this._warmPromise = this._loadProvider({ background: true })
      .catch(() => null)
      .finally(() => {
        if (this._warmToken !== token) return
        this._warmPromise = null
        this._warmKey = ''
        this.state.warming = false
      })
    return this._warmPromise
  }

  _ensureVoice () {
    const voices = this.state.voices || []
    if (!voices.length) return
    if (this.state.providerId === SYSTEM) return
    if (!voices.some(voice => voice.id === this.state.voice)) {
      this.state.voice = voices[0].id
      this._persistVoice(this.state.voice)
    }
  }

  async speak (text, { language = '', onStart = null, onProgress = null, signal = null } = {}) {
    if (!text) return { started: false }
    if (this.state.status === 'speaking' || this.state.status === 'preparing') {
      this.stop()
      return { stopped: true }
    }

    const token = ++this._token
    this._abort = new AbortController()
    const abort = () => this._abort?.abort()
    signal?.addEventListener('abort', abort, { once: true })
    const internalSignal = this._abort.signal
    const providerId = this.state.providerId

    this._setState({ error: '', progress: 0, progressText: '' })

    try {
      if (providerId !== SYSTEM) {
        const installed = await this.checkInstalled(providerId, this.state.quality)
        if (!installed?.installed) {
          this.requestDownload(providerId, this.state.quality)
          this._setState({ status: 'idle', error: 'Download this voice engine before listening.' })
          return { needsDownload: true }
        }
      }

      const loadKey = this._providerLoadKey()
      const warm = this._warmPromise
      if (warm && this._warmKey === loadKey) {
        this._setState({ status: 'preparing', progressText: 'Preparing voice…' })
        await warm
        if (token !== this._token) return { stopped: true }
      }

      const provider = await this._loadProvider()
      if (!provider) return { stopped: true }
      if (token !== this._token) return { stopped: true }
      if (providerId === SYSTEM && !this.state.voices.length) {
        throw new TtsError(speechUnavailableReason(true, []), TTS_ERRORS.UNAVAILABLE)
      }

      this._setState({ status: 'preparing', progressText: 'Preparing voice…' })
      let audioSeen = false
      const markStart = () => {
        if (token !== this._token) return
        if (this.state.status !== 'speaking') {
          this.state.status = 'speaking'
          this.state.progressText = 'Reading aloud'
          onStart?.()
        }
      }

      if (providerId === SYSTEM) {
        await provider.speak({
          text,
          language,
          voice: this.state.voice,
          rate: this.state.rate,
          signal: internalSignal,
          onStart: markStart,
          onBoundary: onProgress
        })
        if (token === this._token) this._setState({ status: 'idle', progressText: '' })
        return { started: true }
      }

      const sourceText = normalizeSpeechText(text)
      this._player = this.playerFactory({
        sampleRate: provider.sampleRate || 24_000,
        rate: provider.appliesRate ? 1 : this.state.rate,
        minLead: provider.minLead ?? 0.5,
        onStart: markStart,
        onProgress: progress => {
          if (token !== this._token || !onProgress) return
          const word = wordRangeAt(sourceText, progress.offset)
          if (word) onProgress(word)
        }
      })
      const mapSegment = segmentMapper(sourceText)
      const mappedSegments = new Map()
      const mapAudioSegment = segment => {
        if (!segment) return null
        const key = segment.id ?? segment.text
        if (mappedSegments.has(key)) return mappedSegments.get(key)
        const mapped = mapSegment(segment)
        const result = mapped ? { ...mapped, complete: Boolean(segment.complete) } : null
        mappedSegments.set(key, result)
        return result
      }
      await provider.speak({
        text,
        language,
        voice: this.state.voice,
        rate: this.state.rate,
        signal: internalSignal,
        onAudio: (pcm, _sampleRate, segment) => {
          if (token !== this._token) return
          audioSeen = true
          const mapped = mapAudioSegment(segment)
          this._enqueueChain = this._enqueueChain.then(() => this._player?.enqueue(pcm, mapped))
        },
        onSegmentEnd: id => {
          if (token !== this._token) return
          this._enqueueChain = this._enqueueChain.then(() => this._player?.completeSegment(id))
        }
      })
      if (token !== this._token) return { stopped: true }
      await this._enqueueChain
      await this._player?.flush()
      await this._player?.drain()
      if (token === this._token) this._setState({ status: 'idle', progressText: '' })
      return { started: audioSeen || Boolean(this._player?.started) }
    } catch (error) {
      if (token !== this._token || isAbortError(error)) {
        if (token === this._token) this._setState({ status: 'idle', progressText: '' })
        return { stopped: true }
      }
      this._player?.stop()
      this._player = null
      if (providerId !== SYSTEM && this._speechSupported()) {
        const fallback = await this._speakWithSystem(text, { language, onStart, onProgress })
        if (fallback.started) {
          this._setError(error)
          this._setState({ error: 'The selected engine failed, so the system voice read this post instead. ' + (error.message || '') })
          return { ...fallback, fallback: true }
        }
      }
      this._setState({
        status: error?.code === TTS_ERRORS.UNAVAILABLE ? 'unavailable' : 'error',
        progressText: ''
      })
      this._setError(error)
      throw error
    } finally {
      signal?.removeEventListener('abort', abort)
    }
  }

  async _speakWithSystem (text, { language = '', onStart = null, onProgress = null } = {}) {
    try {
      const module = await this._providerMeta(SYSTEM).load()
      const Provider = this._providerModuleClass(module)
      const provider = new Provider()
      await provider.init()
      this.state.voices = provider.listVoices()
      this.state.status = 'preparing'
      let started = false
      await provider.speak({
        text,
        language,
        voice: '',
        rate: this.state.rate,
        onStart: () => {
          started = true
          this.state.status = 'speaking'
          onStart?.()
        },
        onBoundary: onProgress
      })
      if (started) this.state.status = 'idle'
      return { started }
    } catch (error) {
      return { started: false, error }
    }
  }

  stop () {
    this._token += 1
    this._abort?.abort()
    this._abort = null
    bestEffort(() => this._provider?.stop?.())
    this._player?.stop()
    this._player = null
    if (this.state.status !== 'unavailable') {
      this._setState({ status: 'idle', progressText: '', progress: 0 })
    }
  }

  reset () {
    this.stop()
    this._cancelWarm()
    this._disposeProvider()
    this._synced = false
    this.state.installed = {}
    this.state.downloadPrompt = null
    this.syncFromPrefs()
  }

  dispose () {
    this.stop()
    this._cancelWarm()
    this._disposeProvider()
    this.state.installed = {}
    this.state.downloadPrompt = null
  }
}

export const ttsController = new TtsController()
registerTtsController(ttsController, ttsState)

export { manifestTotalBytes }
