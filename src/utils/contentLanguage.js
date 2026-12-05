// Language for user-authored content (posts, comments, profiles).
//
// The interface language is a separate concern: posts keep the language their
// author wrote in. Hive metadata is inconsistent, so resolve in order:
// explicit json_metadata.language, a language tag the author used, then a
// conservative script check. Never guess a Latin-script language from text.

const LANGUAGE_TAG_RE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}$/
const MAX_LANGUAGE_TAG_LENGTH = 35

// Hive authors mark language with short tags. Only conversions that are
// unambiguous on Hive are listed; English words that are also ISO codes
// (`is`, `in`, `no`, `as`, `be`, `me`, `so`, `to`, `us`) are deliberately not.
const HIVE_TAG_LANGUAGES = Object.freeze({
  en: 'en',
  cn: 'zh-hans',
  zh: 'zh-hans',
  'zh-cn': 'zh-hans',
  'zh-hans': 'zh-hans',
  tw: 'zh-hant',
  hk: 'zh-hant',
  'zh-tw': 'zh-hant',
  'zh-hant': 'zh-hant',
  jp: 'ja',
  ja: 'ja',
  kr: 'ko',
  ko: 'ko',
  de: 'de',
  fr: 'fr',
  es: 'es',
  it: 'it',
  nl: 'nl',
  pl: 'pl',
  pt: 'pt',
  'pt-br': 'pt-br',
  'pt-pt': 'pt-pt',
  ru: 'ru',
  uk: 'uk',
  tr: 'tr',
  vi: 'vi',
  id: 'id',
  ar: 'ar',
  fa: 'fa',
  he: 'he',
  hi: 'hi',
  th: 'th',
  el: 'el',
  sv: 'sv',
  da: 'da',
  fi: 'fi',
  nb: 'nb',
  cs: 'cs',
  sk: 'sk',
  hu: 'hu',
  ro: 'ro',
  bg: 'bg',
  hr: 'hr',
  sr: 'sr',
  sl: 'sl',
  lt: 'lt',
  lv: 'lv',
  et: 'et',
  ms: 'ms',
  tl: 'tl',
  sw: 'sw',
  af: 'af',
  sq: 'sq',
  hy: 'hy',
  ka: 'ka',
  az: 'az',
  kk: 'kk',
  uz: 'uz',
  mn: 'mn',
  ne: 'ne',
  si: 'si',
  ur: 'ur',
  bn: 'bn',
  ta: 'ta',
  te: 'te',
  ml: 'ml',
  mr: 'mr',
  gu: 'gu',
  pa: 'pa',
  km: 'km',
  lo: 'lo',
  my: 'my',
  am: 'am',
  yo: 'yo',
  ig: 'ig',
  ha: 'ha',
  zu: 'zu'
})

// Scripts that identify a language family without needing a statistical model.
// Han comes after Kana and Hangul so Japanese and Korean are not labelled
// Chinese. Arabic script is omitted: it cannot distinguish Arabic, Persian and
// Urdu, and a wrong lang is worse than no lang for screen readers.
const SCRIPT_LANGUAGES = [
  { language: 'ja', pattern: /[\u3040-\u30ff]/g, min: 8, ratio: 0.12 },
  { language: 'ko', pattern: /[\uac00-\ud7af]/g, min: 12, ratio: 0.2 },
  { language: 'zh', pattern: /[\u4e00-\u9fff]/g, min: 20, ratio: 0.2, han: true },
  { language: 'el', pattern: /[\u0370-\u03ff]/g, min: 20, ratio: 0.3 },
  { language: 'he', pattern: /[\u0590-\u05ff]/g, min: 20, ratio: 0.3 },
  { language: 'th', pattern: /[\u0e00-\u0e7f]/g, min: 20, ratio: 0.3 },
  { language: 'ka', pattern: /[\u10a0-\u10ff]/g, min: 20, ratio: 0.3 },
  { language: 'hy', pattern: /[\u0530-\u058f]/g, min: 20, ratio: 0.3 }
]

// Common Traditional-only characters. A handful of these in a Han sample is a
// cheap, conservative way to avoid labelling Traditional Chinese as Simplified.
const TRADITIONAL_ONLY = /[這們個說時國會為來對開關學見後髮裡麼樣將還讓與於著過現實際應該總統經歷驗]/g

// Kept as one space-separated string: the icon-subset extractor treats every
// bare quoted word in `src` as a possible Material icon name, and several
// language codes collide with icon names (the SD-card icon is one).
const RTL_BASE_LANGUAGES = new Set('ar ckb dv fa he ps sd ug ur yi'.split(' '))

