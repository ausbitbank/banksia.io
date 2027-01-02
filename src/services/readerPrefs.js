// Reader comfort preferences for long-form post pages.
//
// These are device preferences, not chain data: they never leave the browser
// and are shared across posts. The post page maps them to CSS custom
// properties so the rendered body keeps the design-system type scale.

import { reactive } from 'vue'
import { TTS_PROVIDER_IDS } from './tts/registry'
import { migrateLegacyPocketPrefs } from './tts/retiredEngines'
import { ignoreError } from 'src/utils/bestEffort'
import { t } from '../i18n'

const STORAGE_KEY = 'banksia.reader.v1'

export const FONT_SIZE_OPTIONS = Object.freeze([
  { value: 'small', get label () { return t('readerPrefs.fontSize.small') }, scale: 0.94 },
  { value: 'default', get label () { return t('readerPrefs.fontSize.default') }, scale: 1 },
  { value: 'large', get label () { return t('readerPrefs.fontSize.large') }, scale: 1.08 },
  { value: 'xlarge', get label () { return t('readerPrefs.fontSize.xlarge') }, scale: 1.16 }
])

export const LINE_HEIGHT_OPTIONS = Object.freeze([
  { value: 'compact', get label () { return t('readerPrefs.lineHeight.compact') }, lineHeight: 1.55 },
  { value: 'comfortable', get label () { return t('skinStudio.optComfortable') }, lineHeight: 1.7 },
  { value: 'loose', get label () { return t('readerPrefs.lineHeight.loose') }, lineHeight: 1.85 }
])

export const MEASURE_OPTIONS = Object.freeze([
  { value: 'narrow', get label () { return t('skinStudio.optNarrow') }, width: 620 },
  { value: 'comfortable', get label () { return t('skinStudio.optComfortable') }, width: 720 },
  { value: 'wide', get label () { return t('skinStudio.optWide') }, width: 840 }
])

export const SPEECH_RATE_OPTIONS = Object.freeze([
  { value: 0.9, label: '0.9×' },
  { value: 1, label: '1×' },
  { value: 1.15, label: '1.15×' }
])

export const TTS_QUALITY_OPTIONS = Object.freeze([
  { value: 'fast', get label () { return t('readerPrefs.ttsQuality.fast') } },
  { value: 'balanced', get label () { return t('moderationPage.presets.balanced.label') } },
  { value: 'fr', get label () { return t('readerPrefs.ttsQuality.french') } },
  { value: 'de', get label () { return t('readerPrefs.ttsQuality.german') } },
  { value: 'es', get label () { return t('readerPrefs.ttsQuality.spanish') } },
  { value: 'it', get label () { return t('readerPrefs.ttsQuality.italian') } },
  { value: 'pt', get label () { return t('readerPrefs.ttsQuality.portuguese') } },
  { value: 'nl', get label () { return t('readerPrefs.ttsQuality.dutch') } }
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
  ttsRate: 1,
  ttsFollow: true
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
    migrateLegacyPocketPrefs(parsed)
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
      ttsRate: SPEECH_RATE_OPTIONS.some(option => option.value === Number(parsed.ttsRate ?? parsed.speechRate))
        ? Number(parsed.ttsRate ?? parsed.speechRate)
        : DEFAULT_PREFS.ttsRate,
      ttsFollow: parsed.ttsFollow === undefined ? DEFAULT_PREFS.ttsFollow : Boolean(parsed.ttsFollow)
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
    ignoreError()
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
  if (key === 'ttsVoices' && (!value || typeof value !== 'object' || Array.isArray(value))) return false
  if (key === 'ttsFollow' && typeof value !== 'boolean') return false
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
