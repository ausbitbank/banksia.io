// Web Audio playback queue for generated speech chunks.
//
// Providers deliver mono Float32 PCM at their own sample rate. A small initial
// jitter buffer keeps the first seconds smooth when synthesis is close to
// real-time: Pocket sends its first 240 ms almost immediately, and starting
// playback that early leaves an audible hole before the next decode batch.
// Once the buffer reaches minLead (or the provider calls flush), chunks are
// scheduled back-to-back and the player reports the first audible start.

const FADE_SECONDS = 0.006

export class TtsAudioPlayer {
  constructor ({
    sampleRate = 24_000,
    rate = 1,
    onStart = null,
    minLead = 0.5,
    bufferAll = false,
    AudioContextImpl = null
  } = {}) {
    this.sampleRate = sampleRate
    this.rate = rate > 0 ? rate : 1
    this._onStart = onStart
    this._minLead = Math.max(0, Number(minLead) || 0)
    this._bufferAll = Boolean(bufferAll)
    this._started = false
    this._stopped = false
    this._sources = new Set()
    this._pending = []
    this._pendingDuration = 0
    this._pumping = false
    this._nextTime = 0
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

  async enqueue (pcm) {
    if (this._stopped || !pcm?.length) return
    this._pending.push(new Float32Array(pcm))
    this._pendingDuration += pcm.length / this.sampleRate
    if (!this._bufferAll && (this._started || this._pendingDuration >= this._minLead)) await this._pump()
  }

  async _pump () {
    if (this._pumping || this._stopped) return
    this._pumping = true
    try {
      const context = await this._ready
      if (!context || this._stopped) return
      while (this._pending.length) {
        const pcm = this._pending.shift()
        this._pendingDuration = Math.max(0, this._pendingDuration - pcm.length / this.sampleRate)
        await this._schedule(context, pcm)
      }
      if (this._pending.length === 0 && !this._started) {
        // A very short utterance still needs a first-chunk start report.
      }
    } finally {
      this._pumping = false
    }
  }

  async _schedule (context, pcm) {
    if (context.state === 'suspended') {
      try { await context.resume() } catch {}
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
    this._nextTime = when + buffer.duration / this.rate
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
  }

  stop () {
    this._stopped = true
    this._pending = []
    this._pendingDuration = 0
    for (const source of this._sources) {
      try { source.stop() } catch {}
    }
    this._sources.clear()
    if (this._context && this._context.state !== 'closed') {
      this._context.close().catch(() => {})
    }
    this._context = null
  }
}
