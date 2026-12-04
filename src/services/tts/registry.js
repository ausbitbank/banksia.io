// Text-to-speech provider registry.
//
// This module is metadata only. Provider implementations, workers and model
// files are loaded lazily after the reader chooses an engine. Keeping the
// imports out of this file is what keeps the post page's first load cheap.

export const TTS_PROVIDERS = Object.freeze([
  Object.freeze({
    id: 'system',
    label: 'System voice',
    description: 'The voice already installed in your browser or operating system.',
    kind: 'system',
    downloadBytes: 0,
    languages: Object.freeze(['System languages']),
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
    description: 'English model with streaming playback. Choose Best for the 100M browser-demo voice; Fast and Balanced use the compact 18M model.',
    kind: 'local',
    downloadBytes: 107_628_867,
    languages: Object.freeze(['English']),
    licence: 'CC BY 4.0 (model weights)',
    source: 'maxime/pocket-tts-18m-onnx',
    revision: '9b874ef8e0be4a95a352a0fe0455e064e75404e0',
    attribution: 'Pocket TTS by Kyutai Labs. 18M ONNX export by Maxime; 100M browser-demo export by KevinAHM. Weights CC BY 4.0.',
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
        note: 'Compact 18M model. Choose Best for demo-quality speech.'
      }),
      Object.freeze({
        id: 'best',
        label: 'Best',
        manifestId: 'pocket-18m:best',
        downloadBytes: 177_861_718,
        note: '100M model used by the Pocket TTS browser demo. Prepares the full clip before playback; expect a longer start on CPU.'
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
    id: 'kokoro-q8',
    label: 'Kokoro 82M',
    description: 'High-quality English voices, quantised for the browser. Runs locally.',
    kind: 'local',
    downloadBytes: 98_109_410,
    languages: Object.freeze(['English (US, UK)']),
    licence: 'Apache-2.0',
    source: 'onnx-community/Kokoro-82M-v1.0-ONNX',
    revision: '1939ad2a8e416c0acfeecc08a694d14ef25f2231',
    attribution: 'Kokoro-82M by hexgrad, ONNX conversion by Hugging Face.',
    privacy: 'Runs locally with ONNX Runtime Web and a bundled eSpeak phonemiser. Post text never leaves this device.',
    qualities: Object.freeze([
      Object.freeze({
        id: 'balanced',
        label: 'Balanced',
        manifestId: 'kokoro-q8:balanced',
        downloadBytes: 98_109_410,
        note: 'q8 ONNX model and English voices.'
      })
    ]),
    variants: Object.freeze([]),
    voices: Object.freeze([
      Object.freeze({ id: 'af_heart', label: 'Heart', language: 'en-US', gender: 'Female' }),
      Object.freeze({ id: 'af_bella', label: 'Bella', language: 'en-US', gender: 'Female' }),
      Object.freeze({ id: 'af_nova', label: 'Nova', language: 'en-US', gender: 'Female' }),
      Object.freeze({ id: 'af_sarah', label: 'Sarah', language: 'en-US', gender: 'Female' }),
      Object.freeze({ id: 'am_adam', label: 'Adam', language: 'en-US', gender: 'Male' }),
      Object.freeze({ id: 'am_michael', label: 'Michael', language: 'en-US', gender: 'Male' }),
      Object.freeze({ id: 'am_fenrir', label: 'Fenrir', language: 'en-US', gender: 'Male' }),
      Object.freeze({ id: 'bf_emma', label: 'Emma', language: 'en-GB', gender: 'Female' }),
      Object.freeze({ id: 'bf_isabella', label: 'Isabella', language: 'en-GB', gender: 'Female' }),
      Object.freeze({ id: 'bm_george', label: 'George', language: 'en-GB', gender: 'Male' }),
      Object.freeze({ id: 'bm_lewis', label: 'Lewis', language: 'en-GB', gender: 'Male' })
    ]),
    load: () => import('./providers/kokoro.js')
  }),
  Object.freeze({
    id: 'supertonic-3',
    label: 'Supertonic 3',
    description: 'Multilingual model with 31 languages and 44.1 kHz output. Larger download.',
    kind: 'local',
    downloadBytes: 398_882_859,
    languages: Object.freeze([
      'Arabic', 'Bulgarian', 'Croatian', 'Czech', 'Danish', 'Dutch', 'English',
      'Estonian', 'Finnish', 'French', 'German', 'Greek', 'Hindi', 'Hungarian',
      'Indonesian', 'Italian', 'Japanese', 'Korean', 'Latvian', 'Lithuanian',
      'Polish', 'Portuguese', 'Romanian', 'Russian', 'Slovak', 'Slovenian',
      'Spanish', 'Swedish', 'Turkish', 'Ukrainian', 'Vietnamese'
    ]),
    licence: 'OpenRAIL-M (model weights)',
    source: 'open-world-group/Supertonic-3-ONNX',
    revision: '0642207fc25f1a390cde0d7a4536de477d372b4a',
    attribution: 'Supertonic 3 by Supertone Inc. Repackaged for Transformers.js by open-world-group.',
    privacy: 'Runs locally with ONNX Runtime Web. Post text never leaves this device.',
    qualities: Object.freeze([
      Object.freeze({
        id: 'fast',
        label: 'Fast',
        manifestId: 'supertonic-3:balanced',
        downloadBytes: 398_882_859,
        note: '2 inference steps.'
      }),
      Object.freeze({
        id: 'balanced',
        label: 'Balanced',
        manifestId: 'supertonic-3:balanced',
        downloadBytes: 398_882_859,
        note: '5 inference steps.'
      }),
      Object.freeze({
        id: 'best',
        label: 'Best',
        manifestId: 'supertonic-3:balanced',
        downloadBytes: 398_882_859,
        note: '8 inference steps.'
      })
    ]),
    variants: Object.freeze([]),
    voices: Object.freeze([
      Object.freeze({ id: 'F1', label: 'Female 1', language: 'multilingual', gender: 'Female' }),
      Object.freeze({ id: 'F2', label: 'Female 2', language: 'multilingual', gender: 'Female' }),
      Object.freeze({ id: 'F3', label: 'Female 3', language: 'multilingual', gender: 'Female' }),
      Object.freeze({ id: 'F4', label: 'Female 4', language: 'multilingual', gender: 'Female' }),
      Object.freeze({ id: 'F5', label: 'Female 5', language: 'multilingual', gender: 'Female' }),
      Object.freeze({ id: 'M1', label: 'Male 1', language: 'multilingual', gender: 'Male' }),
      Object.freeze({ id: 'M2', label: 'Male 2', language: 'multilingual', gender: 'Male' }),
      Object.freeze({ id: 'M3', label: 'Male 3', language: 'multilingual', gender: 'Male' }),
      Object.freeze({ id: 'M4', label: 'Male 4', language: 'multilingual', gender: 'Male' }),
      Object.freeze({ id: 'M5', label: 'Male 5', language: 'multilingual', gender: 'Male' })
    ]),
    load: () => import('./providers/supertonic.js')
  })
])

