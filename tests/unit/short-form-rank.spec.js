import { describe, expect, it } from 'vitest'
import {
  appBadge,
  appInfo,
  buildShortFormCircle,
  buildShortFormFeed,
  clusterDuplicates,
  contentKey,
  diversifyPosts,
  hideReason,
  normalizeBody,
  shortFormPostKey
} from '../../src/services/shortForm/shortFormRank'

const NOW = Date.parse('2026-01-01T12:00:00Z')

function post (overrides = {}) {
  return {
    author: 'alice',
    permlink: 'post-1',
    parent_author: '',
    category: 'hive-167922',
    created: '2026-01-01T00:00:00Z',
    json_metadata: { app: 'leothreads/0.3' },
    body: 'A perfectly ordinary short post about something interesting',
    children: 0,
    active_votes: [],
    reblogged_by: [],
    pending_payout_value: '0.000 HBD',
    _format: 'threads',
    ...overrides
  }
}

function body (text, overrides = {}) {
  return post({ body: text, ...overrides })
}

describe('short-form normalisation and apps', () => {
  it('strips markdown, links, mentions and punctuation while keeping words', () => {
    expect(normalizeBody('Hello **world** ![alt](https://img.example/a.png) https://a.example @alice #Hive'))
      .toBe('hello world hive')
  })

  it('decodes HTML entities once and never double-unescapes', () => {
    expect(normalizeBody('a &amp; b &lt; c &gt; d&nbsp;e')).toBe('a b c d e')
    expect(normalizeBody('A &amp;lt; B')).toBe('a lt b')
  })

  it('keeps non-Latin letters instead of collapsing them to nothing', () => {
    expect(normalizeBody('Привет мир')).toBe('привет мир')
    expect(normalizeBody('こんにちは 世界')).toBe('こんにちは 世界')
  })

  it('ignores bodies too short to group safely', () => {
    expect(contentKey(body('gm'))).toBe('')
    expect(contentKey(body('This campaign message is long enough to group'))).not.toBe('')
  })

  it('groups exact duplicate bodies across authors and formats', () => {
    const text = 'This is the same campaign message posted in two places today'
    const clusters = clusterDuplicates([
      body(text, { author: 'alice', _format: 'snaps' }),
      body(text, { author: 'bob', _format: 'waves' }),
      body('', { author: 'carol', _format: 'moments' }),
      body('', { author: 'dave', _format: 'moments' })
    ])
    expect(clusters).toHaveLength(3)
    expect(clusters[0]).toMatchObject({ size: 2, authors: ['alice', 'bob'], formats: ['snaps', 'waves'] })
    expect(clusters[1].size).toBe(1)
    expect(clusters[2].size).toBe(1)
  })

  it('marks the native app and badges only foreign clients', () => {
    const native = post({ _format: 'snaps', json_metadata: { app: 'peakd/1.0' } })
    const foreign = post({ _format: 'snaps', json_metadata: { app: 'hivegrove/2.0' } })
    expect(appInfo(native)).toMatchObject({ id: 'peakd', native: true })
    expect(appBadge(native)).toBe('')
    expect(appInfo(foreign)).toMatchObject({ id: 'hivegrove', category: 'game', native: false })
    expect(appBadge(foreign)).toBe('HiveGrove')
  })

  it('falls back to a "posted via" footer when metadata has no app', () => {
    const fallback = post({ json_metadata: {}, body: 'Hello there. Posted via D.Buzz' })
    expect(appInfo(fallback).id).toBe('dbuzz')
  })
})

describe('short-form filtering', () => {
  it('only lets followed authors into Following', () => {
    expect(hideReason(post({ author: 'bob' }), { mode: 'following', follows: ['alice'] })).toBe('not-following')
    expect(hideReason(post({ author: 'alice' }), { mode: 'following', follows: ['alice'] })).toBe(null)
  })

  it('applies explicit mutes, keywords, hidden and seen state everywhere', () => {
    const item = post({ author: 'alice', permlink: 'p1', body: 'Big giveaway campaign today' })
    expect(hideReason(item, { prefs: { hidden: ['alice/p1'] } })).toBe('hidden')
    expect(hideReason(item, { prefs: { mutedAuthors: ['alice'] } })).toBe('muted-author')
    expect(hideReason(item, { prefs: { mutedApps: ['leothreads'] } })).toBe('muted-app')
    expect(hideReason(item, { prefs: { mutedKeywords: ['giveaway'] } })).toBe('muted-keyword')
    expect(hideReason(item, { prefs: { hideSeen: true, seen: ['alice/p1'] } })).toBe('seen')
  })

  it('hides game apps in Discover only', () => {
    const game = post({ _format: 'snaps', json_metadata: { app: 'hivegrove' } })
    expect(hideReason(game, { mode: 'discover', prefs: { hideGameApps: true } })).toBe('game-app')
    expect(hideReason(game, { mode: 'following', follows: ['alice'], prefs: { hideGameApps: true } })).toBe(null)
    expect(hideReason(game, { mode: 'format', prefs: { hideGameApps: true } })).toBe(null)
  })
})

