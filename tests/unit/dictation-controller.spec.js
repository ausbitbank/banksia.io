import { describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createDictationState, DictationController } from '../../src/services/dictation/controller'

function makeController (overrides = {}) {
  const state = createDictationState()
  const modelManager = {
    status: vi.fn(async () => ({ installed: true, bytes: 100, missing: 0, stale: false })),
    download: vi.fn(async (_manifest, { onProgress } = {}) => {
      onProgress?.({ phase: 'downloading', file: 'model.onnx', percent: 50 })
      return { installed: true, bytes: 100, missing: 0, stale: false }
    }),
    remove: vi.fn(async () => true),
    storageUsage: vi.fn(async () => ({ usage: 10, quota: 100 }))
  }
  let vad = null
  const vadFactory = vi.fn(async callbacks => {
    vad = {
      ...callbacks,
      start: vi.fn(async () => {}),
      pause: vi.fn(async () => {}),
      destroy: vi.fn(async () => {})
    }
    return vad
  })
  const asr = {
    prepare: vi.fn(async () => {}),
    transcribe: vi.fn(async () => 'hello hive'),
    dispose: vi.fn()
  }
  const controller = new DictationController({
    state,
    modelManager,
    vadFactory,
    asr,
    ...overrides
  })
  return { controller, state, modelManager, vadFactory, asr, getVad: () => vad }
}

describe('dictation controller', () => {
  it('asks for an explicit download instead of starting the microphone', async () => {
    const { controller, state, modelManager, vadFactory } = makeController()
    modelManager.status.mockResolvedValue({ installed: false, bytes: 0, missing: 7, stale: false })

    const result = await controller.start()

    expect(result).toEqual({ needsDownload: true })
    expect(state.downloadPrompt).toBe(true)
    expect(vadFactory).not.toHaveBeenCalled()
  })

  it('downloads the pinned model and reports progress', async () => {
    const { controller, state, modelManager } = makeController()
    const onProgress = vi.fn()

    const result = await controller.download({ onProgress })

    expect(modelManager.download).toHaveBeenCalledTimes(1)
    expect(onProgress).toHaveBeenCalledWith(expect.objectContaining({ percent: 50 }))
    expect(state.progress).toBe(100)
    expect(state.installed).toEqual(expect.objectContaining({ installed: true }))
    expect(result.installed).toBe(true)
  })

  it('prunes the previous Tiny and Moonshine Base bundles after installing Whisper', async () => {
    const { controller, modelManager } = makeController()

    await controller.download()

    expect(modelManager.remove).toHaveBeenCalledWith(expect.objectContaining({
      repo: 'onnx-community/moonshine-tiny-ONNX'
    }))
    expect(modelManager.remove).toHaveBeenCalledWith(expect.objectContaining({
      repo: 'onnx-community/moonshine-base-ONNX'
    }))
  })

  it('transcribes a speech segment and returns the text', async () => {
    const { controller, state, asr, getVad } = makeController()

    const resultPromise = controller.start()
    await flushPromises()
    const vad = getVad()
    vad.onSpeechStart()
    vad.onSpeechEnd(new Float32Array([0.1, 0.2]))

    await expect(resultPromise).resolves.toEqual({ text: 'Hello hive' })
    expect(asr.prepare).toHaveBeenCalledWith(expect.objectContaining({
      repo: expect.any(String),
      revision: expect.any(String)
    }))
    expect(asr.transcribe).toHaveBeenCalledWith(expect.any(Float32Array), expect.objectContaining({
      language: 'en'
    }))
    expect(state.status).toBe('idle')
    expect(state.transcript).toBe('Hello hive')
    controller.dispose()
  })

  it('reports an empty transcript as an empty result', async () => {
    const { controller, asr, getVad } = makeController()
    asr.transcribe.mockResolvedValue('')

    const resultPromise = controller.start()
    await flushPromises()
    const vad = getVad()
    vad.onSpeechStart()
    vad.onSpeechEnd(new Float32Array([0.1]))

    await expect(resultPromise).resolves.toEqual({ text: '', empty: true })
    controller.dispose()
  })

  it('cancels a listening session without transcribing', async () => {
    const { controller, state, asr, getVad } = makeController()

    const resultPromise = controller.start()
    await flushPromises()
    expect(state.status).toBe('listening')
    controller.stop()
    getVad().onSpeechEnd(new Float32Array([0.1]))

    await expect(resultPromise).resolves.toBeNull()
    expect(asr.transcribe).not.toHaveBeenCalled()
    expect(state.status).toBe('idle')
  })

  it('turns microphone permission failures into a readable error', async () => {
    const { controller, state, vadFactory } = makeController()
    vadFactory.mockImplementation(async callbacks => ({
      ...callbacks,
      start: vi.fn(async () => { throw new Error('Permission denied') }),
      pause: vi.fn(async () => {}),
      destroy: vi.fn(async () => {})
    }))

    await expect(controller.start()).rejects.toThrow(/microphone access/i)
    expect(state.status).toBe('error')
    expect(state.error).toMatch(/microphone access/i)
  })

  it('removes the cached model and refreshes the installed state', async () => {
    const { controller, modelManager } = makeController()
    modelManager.status.mockResolvedValue({ installed: false, bytes: 0, missing: 7, stale: false })

    await expect(controller.remove()).resolves.toBe(true)
    expect(modelManager.remove).toHaveBeenCalledTimes(1)
    expect(modelManager.status).toHaveBeenCalled()
  })
})

