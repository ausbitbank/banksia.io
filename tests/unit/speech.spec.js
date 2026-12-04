import { describe, expect, it } from 'vitest'
import {
  selectSpeechVoice,
  speechChunks,
  speechPlan,
  speechUnavailableReason,
  wordRangeAt
} from '../../src/utils/speech'

describe('speech chunking', () => {
  it('returns one chunk for ordinary post text', () => {
    expect(speechChunks('Hello Hive. This is a post.')).toEqual(['Hello Hive. This is a post.'])
    expect(speechChunks('')).toEqual([])
  })

  it('splits long text at sentence boundaries', () => {
    const text = 'First sentence. '.repeat(30).trim()
    const chunks = speechChunks(text, 200)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every(chunk => chunk.length <= 201)).toBe(true)
    expect(chunks.join(' ')).toBe(text)
  })

  it('reports the source offset of every chunk', () => {
    const text = 'First sentence. Second sentence. Third sentence.'
    const plan = speechPlan(text, 200)
    expect(plan.chunks).toHaveLength(1)
    expect(plan.chunks[0]).toMatchObject({ start: 0, end: text.length })
  })

  it('keeps chunk offsets aligned when the text is split', () => {
    const text = 'Alpha beta. '.repeat(40).trim()
    const plan = speechPlan(text, 200)
    expect(plan.chunks.length).toBeGreaterThan(1)
    for (const chunk of plan.chunks) {
      expect(plan.text.slice(chunk.start, chunk.end)).toBe(chunk.text)
    }
  })

  it('falls back to a word boundary when there is no sentence break', () => {
    const text = 'word '.repeat(100).trim()
    const chunks = speechChunks(text, 200)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every(chunk => chunk.length <= 201)).toBe(true)
  })

  it('finds the word containing a character offset', () => {
    const text = 'Hello Hive, this is a post.'
    expect(wordRangeAt(text, 0)).toMatchObject({ start: 0, end: 5, text: 'Hello' })
    expect(wordRangeAt(text, 7)).toMatchObject({ start: 6, end: 11, text: 'Hive,' })
    expect(wordRangeAt(text, 22)).toMatchObject({ start: 22, end: 27, text: 'post.' })
    expect(wordRangeAt('', 0)).toBeNull()
  })

  it('selects a local voice for the document language', () => {
    const voices = [
      { name: 'French', lang: 'fr-FR', localService: true, default: false },
      { name: 'English US', lang: 'en-US', localService: true, default: false },
      { name: 'English GB', lang: 'en-GB', localService: true, default: true }
    ]
    expect(selectSpeechVoice(voices, 'en-GB')).toMatchObject({ name: 'English GB' })
    expect(selectSpeechVoice(voices, 'en')).toMatchObject({ name: 'English GB' })
    expect(selectSpeechVoice([], 'en')).toBeNull()
  })

  it('explains missing browser support or missing voices', () => {
    expect(speechUnavailableReason(false, [])).toMatch(/does not expose/i)
    expect(speechUnavailableReason(true, [])).toMatch(/No system speech voice/i)
    expect(speechUnavailableReason(true, [{ name: 'voice' }])).toBe('')
  })
})
