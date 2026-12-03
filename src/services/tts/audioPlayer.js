// Web Audio playback queue for generated speech chunks.
//
// Providers deliver mono Float32 PCM at their own sample rate. This player
// schedules chunks back-to-back so streaming synthesis can start on the first
// chunk, and reports the first audible start separately from the first chunk
// arriving.

export class TtsAudioPlayer {
  constructor ({ sampleRate = 24_000, rate = 1, onStart = null, AudioContextImpl = null } = {}) {
    this.sampleRate = sampleRate
    this.rate = rate > 0 ? rate : 1
    this._onStart = onStart
    this._started = false
    this._stopped = false
    this._sources = new Set()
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
    const context = await this._ready
    if (!context || this._stopped) return
    if (context.state === 'suspended') {
      try { await context.resume() } catch {}
    }
    const buffer = context.createBuffer(1, pcm.length, this.sampleRate)
    if (typeof buffer.copyToChannel === 'function') buffer.copyToChannel(pcm, 0)
    else buffer.getChannelData(0).set(pcm)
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

  async drain () {
    if (!this._context || this._stopped) return
    const remaining = this.duration
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining * 1000 + 80))
  }

  stop () {
    this._stopped = true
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
