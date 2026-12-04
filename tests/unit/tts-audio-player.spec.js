import { describe, expect, it, vi } from 'vitest'
import { TtsAudioPlayer } from '../../src/services/tts/audioPlayer'

class FakeSource {
  constructor () {
    this.buffer = null
    this.playbackRate = { value: 1 }
    this.started = []
    this.stopped = false
  }

  connect () {}
  start (when) { this.started.push(when) }
  stop () { this.stopped = true }
}

class FakeContext {
  constructor () {
    this.currentTime = 0
    this.state = 'running'
    this.destination = {}
    this.sources = []
  }

  async resume () { this.state = 'running' }
  async close () { this.state = 'closed' }

  createBuffer (channels, length, sampleRate) {
    return {
      duration: length / sampleRate,
      copyToChannel: vi.fn(),
      getChannelData: () => new Float32Array(length)
    }
  }

  createBufferSource () {
    const source = new FakeSource()
    this.sources.push(source)
    return source
  }
}

function makePlayer (options = {}) {
  const contexts = []
  const onStart = vi.fn()
  const player = new TtsAudioPlayer({
    sampleRate: 24_000,
    minLead: 0.5,
    onStart,
    AudioContextImpl: class extends FakeContext {
      constructor () {
        super()
        contexts.push(this)
      }
    },
    ...options
  })
  return { player, onStart, contexts }
}

describe('TTS audio player', () => {
  it('buffers the first Pocket chunk until enough audio is queued', async () => {
    vi.useFakeTimers()
    const { player, onStart, contexts } = makePlayer()
    await player.enqueue(new Float32Array(5760))
    await player.enqueue(new Float32Array(23040))
    const context = contexts[0]
    expect(context.sources).toHaveLength(2)
    expect(context.sources[0].started[0]).toBeGreaterThan(0)
    await vi.advanceTimersByTimeAsync(100)
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(context.sources[1].started[0]).toBeGreaterThan(context.sources[0].started[0])
    vi.useRealTimers()
  })

  it('can buffer the whole utterance before starting (slower-than-real-time models)', async () => {
    vi.useFakeTimers()
    const { player, onStart, contexts } = makePlayer({ bufferAll: true })
    await player.enqueue(new Float32Array(23040))
    await player.enqueue(new Float32Array(23040))
    expect(contexts[0].sources).toHaveLength(0)
    expect(onStart).not.toHaveBeenCalled()
    await player.flush()
    expect(contexts[0].sources).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(100)
    expect(onStart).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('flushes a short utterance when synthesis finishes', async () => {
    vi.useFakeTimers()
    const { player, onStart, contexts } = makePlayer()
    await player.enqueue(new Float32Array(2400))
    expect(contexts[0].sources).toHaveLength(0)
    await player.flush()
    expect(contexts[0].sources).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(100)
    expect(onStart).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('stops scheduled sources and clears the queue', async () => {
    const { player, contexts } = makePlayer({ minLead: 0 })
    await player.enqueue(new Float32Array(1000))
    const context = contexts[0]
    expect(context.sources).toHaveLength(1)
    player.stop()
    expect(context.sources[0].stopped).toBe(true)
    expect(context.state).toBe('closed')
  })
})
