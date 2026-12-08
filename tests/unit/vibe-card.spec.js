import { describe, expect, it } from 'vitest'
import {
  buildVibeCardModel,
  drawVibeCard,
  vibeAccountAge,
  vibeTopPosts
} from '../../src/services/vibeCard'
import { SHARE_NETWORKS, shareIntentUrl } from '../../src/services/shareCard'

function post (overrides = {}) {
  return {
    author: 'alice',
    permlink: 'post',
    title: 'A post',
    created: '2026-06-01T10:00:00',
    pending_payout_value: '1.000 HBD',
    children: 0,
    stats: { total_votes: 2 },
    ...overrides
  }
}

function fakeContext () {
  const measurements = []
  const fills = []
  return {
    font: '',
    measurements,
    fills,
    clearRect () {},
    fillRect () {},
    save () {},
    restore () {},
    beginPath () {},
    arc () {},
    fill () {},
    stroke () {},
    moveTo () {},
    lineTo () {},
    quadraticCurveTo () {},
    closePath () {},
    fillText (text) { fills.push({ font: this.font, text }) },
    measureText (text) {
      measurements.push({ font: this.font, text })
      const size = Number((this.font.match(/(\d+)px/) || [])[1]) || 10
      return { width: String(text).length * size * 0.5 }
    }
  }
}

describe('vibeAccountAge', () => {
  it('keeps the join year and the "still here since" line', () => {
    const age = vibeAccountAge(
      { created: '2017-05-01T00:00:00' },
      Date.UTC(2026, 11, 3)
    )
    expect(age.joinYear).toBe(2017)
    expect(age.stillHere).toBe('Still here since 2017')
    expect(age.label).toContain('years on Hive')
  })

  it('explains an account created this year', () => {
    const age = vibeAccountAge(
      { created: '2026-02-01T00:00:00' },
      Date.UTC(2026, 11, 3)
    )
    expect(age.stillHere).toBe('Joined Hive in 2026')
    expect(age.label).toContain('February 2026')
  })
})

describe('vibeTopPosts', () => {
  it('excludes comments and ranks by payout', () => {
    const rows = vibeTopPosts([
      post({ permlink: 'small', title: 'Small', pending_payout_value: '1.000 HBD' }),
      post({ permlink: 'big', title: 'Big', pending_payout_value: '20.000 HBD' }),
      post({ permlink: 'comment', title: 'A comment', parent_author: 'bob', pending_payout_value: '50.000 HBD' }),
      post({ permlink: 'mid', title: 'Mid', pending_payout_value: '8.000 HBD' })
    ])

    expect(rows.map(row => row.permlink)).toEqual(['big', 'mid', 'small'])
    expect(rows[0].payoutHbd).toBe(20)
  })
})

describe('buildVibeCardModel', () => {
  it('includes badges, follow counts and the accent from the profile skin', () => {
    const model = buildVibeCardModel({
      account: { name: 'Alice', created: '2017-05-01T00:00:00' },
      theme: { tokens: { primary: '#123abc' } },
      followCount: { follower_count: 1284, following_count: 412 },
      topPosts: [post({ permlink: 'one', title: 'One', pending_payout_value: '4.000 HBD' })],
      badges: [
        { title: 'HiveBuzz level 8' },
        { title: 'PeakD badge' },
        { title: 'Another badge' },
        { title: 'Fourth badge' },
        { title: 'Hidden badge' }
      ],
      now: Date.UTC(2026, 11, 3)
    })

    expect(model.author).toBe('alice')
    expect(model.name).toBe('@alice')
    expect(model.accent).toBe('#123abc')
    expect(model.followersLabel).toBe('1,284')
    expect(model.followingLabel).toBe('412')
    expect(model.stillHere).toBe('Still here since 2017')
    expect(model.badges).toEqual(['HiveBuzz level 8', 'PeakD badge', 'Another badge', 'Fourth badge'])
    expect(model.badgeOverflow).toBe(1)
    expect(model.footer).toBe('banksia.io/@alice')
  })

  it('adds level context and counts to badge labels', () => {
    const model = buildVibeCardModel({
      badges: [
        { source: 'hivebuzz', title: 'Level 4', metric: 'level', value: 4 },
        { source: 'hivebuzz', title: 'Upvotes', metric: 'upvotes', value: 90631 },
        { source: 'hivebuzz', title: 'Rewards', metric: 'payout', value: 13148, unit: 'HP' }
      ]
    })

    expect(model.badges).toEqual(['HiveBuzz Level 4', 'Upvotes 90.6K', 'Rewards 13.1K HP'])
  })
})

describe('drawVibeCard', () => {
  it('draws the name, stats, posts and footer', () => {
    const model = buildVibeCardModel({
      account: { name: 'alice', created: '2017-05-01T00:00:00' },
      followCount: { follower_count: 10, following_count: 5 },
      topPosts: [post({ title: 'A very long post title about Hive and the people on it' })],
      badges: [{ title: 'HiveBuzz level 8' }],
      now: Date.UTC(2026, 11, 3)
    })
    const ctx = fakeContext()
    drawVibeCard(ctx, model)

    const text = ctx.fills.map(entry => entry.text).join(' ')
    expect(text).toContain('@alice')
    expect(text).toContain('Still here since 2017')
    expect(text).toContain('A very long post title')
    expect(text).toContain('HiveBuzz level 8')
    expect(text).toContain('banksia.io/@alice')
    expect(ctx.measurements.some(entry => entry.font === model.fonts.name)).toBe(true)
  })
})

describe('share card intents', () => {
  it('lists the four requested networks', () => {
    expect(SHARE_NETWORKS.map(network => network.id)).toEqual(['x', 'bluesky', 'mastodon', 'discord'])
  })

  it('builds composer URLs with the caption and link', () => {
    const text = 'My Hive vibe card'
    const url = 'https://banksia.io/@alice/vibe'
    expect(shareIntentUrl('x', { text, url })).toContain('https://x.com/intent/post?text=')
    expect(shareIntentUrl('bluesky', { text, url })).toContain('https://bsky.app/intent/compose?text=')
    expect(shareIntentUrl('mastodon', { text, url })).toContain('https://mastodon.social/share?text=')
    expect(decodeURIComponent(shareIntentUrl('bluesky', { text, url }))).toContain(url)
    expect(shareIntentUrl('discord', { text, url })).toBe('')
  })
})
