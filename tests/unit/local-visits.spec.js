import { describe, expect, it } from 'vitest'
import {
  MAX_LOCAL_VISITS,
  emptyLocalVisits,
  getCommunityLastVisited,
  markCommunityVisited,
  normalizeLocalVisits,
  postsSinceVisit,
  readLocalVisits,
  visitPostTimestamp,
  writeLocalVisits
} from '../../src/services/localVisits'

function memoryStorage () {
  const map = new Map()
  return {
    map,
    getItem (key) { return map.has(key) ? map.get(key) : null },
    setItem (key, value) { map.set(key, value) }
  }
}

function quasarStorage () {
  const map = new Map()
  return {
    map,
    get (key) { return map.has(key) ? map.get(key) : null },
    set (key, value) { map.set(key, value) }
  }
}

describe('local visit timestamps', () => {
  it('normalizes valid community ids and caps storage', () => {
    const many = {}
    for (let index = 0; index < MAX_LOCAL_VISITS + 5; index++) {
      many['hive-' + (123400 + index)] = 1000 + index
    }
    const clean = normalizeLocalVisits({ communities: { ...many, alice: 999, 'hive-123456': 'bad' } })
    expect(Object.keys(clean.communities)).toHaveLength(MAX_LOCAL_VISITS)
    expect(clean.communities['hive-' + (123400 + MAX_LOCAL_VISITS + 4)]).toBe(1000 + MAX_LOCAL_VISITS + 4)
    expect(clean.communities['hive-123456']).toBeUndefined()
    expect(clean.communities.alice).toBeUndefined()
    expect(normalizeLocalVisits(null)).toEqual(emptyLocalVisits())
  })

  it('marks and reads the last visit timestamp', () => {
    const state = markCommunityVisited(emptyLocalVisits(), 'HIVE-123456', 5000)
    expect(getCommunityLastVisited(state, 'hive-123456')).toBe(5000)
    expect(getCommunityLastVisited(state, 'alice')).toBe(0)
    expect(markCommunityVisited(state, 'alice', 6000)).toEqual(state)
  })

  it('parses Hive timestamps and computes posts newer than the last visit', () => {
    expect(visitPostTimestamp({ created: '2026-01-03 00:00:00' }))
      .toBe(Date.parse('2026-01-03T00:00:00Z'))
    expect(visitPostTimestamp({ created: 'not a date' })).toBe(0)

    const visitedAt = Date.parse('2026-01-02T00:00:00Z')
    const state = markCommunityVisited(emptyLocalVisits(), 'hive-123456', visitedAt)
    const posts = [
      { author: 'alice', permlink: 'old', created: '2026-01-01T00:00:00Z' },
      { author: 'alice', permlink: 'same', created: '2026-01-02T00:00:00Z' },
      { author: 'alice', permlink: 'new', created: '2026-01-03 00:00:00' },
      { author: 'alice', permlink: 'future', created: '2026-01-06T00:00:00Z' }
    ]
    const badge = postsSinceVisit(state, 'hive-123456', posts, Date.parse('2026-01-04T00:00:00Z'))
    expect(badge.firstVisit).toBe(false)
    expect(badge.visitedAt).toBe(visitedAt)
    expect(badge.count).toBe(1)
    expect(badge.hasNew).toBe(true)
    expect(badge.newPosts.map(post => post.permlink)).toEqual(['new'])
  })

  it('returns a quiet first-visit result when a community has never been visited', () => {
    const posts = [{ author: 'alice', permlink: 'new', created: '2026-01-03T00:00:00Z' }]
    expect(postsSinceVisit(emptyLocalVisits(), 'hive-123456', posts, Date.now())).toEqual({
      firstVisit: true,
      visitedAt: 0,
      count: 0,
      hasNew: false,
      newPosts: []
    })
  })

  it('returns no new posts when activity is missing or unchanged', () => {
    const visitedAt = Date.parse('2026-01-02T00:00:00Z')
    const state = markCommunityVisited(emptyLocalVisits(), 'hive-123456', visitedAt)
    expect(postsSinceVisit(state, 'hive-123456', null, visitedAt + 1000)).toMatchObject({ count: 0, hasNew: false })
  })

  it('round-trips through raw and Quasar storage', () => {
    const state = markCommunityVisited(emptyLocalVisits(), 'hive-123456', 5000)
    const raw = memoryStorage()
    expect(writeLocalVisits(raw, state)).toBe(true)
    expect(readLocalVisits(raw).communities).toEqual({ 'hive-123456': 5000 })
    const quasar = quasarStorage()
    expect(writeLocalVisits(quasar, state)).toBe(true)
    expect(readLocalVisits(quasar).communities).toEqual({ 'hive-123456': 5000 })
    expect(readLocalVisits({ getItem: () => '{bad' })).toEqual(emptyLocalVisits())
    expect(readLocalVisits(null)).toEqual(emptyLocalVisits())
    expect(writeLocalVisits(null, state)).toBe(false)
  })
})
