// Web Audio playback queue for generated speech chunks.
//
// Providers deliver mono Float32 PCM at their own sample rate. A small initial
// jitter buffer keeps the first seconds smooth when synthesis is close to
// real-time: Pocket sends its first 240 ms almost immediately, and starting
// playback that early leaves an audible hole before the next decode batch.
// Once the buffer reaches minLead (or the provider calls flush), chunks are
// scheduled back-to-back and the player reports the first audible start.

import { bestEffort } from 'src/utils/bestEffort'

const FADE_SECONDS = 0.006

export class TtsAudioPlayer {
  constructor ({
    sampleRate = 24_000,
    rate = 1,
    onStart = null,
    onProgress = null,
    minLead = 0.5,
    AudioContextImpl = null
  } = {}) {
    this.sampleRate = sampleRate
    this.rate = rate > 0 ? rate : 1
    this._onStart = onStart
    this._onProgress = onProgress
    this._minLead = Math.max(0, Number(minLead) || 0)
    this._started = false
    this._stopped = false
    this._sources = new Set()
    this._pending = []
    this._pendingDuration = 0
    this._pumping = false
    this._nextTime = 0
    this._segments = new Map()
    this._progressTimer = null
    this._charsPerSecond = 0
    this._context = null
    this._AudioContext = AudioContextImpl ||
      (typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null)
    this._ready = this._open()
  }

  async _open () {
    if (!this._AudioContext) return null
    try {
      this._context = new this._AudioContext({ sampleRate: this.sampleRate })
      this._nextTime = this._context.currentTime + 0.06
      if (this._context.state === 'suspended') await this._context.resume()
    } catch {
      this._context = null
    }
    return this._context
  }

  async enqueue (pcm, meta = null) {
    if (this._stopped || !pcm?.length) return
    this._pending.push({ pcm: new Float32Array(pcm), meta })
    this._pendingDuration += pcm.length / this.sampleRate
    if (this._started || this._pendingDuration >= this._minLead) await this._pump()
  }

  async _pump () {
    if (this._pumping || this._stopped) return
    this._pumping = true
    try {
      const context = await this._ready
      if (!context || this._stopped) return
      while (this._pending.length) {
        const entry = this._pending.shift()
        this._pendingDuration = Math.max(0, this._pendingDuration - entry.pcm.length / this.sampleRate)
        await this._schedule(context, entry.pcm, entry.meta)
      }
      if (this._pending.length === 0 && !this._started) {
        // A very short utterance still needs a first-chunk start report.
      }
    } finally {
      this._pumping = false
    }
  }

  async _schedule (context, pcm, meta = null) {
    if (context.state === 'suspended') {
      await bestEffort(() => context.resume())
    }
    const samples = new Float32Array(pcm)
    const fade = Math.min(Math.max(1, Math.round(FADE_SECONDS * this.sampleRate)), samples.length)
    if (!this._started) {
      for (let index = 0; index < fade; index++) samples[index] *= index / fade
    }
    const buffer = context.createBuffer(1, samples.length, this.sampleRate)
    if (typeof buffer.copyToChannel === 'function') buffer.copyToChannel(samples, 0)
    else buffer.getChannelData(0).set(samples)
    const source = context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = this.rate
    source.connect(context.destination)
    const when = Math.max(context.currentTime + 0.01, this._nextTime)
    const duration = buffer.duration / this.rate
    this._nextTime = when + duration
    if (meta) this._trackSegment(meta, when, duration)
    this._sources.add(source)
    source.onended = () => this._sources.delete(source)
    source.start(when)
    if (!this._started) {
      this._started = true
      const delay = Math.max(0, (when - context.currentTime) * 1000)
      if (delay > 0) setTimeout(() => this._onStart?.(), delay)
      else this._onStart?.()
    }
  }

  _trackSegment (meta, when, duration) {
    const id = meta.id ?? (meta.start + ':' + meta.end)
    const charsPerSecond = this._charsPerSecond || 15
    const estimated = meta.text ? meta.text.length / (charsPerSecond * this.rate) : 0
    const span = meta.complete ? duration : Math.max(duration, estimated)
    const entry = this._segments.get(id)
    if (entry) {
      entry.startAt = Math.min(entry.startAt, when)
      entry.actualEnd = Math.max(entry.actualEnd, when + duration)
      entry.endAt = Math.max(entry.endAt, when + span)
    } else {
      this._segments.set(id, {
        meta,
        startAt: when,
        actualEnd: when + duration,
        endAt: when + span,
        lastFraction: 0
      })
    }
    this._startProgress()
  }

  /** Called when a streamed span finishes synthesising. */
  completeSegment (id) {
    const entry = this._segments.get(id)
    if (!entry) return
    entry.complete = true
    entry.endAt = Math.max(entry.startAt + 0.001, entry.actualEnd)
    const duration = entry.actualEnd - entry.startAt
    if (entry.meta.text && duration > 0.2) {
      const rate = entry.meta.text.length / (duration * this.rate)
      if (Number.isFinite(rate) && rate > 1) {
        this._charsPerSecond = this._charsPerSecond
          ? this._charsPerSecond * 0.7 + rate * 0.3
          : rate
      }
    }
  }

  _startProgress () {
    if (this._progressTimer || !this._onProgress) return
    this._progressTimer = setInterval(() => this._emitProgress(), 100)
  }

  _stopProgress () {
    if (this._progressTimer) clearInterval(this._progressTimer)
    this._progressTimer = null
  }

  _emitProgress () {
    const context = this._context
    if (!context || this._stopped) {
      this._stopProgress()
      return
    }
    const now = context.currentTime
    let active = null
    for (const [id, entry] of this._segments) {
      if (now >= entry.endAt) {
        this._segments.delete(id)
        continue
      }
      if (now < entry.startAt) continue
      if (!active || entry.startAt > active.startAt) active = entry
    }
    if (!active) return
    const span = Math.max(0.001, active.endAt - active.startAt)
    const raw = Math.min(1, Math.max(0, (now - active.startAt) / span))
    // Streaming engines extend the segment as more audio arrives. Never move
    // the highlight backwards when the denominator grows.
    active.lastFraction = Math.max(active.lastFraction, raw)
    const fraction = active.lastFraction
    const offset = active.meta.start + Math.floor((active.meta.end - active.meta.start) * fraction)
    this._onProgress?.({ ...active.meta, offset, fraction })
  }

  get duration () {
    if (!this._context) return 0
    return Math.max(0, this._nextTime - this._context.currentTime)
  }

  get started () {
    return this._started
  }

  async flush () {
    await this._pump()
  }

  async drain () {
    if (!this._context || this._stopped) return
    await this._pump()
    const remaining = this.duration
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining * 1000 + 80))
    this._stopProgress()
    this._segments.clear()
  }

  stop () {
    this._stopped = true
    this._pending = []
    this._pendingDuration = 0
    this._stopProgress()
    this._segments.clear()
    for (const source of this._sources) {
      bestEffort(() => source.stop())
    }
    this._sources.clear()
    if (this._context && this._context.state !== 'closed') {
      this._context.close().catch(() => {})
    }
    this._context = null
  }
}