const OG_DEFAULT_REGIONS = Object.freeze({
  en: 'US', es: 'ES', fr: 'FR', de: 'DE', pt: 'BR', ja: 'JP', ko: 'KR',
  zh: 'CN', ru: 'RU', uk: 'UA', tr: 'TR', id: 'ID', it: 'IT', nl: 'NL',
  pl: 'PL', vi: 'VN', ar: 'AR', fa: 'IR', he: 'IL', hi: 'IN', th: 'TH',
  el: 'GR', sv: 'SE', da: 'DK', fi: 'FI', nb: 'NO', cs: 'CZ', sk: 'SK',
  hu: 'HU', ro: 'RO', bg: 'BG', hr: 'HR', sr: 'RS', sl: 'SI', lt: 'LT',
  lv: 'LV', et: 'EE', ms: 'MY', tl: 'PH', sw: 'KE', af: 'ZA', sq: 'AL',
  hy: 'AM', ka: 'GE', az: 'AZ', kk: 'KZ', uz: 'UZ', mn: 'MN', ne: 'NP',
  si: 'LK', ur: 'PK', bn: 'BD', ta: 'IN', te: 'IN', ml: 'IN', mr: 'IN',
  gu: 'IN', pa: 'IN', km: 'KH', lo: 'LA', my: 'MM', am: 'ET', yo: 'NG',
  ig: 'NG', ha: 'NG', zu: 'ZA'
})

/** Normalise a language tag to lowercase BCP 47, or return '' when invalid. */
export function normalizeLanguageTag (value) {
  const tag = String(value ?? '').trim().toLowerCase().replace(/_/g, '-')
  if (!tag || tag.length > MAX_LANGUAGE_TAG_LENGTH) return ''
  const aliased = HIVE_TAG_LANGUAGES[tag]
  if (aliased) return aliased
  if (!LANGUAGE_TAG_RE.test(tag)) return ''
  if (tag === 'und' || tag === 'zxx' || tag === 'mul') return ''
  return tag
}

/** First language tag in a Hive tag list, mapped to a BCP 47 language. */
export function languageFromTags (tags) {
  if (!Array.isArray(tags)) return ''
  for (const value of tags) {
    if (typeof value !== 'string') continue
    const tag = value.trim().toLowerCase()
    if (!tag || tag.startsWith('hive-')) continue
    const language = HIVE_TAG_LANGUAGES[tag]
    if (language) return language
  }
  return ''
}

function hanLanguage (text, matches) {
  const traditional = (text.match(TRADITIONAL_ONLY) || []).length
  return traditional >= 3 && traditional / matches.length >= 0.05 ? 'zh-hant' : 'zh-hans'
}

/**
 * Detect a language only when the script is unambiguous and makes up a
 * meaningful share of the text. Latin-script text always returns ''.
 */
export function detectLanguageFromText (text) {
  const sample = String(text ?? '')
  if (sample.length < 8) return ''
  const letters = (sample.match(/\p{L}/gu) || []).length || 1

  for (const candidate of SCRIPT_LANGUAGES) {
    const matches = sample.match(candidate.pattern)
    if (!matches || matches.length < candidate.min) continue
    if (matches.length / letters < candidate.ratio) continue
    return candidate.han ? hanLanguage(sample, matches) : candidate.language
  }
  return ''
}

/** Resolve language from already-parsed Hive metadata. */
export function contentLanguageFromMetadata (metadata, { text = '' } = {}) {
  const source = metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : {}
  const explicit = normalizeLanguageTag(source.language || source.lang)
  if (explicit) return explicit
  const tagged = languageFromTags(source.tags)
  if (tagged) return tagged
  return detectLanguageFromText(text)
}

/** Resolve the language of a post or comment, including a body text fallback. */
export function contentLanguage (post, { text = '' } = {}) {
  if (!post || typeof post !== 'object') return ''
  let metadata = post.json_metadata
  if (typeof metadata === 'string') {
    try {
      metadata = JSON.parse(metadata)
    } catch {
      metadata = null
    }
  }
  const sample = text || [post.title, post.body]
    .filter(value => typeof value === 'string' && value)
    .join('\n')
  return contentLanguageFromMetadata(metadata, { text: sample })
}

/** True when the language is written right-to-left. */
export function isRtlLanguage (value) {
  const tag = normalizeLanguageTag(value)
  if (!tag) return false
  const parts = tag.split('-')
  if (parts.some(part => part === 'arab' || part === 'hebr' || part === 'thaa' || part === 'nkoo')) {
    return true
  }
  return RTL_BASE_LANGUAGES.has(parts[0])
}

/** `rtl` or `ltr`, used for the `dir` attribute on user content. */
export function languageDirection (value) {
  return isRtlLanguage(value) ? 'rtl' : 'ltr'
}

/**
 * Open Graph locale (`language_TERRITORY`) for a BCP 47 tag. Returns '' when
 * the language has no safe default region.
 */
export function ogLocale (value) {
  const tag = normalizeLanguageTag(value)
  if (!tag) return ''
  const [base, ...rest] = tag.split('-')
  if (base === 'zh') {
    return rest.includes('hant') || rest.includes('tw') || rest.includes('hk') || rest.includes('mo')
      ? 'zh_TW'
      : 'zh_CN'
  }
  const region = rest.find(part => /^[a-z]{2}$/.test(part))
  if (region) return base + '_' + region.toUpperCase()
  const fallback = OG_DEFAULT_REGIONS[base]
  return fallback ? base + '_' + fallback : ''
}
