import { describe, expect, it } from 'vitest'
import {
  MAX_MERGE_SOURCES,
  createMergeState,
  loadMergedPosts,
  mergeFollowSources,
  mergePosts,
  mergeSourceLabel,
  normalizeMergeSource,
  normalizeMergeSources
} from '../../src/services/mergedFeed'

function post (author, permlink, overrides = {}) {
  return {
    author,
    permlink,
    created: '2026-12-01T00:00:00',
    pending_payout_value: '1.000 HBD',
    ...overrides
  }
}

describe('merge sources', () => {
  it('normalizes tags and communities', () => {
    expect(normalizeMergeSource({ type: 'tag', value: '#Hive' }))
      .toMatchObject({ type: 'tag', value: 'hive', key: 'tag:hive' })
    expect(normalizeMergeSource({ type: 'community', value: 'HIVE-123456' }))
      .toMatchObject({ type: 'community', value: 'hive-123456', key: 'community:hive-123456' })
    expect(normalizeMergeSource({ type: 'tag', value: 'hive.io' })).toBeNull()
    expect(normalizeMergeSource({ type: 'community', value: 'alice' })).toBeNull()
  })

  it('dedupes and caps the fan-out', () => {
    const many = Array.from({ length: MAX_MERGE_SOURCES + 5 }, (_, index) => ({ type: 'tag', value: 'tag-' + index }))
    const sources = normalizeMergeSources([...many, { type: 'tag', value: 'tag-0' }])
    expect(sources).toHaveLength(MAX_MERGE_SOURCES)
    expect(sources[0].value).toBe('tag-0')
    expect(new Set(sources.map(source => source.key)).size).toBe(MAX_MERGE_SOURCES)
  })

  it('labels sources for the reader', () => {
    expect(mergeSourceLabel({ type: 'tag', value: 'hive' })).toBe('#hive')
    expect(mergeSourceLabel({ type: 'community', value: 'hive-123456' })).toBe('hive-123456')
    expect(mergeSourceLabel({ type: 'nope', value: 'hive' })).toBe('')
  })

  it('combines local follows with read-only account communities', () => {
    expect(mergeFollowSources({
      local: [{ type: 'tag', value: 'art' }, { type: 'community', value: 'hive-123456' }],
      chain: [{ type: 'community', value: 'hive-123456' }, { type: 'community', value: 'hive-234567' }]
    })).toEqual([
      { type: 'tag', value: 'art', key: 'tag:art' },
      { type: 'community', value: 'hive-123456', key: 'community:hive-123456' },
      { type: 'community', value: 'hive-234567', key: 'community:hive-234567' }
    ])
    expect(mergeFollowSources({ local: [], chain: [] })).toEqual([])
  })
})

describe('mergePosts', () => {
  it('dedupes by author/permlink and keeps the higher payout copy', () => {
    const merged = mergePosts([
      [post('alice', 'one', { pending_payout_value: '1.000 HBD' })],
      [
        post('alice', 'one', { pending_payout_value: '5.000 HBD' }),
        post('bob', 'two')
      ]
    ])
    expect(merged).toHaveLength(2)
    expect(merged.find(item => item.author === 'alice').pending_payout_value).toBe('5.000 HBD')
  })

  it('sorts by created time or payout', () => {
    const older = post('a', 'old', { created: '2026-01-01T00:00:00' })
    const newer = post('b', 'new', { created: '2026-06-01T00:00:00', pending_payout_value: '2.000 HBD' })
    const rich = post('c', 'rich', { created: '2026-03-01T00:00:00', pending_payout_value: '20.000 HBD' })

    expect(mergePosts([[older, newer, rich]], { sort: 'created' }).map(item => item.permlink))
      .toEqual(['new', 'rich', 'old'])
    expect(mergePosts([[older, newer, rich]], { sort: 'top' }).map(item => item.permlink))
      .toEqual(['rich', 'new', 'old'])
  })

  it('ignores malformed rows', () => {
    expect(mergePosts([[{ author: 'a' }, null, { permlink: 'p' }, post('good', 'p')]])).toHaveLength(1)
  })
})

