import { describe, expect, it } from 'vitest'
import {
  MAX_VISIT_FETCH_COMMUNITIES,
  VISIT_POSTS_PER_COMMUNITY,
  fetchCommunityRecentPosts
} from '../../src/services/feed/communityVisits'

function communityName (index) {
  return 'hive-1' + String(index).padStart(5, '0')
}

describe('community visit recent posts', () => {
  it('caps the fan-out, dedupes names and omits failed communities', async () => {
    const calls = []
    const names = [
      'HIVE-123456',
      '@ignored',
      'not-a-community',
      ...Array.from({ length: MAX_VISIT_FETCH_COMMUNITIES + 4 }, (_, index) => communityName(index))
    ]
    const posts = await fetchCommunityRecentPosts(names, {
      fetchPosts: async params => {
        calls.push(params)
        if (params.tag === communityName(1)) throw new Error('node down')
        return [{ author: 'alice', permlink: params.tag }]
      }
    })
    expect(calls).toHaveLength(MAX_VISIT_FETCH_COMMUNITIES)
    expect(calls[0]).toEqual({
      tag: 'hive-123456',
      sort: 'created',
      limit: VISIT_POSTS_PER_COMMUNITY
    })
    expect(posts['hive-123456']).toHaveLength(1)
    expect(posts[communityName(1)]).toBeUndefined()
    expect(Object.keys(posts)).toHaveLength(MAX_VISIT_FETCH_COMMUNITIES - 1)
  })

  it('returns an empty map for no valid communities', async () => {
    let called = false
    const posts = await fetchCommunityRecentPosts(['bad', 'alice'], {
      fetchPosts: async () => {
        called = true
        return []
      }
    })
    expect(posts).toEqual({})
    expect(called).toBe(false)
  })
})
