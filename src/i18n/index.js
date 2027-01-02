// Interface localisation.
//
// The app ships a small, dependency-free i18n layer: flat dictionaries, a
// reactive locale, plural selection through Intl.PluralRules and locale-aware
// number/date/relative-time formatting through Intl. Posts always stay in the
// language their author wrote; only interface chrome is translated here.

import { ref } from 'vue'
import en from './messages/en.js'
import { isRtlLanguage } from '../utils/contentLanguage.js'
import { ignoreError } from '../utils/bestEffort.js'

export const SUPPORTED_LOCALES = [
  { value: 'en', label: 'English', htmlLang: 'en' },
  { value: 'es', label: 'Español', htmlLang: 'es' },
  { value: 'fr', label: 'Français', htmlLang: 'fr' },
  { value: 'de', label: 'Deutsch', htmlLang: 'de' },
  { value: 'pt', label: 'Português (Brasil)', htmlLang: 'pt-BR' },
  { value: 'ja', label: '日本語', htmlLang: 'ja' },
  { value: 'ko', label: '한국어', htmlLang: 'ko' },
  { value: 'zh', label: '简体中文', htmlLang: 'zh-Hans' },
  { value: 'ru', label: 'Русский', htmlLang: 'ru' },
  { value: 'uk', label: 'Українська', htmlLang: 'uk' },
  { value: 'tr', label: 'Türkçe', htmlLang: 'tr' },
  { value: 'id', label: 'Bahasa Indonesia', htmlLang: 'id' },
  { value: 'it', label: 'Italiano', htmlLang: 'it' },
  { value: 'nl', label: 'Nederlands', htmlLang: 'nl' },
  { value: 'pl', label: 'Polski', htmlLang: 'pl' },
  { value: 'vi', label: 'Tiếng Việt', htmlLang: 'vi' }
]

const LOCALE_TAGS = Object.fromEntries(SUPPORTED_LOCALES.map(({ value, htmlLang }) => [value, htmlLang]))

// Base language and common regional tags. Traditional Chinese is deliberately
// left to English rather than shown a Simplified dictionary it did not ask for.
const LOCALE_ALIASES = {
  en: 'en',
  es: 'es',
  fr: 'fr',
  de: 'de',
  pt: 'pt',
  ja: 'ja',
  ko: 'ko',
  zh: 'zh',
  ru: 'ru',
  uk: 'uk',
  tr: 'tr',
  id: 'id',
  in: 'id',
  it: 'it',
  nl: 'nl',
  pl: 'pl',
  vi: 'vi'
}

const UNSIMPLIFIED_CHINESE = new Set(['zh-hant', 'zh-tw', 'zh-hk', 'zh-mo'])

// English ships in the main chunk. Every other dictionary is its own chunk so
// startup only pays for the language the reader is actually using.
const LOCALE_LOADERS = {
  es: () => import('./messages/es.js'),
  fr: () => import('./messages/fr.js'),
  de: () => import('./messages/de.js'),
  pt: () => import('./messages/pt.js'),
  ja: () => import('./messages/ja.js'),
  ko: () => import('./messages/ko.js'),
  zh: () => import('./messages/zh.js'),
  ru: () => import('./messages/ru.js'),
  uk: () => import('./messages/uk.js'),
  tr: () => import('./messages/tr.js'),
  id: () => import('./messages/id.js'),
  it: () => import('./messages/it.js'),
  nl: () => import('./messages/nl.js'),
  pl: () => import('./messages/pl.js'),
  vi: () => import('./messages/vi.js')
}

const MESSAGES = { en }
const catalogVersion = ref(0)
const loading = new Map()

export const LOCALE_STORAGE_KEY = 'banksia_locale'

/** Normalise a language tag to the closest supported locale. */
function supportedLocale (value) {
  const tag = String(value || '').trim().toLowerCase().replace(/_/g, '-')
  if (!tag) return ''
  if (UNSIMPLIFIED_CHINESE.has(tag) || tag.startsWith('zh-hant') || tag.startsWith('zh-tw') ||
    tag.startsWith('zh-hk') || tag.startsWith('zh-mo')) return 'en'
  const exact = LOCALE_ALIASES[tag]
  if (exact) return exact
  const base = tag.split('-')[0]
  return LOCALE_ALIASES[base] || ''
}

export function resolveLocale (value) {
  return supportedLocale(value) || 'en'
}

/**
 * Pick the first supported language from the browser's preference list.
 * Unknown tags are skipped so `xx-YY, es-ES` still lands on Spanish; a
 * deliberately unsupported variant such as zh-TW resolves to English.
 */
