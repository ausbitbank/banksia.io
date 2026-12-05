import { describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createTtsState, TtsController } from '../../src/services/tts/controller'

const manifestId = 'pocket-18m:fast'

function makeRegistry ({ localSpeak, systemSpeak } = {}) {
  const systemCalls = []
  const localLoad = vi.fn(async () => ({
    default: class LocalProvider {
      constructor (options) {
        this.options = options
        this.stopped = false
      }

      async load ({ onStatus }) {
        onStatus?.('Loading test voice…', 'preparing')
      }

      listVoices () {
        return [{ id: 'voice-1', label: 'Voice One', language: 'en' }]
      }

      async speak (options) {
        if (localSpeak) return localSpeak(options)
        options.onAudio(new Float32Array([0.1, 0.2]), 24_000)
      }

      stop () {
        this.stopped = true
      }

      dispose () {}
    }
  }))
  const systemLoad = vi.fn(async () => ({
    default: class SystemProvider {
      async init () { return this.listVoices() }
      listVoices () { return [{ id: 'system-voice', label: 'System Voice', language: 'en' }] }
      async speak (options) {
        systemCalls.push(options)
        if (systemSpeak) return systemSpeak(options)
        options.onStart?.()
      }
      stop () {}
      dispose () {}
    }
  }))
  return {
    localLoad,
    systemLoad,
    systemCalls,
    registry: [
      {
        id: 'system',
        label: 'System voice',
        kind: 'system',
        downloadBytes: 0,
        privacy: 'local',
        qualities: [{ id: 'balanced', label: 'Default', manifestId: null, downloadBytes: 0 }],
        voices: [],
        load: systemLoad
      },
      {
        id: 'pocket-18m',
        label: 'Pocket TTS',
        kind: 'local',
        downloadBytes: 100,
        privacy: 'local',
        qualities: [{ id: 'fast', label: 'Fast', manifestId, downloadBytes: 100 }],
        voices: [{ id: 'voice-1', label: 'Voice One', language: 'en' }],
        load: localLoad
      }
    ]
  }
}

function makeController (overrides = {}) {
  const state = createTtsState()
  const prefs = {
    ttsProvider: 'system',
    ttsQuality: 'balanced',
    ttsVoice: '',
    ttsVoices: {},
    ttsRate: 1
  }
  const modelManager = {
    status: vi.fn(async () => ({ installed: true, bytes: 100, missing: 0, stale: false })),
    download: vi.fn(async () => ({ installed: true, bytes: 100, missing: 0, stale: false })),
    remove: vi.fn(async () => true)
  }
  const player = {
    started: false,
    enqueue: vi.fn(function (pcm, meta) {
      this.started = true
      this.lastMeta = meta
      this.onStart?.()
    }),
    drain: vi.fn(async () => {}),
    stop: vi.fn()
  }
  const registry = makeRegistry()
  const controller = new TtsController({
    state,
    registry: registry.registry,
    modelManager,
    prefs,
    persist: vi.fn(),
    playerFactory: options => {
      player.onStart = options.onStart
      player.onProgress = options.onProgress
      return player
    },
    system: { speechSynthesis: {}, SpeechSynthesisUtterance: function () {} },
    ...overrides
  })
  controller.syncFromPrefs()
  return { controller, state, registry, modelManager, player, prefs }
}

