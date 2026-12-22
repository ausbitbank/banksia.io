import { describe, expect, it } from 'vitest'
import { defaultFeedFilters } from '../../src/services/feed/feedFilters'
import {
  searchFilterOptions,
  selectSearchPosts,
  splitSearchPosts
} from '../../src/services/search/resultFilters'

function post (permlink, extra = {}) {
  return {
    author: 'alice',
    permlink,
    title: permlink,
    category: 'hive',
    json_metadata: { tags: ['hive'] },
    stats: {},
    ...extra
  }
}

describe('search result filtering', () => {
  it('merges filter options over defaults without sharing state', () => {
    const filter = { hideReblogs: true, hideHidden: false }
    const options = searchFilterOptions({ filter, viewer: ' alice ', ignoredTags: ['spam'] })
    expect(options.filter).toMatchObject({ ...defaultFeedFilters(), hideReblogs: true, hideHidden: false })
    expect(options.filter).not.toBe(filter)
    expect(options.viewer).toBe('alice')
    expect(options.ignoredTags).toEqual(['spam'])

    const defaults = searchFilterOptions()
    expect(defaults.filter).toEqual(defaultFeedFilters())
    expect(defaults.viewer).toBe('')
    expect(defaults.ignoredTags).toEqual([])
  })

  it('splits visible and hidden results instead of dropping hidden rows', () => {
    const posts = [
      post('good'),
      post('ignored', { category: 'spam', json_metadata: { tags: ['spam'] } }),
      post('hidden', { stats: { hidden: true } }),
      post('gray', { stats: { gray: true } })
    ]
    const split = splitSearchPosts(posts, { filter: defaultFeedFilters(), ignoredTags: ['spam'] })

    expect(split.all).toHaveLength(4)
    expect(split.visible.map(item => item.permlink)).toEqual(['good'])
    expect(split.hidden.map(item => item.permlink)).toEqual(['ignored', 'hidden', 'gray'])
    expect(split.hiddenCount).toBe(3)
    expect(selectSearchPosts(split)).toEqual(split.visible)
    expect(selectSearchPosts(split, true)).toEqual(posts)
  })

  it('honors explicit overrides that reveal default-hidden results', () => {
    const posts = [post('hidden', { stats: { hidden: true } }), post('gray', { stats: { gray: true } })]
    const filter = { ...defaultFeedFilters(), hideHidden: false, hideGray: false }
    const split = splitSearchPosts(posts, { filter })
    expect(split.visible).toEqual(posts)
    expect(split.hiddenCount).toBe(0)
  })

  it('handles empty and non-array inputs', () => {
    const split = splitSearchPosts(null)
    expect(split).toEqual({ all: [], visible: [], hidden: [], hiddenCount: 0 })
    expect(selectSearchPosts(null)).toEqual([])
    expect(selectSearchPosts(null, true)).toEqual([])
  })
})
