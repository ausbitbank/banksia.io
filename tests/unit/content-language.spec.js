import { describe, expect, it } from 'vitest'
import {
  contentLanguage,
  contentLanguageFromMetadata,
  detectLanguageFromText,
  isRtlLanguage,
  languageDirection,
  languageFromTags,
  normalizeLanguageTag,
  ogLocale
} from '../../src/utils/contentLanguage'

const SIMPLIFIED = '这是一个很长的中文句子，用来测试语言检测功能是否能够正确识别简体中文内容。'
const TRADITIONAL = '這是一個很長的中文句子，用來測試語言檢測功能是否能夠正確識別繁體中文內容。'
const JAPANESE = 'これは日本語の文章です。ひらがなとカタカナがたくさん含まれています。'
const KOREAN = '이것은 한국어 문장입니다. 한글 음절이 많이 포함되어 있습니다.'
const ARABIC = 'هذا نص عربي طويل لاختبار اكتشاف اللغة في المحتوى.'
const ENGLISH = 'This is an English sentence with enough words to test detection.'

describe('normalizeLanguageTag', () => {
  it('accepts and normalises BCP 47 tags', () => {
    expect(normalizeLanguageTag('EN-us')).toBe('en-us')
    expect(normalizeLanguageTag('zh_Hans')).toBe('zh-hans')
    expect(normalizeLanguageTag('pt-BR')).toBe('pt-br')
    expect(normalizeLanguageTag('ja')).toBe('ja')
  })

  it('maps Hive shorthand language codes', () => {
    expect(normalizeLanguageTag('cn')).toBe('zh-hans')
    expect(normalizeLanguageTag('tw')).toBe('zh-hant')
    expect(normalizeLanguageTag('jp')).toBe('ja')
    expect(normalizeLanguageTag('kr')).toBe('ko')
  })

  it('rejects empty, malformed and no-language tags', () => {
    expect(normalizeLanguageTag('')).toBe('')
    expect(normalizeLanguageTag('not a tag')).toBe('')
    expect(normalizeLanguageTag('und')).toBe('')
    expect(normalizeLanguageTag('zxx')).toBe('')
    expect(normalizeLanguageTag(null)).toBe('')
  })
})

describe('languageFromTags', () => {
  it('maps Hive language tags, including cn/jp/kr aliases', () => {
    expect(languageFromTags(['hive-105017', 'cn', 'life'])).toBe('zh-hans')
    expect(languageFromTags(['hive-1', 'jp'])).toBe('ja')
    expect(languageFromTags(['hive-1', 'kr'])).toBe('ko')
    expect(languageFromTags(['hive-1', 'tw'])).toBe('zh-hant')
    expect(languageFromTags(['hive-1', 'pt-br'])).toBe('pt-br')
  })

  it('ignores unknown and non-language tags', () => {
    expect(languageFromTags(['hive-1', 'photography'])).toBe('')
    expect(languageFromTags(['hive-1', 'zz'])).toBe('')
    expect(languageFromTags(null)).toBe('')
  })
})

describe('detectLanguageFromText', () => {
  it('detects unambiguous scripts', () => {
    expect(detectLanguageFromText(SIMPLIFIED)).toBe('zh-hans')
    expect(detectLanguageFromText(TRADITIONAL)).toBe('zh-hant')
    expect(detectLanguageFromText(JAPANESE)).toBe('ja')
    expect(detectLanguageFromText(KOREAN)).toBe('ko')
  })

  it('does not guess Latin, Arabic or short samples', () => {
    expect(detectLanguageFromText(ENGLISH)).toBe('')
    expect(detectLanguageFromText(ARABIC)).toBe('')
    expect(detectLanguageFromText('中文')).toBe('')
    expect(detectLanguageFromText('这是一句很短的中文')).toBe('')
  })

  it('ignores a small foreign quote inside English prose', () => {
    const quote = ENGLISH + ' ' + SIMPLIFIED + ' ' + ENGLISH.repeat(3)
    expect(detectLanguageFromText(quote)).toBe('')
  })
})

describe('contentLanguageFromMetadata', () => {
  it('prefers explicit metadata, then tags, then text', () => {
    expect(contentLanguageFromMetadata({ language: 'pt-BR', tags: ['cn'] })).toBe('pt-br')
    expect(contentLanguageFromMetadata({ tags: ['cn'] }, { text: ENGLISH })).toBe('zh-hans')
    expect(contentLanguageFromMetadata({ tags: ['hive-1'] }, { text: SIMPLIFIED })).toBe('zh-hans')
  })

  it('returns an empty tag when nothing is known', () => {
    expect(contentLanguageFromMetadata({ tags: ['hive-1'] }, { text: ENGLISH })).toBe('')
    expect(contentLanguageFromMetadata(null, { text: ENGLISH })).toBe('')
  })
})

describe('contentLanguage', () => {
  it('reads object and string json_metadata', () => {
    expect(contentLanguage({ json_metadata: { language: 'de' }, body: ENGLISH })).toBe('de')
    expect(contentLanguage({ json_metadata: JSON.stringify({ tags: ['cn'] }), body: ENGLISH })).toBe('zh-hans')
  })

  it('uses the body when metadata has no language signal', () => {
    expect(contentLanguage({ title: '标题', body: SIMPLIFIED })).toBe('zh-hans')
  })

  it('returns empty for non-post values', () => {
    expect(contentLanguage(null)).toBe('')
    expect(contentLanguage('a string')).toBe('')
  })
})

describe('direction and Open Graph locale', () => {
  it('marks right-to-left languages', () => {
    for (const tag of ['ar', 'fa', 'he', 'ur', 'ar-EG', 'az-arab']) {
      expect(isRtlLanguage(tag), tag).toBe(true)
    }
    for (const tag of ['en', 'zh-hans', 'ja', 'az', '']) {
      expect(isRtlLanguage(tag), tag).toBe(false)
    }
    expect(languageDirection('ar')).toBe('rtl')
    expect(languageDirection('zh-hans')).toBe('ltr')
  })

  it('builds Open Graph locales with script and region awareness', () => {
    expect(ogLocale('en')).toBe('en_US')
    expect(ogLocale('en-GB')).toBe('en_GB')
    expect(ogLocale('es-MX')).toBe('es_MX')
    expect(ogLocale('pt')).toBe('pt_BR')
    expect(ogLocale('pt-PT')).toBe('pt_PT')
    expect(ogLocale('zh-Hans')).toBe('zh_CN')
    expect(ogLocale('zh-Hant')).toBe('zh_TW')
    expect(ogLocale('zh-TW')).toBe('zh_TW')
    expect(ogLocale('not-a-tag')).toBe('')
    expect(ogLocale('xx')).toBe('')
  })
})
