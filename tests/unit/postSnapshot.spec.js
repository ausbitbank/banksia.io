import { describe, expect, it } from 'vitest'
import { trimJsonMetadata, trimPost, trimPostsForSnapshot } from '../../src/services/post/postSnapshot'

const POST = {
  author: 'alice',
  permlink: 'hello',
  title: 'Hello',
  body: 'word '.repeat(600),
  json_metadata: { image: ['https://images.example/a.png'], tags: ['hive'], secret: 'drop' },
  stats: { total_votes: 4, hide: true, gray: true, flag_weight: 3, muted_reasons: [0] },
  author_role: 'member',
  blacklists: ['watchlist'],
  payout: '1.000 HBD'
}

describe('post snapshots', () => {
  it('trims a post to card fields', () => {
    const post = trimPost(POST, { bodyLimit: 100 })
    expect(post.author).toBe('alice')
    expect(post.body.length).toBeLessThanOrEqual(100)
    expect(post.json_metadata).toEqual({ image: ['https://images.example/a.png'], tags: ['hive'] })
    expect(post.stats).toEqual({
      total_votes: 4,
      hide: true,
      hidden: false,
      gray: true,
      flag_weight: 3,
      is_pinned: false,
      muted_reasons: [0]
    })
    expect(post.author_role).toBe('member')
    expect(post.blacklists).toEqual(['watchlist'])
    expect(post.payout).toBe(0)
  })

  it('limits the number of saved posts', () => {
    const posts = Array.from({ length: 5 }, (_, index) => ({ ...POST, permlink: 'p' + index }))
    expect(trimPostsForSnapshot(posts, { limit: 3 })).toHaveLength(3)
  })

  it('keeps the human authorship claim for the card badge', () => {
    expect(trimJsonMetadata({ ai_authorship: 'human', secret: 'drop' })).toEqual({ ai_authorship: 'human' })
  })

  it('ignores malformed metadata and invalid posts', () => {
    expect(trimJsonMetadata('{oops')).toEqual({})
    expect(trimPost({ author: '', permlink: 'x' })).toBeNull()
  })

  it('preserves paid-row table fields and caps vote lists', () => {
    const votes = Array.from({ length: 60 }, (_, index) => ({
      voter: 'v' + index,
      rshares: index,
      percent: 100,
      weight: 1,
      time: '2026-01-01T00:00:00',
      extra: 'drop'
    }))
    const post = trimPost({
      ...POST,
      payout: 2.5,
      pending_payout_value: '0.000 HBD',
      is_paidout: true,
      payout_at: '2026-02-01T00:00:00',
      author_payout_value: '1.250 HBD',
      post_id: 123,
      updated: '2026-02-02T00:00:00',
      url: 'https://hive.blog/@alice/hello',
      beneficiaries: [{ account: 'bob', weight: 500 }],
      active_votes: votes,
      reblogged_by: votes.map((_, index) => 'r' + index)
    })
    expect(post).toMatchObject({
      payout: 2.5,
      is_paidout: true,
      payout_at: '2026-02-01T00:00:00',
      author_payout_value: '1.250 HBD',
      post_id: 123,
      updated: '2026-02-02T00:00:00',
      url: 'https://hive.blog/@alice/hello',
      beneficiaries: [{ account: 'bob', weight: 500 }]
    })
    expect(post.active_votes).toHaveLength(50)
    expect(post.active_votes[0]).toEqual({
      voter: 'v0',
      rshares: 0,
      percent: 100,
      weight: 1,
      time: '2026-01-01T00:00:00'
    })
    expect(post.reblogged_by).toHaveLength(50)
    expect(trimPost({ ...POST, is_paidout: undefined }).is_paidout).toBeNull()
  })
})
