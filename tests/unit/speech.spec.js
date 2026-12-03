import { describe, expect, it } from 'vitest'
import { speechChunks } from '../../src/utils/speech'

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

  it('falls back to a word boundary when there is no sentence break', () => {
    const text = 'word '.repeat(100).trim()
    const chunks = speechChunks(text, 200)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every(chunk => chunk.length <= 201)).toBe(true)
  })
})
