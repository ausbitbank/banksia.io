// Languages Whisper Base can transcribe. Transformers.js does not implement
// Whisper's language auto-detection, so the writer picks one explicitly.

export const DICTATION_LANGUAGES = Object.freeze([
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'pt', label: 'Portuguese' },
  { value: 'it', label: 'Italian' },
  { value: 'nl', label: 'Dutch' },
  { value: 'sv', label: 'Swedish' },
  { value: 'no', label: 'Norwegian' },
  { value: 'da', label: 'Danish' },
  { value: 'fi', label: 'Finnish' },
  { value: 'is', label: 'Icelandic' },
  { value: 'pl', label: 'Polish' },
  { value: 'cs', label: 'Czech' },
  { value: 'sk', label: 'Slovak' },
  { value: 'hu', label: 'Hungarian' },
  { value: 'ro', label: 'Romanian' },
  { value: 'bg', label: 'Bulgarian' },
  { value: 'hr', label: 'Croatian' },
  { value: 'sr', label: 'Serbian' },
  { value: 'sl', label: 'Slovenian' },
  { value: 'et', label: 'Estonian' },
  { value: 'lv', label: 'Latvian' },
  { value: 'lt', label: 'Lithuanian' },
  { value: 'ru', label: 'Russian' },
  { value: 'uk', label: 'Ukrainian' },
  { value: 'el', label: 'Greek' },
  { value: 'tr', label: 'Turkish' },
  { value: 'ar', label: 'Arabic' },
  { value: 'he', label: 'Hebrew' },
  { value: 'fa', label: 'Persian' },
  { value: 'hi', label: 'Hindi' },
  { value: 'bn', label: 'Bengali' },
  { value: 'ta', label: 'Tamil' },
  { value: 'te', label: 'Telugu' },
  { value: 'ml', label: 'Malayalam' },
  { value: 'kn', label: 'Kannada' },
  { value: 'mr', label: 'Marathi' },
  { value: 'gu', label: 'Gujarati' },
  { value: 'pa', label: 'Punjabi' },
  { value: 'ur', label: 'Urdu' },
  { value: 'id', label: 'Indonesian' },
  { value: 'ms', label: 'Malay' },
  { value: 'vi', label: 'Vietnamese' },
  { value: 'th', label: 'Thai' },
  { value: 'tl', label: 'Tagalog' },
  { value: 'km', label: 'Khmer' },
  { value: 'my', label: 'Myanmar' },
  { value: 'ja', label: 'Japanese' },
  { value: 'ko', label: 'Korean' },
  { value: 'zh', label: 'Chinese' },
  { value: 'sw', label: 'Swahili' },
  { value: 'af', label: 'Afrikaans' },
  { value: 'ca', label: 'Catalan' },
  { value: 'gl', label: 'Galician' },
  { value: 'eu', label: 'Basque' },
  { value: 'la', label: 'Latin' }
])

export const DEFAULT_DICTATION_LANGUAGE = 'en'
export const DICTATION_LANGUAGE_STORAGE_KEY = 'banksia.dictation.language'

const CODES = new Set(DICTATION_LANGUAGES.map(language => language.value))

export function normalizeDictationLanguage (value) {
  const code = String(value || '').trim().toLowerCase()
  return CODES.has(code) ? code : DEFAULT_DICTATION_LANGUAGE
}

export function dictationLanguageLabel (value) {
  const code = normalizeDictationLanguage(value)
  return DICTATION_LANGUAGES.find(language => language.value === code)?.label || 'English'
}

export function readDictationLanguage (storage = null) {
  try {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null)
    return normalizeDictationLanguage(store?.getItem(DICTATION_LANGUAGE_STORAGE_KEY))
  } catch {
    return DEFAULT_DICTATION_LANGUAGE
  }
}

export function writeDictationLanguage (value, storage = null) {
  const code = normalizeDictationLanguage(value)
  try {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null)
    store?.setItem(DICTATION_LANGUAGE_STORAGE_KEY, code)
  } catch {
    // Storage may be unavailable; the in-memory state still updates.
  }
  return code
}
