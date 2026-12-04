import { describe, expect, it } from 'vitest'
import { insertDictationSegment, resolveDictationAnchor } from '../../src/services/dictation/insert'

describe('dictation insertion anchor', () => {
  it('appends when the editor was never focused', () => {
    // Browsers report selectionStart 0 for an untouched textarea.
    expect(resolveDictationAnchor('existing post', 0, false)).toBe('existing post'.length)
    expect(resolveDictationAnchor('', 0, false)).toBe(0)
  })

  it('uses and clamps the caret once the editor is in use', () => {
    expect(resolveDictationAnchor('hello world', 5, true)).toBe(5)
    expect(resolveDictationAnchor('hello', 99, true)).toBe(5)
    expect(resolveDictationAnchor('hello', -4, true)).toBe(0)
  })
})

describe('dictation segment insertion', () => {
  it('adds a leading space only when the anchor follows a word', () => {
    expect(insertDictationSegment('Hello', 5, 'world').text).toBe('Hello world ')
    expect(insertDictationSegment('Hello ', 6, 'world').text).toBe('Hello world ')
    expect(insertDictationSegment('', 0, 'Hello').text).toBe('Hello ')
  })

  it('inserts at the anchor and returns the caret after the segment', () => {
    const result = insertDictationSegment('one two', 3, 'and')

    expect(result.text).toBe('one and two')
    expect(result.start).toBe('one and'.length)
    expect(result.end).toBe(result.start)
  })

  it('ignores an empty segment without moving the caret', () => {
    expect(insertDictationSegment('abc', 1, '   ')).toEqual({
      text: 'abc',
      start: 1,
      end: 1,
      inserted: ''
    })
  })
})
