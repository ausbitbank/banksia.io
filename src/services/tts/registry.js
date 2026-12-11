// Text-to-speech provider registry.
//
// This module is metadata only. Provider implementations, workers and model
// files are loaded lazily after the reader chooses an engine. Keeping the
// imports out of this file is what keeps the post page's first load cheap.
//
// The `load` edges to providers are dynamic on purpose: providers read this
// catalogue for their voices/qualities, and a static import would pull every
// engine (and its worker) into the first chunk.

export const TTS_PROVIDERS = Object.freeze([
  Object.freeze({
    id: 'system',
    label: 'System voice',
    description: 'The voice already installed in your browser or operating system.',
    kind: 'system',
    downloadBytes: 0,
    languages: Object.freeze(['System languages']),
    languageLabel: 'System voices',
    licence: 'Provided by your operating system',
    source: 'Web Speech API',
    privacy: 'Text is processed by the browser or operating system voice.',
    qualities: Object.freeze([
      Object.freeze({ id: 'balanced', label: 'Default', manifestId: null, downloadBytes: 0 })
    ]),
    variants: Object.freeze([]),
    load: () => import('./providers/system.js')
  }),
  Object.freeze({
    id: 'pocket-18m',
    label: 'Pocket TTS 18M',
    description: 'Small, fast English-only model with streaming playback. English only for now; excellent speed and quality.',
    kind: 'local',
    downloadBytes: 107_628_867,
    languages: Object.freeze(['English']),
    languageLabel: 'English only',
    licence: 'CC BY 4.0 (model weights)',
    source: 'maxime/pocket-tts-18m-onnx',
    revision: '9b874ef8e0be4a95a352a0fe0455e064e75404e0',
    attribution: 'Pocket TTS by Kyutai Labs, ONNX export by Maxime. Weights CC BY 4.0.',
    privacy: 'Runs locally with ONNX Runtime Web. Post text never leaves this device.',
    qualities: Object.freeze([
      Object.freeze({
        id: 'fast',
        label: 'Fast',
        manifestId: 'pocket-18m:fast',
        downloadBytes: 70_142_095,
        note: 'Quantised flow model, smaller download.'
      }),
      Object.freeze({
        id: 'balanced',
        label: 'Balanced',
        manifestId: 'pocket-18m:balanced',
        downloadBytes: 107_628_867,
        note: 'Full-precision 18M flow model.'
      })
    ]),
    variants: Object.freeze([]),
    voices: Object.freeze([
      Object.freeze({ id: 'alba', label: 'Alba', language: 'en' }),
      Object.freeze({ id: 'azelma', label: 'Azelma', language: 'en' }),
      Object.freeze({ id: 'cosette', label: 'Cosette', language: 'en' }),
      Object.freeze({ id: 'eponine', label: 'Eponine', language: 'en' }),
      Object.freeze({ id: 'fantine', label: 'Fantine', language: 'en' }),
      Object.freeze({ id: 'javert', label: 'Javert', language: 'en' }),
      Object.freeze({ id: 'jean', label: 'Jean', language: 'en' }),
      Object.freeze({ id: 'marius', label: 'Marius', language: 'en' })
    ]),
    load: () => import('./providers/pocket.js')
  }),
  Object.freeze({
    id: 'pocket-100m',
    label: 'Pocket TTS 100M',
    description: 'Six-language model with streaming playback and CPU inference. Choose a language; each model downloads separately. For English, Pocket TTS 18M sounds better and is much smaller.',
    kind: 'local',
    downloadBytes: 178_128_769,
    languages: Object.freeze([
      'French', 'German', 'Spanish', 'Italian', 'Portuguese', 'Dutch'
    ]),
    languageLabel: '6 languages',
    licence: 'CC BY 4.0 (model weights)',
    source: 'Alias-Alias/pocket-3-3-0-tts-onnx',
    revision: '71a4d6d11a76e26b98709fa163477c77d16bdbdb',
    attribution: 'Pocket TTS by Kyutai Labs. ONNX INT8 export by Alias-Alias. Weights CC BY 4.0.',
    privacy: 'Runs locally with ONNX Runtime Web. Post text never leaves this device.',
    qualities: Object.freeze([
      Object.freeze({
        id: 'fr',
        label: 'French',
        manifestId: 'pocket-100m:fr',
        downloadBytes: 178_128_769,
        note: 'French INT8 model.'
      }),
      Object.freeze({
        id: 'de',
        label: 'German',
        manifestId: 'pocket-100m:de',
        downloadBytes: 178_128_317,
        note: 'German INT8 model.'
      }),
      Object.freeze({
        id: 'es',
        label: 'Spanish',
        manifestId: 'pocket-100m:es',
        downloadBytes: 178_128_992,
        note: 'Spanish INT8 model.'
      }),
      Object.freeze({
        id: 'it',
        label: 'Italian',
        manifestId: 'pocket-100m:it',
        downloadBytes: 178_128_938,
        note: 'Italian INT8 model.'
      }),
      Object.freeze({
        id: 'pt',
        label: 'Portuguese',
        manifestId: 'pocket-100m:pt',
        downloadBytes: 178_129_366,
        note: 'Portuguese INT8 model.'
      }),
      Object.freeze({
        id: 'nl',
        label: 'Dutch',
        manifestId: 'pocket-100m:nl',
        downloadBytes: 178_127_558,
        note: 'Dutch INT8 model.'
      })
    ]),
    variants: Object.freeze([]),
    voices: Object.freeze([
      Object.freeze({ id: 'alba', label: 'Alba', language: 'multilingual' }),
      Object.freeze({ id: 'azelma', label: 'Azelma', language: 'multilingual' }),
      Object.freeze({ id: 'cosette', label: 'Cosette', language: 'multilingual' }),
      Object.freeze({ id: 'eponine', label: 'Eponine', language: 'multilingual' }),
      Object.freeze({ id: 'fantine', label: 'Fantine', language: 'multilingual' }),
      Object.freeze({ id: 'javert', label: 'Javert', language: 'multilingual' }),
      Object.freeze({ id: 'jean', label: 'Jean', language: 'multilingual' }),
      Object.freeze({ id: 'marius', label: 'Marius', language: 'multilingual' })
    ]),
    load: () => import('./providers/pocket.js')
  })
])

export const TTS_PROVIDER_IDS = Object.freeze(TTS_PROVIDERS.map(provider => provider.id))
export const TTS_PROVIDER_BY_ID = Object.freeze(
  Object.fromEntries(TTS_PROVIDERS.map(provider => [provider.id, provider]))
)

export function ttsProvider (id) {
  return TTS_PROVIDER_BY_ID[id] || TTS_PROVIDER_BY_ID.system
}

export function ttsQuality (providerId, qualityId) {
  const provider = ttsProvider(providerId)
  return provider.qualities.find(quality => quality.id === qualityId) || provider.qualities[0]
}

export function ttsManifestId (providerId, qualityId) {
  return ttsQuality(providerId, qualityId).manifestId
}

export function formatBytes (bytes) {
  const value = Number(bytes) || 0
  if (value <= 0) return '0 MB'
  if (value < 1_000_000) return Math.round(value / 1000) + ' KB'
  if (value < 1_000_000_000) {
    const mb = value / 1_000_000
    return (mb >= 100 ? Math.round(mb) : Math.round(mb * 10) / 10) + ' MB'
  }
  return Math.round(value / 1_000_000_000) + ' GB'
}
