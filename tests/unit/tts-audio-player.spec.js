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
  const onProgress = options.onProgress || vi.fn()
  const player = new TtsAudioPlayer({
    sampleRate: 24_000,
    minLead: 0.5,
    onStart,
    onProgress,
    AudioContextImpl: class extends FakeContext {
      constructor () {
        super()
        contexts.push(this)
      }
    },
    ...options
  })
  return { player, onStart, onProgress, contexts }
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

  it('reports an interpolated offset for the segment being played', async () => {
    vi.useFakeTimers()
    const { player, onProgress, contexts } = makePlayer({ minLead: 0 })
    await player.enqueue(new Float32Array(24_000), { id: 1, start: 0, end: 10, text: 'Hello Hive' })
    const context = contexts[0]
    context.currentTime = 0.56
    await vi.advanceTimersByTimeAsync(120)
    expect(onProgress).toHaveBeenCalled()
    expect(onProgress.mock.calls.at(-1)[0]).toMatchObject({ id: 1, offset: 5, fraction: 0.5 })
    player.stop()
    vi.useRealTimers()
  })

  it('aggregates streamed audio pieces into one segment timeline', async () => {
    vi.useFakeTimers()
    const { player, onProgress, contexts } = makePlayer({ minLead: 0 })
    await player.enqueue(new Float32Array(12_000), { id: 2, start: 10, end: 20 })
    await player.enqueue(new Float32Array(12_000), { id: 2, start: 10, end: 20 })
    const context = contexts[0]
    context.currentTime = 0.81
    await vi.advanceTimersByTimeAsync(120)
    const progress = onProgress.mock.calls.at(-1)[0]
    expect(progress.offset).toBeGreaterThanOrEqual(17)
    expect(progress.offset).toBeLessThanOrEqual(18)
    player.stop()
    vi.useRealTimers()
  })

  it('does not race through a streamed segment while more audio is arriving', async () => {
    vi.useFakeTimers()
    const { player, onProgress, contexts } = makePlayer({ minLead: 0 })
    await player.enqueue(new Float32Array(2400), {
      id: 3,
      start: 0,
      end: 150,
      text: 'x'.repeat(150)
    })
    const context = contexts[0]
    context.currentTime = 0.56
    await vi.advanceTimersByTimeAsync(120)
    const progress = onProgress.mock.calls.at(-1)[0]
    expect(progress.fraction).toBeLessThan(0.1)
    player.stop()
    vi.useRealTimers()
  })

  it('switches to the actual duration when a streamed segment completes', async () => {
    vi.useFakeTimers()
    const { player, onProgress, contexts } = makePlayer({ minLead: 0 })
    await player.enqueue(new Float32Array(24_000), {
      id: 4,
      start: 0,
      end: 150,
      text: 'x'.repeat(150)
    })
    const context = contexts[0]
    context.currentTime = 0.56
    await vi.advanceTimersByTimeAsync(120)
    expect(onProgress.mock.calls.at(-1)[0].fraction).toBeLessThan(0.1)

    player.completeSegment(4)
    await vi.advanceTimersByTimeAsync(120)
    expect(onProgress.mock.calls.at(-1)[0].fraction).toBeGreaterThan(0.4)
    player.stop()
    vi.useRealTimers()
  })
})
