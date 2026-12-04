import { describe, expect, it } from 'vitest'
import {
  DICTATION_LANGUAGE_STORAGE_KEY,
  DICTATION_LANGUAGES,
  dictationLanguageLabel,
  normalizeDictationLanguage,
  readDictationLanguage,
  writeDictationLanguage
} from '../../src/services/dictation/languages'

function fakeStorage (initial = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => { values.set(key, String(value)) }
  }
}

describe('dictation languages', () => {
  it('normalises unknown or missing codes to English', () => {
    expect(normalizeDictationLanguage('es')).toBe('es')
    expect(normalizeDictationLanguage('ES')).toBe('es')
    expect(normalizeDictationLanguage('klingon')).toBe('en')
    expect(normalizeDictationLanguage('')).toBe('en')
  })

  it('reads and writes the persisted choice', () => {
    const storage = fakeStorage()
    expect(readDictationLanguage(storage)).toBe('en')
    expect(writeDictationLanguage('fr', storage)).toBe('fr')
    expect(storage.getItem(DICTATION_LANGUAGE_STORAGE_KEY)).toBe('fr')
    expect(readDictationLanguage(storage)).toBe('fr')
  })

  it('offers Whisper-supported labels and falls back to English', () => {
    expect(DICTATION_LANGUAGES.some(language => language.value === 'ja')).toBe(true)
    expect(DICTATION_LANGUAGES.some(language => language.value === 'yue')).toBe(false)
    expect(dictationLanguageLabel('pt')).toBe('Portuguese')
    expect(dictationLanguageLabel('unknown')).toBe('English')
  })
})
