import { describe, expect, it } from 'vitest'
import {
  buildWrappedArchetype,
  buildWrappedSummary,
  countWords,
  fetchWrappedSummary,
  normalizeWrappedYear,
  wrappedSeasonYear,
  wrappedWindow
} from '../../src/services/wrapped'
import { buildWrappedCardModel, renderWrappedStoryBlob } from '../../src/services/wrappedCard'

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

  it('fails cleanly when the browser cannot render a story canvas', async () => {
    await expect(renderWrappedStoryBlob(buildWrappedCardModel({
      account: { name: 'alice' },
      summary: buildWrappedSummary({ year: 2026, account: { name: 'alice' }, globalProps: GLOBAL_PROPS })
    }))).rejects.toThrow('This browser cannot render the Wrapped card.')
  })

  it('surfaces archetype, community and booster on the share card', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      globalProps: GLOBAL_PROPS,
      posts: [
        post({
          permlink: 'boosted',
          community: 'hive-139531',
          pending_payout_value: '10.000 HBD',
          active_votes: [{ voter: 'bob', rshares: 100 }]
        })
      ],
      history: [
        operation(1, 'comment', { author: 'alice', parent_author: 'bob', body: 'hi' })
      ]
    })
    const model = buildWrappedCardModel({ account: { name: 'alice' }, summary })

    expect(model.archetypeTitle).toBeTruthy()
    expect(model.leadLine).toContain('1 post')
    expect(model.stats.find(item => item.label === 'TOP COMMUNITY').value).toBe('hive-139531')
    expect(model.stats.find(item => item.label === 'TOP BOOSTER').value).toBe('@bob')
    expect(model.stats.find(item => item.label === 'POSTS')).toMatchObject({ value: '1', detail: '1 words' })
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
        operation(5, 'fill_vesting_withdraw', { from_account: 'alice', to_account: 'alice', deposited: '5.000 HIVE' }),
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

  it('only counts the account’s own power-downs and converts VESTS routes to HP', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      globalProps: GLOBAL_PROPS,
      history: [
        operation(1, 'fill_vesting_withdraw', {
          from_account: 'alice',
          to_account: 'alice',
          deposited: '5.000 HIVE',
          withdrawn: '10.000000 VESTS'
        }),
        operation(2, 'fill_vesting_withdraw', {
          from_account: 'bob',
          to_account: 'alice',
          deposited: '7400000.000000 VESTS',
          withdrawn: '7400000.000000 VESTS'
        }),
        operation(3, 'fill_vesting_withdraw', {
          from_account: 'carol',
          to_account: 'alice',
          deposited: '999.000 HIVE',
          withdrawn: '1998.000000 VESTS'
        }),
        operation(4, 'fill_vesting_withdraw', {
          from_account: 'alice',
          to_account: 'carol',
          deposited: '20.000000 VESTS',
          withdrawn: '20.000000 VESTS'
        })
      ]
    })

    expect(summary.hp.poweredDown).toBe(15)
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

  it('counts words in posts and authored comments, ignoring received comments', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      posts: [
        post({
          permlink: 'words',
          body: 'Hello world [a link](https://example.com/x) ![alt text](https://example.com/i.png) <b>bold</b>'
        })
      ],
      history: [
        operation(1, 'comment', { author: 'alice', parent_author: 'bob', body: 'nice one' }),
        operation(2, 'comment', { author: 'bob', parent_author: 'alice', body: 'ignored received words here' })
      ]
    })

    expect(countWords('Hello world [a link](https://example.com/x) ![alt](x) <b>bold</b>')).toBe(5)
    expect(summary.words.posts).toBe(5)
    expect(summary.words.comments).toBe(2)
    expect(summary.words.total).toBe(7)
    expect(summary.words.averagePerPost).toBe(5)
  })

  it('separates comments written from comments received and ranks top commenters', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      history: [
        operation(1, 'comment', { author: 'alice', parent_author: 'bob', body: 'hi' }),
        operation(2, 'comment', { author: 'bob', parent_author: 'alice', body: 'thanks' }),
        operation(3, 'comment', { author: 'bob', parent_author: 'alice', body: 'again' }),
        operation(4, 'comment', { author: 'carol', parent_author: 'alice', body: 'hey' })
      ]
    })

    expect(summary.replies.count).toBe(1)
    expect(summary.replies.top).toEqual({ account: 'bob', count: 1 })
    expect(summary.replies.received).toBe(3)
    expect(summary.replies.topCommenters).toEqual([
      { account: 'bob', count: 2 },
      { account: 'carol', count: 1 }
    ])
    expect(summary.replies.distinctPartners).toBe(1)
  })

  it('ignores short-form containers when ranking conversation partners', () => {
    const containers = ['peak.snaps', 'peakd.snaps', 'ecency.waves', 'liketu.moments']
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      history: [
        ...containers.map((parent, index) => (
          operation(index + 1, 'comment', { author: 'alice', parent_author: parent, body: 'a short post' })
        )),
        operation(10, 'comment', { author: 'alice', parent_author: 'bob', body: 'reply to bob' }),
        operation(11, 'comment', { author: 'alice', parent_author: 'carol', body: 'reply to carol' }),
        operation(12, 'comment', { author: 'alice', parent_author: 'carol', body: 'again to carol' }),
        operation(13, 'comment', { author: 'dave', parent_author: 'alice', body: 'reply to alice' })
      ]
    })

    expect(summary.replies.top).toEqual({ account: 'carol', count: 2 })
    expect(summary.replies.topPartners).toEqual([
      { account: 'carol', count: 2 },
      { account: 'bob', count: 1 }
    ])
    expect(summary.replies.distinctPartners).toBe(2)
    expect(summary.replies.topCommenters).toEqual([{ account: 'dave', count: 1 }])
  })

  it('builds monthly rhythm, active days, longest streak and peak writing time', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      posts: [
        post({ permlink: 'jan1', created: '2026-01-01T10:00:00' }),
        post({ permlink: 'jan2', created: '2026-01-02T10:00:00' }),
        post({ permlink: 'jan3', created: '2026-01-03T10:00:00' }),
        post({ permlink: 'jan5', created: '2026-01-05T10:00:00' }),
        post({ permlink: 'mar1', created: '2026-03-04T15:00:00' })
      ],
      history: [
        operation(1, 'comment', { author: 'alice', parent_author: 'bob', body: 'on the second' }, '2026-01-02T10:30:00')
      ]
    })

    expect(summary.rhythm.activeDays).toBe(5)
    expect(summary.rhythm.longestStreak).toEqual({ days: 3, start: '2026-01-01', end: '2026-01-03' })
    expect(summary.rhythm.monthly[0]).toMatchObject({ month: 1, label: 'Jan', posts: 4, comments: 1 })
    expect(summary.rhythm.monthly[2]).toMatchObject({ month: 3, label: 'Mar', posts: 1, comments: 0 })
    expect(summary.rhythm.busiestMonth).toMatchObject({ month: 1, label: 'Jan', total: 5, posts: 4, comments: 1 })
    expect(summary.rhythm.peakHour).toEqual({ hour: 10, count: 5 })
    expect(summary.rhythm.peakPeriod).toMatchObject({ id: 'early', label: 'Early bird' })
  })

  it('ranks communities by posts and ignores plain tags', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      posts: [
        post({ permlink: 'c1', community: 'hive-139531', category: 'hive-139531' }),
        post({ permlink: 'c2', community: 'hive-139531', category: 'hive-139531' }),
        post({ permlink: 'tag', category: 'dev' }),
        post({ permlink: 'cat', category: 'hive-123' })
      ]
    })

    expect(summary.communities).toEqual([
      { id: 'hive-139531', count: 2 },
      { id: 'hive-123', count: 1 }
    ])
    expect(summary.communitiesTotal).toBe(2)
  })

  it('ranks top boosters from active votes and excludes self votes', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      posts: [
        post({
          permlink: 'boosted',
          pending_payout_value: '10.000 HBD',
          active_votes: [
            { voter: 'bob', rshares: 100 },
            { voter: 'carol', rshares: 300 },
            { voter: 'alice', rshares: 500 },
            { voter: 'flag', rshares: -50 }
          ]
        })
      ]
    })

    expect(summary.supporters.totalVotes).toBe(2)
    expect(summary.supporters.distinct).toBe(2)
    expect(summary.supporters.top.map(row => row.account)).toEqual(['carol', 'bob'])
    expect(summary.supporters.top[0].estimatedHbd).toBe(1.67)
    expect(summary.supporters.top[1].estimatedHbd).toBe(0.56)
  })

  it('splits HBD, HIVE and HP reward payouts including benefactor vesting payouts', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      globalProps: GLOBAL_PROPS,
      history: [
        operation(1, 'author_reward', {
          hbd_payout: '2.000 HBD',
          hive_payout: '3.000 HIVE',
          vesting_payout: '100.000000 VESTS'
        }),
        operation(2, 'comment_benefactor_reward', {
          hbd_payout: '1.000 HBD',
          hive_payout: '2.000 HIVE',
          vesting_payout: '10.000000 VESTS'
        })
      ]
    })

    expect(summary.hp.author).toBe(50)
    expect(summary.hp.benefactor).toBe(5)
    expect(summary.hp.hbd).toBe(3)
    expect(summary.hp.hive).toBe(5)
    expect(summary.hp.authorHbd).toBe(2)
    expect(summary.hp.authorHive).toBe(3)
    expect(summary.hp.benefactorHbd).toBe(1)
    expect(summary.hp.benefactorHive).toBe(2)
    expect(summary.hp.grown).toBe(55)
  })

  it('tallies votes cast, top curated authors and governance actions', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      votes: [
        operation(1, 'vote', { voter: 'alice', author: 'bob', weight: 10000 }, '2026-02-01T10:00:00'),
        operation(2, 'vote', { voter: 'alice', author: 'bob', weight: 10000 }, '2026-02-02T10:00:00'),
        operation(3, 'vote', { voter: 'alice', author: 'carol', weight: -10000 }, '2026-02-03T10:00:00'),
        operation(4, 'vote', { voter: 'dave', author: 'alice', weight: 10000 }, '2026-02-04T10:00:00'),
        operation(5, 'vote', { voter: 'alice', author: 'alice', weight: 10000 }, '2026-02-05T10:00:00'),
        operation(6, 'vote', { voter: 'alice', author: 'old', weight: 10000 }, '2025-12-31T23:00:00')
      ],
      history: [
        operation(1, 'account_witness_vote', { account: 'alice', witness: 'w1', approve: true }),
        operation(2, 'account_witness_vote', { account: 'alice', witness: 'w2', approve: true }),
        operation(3, 'account_witness_vote', { account: 'alice', witness: 'w3', approve: false }),
        operation(4, 'update_proposal_votes', { voter: 'alice', proposal_ids: [1, 2], approve: true }),
        operation(5, 'update_proposal_votes', { voter: 'alice', proposal_ids: [3], approve: false })
      ]
    })

    expect(summary.votes).toMatchObject({
      cast: 4,
      upvotes: 3,
      downvotes: 1,
      distinctAuthors: 2,
      truncated: false,
      available: true
    })
    expect(summary.votes.top).toEqual([
      { account: 'bob', count: 2 },
      { account: 'carol', count: 1 }
    ])
    expect(summary.rhythm.monthly[1].votes).toBe(4)
    expect(summary.governance).toEqual({ witnessVotes: 2, proposalVotes: 2 })
  })

  it('flags votes as unavailable when the vote history read failed', () => {
    const summary = buildWrappedSummary({
      year: 2026,
      account: { name: 'alice' },
      posts: [post({ permlink: 'one' })],
      votesAvailable: false,
      votesTruncated: true
    })

    expect(summary.votes.available).toBe(false)
    expect(summary.votes.truncated).toBe(true)
    expect(summary.votes.cast).toBe(0)
  })
})