describe('short-form feed building', () => {
  it('keeps Following chronological, filtered and de-duplicated', () => {
    const shared = 'This is the same campaign message posted in two places today'
    const items = [
      body(shared, { author: 'alice', permlink: 'p1', created: '2026-01-01T01:00:00Z' }),
      body(shared, { author: 'bob', permlink: 'p1', created: '2026-01-01T02:00:00Z' }),
      body('A second original thought from alice about the day', { author: 'alice', permlink: 'p2', created: '2026-01-01T03:00:00Z' }),
      body('A stranger post that should not appear in Following', { author: 'carol', permlink: 'p1', created: '2026-01-01T04:00:00Z' })
    ]
    const result = buildShortFormFeed(items, {
      mode: 'following',
      follows: ['alice', 'bob'],
      now: NOW,
      limit: 10
    })
    expect(result.items).toHaveLength(2)
    expect(result.items.map(item => item._key)).toEqual(['alice/p2', 'bob/p1'])
    expect(result.items[1]._dupeCount).toBe(2)
    expect(result.hidden.some(entry => entry.reason === 'duplicate')).toBe(true)
    expect(result.stats.notFollowing).toBe(1)
  })

  it('ranks engagement and affinity above a quiet recent post', () => {
    const quiet = body('A quiet recent post from someone you follow', {
      author: 'alice',
      permlink: 'quiet',
      created: '2026-01-01T11:00:00Z'
    })
    const popular = body('A popular post with real replies and votes', {
      author: 'bob',
      permlink: 'popular',
      created: '2026-01-01T02:00:00Z',
      children: 4,
      active_votes: Array.from({ length: 10 }, (_, index) => ({ voter: 'voter' + index })),
      reblogged_by: ['fan']
    })
    const result = buildShortFormFeed([quiet, popular], {
      mode: 'discover',
      follows: ['alice'],
      prefs: { hideGameApps: true },
      now: NOW,
      limit: 10
    })
    expect(result.items.map(item => item.author)).toEqual(['bob', 'alice'])
    expect(result.items[1]._reason).toBe('Following')
  })

  it('collapses duplicate bodies in Discover and explains hidden duplicates', () => {
    const text = 'This campaign text is repeated by several accounts today'
    const result = buildShortFormFeed([
      body(text, { author: 'alice', permlink: 'p1', created: '2026-01-01T01:00:00Z' }),
      body(text, { author: 'bob', permlink: 'p1', created: '2026-01-01T02:00:00Z' }),
      body('A different post about something else entirely', { author: 'carol', permlink: 'p1' })
    ], { mode: 'discover', now: NOW, limit: 10 })
    expect(result.items).toHaveLength(2)
    expect(result.stats.duplicates).toBe(1)
    expect(result.hidden.filter(entry => entry.reason === 'duplicate')).toHaveLength(1)
  })

  it('caps an author and a format when a page limit is applied', () => {
    const posts = []
    for (let index = 0; index < 6; index++) {
      posts.push(body('Alice unique post number ' + index, { author: 'alice', permlink: 'a' + index }))
      posts.push(body('Bob unique post number ' + index, { author: 'bob', permlink: 'b' + index }))
    }
    const limited = diversifyPosts(posts, { maxPerAuthor: 2, maxFormatShare: 1, limit: 4 })
    expect(limited).toHaveLength(4)
    expect(limited.filter(item => item.author === 'alice')).toHaveLength(2)
    expect(limited.filter(item => item.author === 'bob')).toHaveLength(2)
  })
})

describe('short-form circle fallback', () => {
  it('surfaces posts liked or reblogged by followed accounts', () => {
    const posts = [
      post({ author: 'alice', permlink: 'followed', body: 'A followed account post about one topic' }),
      post({ author: 'bob', permlink: 'reblogged', body: 'A reblogged post about a completely different topic', reblogged_by: ['alice'] }),
      post({ author: 'carol', permlink: 'voted', body: 'A voted post about yet another separate topic', active_votes: [{ voter: 'alice' }] }),
      post({ author: 'dave', permlink: 'stranger', body: 'A stranger post with no circle signal at all' })
    ]
    const result = buildShortFormCircle(posts, { follows: ['alice'], now: NOW, limit: 5 })
    expect(result.items.map(item => item._key).sort()).toEqual(['bob/reblogged', 'carol/voted'])
    expect(result.items.every(item => item._reason === 'Popular with your circle')).toBe(true)
  })

  it('excludes posts already shown in Following', () => {
    const posts = [
      post({ author: 'bob', permlink: 'reblogged', body: 'A reblogged post about a distinct subject', reblogged_by: ['alice'] }),
      post({ author: 'carol', permlink: 'voted', body: 'A voted post about a different distinct subject', active_votes: [{ voter: 'alice' }] })
    ]
    const result = buildShortFormCircle(posts, {
      follows: ['alice'],
      exclude: ['bob/reblogged'],
      now: NOW,
      limit: 5
    })
    expect(result.items.map(item => item._key)).toEqual(['carol/voted'])
  })
})

describe('short-form keys', () => {
  it('uses a stable lower-case author/permlink key', () => {
    expect(shortFormPostKey(post({ author: 'Alice', permlink: 'Post-1' }))).toBe('alice/post-1')
    expect(shortFormPostKey({})).toBe('')
  })
})