describe('dictation sessions', () => {
  it('ignores a second start request while the mic is opening', async () => {
    const { controller, vadFactory } = makeController()

    const first = controller.startSession()
    const second = controller.startSession()
    await Promise.all([first, second])

    expect(vadFactory).toHaveBeenCalledTimes(1)
    expect(controller.active).toBe(true)
    controller.dispose()
  })

  it('cancels a start request that is still checking the cache', async () => {
    const { controller, modelManager, vadFactory } = makeController()
    let release
    modelManager.status.mockImplementation(() => new Promise(resolve => { release = resolve }))

    const promise = controller.startSession()
    controller.stop()
    release({ installed: true })
    await expect(promise).resolves.toEqual({ started: false, cancelled: true })
    expect(vadFactory).not.toHaveBeenCalled()
  })

  it('shows a cleaned provisional transcript while the writer is still speaking', async () => {
    const { controller, state, asr, getVad } = makeController({ partialIntervalMs: 0 })
    asr.transcribe.mockResolvedValueOnce('um, live words')
    const heard = []
    controller.subscribe(text => heard.push(text))

    await controller.startSession()
    const vad = getVad()
    vad.onSpeechStart()
    for (let index = 0; index < 30; index += 1) {
      vad.onFrameProcessed({ isSpeech: 0.9 }, new Float32Array(512))
    }
    await flushPromises()
    await flushPromises()

    expect(state.liveActive).toBe(true)
    expect(state.liveText).toBe('Live words')
    expect(heard).toEqual([])

    vad.onSpeechEnd(new Float32Array(16_000))
    await flushPromises()
    await flushPromises()

    expect(state.liveActive).toBe(false)
    expect(state.liveText).toBe('')
    expect(heard).toEqual(['Hello hive'])
    controller.dispose()
  })

  it('keeps listening after each phrase and publishes every segment', async () => {
    const { controller, state, getVad } = makeController()
    const heard = []
    const unsubscribe = controller.subscribe(text => heard.push(text))

    await controller.startSession()
    const vad = getVad()
    vad.onSpeechStart()
    vad.onSpeechEnd(new Float32Array([0.1]))
    await flushPromises()
    await flushPromises()

    expect(state.status).toBe('listening')
    vad.onSpeechStart()
    vad.onSpeechEnd(new Float32Array([0.2]))
    await flushPromises()
    await flushPromises()

    expect(heard).toEqual(['Hello hive', 'Hello hive'])
    expect(state.segments).toEqual(['Hello hive', 'Hello hive'])
    expect(state.transcript).toBe('Hello hive Hello hive')
    expect(state.status).toBe('listening')

    unsubscribe()
    controller.dispose()
  })

  it('keeps the session open while paused and resumes the microphone', async () => {
    const { controller, state, getVad } = makeController()

    await controller.startSession()
    await controller.pause()

    expect(state.status).toBe('paused')
    expect(controller.active).toBe(true)
    expect(getVad().pause).toHaveBeenCalled()

    await controller.resume()

    expect(state.status).toBe('listening')
    expect(getVad().start).toHaveBeenCalledTimes(2)
    controller.dispose()
  })

  it('uses the selected language for live and final transcription', async () => {
    const { controller, asr, getVad } = makeController()
    controller.setLanguage('es')

    await controller.startSession()
    const vad = getVad()
    vad.onSpeechEnd(new Float32Array([0.1]))
    await flushPromises()
    await flushPromises()

    expect(asr.transcribe).toHaveBeenCalledWith(expect.any(Float32Array), { language: 'es' })
    controller.setLanguage('en')
    controller.dispose()
  })

  it('queues a phrase that ends while the previous one is transcribing', async () => {
    const { controller, asr, getVad } = makeController()
    const heard = []
    controller.subscribe(text => heard.push(text))
    let finishFirst
    asr.transcribe
      .mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve }))
      .mockResolvedValue('second phrase')

    await controller.startSession()
    const vad = getVad()
    vad.onSpeechEnd(new Float32Array([0.1]))
    vad.onSpeechEnd(new Float32Array([0.2]))
    await flushPromises()

    expect(asr.transcribe).toHaveBeenCalledTimes(1)
    finishFirst('first phrase')
    await flushPromises()
    await flushPromises()

    expect(heard).toEqual(['First phrase', 'Second phrase'])
    controller.dispose()
  })

  it('returns the session transcript when stopped', async () => {
    const { controller, state, getVad } = makeController()

    await controller.startSession()
    const vad = getVad()
    vad.onSpeechEnd(new Float32Array([0.1]))
    await flushPromises()
    await flushPromises()

    const result = controller.stop()

    expect(result).toEqual({ text: 'Hello hive', segments: ['Hello hive'] })
    expect(state.status).toBe('idle')
    expect(controller.active).toBe(false)
  })
})