describe('TTS controller', () => {
  it('does not load a missing engine when selecting it', async () => {
    const { controller, registry, modelManager } = makeController()
    modelManager.status.mockResolvedValue({ installed: false, bytes: 0, missing: 1, stale: false })
    await controller.setProvider('pocket-18m')
    await flushPromises()
    expect(registry.localLoad).not.toHaveBeenCalled()
    expect(registry.systemLoad).not.toHaveBeenCalled()
  })

  it('warms an installed engine in the background when selected', async () => {
    const { controller, registry } = makeController()
    await controller.setProvider('pocket-18m')
    await flushPromises()
    expect(registry.localLoad).toHaveBeenCalled()
  })

  it('asks for an explicit download instead of loading a missing model', async () => {
    const { controller, state, registry, modelManager } = makeController()
    modelManager.status.mockResolvedValue({ installed: false, bytes: 0, missing: 1, stale: false })
    await controller.setProvider('pocket-18m')
    const result = await controller.speak('Hello Hive')

    expect(result.needsDownload).toBe(true)
    expect(state.downloadPrompt).toMatchObject({ providerId: 'pocket-18m' })
    expect(registry.localLoad).not.toHaveBeenCalled()
  })

  it('passes the content language to the system provider', async () => {
    const { controller, registry } = makeController()
    await controller.speak('你好，世界。', { language: 'zh-hans' })

    expect(registry.systemCalls[0]).toMatchObject({ language: 'zh-hans' })
  })

  it('moves from preparing to speaking to idle when audio starts and drains', async () => {
    const { controller, state, registry, player } = makeController()
    let release
    registry.registry[1].load = vi.fn(async () => ({
      default: class LocalProvider {
        async load () {}
        listVoices () { return [{ id: 'voice-1', label: 'Voice One', language: 'en' }] }
        speak (options) {
          options.onAudio(new Float32Array([0.1]), 24_000)
          return new Promise(resolve => { release = resolve })
        }
        stop () {}
        dispose () {}
      }
    }))
    await controller.setProvider('pocket-18m')
    const promise = controller.speak('Hello Hive')
    await flushPromises()
    expect(state.status).toBe('speaking')
    expect(player.started).toBe(true)
    release()
    await promise
    expect(state.status).toBe('idle')
  })

  it('falls back to the system voice when a local provider fails', async () => {
    const { controller, registry, prefs } = makeController()
    prefs.ttsProvider = 'pocket-18m'
    registry.registry[1].load = vi.fn(async () => ({
      default: class LocalProvider {
        async load () {}
        listVoices () { return [{ id: 'voice-1', label: 'Voice One', language: 'en' }] }
        async speak () { throw new Error('worker exploded') }
        stop () {}
        dispose () {}
      }
    }))
    controller._synced = false
    controller.syncFromPrefs()

    const result = await controller.speak('Hello Hive')
    expect(result).toMatchObject({ fallback: true, started: true })
    expect(controller.state.error).toMatch(/system voice/i)
    expect(registry.systemLoad).toHaveBeenCalled()
  })

  it('stops an in-flight provider and returns to idle', async () => {
    const { controller, state, registry } = makeController()
    let release
    registry.registry[1].load = vi.fn(async () => ({
      default: class LocalProvider {
        async load () {}
        listVoices () { return [{ id: 'voice-1', label: 'Voice One', language: 'en' }] }
        speak () { return new Promise(resolve => { release = resolve }) }
        stop () { this.didStop = true }
        dispose () {}
      }
    }))
    await controller.setProvider('pocket-18m')
    const promise = controller.speak('Hello Hive')
    await flushPromises()
    controller.stop()
    expect(state.status).toBe('idle')
    release?.()
    await promise
  })

  it('forwards word boundaries while the system voice reads', async () => {
    const registry = makeRegistry({
      systemSpeak: options => {
        options.onStart?.()
        options.onBoundary?.({ start: 0, end: 5, text: 'Hello' })
      }
    })
    const { controller } = makeController({ registry: registry.registry })
    const onProgress = vi.fn()

    await controller.speak('Hello Hive', { onProgress })

    expect(onProgress).toHaveBeenCalledWith({ start: 0, end: 5, text: 'Hello' })
  })

  it('maps local engine audio segments to word progress', async () => {
    let release
    const custom = makeRegistry({
      localSpeak: options => {
        options.onAudio(new Float32Array([0.1]), 24_000, { id: 1, text: 'Hello Hive' })
        return new Promise(resolve => { release = resolve })
      }
    })
    const { controller, player } = makeController({ registry: custom.registry })
    await controller.setProvider('pocket-18m')
    const onProgress = vi.fn()

    const promise = controller.speak('Hello Hive', { onProgress })
    await flushPromises()

    expect(player.enqueue).toHaveBeenCalledWith(
      expect.any(Float32Array),
      { id: 1, start: 0, end: 10, text: 'Hello Hive', complete: false }
    )
    player.onProgress({ offset: 6 })
    expect(onProgress).toHaveBeenCalledWith({ start: 6, end: 10, text: 'Hive' })

    release()
    await promise
  })

  it('persists the selected engine, quality, voice and rate', async () => {
    const persist = vi.fn()
    const { controller } = makeController({ persist })
    await controller.setProvider('pocket-18m')
    await controller.setQuality('fast')
    controller.setVoice('voice-1')
    controller.setRate(1.15)
    expect(persist).toHaveBeenCalledWith('ttsProvider', 'pocket-18m')
    expect(persist).toHaveBeenCalledWith('ttsQuality', 'fast')
    expect(persist).toHaveBeenCalledWith('ttsVoice', 'voice-1')
    expect(persist).toHaveBeenCalledWith('ttsRate', 1.15)
  })
})
