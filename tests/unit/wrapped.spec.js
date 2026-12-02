import { describe, expect, it } from 'vitest'
import {
  buildWrappedSummary,
  fetchWrappedSummary,
  normalizeWrappedYear,
  wrappedSeasonYear,
  wrappedWindow
} from '../../src/services/wrapped'
import { buildWrappedCardModel } from '../../src/services/wrappedCard'

const GLOBAL_PROPS = {
  total_vesting_shares: '1000.000000 VESTS',
  total_vesting_fund_hive: '500.000 HIVE'
}

function post (overrides = {}) {
  return {
    author: 'alice',
    permlink: 'post-' + Math.random().toString(36).slice(2),
    title: 'A post',
    created: '2026-06-01T10:00:00',
    json_metadata: { tags: [] },
    stats: { total_votes: 0, flag_weight: 0 },
    pending_payout_value: '0.000 HBD',
    children: 0,
    ...overrides
  }
}

function operation (index, type, data, timestamp = '2026-06-01T10:00:00') {
  return [index, { op: [type, data], timestamp }]
}

describe('wrapped year windows', () => {
  it('normalises a year and builds a UTC half-open window', () => {
    expect(normalizeWrappedYear('2026')).toBe(2026)
    expect(wrappedWindow(2026)).toEqual({
      year: 2026,
      start: Date.UTC(2026, 0, 1),
      end: Date.UTC(2027, 0, 1)
    })
  })

  it('falls back to the current year and points January at the previous season', () => {
    const now = Date.UTC(2027, 0, 10)
    expect(normalizeWrappedYear('not-a-year', now)).toBe(2027)
    expect(wrappedSeasonYear(now)).toBe(2026)
    expect(wrappedSeasonYear(Date.UTC(2026, 11, 3))).toBe(2026)
  })
})

describe('buildWrappedSummary', () => {
  it('keeps the year, finds the first and last post, and counts tags', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      posts: [
        post({ permlink: 'older', title: 'Older', created: '2025-12-31T23:00:00', json_metadata: { tags: ['old'] } }),
        post({ permlink: 'middle', title: 'Middle', created: '2026-03-01T10:00:00', json_metadata: { tags: ['hive-123', 'photography', 'hive'] } }),
        post({ permlink: 'first', title: 'First', created: '2026-01-02T10:00:00', json_metadata: { tags: ['photography', 'build'] } }),
        post({ permlink: 'last', title: 'Last', created: '2026-11-30T10:00:00', json_metadata: { tags: ['photography', 'build'] } })
      ]
    })

    expect(summary.year).toBe(2026)
    expect(summary.posts.count).toBe(3)
    expect(summary.posts.first.title).toBe('First')
    expect(summary.posts.last.title).toBe('Last')
    expect(summary.tags).toEqual([
      { tag: 'photography', count: 3 },
      { tag: 'build', count: 2 },
      { tag: 'hive', count: 1 }
    ])
  })

  it('counts who was replied to most and ignores posts and self-replies', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      history: [
        operation(1, 'comment', { author: 'alice', parent_author: '', permlink: 'post' }),
        operation(2, 'comment', { author: 'alice', parent_author: 'bob', permlink: 'r1' }),
        operation(3, 'comment', { author: 'alice', parent_author: 'bob', permlink: 'r2' }),
        operation(4, 'comment', { author: 'alice', parent_author: 'carol', permlink: 'r3' }),
        operation(5, 'comment', { author: 'alice', parent_author: 'alice', permlink: 'r4' }),
        operation(6, 'comment', { author: 'alice', parent_author: 'dave', permlink: 'old' }, '2025-12-31T23:00:00')
      ]
    })

    expect(summary.replies.count).toBe(4)
    expect(summary.replies.top).toEqual({ account: 'bob', count: 2 })
  })

  it('picks the most-discussed post by comment count', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      posts: [
        post({ permlink: 'quiet', title: 'Quiet', children: 2 }),
        post({ permlink: 'busy', title: 'Busy', children: 9 }),
        post({ permlink: 'silent', title: 'Silent', children: 0 })
      ]
    })

    expect(summary.discussed.title).toBe('Busy')
    expect(summary.discussed.comments).toBe(9)
  })

  it('has no most-discussed post when nothing received a reply', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      posts: [post({ permlink: 'quiet', title: 'Quiet', children: 0 })]
    })

    expect(summary.discussed).toBeNull()
  })

  it('uses the most-discussed post on the share card', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      posts: [post({ permlink: 'busy', title: 'Busy', children: 9 })]
    })
    const model = buildWrappedCardModel({ account: { name: 'alice' }, summary })
    const stat = model.stats.find(item => item.label === 'MOST DISCUSSED')

    expect(stat.value).toBe('9 replies')
    expect(stat.detail).toBe('Busy')
  })

  it('turns rewards and power activity into HP growth', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      globalProps: GLOBAL_PROPS,
      history: [
        operation(1, 'author_reward', { vesting_payout: '100.000000 VESTS' }),
        operation(2, 'curation_reward', { reward: '20.000000 VESTS' }),
        operation(3, 'comment_benefactor_reward', { reward: '10.000000 VESTS' }),
        operation(4, 'transfer_to_vesting', { amount: '25.000 HIVE' }),
        operation(5, 'fill_vesting_withdraw', { deposited: '5.000 HIVE' }),
        operation(6, 'author_reward', { vesting_payout: '999.000000 VESTS' }, '2025-12-31T23:00:00')
      ]
    })

    expect(summary.hp.author).toBe(50)
    expect(summary.hp.curation).toBe(10)
    expect(summary.hp.benefactor).toBe(5)
    expect(summary.hp.rewards).toBe(65)
    expect(summary.hp.poweredUp).toBe(25)
    expect(summary.hp.poweredDown).toBe(5)
    expect(summary.hp.grown).toBe(90)
  })

  it('picks the post with the heaviest downvote signal', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      posts: [
        post({
          permlink: 'mild',
          title: 'Mild',
          stats: { total_votes: 4, flag_weight: 50 },
          active_votes: [{ voter: 'a', rshares: '10', percent: 10000 }, { voter: 'b', rshares: '-1', percent: -10000 }]
        }),
        post({
          permlink: 'heated',
          title: 'Heated',
          stats: { total_votes: 9, flag_weight: 800 },
          active_votes: [{ voter: 'a', rshares: '10', percent: 10000 }, { voter: 'b', rshares: '-5', percent: -10000 }]
        })
      ]
    })

    expect(summary.controversial.title).toBe('Heated')
    expect(summary.controversial.downvotes).toBe(1)
    expect(summary.controversial.upvotes).toBe(1)
    expect(summary.controversial.flagWeight).toBe(800)
  })
})

describe('fetchWrappedSummary', () => {
  it('combines injected account, posts and history reads', async () => {
    const result = await fetchWrappedSummary('Alice', 2026, {
      fetchAccountFn: async () => ({ name: 'alice', created: '2017-01-01T00:00:00' }),
      fetchGlobalPropsFn: async () => GLOBAL_PROPS,
      fetchPostsFn: async () => ({
        posts: [post({ permlink: 'one', title: 'One', json_metadata: { tags: ['hive'] } })],
        truncated: false
      }),
      fetchHistoryFn: async () => ({
        rows: [operation(1, 'comment', { author: 'alice', parent_author: 'bob', permlink: 'r' })],
        truncated: false
      })
    })

    expect(result.account.name).toBe('alice')
    expect(result.summary.author).toBe('alice')
    expect(result.summary.posts.count).toBe(1)
    expect(result.summary.replies.top.account).toBe('bob')
  })
})
