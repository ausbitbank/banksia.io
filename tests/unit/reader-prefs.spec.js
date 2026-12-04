import { beforeEach, describe, expect, it } from 'vitest'
import {
  FONT_SIZE_OPTIONS,
  LINE_HEIGHT_OPTIONS,
  MEASURE_OPTIONS,
  readerPrefs,
  readerStyle,
  resetReaderPrefs,
  setReaderPref
} from '../../src/services/readerPrefs'

describe('reader preferences', () => {
  beforeEach(() => {
    localStorage.clear()
    resetReaderPrefs()
  })

  it('starts from the comfortable defaults', () => {
    expect(readerPrefs).toMatchObject({
      fontSize: 'default',
      lineHeight: 'comfortable',
      measure: 'comfortable',
      speechRate: 1,
      ttsProvider: 'system',
      ttsVoice: '',
      ttsQuality: 'balanced',
      ttsLanguage: 'auto',
      ttsRate: 1,
      ttsFollow: true,
      ttsWebgpu: false
    })
  })

  it('accepts known values and rejects unknown ones', () => {
    expect(setReaderPref('fontSize', 'large')).toBe(true)
    expect(readerPrefs.fontSize).toBe('large')
    expect(setReaderPref('fontSize', 'huge')).toBe(false)
    expect(readerPrefs.fontSize).toBe('large')

    expect(setReaderPref('lineHeight', 'loose')).toBe(true)
    expect(setReaderPref('measure', 'wide')).toBe(true)
    expect(setReaderPref('speechRate', 1.15)).toBe(true)
    expect(setReaderPref('speechRate', 2)).toBe(false)
  })

  it('persists preferences to local storage', () => {
    setReaderPref('fontSize', 'small')
    setReaderPref('lineHeight', 'compact')
    expect(JSON.parse(localStorage.getItem('banksia.reader.v1'))).toMatchObject({
      fontSize: 'small',
      lineHeight: 'compact'
    })
  })

  it('persists the selected speech engine, voice, quality and rate', () => {
    expect(setReaderPref('ttsProvider', 'pocket-18m')).toBe(true)
    expect(setReaderPref('ttsQuality', 'fast')).toBe(true)
    expect(setReaderPref('ttsVoice', 'alba')).toBe(true)
    expect(setReaderPref('ttsRate', 1.15)).toBe(true)
    expect(setReaderPref('ttsFollow', false)).toBe(true)
    expect(readerPrefs).toMatchObject({
      ttsProvider: 'pocket-18m',
      ttsQuality: 'fast',
      ttsVoice: 'alba',
      ttsRate: 1.15,
      ttsFollow: false,
      speechRate: 1.15
    })
    expect(JSON.parse(localStorage.getItem('banksia.reader.v1'))).toMatchObject({
      ttsProvider: 'pocket-18m',
      ttsQuality: 'fast',
      ttsVoice: 'alba',
      ttsRate: 1.15
    })
  })

  it('rejects unknown engines and qualities', () => {
    expect(setReaderPref('ttsProvider', 'cloud-tts')).toBe(false)
    expect(setReaderPref('ttsQuality', 'ultra')).toBe(false)
    expect(readerPrefs.ttsProvider).toBe('system')
  })

  it('builds the CSS custom properties consumed by the post body', () => {
    setReaderPref('fontSize', 'large')
    setReaderPref('lineHeight', 'loose')
    setReaderPref('measure', 'narrow')
    const style = readerStyle()
    expect(style['--reader-font-size']).toContain('1.08')
    expect(style['--reader-line-height']).toBe('1.85')
    expect(style['--reader-measure']).toBe('620px')
    expect(FONT_SIZE_OPTIONS).toHaveLength(4)
    expect(LINE_HEIGHT_OPTIONS).toHaveLength(3)
    expect(MEASURE_OPTIONS).toHaveLength(3)
  })
})
