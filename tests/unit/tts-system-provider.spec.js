import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SystemSpeechProvider } from '../../src/services/tts/providers/system'
import { speechPlan } from '../../src/utils/speech'

function voice (name, lang = 'en-US') {
  return { name, voiceURI: name, lang, default: name === 'Default', localService: true }
}

describe('system speech provider', () => {
  let voices
  let spoken
  let synth

  beforeEach(() => {
    vi.useFakeTimers()
    voices = []
    spoken = []
    synth = {
      getVoices: vi.fn(() => voices),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      cancel: vi.fn(),
      resume: vi.fn(),
      speak: vi.fn(utterance => {
        spoken.push(utterance)
      })
    }
    window.speechSynthesis = synth
    window.SpeechSynthesisUtterance = class {
      constructor (text) {
        this.text = text
        this.rate = 1
        this.lang = 'en'
      }
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    delete window.speechSynthesis
    delete window.SpeechSynthesisUtterance
  })

  it('waits for voiceschanged before becoming ready', async () => {
    const provider = new SystemSpeechProvider()
    const pending = provider.init({ timeoutMs: 500 })
    expect(synth.getVoices()).toHaveLength(0)
    voices = [voice('Default')]
    const handler = synth.addEventListener.mock.calls.find(call => call[0] === 'voiceschanged')[1]
    handler()
    await expect(pending).resolves.toHaveLength(1)
  })

  it('reports unavailable when the system has no voice', async () => {
    const provider = new SystemSpeechProvider()
    const pending = provider.init({ timeoutMs: 50 })
    const expectation = expect(pending).rejects.toMatchObject({ code: 'TTS_UNAVAILABLE' })
    await vi.advanceTimersByTimeAsync(60)
    await expectation
  })

  it('only reports a start after the utterance starts', async () => {
    voices = [voice('Default')]
    const provider = new SystemSpeechProvider()
    await provider.init({ timeoutMs: 50 })
    const onStart = vi.fn()
    const pending = provider.speak({ text: 'Hello Hive.', onStart })
    expect(onStart).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(70)
    expect(spoken).toHaveLength(1)
    expect(onStart).not.toHaveBeenCalled()
    spoken[0].onstart()
    expect(onStart).toHaveBeenCalledTimes(1)
    spoken[0].onend()
    await pending
  })

  it('uses the content language when choosing a system voice', async () => {
    voices = [voice('Default', 'en-US'), voice('Chinese', 'zh-CN')]
    const provider = new SystemSpeechProvider()
    await provider.init({ timeoutMs: 50 })
    const pending = provider.speak({ text: '你好，世界。', language: 'zh-hans' })
    await vi.advanceTimersByTimeAsync(70)
    expect(spoken).toHaveLength(1)
    expect(spoken[0].lang).toBe('zh-hans')
    expect(spoken[0].voice.lang).toBe('zh-CN')
    spoken[0].onstart()
    spoken[0].onend()
    await pending
  })

  it('reports the current word with a global character offset', async () => {
    voices = [voice('Default')]
    const provider = new SystemSpeechProvider()
    await provider.init({ timeoutMs: 50 })
    const onBoundary = vi.fn()
    const pending = provider.speak({ text: 'Hello Hive.', onBoundary })
    await vi.advanceTimersByTimeAsync(70)
    spoken[0].onstart()
    spoken[0].onboundary({ charIndex: 6, charLength: 4 })
    expect(onBoundary).toHaveBeenCalledWith({ start: 6, end: 10, text: 'Hive' })
    spoken[0].onend()
    await pending
  })

  it('maps boundaries in the second chunk back to the whole post', async () => {
    voices = [voice('Default')]
    const text = 'First sentence. '.repeat(300).trim()
    const plan = speechPlan(text)
    expect(plan.chunks.length).toBeGreaterThan(1)
    const provider = new SystemSpeechProvider()
    await provider.init({ timeoutMs: 50 })
    const onBoundary = vi.fn()
    const pending = provider.speak({ text, onBoundary })
    await vi.advanceTimersByTimeAsync(70)
    spoken[0].onstart()
    spoken[0].onend()
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(70)
    expect(spoken).toHaveLength(2)
    spoken[1].onstart()
    spoken[1].onboundary({ charIndex: 0, charLength: 5 })
    const expected = plan.chunks[1]
    expect(onBoundary).toHaveBeenCalledWith({
      start: expected.start,
      end: expected.start + 5,
      text: text.slice(expected.start, expected.start + 5)
    })
    spoken[1].onend()
    await pending
  })

  it('never claims to be reading if the browser does not start', async () => {
    voices = [voice('Default')]
    const provider = new SystemSpeechProvider()
    await provider.init({ timeoutMs: 50 })
    const onStart = vi.fn()
    const pending = provider.speak({ text: 'Hello Hive.', onStart })
    const expectation = expect(pending).rejects.toMatchObject({ code: 'TTS_PROVIDER_FAILED' })
    await vi.advanceTimersByTimeAsync(2600)
    await expectation
    expect(onStart).not.toHaveBeenCalled()
  })

  it('cancels the browser queue on stop', async () => {
    voices = [voice('Default')]
    const provider = new SystemSpeechProvider()
    await provider.init({ timeoutMs: 50 })
    const pending = provider.speak({ text: 'Hello Hive.' })
    await vi.advanceTimersByTimeAsync(70)
    provider.stop()
    expect(synth.cancel).toHaveBeenCalled()
    await pending
  })
})
