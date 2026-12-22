import { describe, expect, it } from 'vitest'
import {
  OFFLINE_LIMITS,
  OFFLINE_RECORD_VERSION,
  OfflineLibraryError,
  createMemoryOfflineAdapter,
  createOfflineLibrary,
  formatOfflineBytes,
  isQuotaError,
  normalizeOfflineLimits,
  normalizeOfflineMetadata,
  normalizeOfflineRecord,
  offlineErrorMessage,
  offlineRecordId,
  planOfflineEvictions,
  prepareOfflineRecord,
  renderOfflineBody,
  sanitizeOfflineBody,
  utf8ByteLength
} from '../../src/services/offlineLibrary'

function post (overrides = {}) {
  return {
    author: 'alice',
    permlink: 'hello-world',
    title: 'Hello world',
    created: '2026-12-01T00:00:00',
    community_title: 'Hive',
    tags: ['Hive', 'writing'],
    body: 'Hello offline world',
    ...overrides
  }
}

function renderPlain (source) {
  return '<p>' + String(source)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;') + '</p>'
}

function quotaError () {
  const error = new Error('Storage full')
  error.name = 'QuotaExceededError'
  return error
}

describe('offline library helpers', () => {
  it('formats sizes and byte counts for CJK and emoji text', () => {
    expect(utf8ByteLength('')).toBe(0)
    expect(utf8ByteLength('abc')).toBe(3)
    expect(utf8ByteLength('héllo')).toBe(6)
    expect(utf8ByteLength('📚')).toBe(4)

    expect(formatOfflineBytes(0)).toBe('0 B')
    expect(formatOfflineBytes(512)).toBe('512 B')
    expect(formatOfflineBytes(1024)).toBe('1.0 KB')
    expect(formatOfflineBytes(10 * 1024)).toBe('10 KB')
    expect(formatOfflineBytes(1.5 * 1024 * 1024)).toBe('1.5 MB')
  })

  it('normalises limits and falls back on invalid values', () => {
    expect(normalizeOfflineLimits()).toEqual(OFFLINE_LIMITS)
    expect(normalizeOfflineLimits({ maxPosts: 0, maxTotalBytes: 1.9, maxBodyBytes: -3 })).toEqual({
      maxPosts: OFFLINE_LIMITS.maxPosts,
      maxTotalBytes: 1,
      maxBodyBytes: OFFLINE_LIMITS.maxBodyBytes
    })
    expect(normalizeOfflineLimits({ maxPosts: '4', maxTotalBytes: '2000', maxBodyBytes: '500' })).toEqual({
      maxPosts: 4,
      maxTotalBytes: 2000,
      maxBodyBytes: 500
    })
  })

  it('classifies quota errors and maps them to readable messages', () => {
    expect(isQuotaError({ name: 'QuotaExceededError' })).toBe(true)
    expect(isQuotaError({ code: 22 })).toBe(true)
    expect(isQuotaError(new Error('other'))).toBe(false)
    expect(isQuotaError(null)).toBe(false)

    const explicit = new OfflineLibraryError('too-large', 'Too big to keep offline')
    expect(offlineErrorMessage(explicit)).toBe('Too big to keep offline')
    expect(offlineErrorMessage(quotaError())).toContain('storage is full')
    expect(offlineErrorMessage(new Error('unknown'))).toContain('unavailable')
  })

  it('versions metadata, strips markup and bounds fields', () => {
    const meta = normalizeOfflineMetadata({
      scope: '@Alice',
      author: 'alice',
      permlink: 'Hello-World',
      title: '<b>My</b> title',
      community_title: '<i>Hive</i>',
      tags: ['#Hive', 'hive', 'Writing Notes', 'a', 'b', 'c', 'd', 'e', 'f', 'g'],
      savedAt: 1000,
      updatedAt: 500
    })

    expect(meta).toMatchObject({
      version: OFFLINE_RECORD_VERSION,
      id: 'alice|alice/hello-world',
      scope: 'alice',
      key: 'alice/hello-world',
      author: 'alice',
      permlink: 'hello-world',
      title: 'My title',
      community: 'Hive',
      savedAt: 1000,
      updatedAt: 1000
    })
    expect(meta.tags).toEqual(['hive', 'writing-notes', 'a', 'b', 'c', 'd', 'e', 'f', 'g'])
    expect(meta.tags).toHaveLength(9)
    expect(offlineRecordId('@Alice', 'alice/hello-world')).toBe('alice|alice/hello-world')

    expect(normalizeOfflineMetadata(null)).toBeNull()
    expect(normalizeOfflineMetadata({ author: 'alice' })).toBeNull()
    expect(normalizeOfflineMetadata({ ...meta, version: OFFLINE_RECORD_VERSION + 1 })).toBeNull()
    expect(normalizeOfflineMetadata({ ...meta, version: 1.5 })).toBeNull()
    expect(normalizeOfflineMetadata({ ...meta, version: undefined }).version).toBe(OFFLINE_RECORD_VERSION)
  })

  it('sanitizes body HTML and re-sanitizes records loaded from storage', () => {
    const dirty = [
      '<p>Readable</p>',
      '<script>alert(1)</script>',
      '<img src="x" onerror="alert(2)">',
      '<a href="javascript:alert(3)">bad</a>',
      '<form><input value="x"></form>',
      '<iframe src="https://evil.example/embed"></iframe>'
    ].join('')

    const clean = sanitizeOfflineBody(dirty)
    expect(clean).toContain('<p>Readable</p>')
    expect(clean).not.toMatch(/script|onerror|javascript:|<form|<iframe|evil\.example/i)
    expect(sanitizeOfflineBody('')).toBe('')
    expect(sanitizeOfflineBody(null)).toBe('')

    const record = normalizeOfflineRecord({
      scope: 'alice',
      author: 'alice',
      permlink: 'hello-world',
      bodyHtml: dirty
    })
    expect(record.version).toBe(OFFLINE_RECORD_VERSION)
    expect(record.bodyHtml).not.toMatch(/script|onerror|javascript:|<form/i)
    expect(record.bodyBytes).toBe(utf8ByteLength(record.bodyHtml))
    expect(record.key).toBe('alice/hello-world')

    expect(normalizeOfflineRecord({
      scope: 'alice',
      author: 'alice',
      permlink: 'hello-world',
      bodyHtml: '<script>alert(1)</script>'
    })).toBeNull()
    expect(normalizeOfflineRecord({
      scope: 'alice',
      author: 'alice',
      permlink: 'hello-world',
      version: OFFLINE_RECORD_VERSION + 1,
      bodyHtml: '<p>Future</p>'
    })).toBeNull()
  })

  it('renders sanitized bodies with the site renderer and demotes headings', async () => {
    const html = await renderOfflineBody('Hello', {
      renderPostBody: () => '<h1>Hello</h1><script>alert(1)</script>'
    })
    expect(html).toBe('<h2>Hello</h2>')

    const details = await renderOfflineBody('<details><summary>More</summary>Hidden</details>', {
      renderPostBody: renderPlain
    })
    expect(details).toContain('<details')
    expect(details).toContain('<summary')
    expect(details).toContain('Hidden')
  })

  it('rejects empty, oversized or unrenderable bodies with explicit codes', async () => {
    await expect(renderOfflineBody('   ', { renderPostBody: renderPlain }))
      .rejects.toMatchObject({ code: 'empty' })
    await expect(renderOfflineBody('tiny', { renderPostBody: () => '<script>bad()</script>' }))
      .rejects.toMatchObject({ code: 'empty' })
    await expect(renderOfflineBody('x'.repeat(50), {
      renderPostBody: renderPlain,
      maxBodyBytes: 20
    })).rejects.toMatchObject({ code: 'too-large' })
    await expect(renderOfflineBody('tiny', {
      renderPostBody: () => '<p>' + 'a'.repeat(100) + '</p>',
      maxBodyBytes: 20
    })).rejects.toMatchObject({ code: 'too-large' })
    await expect(renderOfflineBody('tiny', {
      renderPostBody: () => { throw new Error('renderer failed') }
    })).rejects.toMatchObject({ code: 'render' })
  })

  it('prepares a versioned sanitized record without trusting the renderer', async () => {
    const record = await prepareOfflineRecord(post(), {
      viewer: '@Alice',
      now: 5000,
      renderPostBody: source => '<h1>' + source + '</h1><img src=x onerror=alert(1)>'
    })

    expect(record).toMatchObject({
      version: OFFLINE_RECORD_VERSION,
      id: 'alice|alice/hello-world',
      scope: 'alice',
      key: 'alice/hello-world',
      author: 'alice',
      permlink: 'hello-world',
      title: 'Hello world',
      community: 'Hive',
      savedAt: 5000,
      updatedAt: 5000
    })
    expect(record.bodyHtml).toContain('<h2>Hello offline world</h2>')
    expect(record.bodyHtml).not.toMatch(/script|onerror/i)
    expect(record.bodyBytes).toBe(utf8ByteLength(record.bodyHtml))

    await expect(prepareOfflineRecord(null, { renderPostBody: renderPlain }))
      .rejects.toMatchObject({ code: 'invalid' })
    await expect(prepareOfflineRecord({ author: 'alice' }, { renderPostBody: renderPlain }))
      .rejects.toMatchObject({ code: 'invalid' })
  })

  it('plans evictions by count and bytes without mutating input', () => {
    const items = [
      { key: 'alice/one', bodyBytes: 600, savedAt: 1000 },
      { key: 'alice/two', bodyBytes: 600, savedAt: 2000 },
      { key: 'alice/three', bodyBytes: 600, savedAt: 3000 }
    ]
    const snapshot = items.map(item => ({ ...item }))

    const countPlan = planOfflineEvictions(items, { key: 'alice/new', bodyBytes: 600 }, {
      maxPosts: 3,
      maxTotalBytes: 5000,
      maxBodyBytes: 1500
    })
    expect(countPlan.evicted.map(item => item.key)).toEqual(['alice/one'])
    expect(countPlan.totalBytes).toBe(1800)
    expect(countPlan.tooLarge).toBe(false)

    const bytePlan = planOfflineEvictions(items, { key: 'alice/new', bodyBytes: 600 }, {
      maxPosts: 10,
      maxTotalBytes: 1500,
      maxBodyBytes: 1500
    })
    expect(bytePlan.evicted.map(item => item.key)).toEqual(['alice/one', 'alice/two'])
    expect(bytePlan.totalBytes).toBe(1200)
    expect(bytePlan.tooLarge).toBe(false)

    const tooLarge = planOfflineEvictions(items, { key: 'alice/new', bodyBytes: 1500 }, {
      maxPosts: 10,
      maxTotalBytes: 1000,
      maxBodyBytes: 1500
    })
    expect(tooLarge.evicted).toEqual([])
    expect(tooLarge.tooLarge).toBe(true)
    expect(items).toEqual(snapshot)
  })
})

