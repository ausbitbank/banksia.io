import { describe, expect, it } from 'vitest'
import {
  LOCAL_SEEN_TTL_MS,
  MAX_LOCAL_SEEN,
  emptyLocalSeen,
  isPostSeen,
  localSeenCount,
  markPostSeen,
  normalizeLocalSeen,
  normalizeSeenKey,
  readLocalSeen,
  removePostSeen,
  seenKeyFromHref,
  seenKeySet,
  seenPostKey,
  writeLocalSeen
} from '../../src/services/localSeen'
import { applyFeedFilters, defaultFeedFilters } from '../../src/services/feed/feedFilters'

function memoryStorage () {
  const map = new Map()
  return {
    map,
    getItem (key) { return map.has(key) ? map.get(key) : null },
    setItem (key, value) { map.set(key, value) }
  }
}

const NOW = 1_700_000_000_000

describe('seen post keys', () => {
  it('normalizes post keys from strings, objects and arguments', () => {
    expect(normalizeSeenKey('@Alice/Hello-World')).toBe('alice/hello-world')
    expect(normalizeSeenKey('alice')).toBe('')
    expect(normalizeSeenKey('x/hello')).toBe('')
    expect(normalizeSeenKey('alice/hello world')).toBe('')
    expect(seenPostKey({ author: 'Alice', permlink: 'hello' })).toBe('alice/hello')
    expect(seenPostKey('@Bob', 'world')).toBe('bob/world')
    expect(seenPostKey(null)).toBe('')
  })

  it('resolves post links and ignores account tabs and non-post links', () => {
    expect(seenKeyFromHref('/@alice/hello-world')).toBe('alice/hello-world')
    expect(seenKeyFromHref('https://banksia.io/@alice/hello-world?x=1')).toBe('alice/hello-world')
    expect(seenKeyFromHref('/@alice/hello-world/')).toBe('alice/hello-world')
    expect(seenKeyFromHref('/front?peek=@alice/hello-world')).toBe('alice/hello-world')
    expect(seenKeyFromHref('/front?peek=%40alice%2Fhello-world')).toBe('alice/hello-world')
    expect(seenKeyFromHref('/@alice/communities')).toBe('')
    expect(seenKeyFromHref('/@alice')).toBe('')
    expect(seenKeyFromHref('/c/hive-123456/trending')).toBe('')
    expect(seenKeyFromHref('')).toBe('')
  })
})

describe('seen set mutations and expiry', () => {
  it('marks, checks and removes posts', () => {
    let state = emptyLocalSeen()
    state = markPostSeen(state, 'alice/hello', NOW)
    expect(isPostSeen(state, 'alice/hello', NOW)).toBe(true)
    expect(isPostSeen(state, { author: 'alice', permlink: 'hello' }, NOW)).toBe(true)
    expect(isPostSeen(state, 'alice/other', NOW)).toBe(false)
    expect(state.seen['alice/hello']).toBe(NOW)
    expect(state.updatedAt).toBe(NOW)
    expect(localSeenCount(state, NOW)).toBe(1)
    expect([...seenKeySet(state, NOW)]).toEqual(['alice/hello'])
    expect(removePostSeen(state, 'alice/hello', NOW).seen).toEqual({})
  })

  it('ignores invalid keys and keeps the state unchanged', () => {
    const state = markPostSeen(emptyLocalSeen(), 'bad key', NOW)
    expect(state.seen).toEqual({})
    expect(isPostSeen(state, 'bad key', NOW)).toBe(false)
  })

  it('expires old entries and prunes malformed timestamps', () => {
    const state = {
      seen: {
        'alice/stale': NOW - LOCAL_SEEN_TTL_MS - 1,
        'alice/fresh': NOW - 1000,
        'alice/edge': NOW - LOCAL_SEEN_TTL_MS,
        'alice/zero': 0,
        'alice/future': NOW + 5000,
        'bad key': NOW
      }
    }
    const clean = normalizeLocalSeen(state, { now: NOW })
    expect(Object.keys(clean.seen).sort()).toEqual(['alice/edge', 'alice/fresh', 'alice/future'])
  })

  it('caps stored keys to the newest MAX_LOCAL_SEEN entries', () => {
    const seen = {}
    for (let index = 0; index < MAX_LOCAL_SEEN + 5; index++) {
      seen['alice/post-' + index] = NOW - index * 1000
    }
    const clean = normalizeLocalSeen({ seen }, { now: NOW })
    expect(Object.keys(clean.seen)).toHaveLength(MAX_LOCAL_SEEN)
    expect(clean.seen['alice/post-0']).toBe(NOW)
    expect(clean.seen['alice/post-' + (MAX_LOCAL_SEEN + 4)]).toBeUndefined()
  })

  it('round-trips through storage and tolerates corrupt storage', () => {
    const state = markPostSeen(emptyLocalSeen(), 'alice/hello', NOW)
    const storage = memoryStorage()
    expect(writeLocalSeen(storage, state, NOW)).toBe(true)
    expect(readLocalSeen(storage, NOW).seen).toEqual({ 'alice/hello': NOW })
    expect(readLocalSeen({ getItem: () => '{bad' }, NOW)).toEqual(emptyLocalSeen())
    expect(readLocalSeen(null, NOW)).toEqual(emptyLocalSeen())
    expect(writeLocalSeen(null, state, NOW)).toBe(false)

    const expiredStorage = memoryStorage()
    expiredStorage.setItem('localSeenPosts', JSON.stringify({ seen: { 'alice/old': NOW - LOCAL_SEEN_TTL_MS - 1 } }))
    expect(readLocalSeen(expiredStorage, NOW).seen).toEqual({})
  })
})

describe('hide seen feed integration', () => {
  const posts = [
    { author: 'alice', permlink: 'seen-one' },
    { author: 'bob', permlink: 'unseen-one' }
  ]

  it('keeps seen posts visible by default', () => {
    const filter = defaultFeedFilters()
    expect(filter.hideSeen).toBe(false)
    expect(applyFeedFilters(posts, { filter, seenKeys: ['alice/seen-one'] })).toHaveLength(2)
  })

  it('hides seen posts only when the filter is enabled', () => {
    const filter = { ...defaultFeedFilters(), hideSeen: true }
    const filtered = applyFeedFilters(posts, { filter, seenKeys: new Set(['alice/seen-one']) })
    expect(filtered.map(post => post.permlink)).toEqual(['unseen-one'])
  })
})
