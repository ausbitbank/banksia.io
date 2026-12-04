// Reader comfort preferences for long-form post pages.
//
// These are device preferences, not chain data: they never leave the browser
// and are shared across posts. The post page maps them to CSS custom
// properties so the rendered body keeps the design-system type scale.

import { reactive } from 'vue'
import { TTS_PROVIDER_IDS } from './tts/registry'

const STORAGE_KEY = 'banksia.reader.v1'

export const FONT_SIZE_OPTIONS = Object.freeze([
  { value: 'small', label: 'Small', scale: 0.94 },
  { value: 'default', label: 'Default', scale: 1 },
  { value: 'large', label: 'Large', scale: 1.08 },
  { value: 'xlarge', label: 'Larger', scale: 1.16 }
])

export const LINE_HEIGHT_OPTIONS = Object.freeze([
  { value: 'compact', label: 'Compact', lineHeight: 1.55 },
  { value: 'comfortable', label: 'Comfortable', lineHeight: 1.7 },
  { value: 'loose', label: 'Loose', lineHeight: 1.85 }
])

export const MEASURE_OPTIONS = Object.freeze([
  { value: 'narrow', label: 'Narrow', width: 620 },
  { value: 'comfortable', label: 'Comfortable', width: 720 },
  { value: 'wide', label: 'Wide', width: 840 }
])

export const SPEECH_RATE_OPTIONS = Object.freeze([
  { value: 0.9, label: '0.9×' },
  { value: 1, label: '1×' },
  { value: 1.15, label: '1.15×' }
])

export const TTS_QUALITY_OPTIONS = Object.freeze([
  { value: 'fast', label: 'Fast' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'best', label: 'Best' }
])

const DEFAULT_PREFS = Object.freeze({
  fontSize: 'default',
  lineHeight: 'comfortable',
  measure: 'comfortable',
  speechRate: 1,
  ttsProvider: 'system',
  ttsVoice: '',
  ttsVoices: Object.freeze({}),
  ttsQuality: 'balanced',
  ttsLanguage: 'auto',
  ttsRate: 1,
  ttsFollow: true,
  ttsWebgpu: false
})

function optionValue (options, value) {
  return options.find(option => option.value === value)
}

export const readerPrefs = reactive({ ...DEFAULT_PREFS })

function readStored () {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_PREFS }
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_PREFS }
    return {
      fontSize: optionValue(FONT_SIZE_OPTIONS, parsed.fontSize) ? parsed.fontSize : DEFAULT_PREFS.fontSize,
      lineHeight: optionValue(LINE_HEIGHT_OPTIONS, parsed.lineHeight) ? parsed.lineHeight : DEFAULT_PREFS.lineHeight,
      measure: optionValue(MEASURE_OPTIONS, parsed.measure) ? parsed.measure : DEFAULT_PREFS.measure,
      speechRate: SPEECH_RATE_OPTIONS.some(option => option.value === Number(parsed.speechRate ?? parsed.ttsRate))
        ? Number(parsed.speechRate ?? parsed.ttsRate)
        : DEFAULT_PREFS.speechRate,
      ttsProvider: TTS_PROVIDER_IDS.includes(parsed.ttsProvider) ? parsed.ttsProvider : DEFAULT_PREFS.ttsProvider,
      ttsVoice: typeof parsed.ttsVoice === 'string' ? parsed.ttsVoice : DEFAULT_PREFS.ttsVoice,
      ttsVoices: parsed.ttsVoices && typeof parsed.ttsVoices === 'object' && !Array.isArray(parsed.ttsVoices)
        ? { ...parsed.ttsVoices }
        : { ...DEFAULT_PREFS.ttsVoices },
      ttsQuality: TTS_QUALITY_OPTIONS.some(option => option.value === parsed.ttsQuality)
        ? parsed.ttsQuality
        : DEFAULT_PREFS.ttsQuality,
      ttsLanguage: typeof parsed.ttsLanguage === 'string' ? parsed.ttsLanguage : DEFAULT_PREFS.ttsLanguage,
      ttsRate: SPEECH_RATE_OPTIONS.some(option => option.value === Number(parsed.ttsRate ?? parsed.speechRate))
        ? Number(parsed.ttsRate ?? parsed.speechRate)
        : DEFAULT_PREFS.ttsRate,
      ttsFollow: parsed.ttsFollow === undefined ? DEFAULT_PREFS.ttsFollow : Boolean(parsed.ttsFollow),
      ttsWebgpu: parsed.ttsWebgpu === undefined ? DEFAULT_PREFS.ttsWebgpu : Boolean(parsed.ttsWebgpu)
    }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

function writeStored () {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readerPrefs }))
  } catch {
    // The in-memory preference still applies.
  }
}

function apply (prefs) {
  Object.assign(readerPrefs, prefs)
  if (Object.prototype.hasOwnProperty.call(prefs, 'speechRate') && !Object.prototype.hasOwnProperty.call(prefs, 'ttsRate')) {
    readerPrefs.ttsRate = prefs.speechRate
  }
  if (Object.prototype.hasOwnProperty.call(prefs, 'ttsRate') && !Object.prototype.hasOwnProperty.call(prefs, 'speechRate')) {
    readerPrefs.speechRate = prefs.ttsRate
  }
  writeStored()
}

export function setReaderPref (key, value) {
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_PREFS, key)) return false
  if (key === 'fontSize' && !optionValue(FONT_SIZE_OPTIONS, value)) return false
  if (key === 'lineHeight' && !optionValue(LINE_HEIGHT_OPTIONS, value)) return false
  if (key === 'measure' && !optionValue(MEASURE_OPTIONS, value)) return false
  if ((key === 'speechRate' || key === 'ttsRate') && !SPEECH_RATE_OPTIONS.some(option => option.value === Number(value))) return false
  if (key === 'ttsProvider' && !TTS_PROVIDER_IDS.includes(value)) return false
  if (key === 'ttsQuality' && !TTS_QUALITY_OPTIONS.some(option => option.value === value)) return false
  if (key === 'ttsVoice' && typeof value !== 'string') return false
  if (key === 'ttsLanguage' && typeof value !== 'string') return false
  if (key === 'ttsVoices' && (!value || typeof value !== 'object' || Array.isArray(value))) return false
  if (key === 'ttsFollow' && typeof value !== 'boolean') return false
  if (key === 'ttsWebgpu' && typeof value !== 'boolean') return false
  const next = (key === 'speechRate' || key === 'ttsRate') ? Number(value) : value
  apply({ [key]: next })
  return true
}

export function resetReaderPrefs () {
  apply({ ...DEFAULT_PREFS })
}

/** CSS custom properties consumed by the post body. */
export function readerStyle (prefs = readerPrefs) {
  const font = optionValue(FONT_SIZE_OPTIONS, prefs.fontSize) || FONT_SIZE_OPTIONS[1]
  const line = optionValue(LINE_HEIGHT_OPTIONS, prefs.lineHeight) || LINE_HEIGHT_OPTIONS[1]
  const measure = optionValue(MEASURE_OPTIONS, prefs.measure) || MEASURE_OPTIONS[1]
  return {
    '--reader-font-size': 'calc(var(--fs-base) * ' + font.scale + ')',
    '--reader-line-height': String(line.lineHeight),
    '--reader-measure': measure.width + 'px'
  }
}

// Load once at module import so the first paint already uses the saved values.
apply(readStored())
