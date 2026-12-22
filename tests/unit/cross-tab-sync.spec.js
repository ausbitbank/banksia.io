import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  APPEARANCE_STORAGE_KEY,
  APPEARANCE_SYNC_CHANNEL,
  DEFAULT_APPEARANCE,
  cleanupAppearanceSync,
  useAppearanceStore
} from '../../src/stores/appearance'
import {
  BOOKMARK_SYNC_CHANNEL,
  bookmarkState,
  bookmarksFor,
  cleanupBookmarkSync,
  setBookmarkScope,
  toggleBookmark
} from '../../src/services/bookmarks'

class FakeBroadcastChannel {
  constructor (name) {
    this.name = name
    this.messages = []
    this.onmessage = null
    this.closed = false
    FakeBroadcastChannel.instances.push(this)
  }

  postMessage (data) {
    this.messages.push(data)
  }

  close () {
    this.closed = true
  }
}

FakeBroadcastChannel.instances = []

function latestChannel (name) {
  const open = FakeBroadcastChannel.instances.filter(channel => channel.name === name && !channel.closed)
  return open[open.length - 1] || null
}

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

function storedBookmarkKey (scope) {
  return 'banksia.bookmarks.v1:' + scope
}

beforeEach(() => {
  localStorage.clear()
  bookmarkState.scope = ''
  bookmarkState.items = []
  FakeBroadcastChannel.instances = []
  vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel)
  cleanupAppearanceSync()
  cleanupBookmarkSync()
  setActivePinia(createPinia())
})

afterEach(() => {
  cleanupAppearanceSync()
  cleanupBookmarkSync()
  vi.unstubAllGlobals()
})

describe('appearance cross-tab sync', () => {
  it('applies newer appearance states from storage events without rebroadcasting', () => {
    const store = useAppearanceStore()
    store.hydrate()
    const channel = latestChannel(APPEARANCE_SYNC_CHANNEL)
    expect(channel).not.toBeNull()

    const remote = {
      ...DEFAULT_APPEARANCE,
      themeId: 'hive-light',
      profileSkins: 'profile',
      skinEffects: 'calm',
      showSkinStatus: false,
      showSkinExtras: false,
      motion: 'reduced',
      highContrast: true,
      ignoredSkinAuthors: ['Spammer'],
      updatedAt: Date.now() + 10000,
      writer: 'remote-tab'
    }
    window.dispatchEvent(new StorageEvent('storage', {
      key: APPEARANCE_STORAGE_KEY,
      newValue: JSON.stringify(remote)
    }))

    expect(store.themeId).toBe('hive-light')
    expect(store.profileSkins).toBe('profile')
    expect(store.skinEffects).toBe('calm')
    expect(store.showSkinStatus).toBe(false)
    expect(store.showSkinExtras).toBe(false)
    expect(store.motion).toBe('reduced')
    expect(store.highContrast).toBe(true)
    expect(store.ignoredSkinAuthors).toEqual(['spammer'])
    expect(channel.messages).toEqual([])
  })

  it('ignores stale storage events and echoes of its own broadcast', () => {
    const store = useAppearanceStore()
    store.hydrate()
    const channel = latestChannel(APPEARANCE_SYNC_CHANNEL)

    store.setTheme('hive-light')
    const persisted = JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY))
    expect(persisted.themeId).toBe('hive-light')
    expect(channel.messages).toHaveLength(1)

    channel.onmessage({
      data: {
        type: 'appearance-sync',
        writer: persisted.writer,
        updatedAt: persisted.updatedAt + 1000,
        state: { ...DEFAULT_APPEARANCE, themeId: 'neon-tide', motion: 'reduced' }
      }
    })
    expect(store.themeId).toBe('hive-light')

    window.dispatchEvent(new StorageEvent('storage', {
      key: APPEARANCE_STORAGE_KEY,
      newValue: JSON.stringify({
        ...DEFAULT_APPEARANCE,
        themeId: 'neon-tide',
        updatedAt: persisted.updatedAt - 1,
        writer: 'remote-tab'
      })
    }))
    expect(store.themeId).toBe('hive-light')
    expect(store.motion).toBe('system')
  })

  it('accepts remote broadcast messages and merges them into local state', () => {
    const store = useAppearanceStore()
    store.hydrate()
    const channel = latestChannel(APPEARANCE_SYNC_CHANNEL)

    store.setTheme('hive-light')
    const persisted = JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY))
    channel.onmessage({
      data: {
        type: 'appearance-sync',
        writer: 'remote-tab',
        updatedAt: persisted.updatedAt + 1000,
        state: {
          ...DEFAULT_APPEARANCE,
          themeId: 'neon-tide',
          motion: 'reduced',
          highContrast: true
        }
      }
    })

    expect(store.themeId).toBe('neon-tide')
    expect(store.motion).toBe('reduced')
    expect(store.highContrast).toBe(true)
    expect(channel.messages).toHaveLength(1)
  })

  it('merges a newer stored remote state before committing a local edit', () => {
    const store = useAppearanceStore()
    store.hydrate()

    const remoteUpdatedAt = Date.now() + 5000
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({
      ...DEFAULT_APPEARANCE,
      motion: 'reduced',
      updatedAt: remoteUpdatedAt,
      writer: 'remote-tab'
    }))

    store.setHighContrast(true)

    expect(store.highContrast).toBe(true)
    expect(store.motion).toBe('reduced')
    const persisted = JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY))
    expect(persisted.highContrast).toBe(true)
    expect(persisted.motion).toBe('reduced')
    expect(persisted.updatedAt).toBeGreaterThan(remoteUpdatedAt)
  })

  it('detaches listeners and closes the channel when cleaned up', () => {
    const store = useAppearanceStore()
    store.hydrate()
    const channel = latestChannel(APPEARANCE_SYNC_CHANNEL)
    expect(channel).not.toBeNull()

    cleanupAppearanceSync()
    expect(channel.closed).toBe(true)

    window.dispatchEvent(new StorageEvent('storage', {
      key: APPEARANCE_STORAGE_KEY,
      newValue: JSON.stringify({
        ...DEFAULT_APPEARANCE,
        themeId: 'hive-light',
        updatedAt: Date.now() + 10000,
        writer: 'remote-tab'
      })
    }))
    expect(store.themeId).toBe(DEFAULT_APPEARANCE.themeId)
  })
})

