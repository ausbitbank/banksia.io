import { describe, expect, it } from 'vitest'
import {
  moderationActivitySummary,
  mutedAuthorSummary,
  moderationAnalyticsReport
} from '../../src/services/community/communityModerationAnalytics'

const NOW = Date.parse('2026-12-03T12:00:00Z')

function notice (id, type, date, msg, url = '') {
  return { id, type, date, msg, url }
}

describe('moderationActivitySummary', () => {
  it('counts community moderation events in the rolling window', () => {
    const rows = [
      notice('1', 'flag_post', '2026-12-03T10:00:00', '@alice flagged a post - Spam', '@bob/post-one'),
      notice('2', 'flag_post', '2026-12-01T10:00:00', '@carol flagged a post - Off topic', '@dave/post-two'),
      notice('3', 'mute_post', '2026-11-20T10:00:00', '@alice muted your post - Off topic', '@bob/post-one'),
      notice('4', 'unmute_post', '2026-11-18T10:00:00', '@alice unmuted your post - Restored', '@bob/post-one'),
      notice('5', 'pin_post', '2026-11-10T10:00:00', '@alice pinned your post', '@bob/post-one'),
      notice('6', 'set_role', '2026-10-01T10:00:00', '@alice set your role to mod', ''),
      notice('7', 'vote', '2026-12-03T10:00:00', '@eve voted on your post', '@bob/post-one'),
      notice('8', 'flag_post', '2026-01-01T10:00:00', '@old flagged a post - old', '@old/post')
    ]

    const summary = moderationActivitySummary(rows, { now: NOW })
    expect(summary.windowDays).toBe(90)
    expect(summary.total).toBe(6)
    expect(summary.recent7).toBe(2)
    expect(summary.recent30).toBe(5)
    expect(summary.daysActive).toBe(6)
    expect(summary.countsByType).toMatchObject({
      flag_post: 2,
      mute_post: 1,
      unmute_post: 1,
      pin_post: 1,
      set_role: 1
    })
    expect(summary.actors[0]).toEqual({ account: 'alice', count: 5 })
    expect(summary.flags).toHaveLength(2)
    expect(summary.flags[0]).toMatchObject({
      actor: 'alice',
      author: 'bob',
      permlink: 'post-one',
      note: 'Spam'
    })
  })

  it('ignores malformed rows and honours a shorter window', () => {
    const rows = [
      notice('1', 'flag_post', '2026-12-03T10:00:00', '@alice flagged a post - Spam', '@bob/post'),
      notice('2', 'mute_post', '2026-11-01T10:00:00', '@alice muted your post - Old', '@bob/old'),
      { id: '', type: 'flag_post', date: '2026-12-03T10:00:00', msg: '@x flagged' },
      { id: '3', type: 'flag_post', date: 'not a date', msg: '@x flagged' }
    ]
    const summary = moderationActivitySummary(rows, { now: NOW, days: 7 })
    expect(summary.total).toBe(1)
    expect(summary.countsByType).toEqual({ flag_post: 1 })
    expect(summary.flags[0].note).toBe('Spam')
  })
})

describe('mutedAuthorSummary', () => {
  it('groups the current muted sample by author and bridge reason', () => {
    const posts = [
      { author: 'bob', permlink: 'one', stats: { muted_reasons: [0, 3] } },
      { author: 'bob', permlink: 'two', stats: { muted_reasons: [0] } },
      { author: 'carol', permlink: 'three', stats: { muted_reasons: [4] } },
      { author: '', permlink: 'bad' }
    ]
    const summary = mutedAuthorSummary(posts)
    expect(summary.muted).toBe(3)
    expect(summary.authors[0]).toMatchObject({
      author: 'bob',
      count: 2,
      reasons: ['Hidden by community moderation', 'Low reputation']
    })
    expect(summary.reasons).toEqual([
      { code: 0, count: 2, label: 'Hidden by community moderation' },
      { code: 3, count: 1, label: 'Low reputation' },
      { code: 4, count: 1, label: 'Muted community role' }
    ])
  })

  it('handles missing samples', () => {
    expect(mutedAuthorSummary(null)).toEqual({ muted: 0, authors: [], reasons: [] })
  })
})

describe('moderationAnalyticsReport', () => {
  it('combines notifications, muted sample and community context', () => {
    const report = moderationAnalyticsReport({
      now: NOW,
      notifications: [
        notice('1', 'flag_post', '2026-12-03T10:00:00', '@alice flagged a post - Spam', '@bob/post')
      ],
      mutedPosts: [{ author: 'bob', permlink: 'post', stats: { muted_reasons: [0] } }],
      community: {
        name: 'hive-174578',
        team: [
          ['alice', 'admin', ''],
          ['bob', 'mod', '']
        ],
        settings: { flag_text: 'Be kind' }
      }
    })
    expect(report.activity.total).toBe(1)
    expect(report.muted.authors[0].author).toBe('bob')
    expect(report.context.teamSize).toBe(2)
    expect(report.context.flagText).toBe('Be kind')
  })
})
