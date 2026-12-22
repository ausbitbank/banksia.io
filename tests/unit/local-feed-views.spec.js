import { describe, expect, it } from 'vitest'
import {
  FEED_VIEW_QUERY_KEY,
  MAX_LOCAL_FEED_VIEWS,
  decodeFeedView,
  emptyLocalFeedViews,
  encodeFeedView,
  feedViewFromQuery,
  feedViewSummary,
  normalizeFeedView,
  queryWithFeedView,
  queryWithoutFeedView,
  readLocalFeedViews,
  removeFeedView,
  upsertFeedView,
  writeLocalFeedViews
} from '../../src/services/localFeedViews'
import { defaultFeedFilters } from '../../src/services/feed/feedFilters'

function memoryStorage () {
  const map = new Map()
  return {
    map,
    getItem (key) { return map.has(key) ? map.get(key) : null },
    setItem (key, value) { map.set(key, value) }
  }
}

const NOW = 1_700_000_000_000

describe('feed view normalization', () => {
  it('normalizes sort, style, sources, ignored tags and filter state', () => {
    const view = normalizeFeedView({
      name: '  Morning feed  ',
      tab: 'people',
      lane: 'people',
      sort: 'top',
      style: 'table',
      sources: [
        { type: 'tag', value: '#Art' },
        { type: 'community', value: 'HIVE-123456' },
        { type: 'author', value: '@Alice' },
        { type: 'tag', value: 'art' },
        { type: 'author', value: 'bad name' }
      ],
      ignoredTags: ['NSFW', 'nsfw'],
      filter: { hideSeen: true, hideRewardsAbove: '25', badgeOnlyUnknown: true }
    }, { now: NOW })
    expect(view).toMatchObject({
      name: 'Morning feed',
      tab: 'people',
      lane: 'people',
      sort: 'top',
      style: 'table',
      sources: [
        { type: 'tag', value: 'art' },
        { type: 'community', value: 'hive-123456' },
        { type: 'author', value: 'alice' }
      ],
      ignoredTags: ['nsfw']
    })
    expect(view.filter.hideSeen).toBe(true)
    expect(view.filter.hideRewardsAbove).toBe(25)
    expect(view.filter.hideHidden).toBe(true)
    expect(view).not.toHaveProperty('filter.badgeOnlyUnknown')
  })

  it('keeps existing filter defaults and rejects non-objects', () => {
    const view = normalizeFeedView({ name: 'Plain' }, { now: NOW })
    expect(view.filter).toEqual(defaultFeedFilters())
    expect(view.filter.hideSeen).toBe(false)
    expect(normalizeFeedView(null)).toBeNull()
    expect(normalizeFeedView('nope')).toBeNull()
    expect(normalizeFeedView([])).toBeNull()
  })
})

describe('saved feed view storage', () => {
  it('saves, updates and deletes named views', () => {
    let state = emptyLocalFeedViews()
    state = upsertFeedView(state, { name: 'Morning', sort: 'created', sources: [{ type: 'tag', value: 'art' }] }, NOW)
    expect(state.views).toHaveLength(1)
    const id = state.views[0].id
    expect(id).toMatch(/^view-/)

    state = upsertFeedView(state, { name: 'morning', sort: 'top', sources: [{ type: 'author', value: 'alice' }] }, NOW + 1000)
    expect(state.views).toHaveLength(1)
    expect(state.views[0].id).toBe(id)
    expect(state.views[0].sort).toBe('top')
    expect(state.views[0].createdAt).toBe(NOW)

    state = upsertFeedView(state, { name: '   ', sort: 'top' }, NOW + 2000)
    expect(state.views).toHaveLength(1)

    const removed = removeFeedView(state, id, NOW + 3000)
    expect(removed.views).toEqual([])
    expect(removeFeedView(removed, 'missing').views).toEqual([])
  })

  it('caps stored views to the newest MAX_LOCAL_FEED_VIEWS entries', () => {
    let state = emptyLocalFeedViews()
    for (let index = 0; index < MAX_LOCAL_FEED_VIEWS + 5; index++) {
      state = upsertFeedView(state, { name: 'View ' + index, sort: 'created' }, NOW + index * 1000)
    }
    expect(state.views).toHaveLength(MAX_LOCAL_FEED_VIEWS)
    expect(state.views.some(view => view.name === 'View 0')).toBe(false)
    expect(state.views.some(view => view.name === 'View ' + (MAX_LOCAL_FEED_VIEWS + 4))).toBe(true)
  })

  it('round-trips through storage and tolerates corrupt data', () => {
    const state = upsertFeedView(emptyLocalFeedViews(), { name: 'Art', sort: 'created' }, NOW)
    const storage = memoryStorage()
    expect(writeLocalFeedViews(storage, state)).toBe(true)
    expect(readLocalFeedViews(storage).views).toEqual(state.views)
    expect(readLocalFeedViews({ getItem: () => '{bad' })).toEqual(emptyLocalFeedViews())
    expect(readLocalFeedViews(null)).toEqual(emptyLocalFeedViews())
    expect(writeLocalFeedViews(null, state)).toBe(false)
  })
})

describe('feed view query links', () => {
  it('encodes and decodes a shareable view token', () => {
    const view = {
      name: 'Café art',
      tab: 'mine',
      lane: 'people',
      sort: 'top',
      style: 'list',
      sources: [{ type: 'author', value: 'alice' }],
      ignoredTags: ['spam'],
      filter: { ...defaultFeedFilters(), hideSeen: true }
    }
    const token = encodeFeedView(view, NOW)
    expect(token).toBeTruthy()
    expect(token).not.toContain('=')
    const decoded = decodeFeedView(token)
    expect(decoded).toMatchObject({
      name: 'Café art',
      tab: 'mine',
      lane: 'people',
      sort: 'top',
      style: 'list',
      sources: [{ type: 'author', value: 'alice' }],
      ignoredTags: ['spam']
    })
    expect(decoded.filter.hideSeen).toBe(true)
    expect(decodeFeedView('not-valid')).toBeNull()
    expect(decodeFeedView('x'.repeat(3000))).toBeNull()
  })

  it('adds and removes the view query while preserving other params', () => {
    const query = { tab: 'mine', sort: 'top' }
    const next = queryWithFeedView(query, { name: 'Art', tab: 'mine' }, NOW)
    expect(next.tab).toBe('mine')
    expect(next[FEED_VIEW_QUERY_KEY]).toBeTruthy()
    expect(feedViewFromQuery(next).name).toBe('Art')
    expect(feedViewFromQuery({ view: ['junk'] })).toBeNull()
    expect(queryWithoutFeedView(next)).toEqual({ tab: 'mine', sort: 'top' })
  })

  it('summarizes a view for the list', () => {
    const summary = feedViewSummary({
      name: 'Art',
      tab: 'mine',
      lane: 'people',
      sort: 'top',
      style: 'list',
      sources: [{ type: 'author', value: 'alice' }, { type: 'tag', value: 'art' }],
      filter: { ...defaultFeedFilters(), hideSeen: true }
    })
    expect(summary).toContain('Following')
    expect(summary).toContain('People')
    expect(summary).toContain('top')
    expect(summary).toContain('2 sources')
    expect(summary).toContain('filter')
  })
})