describe('bookmarks cross-tab sync', () => {
  it('applies newer bookmark lists from storage events and isolates scopes', () => {
    setBookmarkScope('alice')
    const channel = latestChannel(BOOKMARK_SYNC_CHANNEL)
    expect(channel).not.toBeNull()

    const remoteItems = [{
      key: 'alice/remote-post',
      author: 'alice',
      permlink: 'remote-post',
      title: 'Remote post',
      created: '',
      community: 'Hive',
      savedAt: 2000
    }]
    const updatedAt = Date.now() + 5000
    window.dispatchEvent(new StorageEvent('storage', {
      key: storedBookmarkKey('alice'),
      newValue: JSON.stringify({
        version: 1,
        items: remoteItems,
        updatedAt,
        writer: 'remote-tab'
      })
    }))

    expect(bookmarkState.items.map(item => item.key)).toEqual(['alice/remote-post'])
    expect(channel.messages).toEqual([])

    window.dispatchEvent(new StorageEvent('storage', {
      key: storedBookmarkKey('alice'),
      newValue: JSON.stringify({
        version: 1,
        items: [],
        updatedAt: updatedAt - 1000,
        writer: 'remote-tab'
      })
    }))
    expect(bookmarkState.items.map(item => item.key)).toEqual(['alice/remote-post'])

    window.dispatchEvent(new StorageEvent('storage', {
      key: storedBookmarkKey('bob'),
      newValue: JSON.stringify({
        version: 1,
        items: [],
        updatedAt: updatedAt + 1000,
        writer: 'remote-tab'
      })
    }))
    expect(bookmarkState.items.map(item => item.key)).toEqual(['alice/remote-post'])
  })

  it('broadcasts local changes and ignores echoes while accepting remote broadcasts', () => {
    setBookmarkScope('alice')
    const channel = latestChannel(BOOKMARK_SYNC_CHANNEL)

    expect(toggleBookmark('alice', post(), 1000)).toBe(true)
    expect(channel.messages).toHaveLength(1)
    const own = channel.messages[0]
    expect(own).toMatchObject({ type: 'bookmarks-sync', scope: 'alice' })
    expect(own.items.map(item => item.key)).toEqual(['alice/hello-world'])

    channel.onmessage({
      data: { ...own, items: [], updatedAt: own.updatedAt + 1000 }
    })
    expect(bookmarkState.items.map(item => item.key)).toEqual(['alice/hello-world'])

    channel.onmessage({
      data: {
        type: 'bookmarks-sync',
        scope: 'alice',
        items: [{
          key: 'alice/remote-post',
          author: 'alice',
          permlink: 'remote-post',
          title: 'Remote post',
          savedAt: 2000
        }],
        updatedAt: own.updatedAt + 2000,
        writer: 'remote-tab'
      }
    })
    expect(bookmarkState.items.map(item => item.key)).toEqual(['alice/remote-post'])
    expect(channel.messages).toHaveLength(1)
  })

  it('applies a local mutation on top of a newer stored list when an event was missed', () => {
    setBookmarkScope('alice')
    const channel = latestChannel(BOOKMARK_SYNC_CHANNEL)
    const stored = {
      version: 1,
      items: [{
        key: 'alice/remote-post',
        author: 'alice',
        permlink: 'remote-post',
        title: 'Remote post',
        savedAt: 2000
      }],
      updatedAt: Date.now() + 5000,
      writer: 'remote-tab'
    }
    localStorage.setItem(storedBookmarkKey('alice'), JSON.stringify(stored))

    expect(toggleBookmark('alice', post({ permlink: 'local-post' }), 1000)).toBe(true)

    const keys = bookmarkState.items.map(item => item.key)
    expect(keys).toContain('alice/remote-post')
    expect(keys).toContain('alice/local-post')
    expect(channel.messages).toHaveLength(1)
    expect(channel.messages[0].items.map(item => item.key)).toContain('alice/remote-post')
    const persisted = JSON.parse(localStorage.getItem(storedBookmarkKey('alice')))
    expect(persisted.updatedAt).toBeGreaterThan(stored.updatedAt)
    expect(persisted.writer).not.toBe('remote-tab')
  })

  it('keeps guest and signed-in scopes separate while syncing', () => {
    setBookmarkScope('')
    toggleBookmark('', post({ permlink: 'guest-post' }), 1000)

    const remotePayload = JSON.stringify({
      version: 1,
      items: [{
        key: 'alice/work-post',
        author: 'alice',
        permlink: 'work-post',
        title: 'Work',
        savedAt: 2000
      }],
      updatedAt: Date.now() + 5000,
      writer: 'remote-tab'
    })
    localStorage.setItem(storedBookmarkKey('alice'), remotePayload)
    window.dispatchEvent(new StorageEvent('storage', {
      key: storedBookmarkKey('alice'),
      newValue: remotePayload
    }))

    expect(bookmarkState.scope).toBe('guest')
    expect(bookmarkState.items.map(item => item.key)).toEqual(['alice/guest-post'])
    expect(bookmarksFor('alice').map(item => item.key)).toEqual(['alice/work-post'])
  })

  it('detaches listeners and closes the channel on cleanup', () => {
    setBookmarkScope('alice')
    const channel = latestChannel(BOOKMARK_SYNC_CHANNEL)
    expect(channel).not.toBeNull()

    cleanupBookmarkSync()
    expect(channel.closed).toBe(true)

    window.dispatchEvent(new StorageEvent('storage', {
      key: storedBookmarkKey('alice'),
      newValue: JSON.stringify({
        version: 1,
        items: [{
          key: 'alice/remote-post',
          author: 'alice',
          permlink: 'remote-post',
          title: 'Remote post',
          savedAt: 2000
        }],
        updatedAt: Date.now() + 5000,
        writer: 'remote-tab'
      })
    }))
    expect(bookmarkState.items).toEqual([])
  })
})
