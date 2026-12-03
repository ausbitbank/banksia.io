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
      speechRate: 1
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
