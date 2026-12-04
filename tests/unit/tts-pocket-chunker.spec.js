import { describe, expect, it } from 'vitest'
import {
  buildTokenChunks,
  findBoundaryIndices,
  segmentsFromBoundaries
} from '../../src/services/tts/workers/pocketChunker'

// Tiny vocabulary: punctuation at 0/1, words at 2..6.
const vocab = ['.', ',', 'a', 'b', 'c', 'd', 'e']
const tokenizer = {
  decodeIds: ids => ids.map(id => vocab[id]).join('')
}
const hard = new Set([0])
const soft = new Set([1])

describe('Pocket TTS 100M chunker', () => {
  it('finds sentence boundaries after punctuation runs', () => {
    expect(findBoundaryIndices([2, 3, 0, 4, 5, 0, 6], hard)).toEqual([0, 3, 6, 7])
  })

  it('decodes boundary segments and merges short sentences', () => {
    const chunks = buildTokenChunks({
      tokenIds: [2, 3, 0, 4, 5, 0, 6, 0],
      tokenizer,
      hardBoundaryIds: hard,
      softBoundaryIds: soft,
      limit: 5
    })
    expect(chunks.map(chunk => chunk.text)).toEqual(['ab.', 'cd. e.'])
    expect(chunks.map(chunk => chunk.ids.length)).toEqual([3, 5])
  })

  it('splits long segments at soft punctuation before fixed slices', () => {
    const chunks = buildTokenChunks({
      tokenIds: [2, 3, 4, 1, 5, 6, 2],
      tokenizer,
      hardBoundaryIds: hard,
      softBoundaryIds: soft,
      limit: 3
    })
    expect(chunks.map(chunk => chunk.text)).toEqual(['abc', ',', 'dea'])
  })

  it('turns a long unpunctuated segment into fixed token slices', () => {
    const chunks = buildTokenChunks({
      tokenIds: [2, 3, 4, 5, 6],
      tokenizer,
      hardBoundaryIds: hard,
      softBoundaryIds: soft,
      limit: 2
    })
    expect(chunks.map(chunk => chunk.ids.length)).toEqual([2, 2, 1])
    expect(chunks.map(chunk => chunk.text)).toEqual(['ab', 'cd', 'e'])
  })

  it('keeps segment text in order', () => {
    const segments = segmentsFromBoundaries([2, 3, 0, 4, 5], [0, 3, 5], tokenizer)
    expect(segments.map(segment => segment.text)).toEqual(['ab.', 'cd'])
  })
})
