import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  gifRating,
  gifSearchEnabled,
  gifSearchUrl,
  mapGifResult,
  searchGifs
} from '../../src/services/gifSearch'

describe('GIPHY search', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_GIPHY_API_KEY', 'test-key')
    vi.stubEnv('VITE_GIPHY_RATING', 'pg-13')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('builds a search URL with the query, rating and pagination', () => {
    const url = new URL(gifSearchUrl({ query: 'hive moon', offset: 24, limit: 12 }))
    expect(url.origin + url.pathname).toBe('https://api.giphy.com/v1/gifs/search')
    expect(url.searchParams.get('q')).toBe('hive moon')
    expect(url.searchParams.get('rating')).toBe('pg-13')
    expect(url.searchParams.get('offset')).toBe('24')
    expect(url.searchParams.get('limit')).toBe('12')
    expect(url.searchParams.get('api_key')).toBe('test-key')
  })

  it('uses trending for an empty query and hides without a key', () => {
    expect(gifSearchUrl({ query: '' })).toContain('/trending?')
    vi.stubEnv('VITE_GIPHY_API_KEY', '')
    expect(gifSearchEnabled()).toBe(false)
    expect(gifSearchUrl({ query: 'cats' })).toBeNull()
  })

  it('normalises the rating', () => {
    vi.stubEnv('VITE_GIPHY_RATING', 'R')
    expect(gifRating()).toBe('r')
    vi.stubEnv('VITE_GIPHY_RATING', 'anything')
    expect(gifRating()).toBe('pg-13')
  })

  it('maps a GIF to a preview and an insertable URL', () => {
    const gif = mapGifResult({
      id: 'abc',
      title: 'Party parrot',
      images: {
        fixed_width: { url: 'https://media.giphy.com/x/200w.gif', width: '200', height: '150' },
        downsized_medium: { url: 'https://media.giphy.com/x/downsized.gif' },
        original: { url: 'https://media.giphy.com/x/original.gif' }
      }
    })
    expect(gif).toEqual({
      id: 'abc',
      alt: 'Party parrot',
      url: 'https://media.giphy.com/x/downsized.gif',
      preview: 'https://media.giphy.com/x/200w.gif',
      width: 200,
      height: 150
    })
    expect(mapGifResult({})).toBeNull()
  })

  it('reports a rate limit and caches a successful query', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 429 }))
    expect((await searchGifs({ query: 'rate-limit-test' })).error).toBe('rate-limited')

    const query = `cached-${Date.now()}`
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      data: [{
        id: 'one',
        title: 'One',
        images: {
          fixed_width: { url: 'https://media.giphy.com/one/200w.gif' },
          downsized_medium: { url: 'https://media.giphy.com/one/full.gif' }
        }
      }],
      pagination: { total_count: 30 }
    }), { status: 200, headers: { 'content-type': 'application/json' } }))

    const first = await searchGifs({ query, limit: 12 })
    expect(first.gifs).toHaveLength(1)
    expect(first.hasMore).toBe(true)

    const calls = fetchMock.mock.calls.length
    const second = await searchGifs({ query, limit: 12 })
    expect(second).toEqual(first)
    expect(fetchMock.mock.calls.length).toBe(calls)
  })
})
