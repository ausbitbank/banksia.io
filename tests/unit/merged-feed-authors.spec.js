import { describe, expect, it } from 'vitest'
import {
  createMergeState,
  loadMergedPosts,
  mergeFollowSources,
  mergeSourceLabel,
  normalizeMergeSource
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

describe('merged feed author sources', () => {
  it('normalizes and labels local author follows', () => {
    expect(normalizeMergeSource({ type: 'author', value: '@Alice' }))
      .toMatchObject({ type: 'author', value: 'alice', key: 'author:alice' })
    expect(normalizeMergeSource({ type: 'author', value: 'not a name' })).toBeNull()
    expect(mergeSourceLabel({ type: 'author', value: 'alice' })).toBe('@alice')
    expect(mergeFollowSources({
      local: [{ type: 'author', value: '@Alice' }, { type: 'tag', value: 'art' }],
      chain: []
    })).toEqual([
      { type: 'author', value: 'alice', key: 'author:alice' },
      { type: 'tag', value: 'art', key: 'tag:art' }
    ])
  })

  it('fetches author posts through the injected source reader and merges them', async () => {
    const calls = []
    const fetchSource = async (source) => {
      calls.push(source)
      if (source.type === 'author') {
        return [
          post('alice', 'author-new', { created: '2026-12-03T00:00:00' }),
          post('alice', 'author-old', { created: '2026-12-01T00:00:00' })
        ]
      }
      return [post('bob', 'tag-post', { created: '2026-12-02T00:00:00' })]
    }
    const result = await loadMergedPosts({
      sources: [
        { type: 'author', value: '@Alice' },
        { type: 'author', value: 'alice' },
        { type: 'tag', value: 'art' }
      ],
      limit: 10,
      fetchSource
    })
    expect(calls).toHaveLength(2)
    expect(calls[0]).toMatchObject({ type: 'author', value: 'alice', key: 'author:alice' })
    expect(result.failed).toEqual([])
    expect(result.posts.map(item => item.permlink)).toEqual(['author-new', 'tag-post', 'author-old'])
    expect(result.posts).toHaveLength(3)
  })

  it('reports an author source failure without hiding other sources', async () => {
    const fetchSource = async (source) => {
      if (source.type === 'author') throw new Error('account read failed')
      return [post('bob', 'tag-post')]
    }
    const result = await loadMergedPosts({
      sources: [{ type: 'author', value: 'alice' }, { type: 'tag', value: 'art' }],
      limit: 10,
      fetchSource
    })
    expect(result.posts.map(item => item.permlink)).toEqual(['tag-post'])
    expect(result.failed).toHaveLength(1)
    expect(result.failed[0].source).toMatchObject({ type: 'author', value: 'alice' })
  })

  it('returns empty state for no author sources', async () => {
    const result = await loadMergedPosts({ sources: [], fetchSource: async () => [] })
    expect(result).toMatchObject({ posts: [], exhausted: true })
    expect(result.state).toEqual(createMergeState())
  })
})