describe('offline library lifecycle with an injected adapter', () => {
  function storageManager (usage = 1024, quota = 4096) {
    return {
      estimate: async () => ({ usage, quota }),
      persisted: async () => true
    }
  }

  function libraryWith (adapter = createMemoryOfflineAdapter(), options = {}) {
    return createOfflineLibrary({
      adapter,
      backend: 'memory',
      durable: false,
      warning: 'Copies last until this tab closes.',
      storageManager: storageManager(),
      ...options
    })
  }

  it('saves, lists, reads and scopes records without storing body HTML in metadata', async () => {
    const library = libraryWith()
    const first = await library.save('@Alice', post({ permlink: 'one', title: 'One', body: 'First body' }), {
      now: 1000,
      renderPostBody: renderPlain
    })
    const second = await library.save('alice', post({ permlink: 'two', title: 'Two', body: 'Second body' }), {
      now: 2000,
      renderPostBody: renderPlain
    })
    await library.save('bob', post({ author: 'bob', permlink: 'three', title: 'Three', body: 'Bob body' }), {
      now: 1500,
      renderPostBody: renderPlain
    })

    expect(first.evicted).toEqual([])
    expect(first.record.bodyHtml).toBeUndefined()
    expect(second.record).toMatchObject({ key: 'alice/two', savedAt: 2000, updatedAt: 2000 })

    const items = await library.load('alice')
    expect(items.map(item => item.key)).toEqual(['alice/two', 'alice/one'])
    expect(items.every(item => item.bodyHtml === undefined)).toBe(true)

    expect(library.state).toMatchObject({
      scope: 'alice',
      backend: 'memory',
      durable: false,
      warning: 'Copies last until this tab closes.',
      loaded: true,
      loading: false,
      usage: 1024,
      quota: 4096,
      persisted: true
    })
    expect(library.state.bytes).toBe(items.reduce((sum, item) => sum + item.bodyBytes, 0))

    const full = await library.get('alice', 'alice/one')
    expect(full.bodyHtml).toContain('<p>First body</p>')
    expect(await library.get('alice', 'bob/three')).toBeNull()
    expect((await library.load('bob')).map(item => item.key)).toEqual(['bob/three'])
  })

  it('re-sanitizes stored records when reading them back', async () => {
    const adapter = createMemoryOfflineAdapter()
    await adapter.put({
      version: OFFLINE_RECORD_VERSION,
      id: 'alice|alice/tampered',
      scope: 'alice',
      key: 'alice/tampered',
      author: 'alice',
      permlink: 'tampered',
      title: 'Tampered',
      community: '',
      created: '',
      tags: [],
      bodyBytes: 40,
      savedAt: 1000,
      updatedAt: 1000,
      bodyHtml: '<p>Kept</p><script>alert(1)</script><img src=x onerror=alert(2)>'
    })

    const library = libraryWith(adapter)
    const record = await library.get('alice', 'alice/tampered')
    expect(record.bodyHtml).toContain('<p>Kept</p>')
    expect(record.bodyHtml).not.toMatch(/script|onerror/i)
  })

  it('preserves the original saved time when refreshing an existing copy', async () => {
    const library = libraryWith()
    await library.save('alice', post({ title: 'Old title', body: 'Old body' }), {
      now: 1000,
      renderPostBody: renderPlain
    })
    const refreshed = await library.save('alice', post({ title: 'New title', body: 'New body' }), {
      now: 5000,
      renderPostBody: renderPlain
    })

    expect(refreshed.record).toMatchObject({
      key: 'alice/hello-world',
      title: 'New title',
      savedAt: 1000,
      updatedAt: 5000
    })
    const items = await library.load('alice')
    expect(items).toHaveLength(1)
    expect(items[0].title).toBe('New title')
    const full = await library.get('alice', 'alice/hello-world')
    expect(full.bodyHtml).toContain('New body')
    expect(full.bodyHtml).not.toContain('Old body')
  })

  it('removes and clears only the requested scope', async () => {
    const library = libraryWith()
    await library.save('alice', post({ permlink: 'one' }), { now: 1000, renderPostBody: renderPlain })
    await library.save('alice', post({ permlink: 'two' }), { now: 2000, renderPostBody: renderPlain })
    await library.save('bob', post({ author: 'bob', permlink: 'three' }), { now: 1500, renderPostBody: renderPlain })
    await library.load('alice')

    expect(await library.remove('alice', 'alice/one')).toBe(true)
    expect(await library.remove('alice', 'alice/one')).toBe(false)
    expect(library.state.items.map(item => item.key)).toEqual(['alice/two'])
    expect(await library.get('alice', 'alice/two')).not.toBeNull()

    await library.clear('alice')
    expect(await library.load('alice')).toEqual([])
    expect(library.state.items).toEqual([])
    expect(await library.get('alice', 'alice/two')).toBeNull()
    expect(await library.get('bob', 'bob/three')).not.toBeNull()
  })

  it('evicts the oldest copies when count or size limits are reached', async () => {
    const library = libraryWith(createMemoryOfflineAdapter(), { limits: { maxPosts: 2 } })
    await library.save('alice', post({ permlink: 'one', body: 'One' }), { now: 1000, renderPostBody: renderPlain })
    await library.save('alice', post({ permlink: 'two', body: 'Two' }), { now: 2000, renderPostBody: renderPlain })
    const third = await library.save('alice', post({ permlink: 'three', body: 'Three' }), {
      now: 3000,
      renderPostBody: renderPlain
    })

    expect(third.evicted.map(item => item.key)).toEqual(['alice/one'])
    expect((await library.load('alice')).map(item => item.key)).toEqual(['alice/three', 'alice/two'])
    expect(await library.get('alice', 'alice/one')).toBeNull()

    const oversized = await library.save('alice', post({ permlink: 'four', body: 'x'.repeat(200) }), {
      now: 4000,
      renderPostBody: renderPlain,
      limits: { maxBodyBytes: 50 }
    }).catch(error => error)
    expect(oversized).toBeInstanceOf(OfflineLibraryError)
    expect(oversized.code).toBe('too-large')
  })

  it('frees space after a quota failure and keeps the newest copy', async () => {
    const base = createMemoryOfflineAdapter()
    const existing = await prepareOfflineRecord(post({ permlink: 'one', body: 'Existing body' }), {
      viewer: 'alice',
      now: 1000,
      renderPostBody: renderPlain
    })
    await base.put(existing)

    let rejectNewPut = true
    const adapter = {
      ...base,
      async put (record) {
        if (rejectNewPut && record.key === 'alice/two') throw quotaError()
        return base.put(record)
      },
      async delete (id) {
        await base.delete(id)
        rejectNewPut = false
      }
    }

    const library = libraryWith(adapter)
    const result = await library.save('alice', post({ permlink: 'two', body: 'New body' }), {
      now: 2000,
      renderPostBody: renderPlain
    })

    expect(result.evicted.map(item => item.key)).toEqual(['alice/one'])
    expect(await library.get('alice', 'alice/one')).toBeNull()
    expect((await library.get('alice', 'alice/two')).bodyHtml).toContain('New body')
    expect((await library.load('alice')).map(item => item.key)).toEqual(['alice/two'])
  })

  it('surfaces quota failures and storage failures cleanly', async () => {
    const base = createMemoryOfflineAdapter()
    const quotaLibrary = libraryWith({
      ...base,
      async put () { throw quotaError() }
    })
    await expect(quotaLibrary.save('alice', post(), { renderPostBody: renderPlain }))
      .rejects.toMatchObject({ code: 'quota' })

    const brokenLibrary = libraryWith({
      ...base,
      async listMetadata () { throw new Error('database offline') }
    })
    expect(await brokenLibrary.load('alice')).toEqual([])
    expect(brokenLibrary.state.loaded).toBe(true)
    expect(brokenLibrary.state.error).toContain('unavailable')
  })

  it('falls back to a flagged in-memory backend when IndexedDB is unavailable', async () => {
    const missing = createOfflineLibrary({ indexedDB: null, storageManager: null })
    await missing.load('alice')
    expect(missing.state).toMatchObject({
      backend: 'memory',
      durable: false,
      loaded: true,
      usage: null,
      quota: null,
      persisted: false
    })
    expect(missing.state.warning).toContain('Offline storage is not available')
    await missing.save('alice', post(), { now: 1000, renderPostBody: renderPlain })
    expect((await missing.get('alice', 'alice/hello-world')).bodyHtml).toContain('Hello offline world')

    const blocked = createOfflineLibrary({
      indexedDB: { open () { throw new Error('blocked') } },
      storageManager: null
    })
    await blocked.load('alice')
    expect(blocked.state.backend).toBe('memory')
    expect(blocked.state.warning).toContain('could not be opened')
  })
})