export const TTS_PROVIDER_IDS = Object.freeze(TTS_PROVIDERS.map(provider => provider.id))
export const TTS_PROVIDER_BY_ID = Object.freeze(
  Object.fromEntries(TTS_PROVIDERS.map(provider => [provider.id, provider]))
)

/** Languages accepted by the Supertonic language picker. */
export const TTS_LANGUAGE_OPTIONS = Object.freeze([
  Object.freeze({ value: 'auto', label: 'Auto' }),
  Object.freeze({ value: 'en', label: 'English' }),
  Object.freeze({ value: 'ar', label: 'Arabic' }),
  Object.freeze({ value: 'bg', label: 'Bulgarian' }),
  Object.freeze({ value: 'hr', label: 'Croatian' }),
  Object.freeze({ value: 'cs', label: 'Czech' }),
  Object.freeze({ value: 'da', label: 'Danish' }),
  Object.freeze({ value: 'nl', label: 'Dutch' }),
  Object.freeze({ value: 'et', label: 'Estonian' }),
  Object.freeze({ value: 'fi', label: 'Finnish' }),
  Object.freeze({ value: 'fr', label: 'French' }),
  Object.freeze({ value: 'de', label: 'German' }),
  Object.freeze({ value: 'el', label: 'Greek' }),
  Object.freeze({ value: 'hi', label: 'Hindi' }),
  Object.freeze({ value: 'hu', label: 'Hungarian' }),
  Object.freeze({ value: 'id', label: 'Indonesian' }),
  Object.freeze({ value: 'it', label: 'Italian' }),
  Object.freeze({ value: 'ja', label: 'Japanese' }),
  Object.freeze({ value: 'ko', label: 'Korean' }),
  Object.freeze({ value: 'lv', label: 'Latvian' }),
  Object.freeze({ value: 'lt', label: 'Lithuanian' }),
  Object.freeze({ value: 'pl', label: 'Polish' }),
  Object.freeze({ value: 'pt', label: 'Portuguese' }),
  Object.freeze({ value: 'ro', label: 'Romanian' }),
  Object.freeze({ value: 'ru', label: 'Russian' }),
  Object.freeze({ value: 'sk', label: 'Slovak' }),
  Object.freeze({ value: 'sl', label: 'Slovenian' }),
  Object.freeze({ value: 'es', label: 'Spanish' }),
  Object.freeze({ value: 'sv', label: 'Swedish' }),
  Object.freeze({ value: 'tr', label: 'Turkish' }),
  Object.freeze({ value: 'uk', label: 'Ukrainian' }),
  Object.freeze({ value: 'vi', label: 'Vietnamese' })
])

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

export function ttsProviderSupportsLanguage (providerId) {
  return providerId === 'supertonic-3'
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
