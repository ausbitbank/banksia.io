import { beforeEach, describe, expect, it } from 'vitest'
import {
  bookmarkKey,
  bookmarkScope,
  bookmarkState,
  bookmarksFor,
  clearBookmarks,
  isBookmarked,
  removeBookmark,
  setBookmarkScope,
  toggleBookmark
} from '../../src/services/bookmarks'

function post (overrides = {}) {
  return {
    author: 'alice',
    permlink: 'hello-world',
    title: 'Hello world',
    created: '2026-12-01T00:00:00',
    community_title: 'Hive',
    ...overrides
  }
}

describe('local reading list', () => {
  beforeEach(() => {
    localStorage.clear()
    bookmarkState.scope = ''
    bookmarkState.items = []
  })

  it('builds a stable key and normalises scopes', () => {
    expect(bookmarkKey(post())).toBe('alice/hello-world')
    expect(bookmarkKey('@Alice', 'Hello-World')).toBe('alice/hello-world')
    expect(bookmarkKey({ author: '', permlink: 'x' })).toBe('')
    expect(bookmarkScope('@Alice')).toBe('alice')
    expect(bookmarkScope('')).toBe('guest')
  })

  it('saves, lists and removes a post for one viewer', () => {
    expect(toggleBookmark('alice', post())).toBe(true)
    expect(isBookmarked('alice', post())).toBe(true)
    expect(bookmarksFor('alice')).toMatchObject([
      { key: 'alice/hello-world', author: 'alice', permlink: 'hello-world', title: 'Hello world' }
    ])

    expect(toggleBookmark('alice', post())).toBe(false)
    expect(isBookmarked('alice', post())).toBe(false)
    expect(bookmarksFor('alice')).toEqual([])
  })

  it('keeps each account and guest on its own list', () => {
    toggleBookmark('alice', post())
    expect(isBookmarked('bob', post())).toBe(false)
    expect(bookmarksFor('bob')).toEqual([])
    expect(isBookmarked('guest', post())).toBe(false)

    toggleBookmark('', post({ permlink: 'guest-post' }))
    expect(bookmarksFor('guest')).toHaveLength(1)
    expect(bookmarksFor('alice')).toHaveLength(1)
  })

  it('keeps the newest save first and ignores duplicate keys', () => {
    toggleBookmark('alice', post({ permlink: 'one', title: 'One' }), 1000)
    toggleBookmark('alice', post({ permlink: 'two', title: 'Two' }), 2000)
    expect(toggleBookmark('alice', post({ permlink: 'one', title: 'One' }), 3000)).toBe(false)
    expect(toggleBookmark('alice', post({ permlink: 'one', title: 'Updated one' }), 3000)).toBe(true)

    const items = bookmarksFor('alice')
    expect(items.map(item => item.permlink)).toEqual(['one', 'two'])
    expect(items[0].title).toBe('Updated one')
    expect(items[0].savedAt).toBe(3000)
  })

  it('removes by key and clears the list', () => {
    toggleBookmark('alice', post())
    expect(removeBookmark('alice', 'alice/hello-world')).toBe(true)
    expect(removeBookmark('alice', 'alice/hello-world')).toBe(false)

    toggleBookmark('alice', post())
    clearBookmarks('alice')
    expect(bookmarksFor('alice')).toEqual([])
  })

  it('reloads a persisted list after the scope is reset', () => {
    toggleBookmark('alice', post())
    bookmarkState.scope = ''
    bookmarkState.items = []
    setBookmarkScope('alice')
    expect(bookmarkState.items).toHaveLength(1)
    expect(bookmarkState.items[0].key).toBe('alice/hello-world')
  })
})