describe('buildWrappedArchetype', () => {
  const baseSummary = () => ({
    posts: { count: 1 },
    replies: { count: 0, received: 0, distinctPartners: 0 },
    words: { posts: 20, averagePerPost: 20 },
    communitiesTotal: 0,
    votes: { cast: 0 },
    hp: { curation: 0 }
  })

  it('returns null when there is no activity', () => {
    expect(buildWrappedArchetype({
      summary: { posts: { count: 0 }, replies: { count: 0 }, votes: { cast: 0 }, hp: { curation: 0 } },
      window: wrappedWindow(2026)
    })).toBeNull()
  })

  it('awards each archetype from its dominant trait', () => {
    const window = wrappedWindow(2026)
    const storyteller = baseSummary()
    storyteller.words = { posts: 10000, averagePerPost: 1000 }
    expect(buildWrappedArchetype({ summary: storyteller, window }).title).toBe('The Storyteller')

    const conversationalist = baseSummary()
    conversationalist.posts = { count: 5 }
    conversationalist.replies = { count: 30, received: 20, distinctPartners: 0 }
    expect(buildWrappedArchetype({ summary: conversationalist, window }).title).toBe('The Conversationalist')

    const curator = baseSummary()
    curator.votes = { cast: 1500 }
    curator.hp = { curation: 1000 }
    expect(buildWrappedArchetype({ summary: curator, window }).title).toBe('The Curator')

    const community = baseSummary()
    community.communitiesTotal = 5
    community.replies = { count: 0, received: 0, distinctPartners: 16 }
    expect(buildWrappedArchetype({ summary: community, window }).title).toBe('The Community Pillar')

    const newcomer = baseSummary()
    newcomer.posts = { count: 1 }
    newcomer.words = { posts: 10, averagePerPost: 10 }
    expect(buildWrappedArchetype({
      summary: newcomer,
      account: { created: '2026-05-01T00:00:00' },
      window
    }).title).toBe('The Newcomer')
  })

  it('keeps archetypes distinct for realistic activity mixes', () => {
    const window = wrappedWindow(2026)

    const storyteller = baseSummary()
    storyteller.posts = { count: 12 }
    storyteller.replies = { count: 5, received: 10, distinctPartners: 2 }
    storyteller.words = { posts: 18000, averagePerPost: 1500 }
    storyteller.communitiesTotal = 1
    storyteller.votes = { cast: 50 }
    storyteller.hp = { curation: 10 }
    expect(buildWrappedArchetype({ summary: storyteller, window }).title).toBe('The Storyteller')

    const conversationalist = baseSummary()
    conversationalist.posts = { count: 10 }
    conversationalist.replies = { count: 77, received: 118, distinctPartners: 30 }
    conversationalist.words = { posts: 22668, averagePerPost: 2267 }
    conversationalist.communitiesTotal = 1
    conversationalist.votes = { cast: 120 }
    conversationalist.hp = { curation: 20 }
    expect(buildWrappedArchetype({ summary: conversationalist, window }).title).toBe('The Conversationalist')

    const curator = baseSummary()
    curator.posts = { count: 5 }
    curator.replies = { count: 12, received: 20, distinctPartners: 4 }
    curator.words = { posts: 2000, averagePerPost: 400 }
    curator.communitiesTotal = 2
    curator.votes = { cast: 6000 }
    curator.hp = { curation: 25000 }
    expect(buildWrappedArchetype({ summary: curator, window }).title).toBe('The Curator')

    const community = baseSummary()
    community.posts = { count: 15 }
    community.replies = { count: 30, received: 50, distinctPartners: 12 }
    community.words = { posts: 3000, averagePerPost: 200 }
    community.communitiesTotal = 4
    community.votes = { cast: 100 }
    community.hp = { curation: 20 }
    expect(buildWrappedArchetype({ summary: community, window }).title).toBe('The Community Pillar')

    const newcomer = baseSummary()
    newcomer.posts = { count: 10 }
    newcomer.replies = { count: 20, received: 30, distinctPartners: 5 }
    newcomer.words = { posts: 20000, averagePerPost: 2000 }
    newcomer.communitiesTotal = 2
    newcomer.votes = { cast: 100 }
    newcomer.hp = { curation: 20 }
    expect(buildWrappedArchetype({
      summary: newcomer,
      account: { created: '2026-05-01T00:00:00' },
      window
    }).title).toBe('The Newcomer')
  })

  it('separates heavy accounts by their strongest trait instead of saturating one', () => {
    const window = wrappedWindow(2026)

    // A long-time account that writes, replies and curates heavily. Curation
    // should not saturate and hide a much stronger conversational year.
    const conversationalist = baseSummary()
    conversationalist.posts = { count: 10 }
    conversationalist.replies = { count: 78, received: 119, distinctPartners: 26 }
    conversationalist.words = { posts: 16970, averagePerPost: 1697 }
    conversationalist.communitiesTotal = 1
    conversationalist.votes = { cast: 5038 }
    conversationalist.hp = { curation: 3621 }
    expect(buildWrappedArchetype({ summary: conversationalist, window }).title).toBe('The Conversationalist')

    // A major curation account with a small posting footprint.
    const curator = baseSummary()
    curator.posts = { count: 5 }
    curator.replies = { count: 3, received: 112, distinctPartners: 1 }
    curator.words = { posts: 2265, averagePerPost: 453 }
    curator.communitiesTotal = 2
    curator.votes = { cast: 3638 }
    curator.hp = { curation: 19069 }
    expect(buildWrappedArchetype({ summary: curator, window }).title).toBe('The Curator')

    // A prolific writer that also curates heavily; writing breaks the tie.
    const storyteller = baseSummary()
    storyteller.posts = { count: 130 }
    storyteller.replies = { count: 378, received: 1328, distinctPartners: 137 }
    storyteller.words = { posts: 100761, averagePerPost: 775 }
    storyteller.communitiesTotal = 2
    storyteller.votes = { cast: 19164 }
    storyteller.hp = { curation: 137323 }
    expect(buildWrappedArchetype({ summary: storyteller, window }).title).toBe('The Storyteller')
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
      }),
      fetchVotesFn: async () => ({ rows: [], truncated: false }),
      fetchCommunityFn: async () => null
    })

    expect(result.account.name).toBe('alice')
    expect(result.summary.author).toBe('alice')
    expect(result.summary.posts.count).toBe(1)
    expect(result.summary.replies.top.account).toBe('bob')
    expect(result.summary.votes.available).toBe(true)
  })

  it('resolves top community titles and falls back to the id on failure', async () => {
    const result = await fetchWrappedSummary('Alice', 2026, {
      fetchAccountFn: async () => ({ name: 'alice', created: '2017-01-01T00:00:00' }),
      fetchGlobalPropsFn: async () => GLOBAL_PROPS,
      fetchPostsFn: async () => ({
        posts: [
          post({ permlink: 'one', community: 'hive-139531' }),
          post({ permlink: 'two', community: 'hive-123' }),
          post({ permlink: 'three', community: 'hive-123' })
        ],
        truncated: false
      }),
      fetchHistoryFn: async () => ({ rows: [], truncated: false }),
      fetchVotesFn: async () => ({ rows: [], truncated: false }),
      fetchCommunityFn: async (name) => {
        if (name === 'hive-139531') return { name, title: 'HiveDevs' }
        throw new Error('community fetch failed')
      }
    })

    expect(result.summary.communities).toEqual([
      { id: 'hive-123', count: 2 },
      { id: 'hive-139531', count: 1, title: 'HiveDevs' }
    ])
  })
})
