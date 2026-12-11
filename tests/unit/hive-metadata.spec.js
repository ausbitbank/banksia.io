import { describe, expect, it } from 'vitest'
import { metadataOf, postMetadata, postOf, tagList } from '../../src/utils/hiveMetadata'

describe('metadataOf', () => {
  it('parses JSON strings and rejects malformed values', () => {
    expect(metadataOf('{"tags":["hive"]}')).toEqual({ tags: ['hive'] })
    expect(metadataOf('{bad')).toBeNull()
    expect(metadataOf('[]')).toBeNull()
  })

  it('unwraps a post wrapper and json_metadata strings', () => {
    expect(metadataOf({ post: { json_metadata: '{"a":1}' } })).toEqual({ a: 1 })
    expect(metadataOf({ json_metadata: { a: 1 } })).toEqual({ a: 1 })
    expect(metadataOf({ a: 1 })).toEqual({ a: 1 })
  })

  it('returns null when no metadata exists', () => {
    expect(metadataOf(null)).toBeNull()
    expect(metadataOf({})).toEqual({})
  })
})

describe('postMetadata', () => {
  it('returns an object for bridge and condenser shapes', () => {
    expect(postMetadata({ json_metadata: { tags: ['a'] } })).toEqual({ tags: ['a'] })
    expect(postMetadata({ json_metadata: '{"tags":["a"]}' })).toEqual({ tags: ['a'] })
  })

  it('falls back to an empty object', () => {
    expect(postMetadata(null)).toEqual({})
    expect(postMetadata({ json_metadata: '{bad' })).toEqual({})
    expect(postMetadata({ json_metadata: '[]' })).toEqual([])
  })
})

describe('postOf', () => {
  it('unwraps a post and tolerates junk', () => {
    expect(postOf({ post: { author: 'alice' } })).toEqual({ author: 'alice' })
    expect(postOf({ author: 'alice' })).toEqual({ author: 'alice' })
    expect(postOf(null)).toEqual({})
  })
})

describe('tagList', () => {
  it('trims, de-duplicates and limits tags', () => {
    expect(tagList([' a ', 'a', 'b', '', null, 'c', 'd', 'e', 'f'])).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(tagList(['a', 'b', 'c'], { limit: 2 })).toEqual(['a', 'b'])
  })

  it('optionally drops hive- tags', () => {
    expect(tagList(['hive-123', 'leofinance'], { dropHiveTags: true })).toEqual(['leofinance'])
  })

  it('returns an empty list for non-arrays', () => {
    expect(tagList(null)).toEqual([])
    expect(tagList('tags')).toEqual([])
  })
})