describe('loadMergedPosts', () => {
  it('fetches each source once and returns a page plus overflow', async () => {
    const calls = []
    const fetchSource = async (source) => {
      calls.push(source.key)
      return [
        post(source.value, 'one', { created: '2026-12-03T00:00:00' }),
        post(source.value, 'two', { created: '2026-12-02T00:00:00' }),
        post(source.value, 'three', { created: '2026-12-01T00:00:00' })
      ]
    }
    const sources = [{ type: 'tag', value: 'hive' }, { type: 'tag', value: 'art' }]
    const first = await loadMergedPosts({ sources, limit: 4, fetchSource })
    expect(calls).toHaveLength(2)
    expect(first.posts).toHaveLength(4)
    expect(first.state.rest).toHaveLength(2)
    expect(first.exhausted).toBe(false)
  })

  it('caps each source request at 20 while preserving larger merged pages', async () => {
    const limits = []
    const fetchSource = async (source, { limit }) => {
      limits.push(limit)
      return Array.from({ length: limit }, (_, index) =>
        post(source.value, 'p' + index, { created: '2026-12-01T00:00:0' + (index % 10) }))
    }
    const page = await loadMergedPosts({
      sources: [{ type: 'tag', value: 'hive' }],
      limit: 50,
      fetchSource
    })
    expect(limits).toEqual([20])
    expect(page.posts).toHaveLength(20)
    expect(page.exhausted).toBe(false)
    expect(page.state.cursors['tag:hive']).toMatchObject({
      start_author: 'hive',
      start_permlink: 'p19'
    })

    const shortPage = await loadMergedPosts({
      sources: [{ type: 'tag', value: 'hive' }],
      limit: 50,
      fetchSource: async () => Array.from({ length: 19 }, (_, index) => post('hive', 'short-' + index))
    })
    expect(shortPage.exhausted).toBe(true)
  })

  it('serves overflow before fetching another page', async () => {
    let calls = 0
    const fetchSource = async (source, { startAuthor }) => {
      calls++
      if (startAuthor) return []
      return Array.from({ length: 6 }, (_, index) =>
        post(source.value, 'p' + index, { created: '2026-12-0' + (6 - index) + 'T00:00:00' }))
    }
    const first = await loadMergedPosts({ sources: [{ type: 'tag', value: 'hive' }], limit: 4, fetchSource })
    expect(calls).toBe(1)
    expect(first.posts).toHaveLength(4)
    expect(first.state.rest).toHaveLength(2)
    const second = await loadMergedPosts({
      sources: [{ type: 'tag', value: 'hive' }],
      limit: 4,
      state: first.state,
      fetchSource
    })
    expect(calls).toBe(2)
    expect(second.posts).toHaveLength(2)
    expect(second.state.rest).toHaveLength(0)
    expect(second.exhausted).toBe(true)
  })

  it('reports a failed source without dropping the others', async () => {
    const fetchSource = async (source) => {
      if (source.value === 'art') throw new Error('node down')
      return [post('alice', 'one')]
    }
    const result = await loadMergedPosts({
      sources: [{ type: 'tag', value: 'hive' }, { type: 'tag', value: 'art' }],
      limit: 10,
      fetchSource
    })
    expect(result.posts).toHaveLength(1)
    expect(result.failed).toHaveLength(1)
    expect(result.failed[0].source.value).toBe('art')
  })

  it('caps the fan-out and returns empty for no sources', async () => {
    let calls = 0
    const fetchSource = async () => { calls++; return [] }
    const sources = Array.from({ length: MAX_MERGE_SOURCES + 4 }, (_, index) => ({ type: 'tag', value: 'tag-' + index }))
    const result = await loadMergedPosts({ sources, limit: 10, fetchSource })
    expect(calls).toBe(MAX_MERGE_SOURCES)
    expect(result.exhausted).toBe(true)

    const empty = await loadMergedPosts({ sources: [], fetchSource })
    expect(empty).toMatchObject({ posts: [], exhausted: true })
    expect(empty.state).toEqual(createMergeState())
  })

  it('advances a source cursor when a page is full', async () => {
    const seen = []
    const fetchSource = async (source, options) => {
      seen.push([source.key, options.startAuthor, options.startPermlink])
      if (!options.startAuthor) {
        return Array.from({ length: 5 }, (_, index) => post('alice', 'p' + index, { created: '2026-12-0' + (5 - index) + 'T00:00:00' }))
      }
      return []
    }
    const sources = [{ type: 'tag', value: 'hive' }]
    const first = await loadMergedPosts({ sources, limit: 5, fetchSource })
    expect(first.exhausted).toBe(false)
    const second = await loadMergedPosts({ sources, limit: 5, state: first.state, fetchSource })
    expect(second.posts).toHaveLength(0)
    expect(seen[1]).toEqual(['tag:hive', 'alice', 'p4'])
  })
})
