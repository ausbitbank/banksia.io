// System speech provider (Web Speech API).
//
// The system engine is the default and costs zero download bytes. It keeps the
// existing guards: wait for voiceschanged, verify getVoices(), only report a
// start after utterance.onstart, handle Chrome's cancel()->speak() race, and
// never claim to be reading when the browser did not start.

import { bestEffort } from 'src/utils/bestEffort'

import { TTS_ERRORS, TtsError, isAbortError } from '../errors'
import { selectSpeechVoice, speechPlan, speechUnavailableReason } from 'src/utils/speech'

function supported () {
  return typeof window !== 'undefined' &&
    Boolean(window.speechSynthesis) &&
    Boolean(window.SpeechSynthesisUtterance)
}

export class SystemSpeechProvider {
  constructor () {
    this.id = 'system'
    this.kind = 'system'
    this.sampleRate = null
    this.appliesRate = true
    this._voices = []
    this._stopped = false
    this._active = null
    this._started = false
  }

  static get supported () {
    return supported()
  }

  async init ({ timeoutMs = 1800 } = {}) {
    if (!supported()) {
      throw new TtsError(
        speechUnavailableReason(false, []),
        TTS_ERRORS.UNAVAILABLE
      )
    }
    this._voices = await this._waitForVoices(timeoutMs)
    if (!this._voices.length) {
      throw new TtsError(
        speechUnavailableReason(true, this._voices),
        TTS_ERRORS.UNAVAILABLE
      )
    }
    return this.listVoices()
  }

  async refresh ({ timeoutMs = 1800 } = {}) {
    return this.init({ timeoutMs })
  }

  _waitForVoices (timeoutMs) {
    if (!supported()) return Promise.resolve([])
    const immediate = window.speechSynthesis.getVoices()
    if (immediate.length) return Promise.resolve(immediate)

    return new Promise(resolve => {
      let done = false
      let timer = null
      let poll = null
      const finish = voices => {
        if (done) return
        done = true
        clearTimeout(timer)
        clearInterval(poll)
        window.speechSynthesis.removeEventListener?.('voiceschanged', onChange)
        resolve(voices || [])
      }
      const onChange = () => {
        const voices = window.speechSynthesis.getVoices()
        if (voices.length) finish(voices)
      }
      window.speechSynthesis.addEventListener?.('voiceschanged', onChange)
      timer = setTimeout(() => finish(window.speechSynthesis.getVoices()), timeoutMs)
      poll = setInterval(() => {
        const voices = window.speechSynthesis.getVoices()
        if (voices.length) finish(voices)
      }, 250)
    })
  }

  listVoices () {
    const voices = supported() ? window.speechSynthesis.getVoices() : this._voices
    this._voices = voices
    return voices.map(voice => ({
      id: voice.voiceURI || voice.name,
      label: voice.name,
      language: voice.lang,
      default: Boolean(voice.default),
      localService: Boolean(voice.localService),
      voice
    }))
  }

  _pickVoice (voiceId, lang) {
    const voices = supported() ? window.speechSynthesis.getVoices() : this._voices
    if (voiceId) {
      const exact = voices.find(voice => (voice.voiceURI || voice.name) === voiceId)
      if (exact) return exact
    }
    return selectSpeechVoice(voices, lang)
  }

  async speak ({ text, voice = '', rate = 1, language = '', onStart = null, onBoundary = null, signal = null }) {
    if (!supported()) {
      throw new TtsError(speechUnavailableReason(false, []), TTS_ERRORS.UNAVAILABLE)
    }
    const plan = speechPlan(text)
    if (!plan.chunks.length) return
    const lang = language || (typeof document !== 'undefined' && document.documentElement.lang) || 'en'
    const selected = this._pickVoice(voice, lang)
    this._stopped = false
    this._started = false
    try {
      for (const chunk of plan.chunks) {
        if (this._stopped || signal?.aborted) return
        await this._speakChunk(chunk, plan.text, selected, lang, Number(rate) || 1, onStart, onBoundary)
        if (this._stopped || signal?.aborted) return
      }
    } catch (error) {
      if (isAbortError(error) || this._stopped) return
      throw error
    }
  }

  _speakChunk (chunk, sourceText, voice, lang, rate, onStart, onBoundary) {
    return new Promise((resolve, reject) => {
      const synth = window.speechSynthesis
      let settled = false
      let startTimer = null
      let speakTimer = null
      let timeoutTimer = null

      const cleanup = () => {
        clearTimeout(startTimer)
        clearTimeout(speakTimer)
        clearTimeout(timeoutTimer)
        this._active = null
      }
      const finish = () => {
        if (settled) return
        settled = true
        cleanup()
        resolve()
      }
      const fail = message => {
        if (settled) return
        settled = true
        cleanup()
        reject(new TtsError(message, TTS_ERRORS.PROVIDER_FAILED))
      }

      const utterance = new window.SpeechSynthesisUtterance(chunk.text)
      utterance.rate = rate
      utterance.lang = lang
      if (voice) utterance.voice = voice

      utterance.onstart = () => {
        if (settled) return
        clearTimeout(startTimer)
        clearTimeout(timeoutTimer)
        if (!this._started) {
          this._started = true
          onStart?.()
        }
      }
      utterance.onend = finish
      utterance.onboundary = event => {
        if (settled || !this._started || !onBoundary) return
        const index = Number(event?.charIndex)
        if (!Number.isFinite(index) || index < 0) return
        const start = chunk.start + Math.min(index, chunk.text.length)
        let length = Number(event?.charLength)
        if (!Number.isFinite(length) || length <= 0) {
          const match = /^\S+/.exec(sourceText.slice(start))
          length = match ? match[0].length : 1
        }
        const end = Math.min(sourceText.length, start + length)
        if (end <= start) return
        onBoundary({ start, end, text: sourceText.slice(start, end) })
      }
      utterance.onerror = event => {
        if (settled) return
        if (event?.error === 'canceled' || event?.error === 'interrupted') {
          finish()
          return
        }
        fail(event?.error === 'not-allowed'
          ? 'The browser blocked speech. Allow audio for this site and try again.'
          : 'The browser could not play the speech voice. Check your system voice and volume.')
      }

      this._active = { stop: () => { bestEffort(() => synth.cancel()); finish() } }

      timeoutTimer = setTimeout(() => {
        if (settled || this._started) return
        bestEffort(() => synth.cancel())
        fail('The browser did not start the voice. Check that a system voice is installed and the tab is not muted.')
      }, 2500)

      try {
        // Chrome can ignore a speak() issued in the same task as cancel().
        synth.cancel()
        synth.resume?.()
        speakTimer = setTimeout(() => {
          if (settled || this._stopped) return
          try {
            synth.speak(utterance)
          } catch {
            fail('The browser could not start speech synthesis.')
          }
        }, 60)
      } catch {
        fail('The browser could not start speech synthesis.')
      }

      // A stop() during the cancellation race should settle the promise.
      startTimer = setTimeout(() => {
        if (this._stopped) finish()
      }, 0)
    })
  }

  stop () {
    this._stopped = true
    this._active?.stop()
    if (supported()) {
      bestEffort(() => window.speechSynthesis.cancel())
    }
  }

  dispose () {
    this.stop()
    this._voices = []
  }
}