export function resolveBrowserLocale (languages) {
  const list = Array.isArray(languages) ? languages : (languages ? [languages] : [])
  for (const value of list) {
    const resolved = supportedLocale(value)
    if (resolved) return resolved
  }
  return 'en'
}

function detectLocale () {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'en'
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY)
    if (stored) return resolveLocale(stored)
  } catch {
    // Storage may be unavailable; fall through to the browser language.
    ignoreError()
  }
  const preferred = Array.isArray(navigator.languages) && navigator.languages.length
    ? navigator.languages
    : navigator.language
  return resolveBrowserLocale(preferred)
}

export const locale = ref(detectLocale())

/** The BCP 47 tag for the active interface locale. */
export function localeTag (value = locale.value) {
  return LOCALE_TAGS[resolveLocale(value)] || 'en'
}

/** Text direction for the active (or supplied) interface locale. */
export function localeDirection (value = locale.value) {
  return isRtlLanguage(localeTag(value)) ? 'rtl' : 'ltr'
}

/** Apply the active locale to the document for screen readers and hyphenation. */
export function applyDocumentLang () {
  if (typeof document === 'undefined') return
  document.documentElement.lang = localeTag()
  document.documentElement.dir = localeDirection()
}

/** Load a locale dictionary on demand. Resolves to the locale that is ready. */
export async function loadLocale (value) {
  const next = resolveLocale(value)
  if (MESSAGES[next]) return next
  const loader = LOCALE_LOADERS[next]
  if (!loader) return 'en'
  if (!loading.has(next)) {
    loading.set(next, loader()
      .then((module) => {
        MESSAGES[next] = module.default
        catalogVersion.value += 1
        return next
      })
      .catch(() => 'en')
      .finally(() => loading.delete(next)))
  }
  return loading.get(next)
}

/**
 * Persist and apply a locale. Unknown values fall back to English.
 * `persist: false` applies a locale that another tab already saved.
 */
export async function setLocale (value, { persist = true } = {}) {
  const next = resolveLocale(value)
  locale.value = next
  if (persist) {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next)
    } catch {
      // The in-memory locale still applies for this page.
      ignoreError()
    }
  }
  applyDocumentLang()
  await loadLocale(next)
  return next
}

const pluralRules = new Map()

function pluralCategory (count) {
  const tag = localeTag()
  if (!pluralRules.has(tag)) pluralRules.set(tag, new Intl.PluralRules(tag))
  return pluralRules.get(tag).select(Number(count))
}

function interpolate (template, params) {
  return String(template).replace(/\{(\w+)\}/g, (_, name) => (
    params[name] === undefined ? '' : String(params[name])
  ))
}

/** Translate a key, with plural selection and `{name}` interpolation. */
export function t (key, params = {}) {
  params = params || {}
  // Track dictionary loads so a locale switch re-renders once its chunk lands.
  void catalogVersion.value
  const dictionary = MESSAGES[locale.value] || MESSAGES.en
  let template = dictionary[key]
  if (template === undefined) template = MESSAGES.en[key]
  if (template === undefined) return key

  if (template && typeof template === 'object') {
    const category = params.count === undefined ? 'other' : pluralCategory(params.count)
    template = template[category] ?? template.other ?? template.one ?? key
  }

  return interpolate(template, params)
}

/** Locale-aware number formatting, with an English fallback for invalid input. */
export function formatNumber (value, options = {}) {
  const number = Number(value)
  if (!Number.isFinite(number)) return String(value ?? '')
  return new Intl.NumberFormat(localeTag(), options).format(number)
}

/** Locale-aware date formatting. */
export function formatDate (value, options = {}) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const tag = localeTag()
  return new Intl.DateTimeFormat(tag === 'en' ? 'en-GB' : tag, options).format(date)
}

/** @type {Array<[Intl.RelativeTimeFormatUnit, number]>} */
const RELATIVE_UNITS = [
  ['year', 365 * 24 * 60 * 60],
  ['month', 30 * 24 * 60 * 60],
  ['week', 7 * 24 * 60 * 60],
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60],
  ['second', 1]
]

/** Locale-aware relative time such as "3 minutes ago". */
export function formatRelativeTime (value, options = {}) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const now = options.now === undefined ? Date.now() : new Date(options.now).getTime()
  const seconds = (date.getTime() - now) / 1000
  const [unit, size] = RELATIVE_UNITS.find(([, unitSeconds]) => Math.abs(seconds) >= unitSeconds) ||
    RELATIVE_UNITS[RELATIVE_UNITS.length - 1]
  const formatter = new Intl.RelativeTimeFormat(localeTag(), {
    numeric: options.numeric || 'auto',
    style: options.style || 'long'
  })
  return formatter.format(Math.round(seconds / size), unit)
}
