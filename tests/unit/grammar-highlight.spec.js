import { describe, expect, it } from 'vitest'
import { buildHighlightSegments, highlightKind } from '../../src/services/grammar/highlight'

const textOf = segments => segments.map(segment => segment.text).join('')

describe('grammar highlight segments', () => {
  it('covers the whole text with no gaps', () => {
    const text = 'Their going to the store.'
    const segments = buildHighlightSegments(text, [{ start: 0, end: 5, kind: 'Spelling' }])

    expect(textOf(segments)).toBe(text)
    expect(segments).toEqual([
      { text: 'Their', lint: expect.objectContaining({ kind: 'Spelling' }) },
      { text: ' going to the store.', lint: null }
    ])
  })

  it('keeps lints that touch each other separate', () => {
    const segments = buildHighlightSegments('abcd', [
      { start: 0, end: 2, kind: 'Grammar' },
      { start: 2, end: 4, kind: 'Grammar' }
    ])

    expect(segments.map(segment => segment.text)).toEqual(['ab', 'cd'])
    expect(segments.every(segment => segment.lint)).toBe(true)
  })

  it('drops overlapping and out-of-range lints without duplicating text', () => {
    const text = 'one two three'
    const segments = buildHighlightSegments(text, [
      { start: 0, end: 7 },
      { start: 4, end: 11 },
      { start: 9, end: 99 },
      { start: -4, end: 1 }
    ])

    expect(textOf(segments)).toBe(text)
    expect(segments.filter(segment => segment.lint).map(segment => segment.text)).toEqual(['one two', 'hree'])
  })

  it('returns no segments for empty text', () => {
    expect(buildHighlightSegments('', [{ start: 0, end: 1 }])).toEqual([])
    expect(buildHighlightSegments('text', [])).toEqual([{ text: 'text', lint: null }])
  })
})

describe('grammar highlight kind', () => {
  it('marks spelling separately from style and grammar', () => {
    expect(highlightKind({ kind: 'Spelling' })).toBe('spelling')
    expect(highlightKind({ kind: 'Grammar' })).toBe('grammar')
    expect(highlightKind(null)).toBe('grammar')
  })
})
