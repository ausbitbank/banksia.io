import { describe, expect, it } from 'vitest'
import {
  CURATION_SHARE,
  buildCurationTimeline,
  buildCurationTracker,
  estimatePendingCuration,
  isPendingPost,
  normalizeCurationReward,
  summarizeCurationRewards
} from '../../src/services/curationRewards'

const DAY_MS = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 0, 1, 12, 0, 0)

const globalProps = {
  total_vesting_fund_hive: '200000000.000 HIVE',
  total_vesting_shares: '400000000000.000000 VESTS'
}

const account = {
  name: 'alice',
  vesting_shares: '4000000.000000 VESTS'
}

function chainTime (at) {
  return new Date(at).toISOString().replace('T', ' ').replace('Z', '')
}

function reward (index, at, vests = '1000000.000000', author = 'bob', permlink = 'post-1') {
  return [index, {
    op: ['curation_reward', {
      curator: 'alice',
      reward: vests + ' VESTS',
      author,
      permlink
    }],
    timestamp: chainTime(at),
    trx_id: 'tx' + index,
    block: 100 + index
  }]
}

function pendingPost (overrides = {}) {
  return {
    author: 'carol',
    permlink: 'post-2',
    title: 'A still-maturing post',
    pending_payout_value: '10.000 HBD',
    is_paidout: false,
    created: chainTime(NOW - 2 * DAY_MS),
    active_votes: [
      { voter: 'alice', rshares: 1000 },
      { voter: 'bob', rshares: 1000 }
    ],
    ...overrides
  }
}

