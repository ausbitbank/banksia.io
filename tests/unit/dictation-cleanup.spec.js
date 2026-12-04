import { describe, expect, it } from 'vitest'
import { cleanTranscript, countTranscriptWords } from '../../src/services/dictation/cleanup'

describe('dictation cleanup', () => {
  it('removes verbal filler and the commas they leave behind', () => {
    expect(cleanTranscript('um, so I was, uh, going to the store')).toBe('So I was, going to the store')
    expect(cleanTranscript('This is hmm a test')).toBe('This is a test')
  })

  it('collapses whitespace and repeated words', () => {
    expect(cleanTranscript('  the   the   post  ')).toBe('The post')
  })

  it('capitalises sentence starts and the pronoun I', () => {
    expect(cleanTranscript('i said hello. then i left.')).toBe('I said hello. Then I left.')
  })

  it('expands spoken layout commands', () => {
    expect(cleanTranscript('First paragraph. new paragraph second paragraph. new line last line'))
      .toBe('First paragraph.\n\nSecond paragraph.\nLast line')
  })

  it('keeps existing punctuation tidy without inventing any', () => {
    expect(cleanTranscript('Wait . . . what ?')).toBe('Wait. What?')
    expect(cleanTranscript('no trailing stop')).toBe('No trailing stop')
  })

  it('drops Whisper non-speech markers', () => {
    expect(cleanTranscript('[BLANK_AUDIO]')).toBe('')
    expect(cleanTranscript('Hello [Music] world (silence)')).toBe('Hello world')
  })

  it('counts CJK characters as words and Latin words normally', () => {
    expect(countTranscriptWords('hello brave world')).toBe(3)
    expect(countTranscriptWords('你好世界')).toBe(4)
    expect(countTranscriptWords('hello 世界')).toBe(3)
    expect(countTranscriptWords('')).toBe(0)
  })
})
