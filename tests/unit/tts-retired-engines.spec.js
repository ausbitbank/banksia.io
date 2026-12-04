import { describe, expect, it } from 'vitest'
import {
  clearRetiredTtsPrefs,
  isRetiredTtsUrl,
  migrateLegacyPocketPrefs,
  purgeRetiredTtsCaches
} from '../../src/services/tts/retiredEngines'

function fakeCaches (entries) {
  const stores = new Map(Object.entries(entries).map(([name, urls]) => [name, new Set(urls)]))
  return {
    stores,
    async keys () {
      return [...stores.keys()]
    },
    async open (name) {
      const urls = stores.get(name) || new Set()
      return {
        async keys () {
          return [...urls].map(url => ({ url }))
        },
        async delete (request) {
          return urls.delete(request.url)
        }
      }
    }
  }
}

function fakeStorage (initial) {
  const values = new Map(Object.entries(initial))
  return {
    values,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  }
}

const KOKORO_MODEL = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/abc/onnx/model_quantized.onnx'
const SUPERTONIC_MODEL = 'https://huggingface.co/open-world-group/Supertonic-3-ONNX/resolve/abc/onnx/text_encoder.onnx'
const POCKET_100M_EN = 'https://huggingface.co/Alias-Alias/pocket-3-3-0-tts-onnx/resolve/abc/en/bundle.json'
const POCKET_100M_FR = 'https://huggingface.co/Alias-Alias/pocket-3-3-0-tts-onnx/resolve/abc/fr/bundle.json'

describe('retired TTS engines', () => {
  it('recognises retired engine URLs only', () => {
    expect(isRetiredTtsUrl(KOKORO_MODEL)).toBe(true)
    expect(isRetiredTtsUrl(SUPERTONIC_MODEL)).toBe(true)
    expect(isRetiredTtsUrl(POCKET_100M_EN)).toBe(true)
    expect(isRetiredTtsUrl(POCKET_100M_FR)).toBe(false)
    expect(isRetiredTtsUrl('https://huggingface.co/maxime/pocket-tts-18m-onnx/resolve/abc/bundle.json')).toBe(false)
  })

  it('purges Kokoro, Supertonic and Pocket 100M English without touching other Pocket languages', async () => {
    const caches = fakeCaches({
      'transformers-cache': [KOKORO_MODEL, SUPERTONIC_MODEL],
      'banksia-tts-pocket-100m-v1': [POCKET_100M_EN, POCKET_100M_FR],
      'banksia-shell-v1': [
        'https://banksia.io/assets/kokoro.worker-abc.js',
        'https://banksia.io/assets/pocket.worker-abc.js'
      ]
    })

    expect(await purgeRetiredTtsCaches(caches)).toBe(4)
    expect([...caches.stores.get('transformers-cache')]).toEqual([])
    expect([...caches.stores.get('banksia-tts-pocket-100m-v1')]).toEqual([POCKET_100M_FR])
    expect([...caches.stores.get('banksia-shell-v1')]).toEqual([
      'https://banksia.io/assets/pocket.worker-abc.js'
    ])
  })

  it('repairs a saved Kokoro provider preference but keeps other voices', () => {
    const storage = fakeStorage({
      'banksia.reader.v1': JSON.stringify({
        fontSize: 'large',
        ttsProvider: 'kokoro-q8',
        ttsQuality: 'balanced',
        ttsVoice: 'af_heart',
        ttsLanguage: 'en',
        ttsWebgpu: true,
        ttsVoices: { 'kokoro-q8': 'af_heart', 'pocket-18m': 'alba' }
      })
    })

    expect(clearRetiredTtsPrefs(storage)).toBe(true)
    const prefs = JSON.parse(storage.values.get('banksia.reader.v1'))
    expect(prefs).toMatchObject({
      fontSize: 'large',
      ttsProvider: 'system',
      ttsQuality: 'balanced',
      ttsVoice: '',
      ttsVoices: { 'pocket-18m': 'alba' }
    })
    expect(prefs).not.toHaveProperty('ttsLanguage')
    expect(prefs).not.toHaveProperty('ttsWebgpu')
  })

  it('repairs a saved Supertonic preference', () => {
    const storage = fakeStorage({
      'banksia.reader.v1': JSON.stringify({
        ttsProvider: 'supertonic-3',
        ttsQuality: 'best',
        ttsVoice: 'F1',
        ttsVoices: { 'supertonic-3': 'F1', 'pocket-18m': 'alba' }
      })
    })
    expect(clearRetiredTtsPrefs(storage)).toBe(true)
    expect(JSON.parse(storage.values.get('banksia.reader.v1'))).toMatchObject({
      ttsProvider: 'system',
      ttsQuality: 'balanced',
      ttsVoice: '',
      ttsVoices: { 'pocket-18m': 'alba' }
    })
  })

  it('moves a legacy Pocket 100M English preference to Pocket 18M', () => {
    const prefs = {
      ttsProvider: 'pocket-100m',
      ttsQuality: 'en',
      ttsVoice: 'alba',
      ttsVoices: { 'pocket-18m': 'jean' }
    }
    expect(migrateLegacyPocketPrefs(prefs)).toBe(true)
    expect(prefs).toMatchObject({
      ttsProvider: 'pocket-18m',
      ttsQuality: 'balanced',
      ttsVoice: 'jean'
    })
  })
})