describe('curation rewards', () => {
  it('normalizes a curation_reward row into VESTS, HP and USD', () => {
    const row = normalizeCurationReward(reward(1, NOW, '1000000.000000'), {
      globalProps,
      hiveUsd: 0.5
    })

    expect(row).toMatchObject({
      curator: 'alice',
      author: 'bob',
      permlink: 'post-1',
      target: 'bob/post-1',
      rewardVests: 1000000,
      rewardHp: 500,
      rewardUsd: 250,
      trxId: 'tx1'
    })
    expect(row.timestamp).toBe(NOW)
  })

  it('ignores other operations and rows without a rewarded post', () => {
    expect(normalizeCurationReward([1, { op: ['author_reward', {}], timestamp: chainTime(NOW) }])).toBeNull()
    expect(normalizeCurationReward([1, {
      op: ['curation_reward', { curator: 'alice', reward: '1.000000 VESTS' }],
      timestamp: chainTime(NOW)
    }])).toBeNull()
  })

  it('accepts the legacy comment_author/comment_permlink shape', () => {
    const row = normalizeCurationReward([1, {
      op: ['curation_reward', {
        curator: 'alice',
        reward: '1000000.000000 VESTS',
        comment_author: 'bob',
        comment_permlink: 'post-1'
      }],
      timestamp: chainTime(NOW)
    }], { globalProps, hiveUsd: 0.5 })

    expect(row).toMatchObject({ author: 'bob', permlink: 'post-1', target: 'bob/post-1' })
  })

  it('summarizes rewards without counting the same post twice', () => {
    const rows = [
      normalizeCurationReward(reward(1, NOW, '1000000.000000'), { globalProps, hiveUsd: 0.5 }),
      normalizeCurationReward(reward(2, NOW - DAY_MS, '2000000.000000'), { globalProps, hiveUsd: 0.5 })
    ]

    expect(summarizeCurationRewards(rows, { hiveUsd: 0.5 })).toMatchObject({
      count: 2,
      posts: 1,
      rewardVests: 3000000,
      rewardHp: 1500,
      rewardUsd: 750
    })
  })

  it('detects posts inside the payout window', () => {
    expect(isPendingPost(pendingPost())).toBe(true)
    expect(isPendingPost({ pending_payout_value: '0.000 HBD' })).toBe(false)
    expect(isPendingPost({ pending_payout_value: '5.000 HBD', is_paidout: true })).toBe(false)
    expect(isPendingPost({ pending_payout_value: '0.000 HBD', is_paidout: false })).toBe(true)
    expect(isPendingPost(null)).toBe(false)
  })

  it('estimates the curator share from active rshares and the curator split', () => {
    const estimate = estimatePendingCuration(pendingPost(), {
      username: 'alice',
      hiveUsd: 0.5,
      now: NOW
    })

    expect(estimate).toMatchObject({
      pendingHbd: 10,
      share: 0.5,
      estimateUsd: 2.5,
      estimateHp: 5,
      ownRshares: 1000,
      totalRshares: 2000
    })
    expect(CURATION_SHARE).toBe(0.5)
  })

  it('ignores a pending payout from outside the payout window', () => {
    const stale = pendingPost({ created: chainTime(NOW - 8 * DAY_MS) })
    expect(estimatePendingCuration(stale, { username: 'alice', hiveUsd: 0.5, now: NOW })).toBeNull()
  })

  it('falls back to the vote value when active rshares are unavailable', () => {
    const estimate = estimatePendingCuration(pendingPost({ active_votes: [] }), {
      username: 'alice',
      hiveUsd: 0.5,
      now: NOW,
      vote: { valueUsd: 4 }
    })

    expect(estimate).toMatchObject({
      pendingHbd: 10,
      estimateUsd: 2,
      estimateHp: 4
    })
  })

  it('combines finalized rewards with pending estimates for the tracker', () => {
    const tracker = buildCurationTracker({
      rewards: [reward(1, NOW - DAY_MS, '1000000.000000', 'bob', 'post-1')],
      votes: [
        { target: 'bob/post-1', voter: 'alice', valueUsd: 3 },
        { target: 'carol/post-2', voter: 'alice', valueUsd: 3 }
      ],
      targetPosts: {
        'bob/post-1': { title: 'Finalized post', created: chainTime(NOW - 5 * DAY_MS) },
        'carol/post-2': pendingPost()
      },
      globalProps,
      hiveUsd: 0.5,
      account,
      now: NOW,
      windowDays: 30
    })

    expect(tracker.finalized).toMatchObject({ count: 1, posts: 1, rewardHp: 500, rewardUsd: 250 })
    expect(tracker.pending).toMatchObject({ count: 1, estimateHp: 5, estimateUsd: 2.5, candidates: 1, sampled: 1, complete: true })
    expect(tracker.totalHp).toBe(505)
    expect(tracker.totalUsd).toBe(252.5)
    expect(tracker.topPosts.map(post => post.target)).toEqual(['bob/post-1', 'carol/post-2'])
    expect(tracker.topPosts[1].pending).toBe(true)
    // 500 HP over 30 days on 2,000 HP effective.
    expect(tracker.apr).toBeCloseTo(304.17, 2)
    expect(tracker.hasData).toBe(true)
  })

  it('counts maturing vote targets separately from the sampled posts', () => {
    const tracker = buildCurationTracker({
      votes: [
        { target: 'carol/post-2', time: NOW - DAY_MS },
        { target: 'dave/post-3', time: NOW - DAY_MS },
        { target: 'erin/post-old', time: NOW - 10 * DAY_MS }
      ],
      targetPosts: { 'carol/post-2': pendingPost() },
      globalProps,
      hiveUsd: 0.5,
      account,
      now: NOW,
      windowDays: 30
    })

    expect(tracker.pending).toMatchObject({
      count: 1,
      sampled: 1,
      candidates: 2,
      complete: false
    })
  })

  it('excludes rewards outside the requested window', () => {    const tracker = buildCurationTracker({
      rewards: [
        reward(1, NOW - DAY_MS),
        reward(2, NOW - 40 * DAY_MS, '1000000.000000', 'bob', 'post-old')
      ],
      globalProps,
      hiveUsd: 0.5,
      now: NOW,
      windowDays: 30
    })

    expect(tracker.rewards).toHaveLength(1)
    expect(tracker.finalized.rewardHp).toBe(500)
  })

  it('builds a fixed-width daily timeline and ignores rewards outside it', () => {
    const rows = [
      normalizeCurationReward(reward(1, NOW, '1000000.000000'), { globalProps, hiveUsd: 0.5 }),
      normalizeCurationReward(reward(2, NOW - 10 * DAY_MS), { globalProps, hiveUsd: 0.5 })
    ]
    const timeline = buildCurationTimeline(rows, { days: 7, now: NOW })

    expect(timeline.buckets).toHaveLength(7)
    expect(timeline.totalHp).toBe(500)
    expect(timeline.maxHp).toBe(500)
    expect(timeline.totalUsd).toBe(250)
    expect(timeline.totalCount).toBe(1)
  })
})
