import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildFeedJson, buildFeedRss, FEED_DEFAULT_ITEMS, FEED_MAX_ITEMS } from '../../src/services/feed/feedXml'
import { createMemoryCache, handle } from '../../deploy/origin/metadata-core.mjs'

function post (author, permlink, overrides = {}) {
  return {
    author,
    permlink,
    title: 'A post by ' + author,
    body: 'Hello **Hive** & friends.',
    created: '2026-12-01T10:00:00',
    json_metadata: { tags: ['hive', 'art', 'hive-123456'] },
    ...overrides
  }
}

describe('buildFeedRss', () => {
  it('builds a valid channel with escaped items', () => {
    const xml = buildFeedRss({
      title: 'Banksia & friends',
      description: 'Posts <and> things',
      link: 'https://banksia.io/front',
      selfUrl: 'https://banksia.io/front/feed.xml',
      posts: [post('alice', 'one'), post('bob', 'two')],
      baseUrl: 'https://banksia.io',
      now: new Date('2026-12-08T00:00:00Z')
    })
    expect(xml).toContain('<rss version="2.0"')
    expect(xml).toContain('<title>Banksia &amp; friends</title>')
    expect(xml).toContain('<description>Posts &lt;and&gt; things</description>')
    expect(xml).toContain('<link>https://banksia.io/@alice/one</link>')
    expect(xml).toContain('<dc:creator>alice</dc:creator>')
    expect(xml).toContain('<category>hive</category>')
    expect(xml).toContain('<category>art</category>')
    expect(xml).not.toContain('hive-123456')
    expect(xml).toContain('rel="self"')
  })

  it('stays valid with no posts and reports the build time', () => {
    const xml = buildFeedRss({
      title: 'Empty feed',
      posts: [],
      now: new Date('2026-12-08T00:00:00Z')
    })
    expect(xml).toContain('<channel>')
    expect(xml).toContain('</rss>')
    expect(xml).not.toContain('<item>')
    expect(xml).toContain('Tue, 08 Dec 2026 00:00:00 GMT')
  })

  it('advertises a next page in the Atom namespace', () => {
    const xml = buildFeedRss({
      posts: [post('alice', 'one')],
      nextUrl: 'https://banksia.io/front/feed.xml?start_author=alice&start_permlink=one'
    })
    expect(xml).toContain('rel="next"')
    expect(xml).toContain('start_author=alice&amp;start_permlink=one')
  })

  it('caps items and skips rows without an author or permlink', () => {
    const many = Array.from({ length: FEED_MAX_ITEMS + 10 }, (_, index) => post('a' + index, 'p' + index))
    expect((buildFeedRss({ posts: many, limit: FEED_MAX_ITEMS + 10 }).match(/<item>/g) || []).length).toBe(FEED_MAX_ITEMS)
    expect((buildFeedRss({ posts: many.slice(0, FEED_DEFAULT_ITEMS + 5) }).match(/<item>/g) || []).length)
      .toBe(FEED_DEFAULT_ITEMS)
    expect((buildFeedRss({ posts: many, limit: FEED_DEFAULT_ITEMS + 5 }).match(/<item>/g) || []).length)
      .toBe(FEED_DEFAULT_ITEMS + 5)
    expect((buildFeedRss({ posts: [{ author: 'a' }, { permlink: 'p' }, post('ok', 'p')] }).match(/<item>/g) || []).length)
      .toBe(1)
  })
})

describe('buildFeedJson', () => {
  it('builds JSON Feed 1.1 with authors, tags and dates', () => {
    const json = JSON.parse(buildFeedJson({
      title: 'Banksia & friends',
      link: 'https://banksia.io/front',
      selfUrl: 'https://banksia.io/front/feed.json',
      posts: [post('alice', 'one')],
      baseUrl: 'https://banksia.io'
    }))
    expect(json.version).toBe('https://jsonfeed.org/version/1.1')
    expect(json.title).toBe('Banksia & friends')
    expect(json.home_page_url).toBe('https://banksia.io/front')
    expect(json.feed_url).toBe('https://banksia.io/front/feed.json')
    expect(json.items).toHaveLength(1)
    expect(json.items[0]).toMatchObject({
      id: 'https://banksia.io/@alice/one',
      url: 'https://banksia.io/@alice/one',
      title: 'A post by alice',
      authors: [{ name: 'alice', url: 'https://banksia.io/@alice' }],
      tags: ['hive', 'art']
    })
    expect(json.items[0].date_published).toMatch(/^2026-12-01T10:00:00/)
  })

  it('stays valid when empty and includes next_url', () => {
    const json = JSON.parse(buildFeedJson({
      title: 'Empty',
      posts: [],
      nextUrl: 'https://banksia.io/front/feed.json?start_author=a&start_permlink=b'
    }))
    expect(json.items).toEqual([])
    expect(json.next_url).toContain('start_author=a')
  })
})

describe('apex feed routes', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function mockRpc (result, calls = []) {
    vi.stubGlobal('fetch', async (url, options) => {
      calls.push({ url, body: JSON.parse(options.body) })
      return {
        ok: true,
        json: async () => ({ jsonrpc: '2.0', id: 1, result })
      }
    })
  }

  it('answers HEAD without a body and does not cache it', async () => {
    const calls = []
    mockRpc([post('alice', 'one')], calls)
    const cache = createMemoryCache()
    const response = await handle(new Request('https://banksia.io/tag/hive/feed.xml', { method: 'HEAD' }), { cache })
    expect(response.status).toBe(200)
    expect(response.headers.get('x-hive-meta')).toBe('feed-xml-tag')
    expect(response.headers.get('content-type')).toContain('application/rss+xml')
    expect(await response.text()).toBe('')
    expect(cache.size).toBe(0)
    expect(calls).toHaveLength(1)
  })

  it('serves a tag feed with the bridge method and an RSS content type', async () => {
    const calls = []
    mockRpc([post('alice', 'one'), post('bob', 'two')], calls)
    const response = await handle(new Request('https://banksia.io/tag/hive/feed.xml'), {
      cache: createMemoryCache()
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/rss+xml')
    expect(response.headers.get('cache-control')).toContain('max-age=300')
    const xml = await response.text()
    expect(xml).toContain('<title>Banksia — #hive</title>')
    expect(xml).toContain('https://banksia.io/@alice/one')
    expect(calls[0].body.method).toBe('bridge.get_ranked_posts')
    expect(calls[0].body.params).toMatchObject({ tag: 'hive', sort: 'created', limit: 20 })
  })

  it('serves an account feed through get_account_posts', async () => {
    const calls = []
    mockRpc([post('alice', 'one')], calls)
    const response = await handle(new Request('https://banksia.io/@alice/feed.xml'), {
      cache: createMemoryCache()
    })
    expect((await response.text())).toContain('<title>Banksia — @alice</title>')
    expect(calls[0].body.method).toBe('bridge.get_account_posts')
    expect(calls[0].body.params).toMatchObject({ account: 'alice', sort: 'posts' })
  })

  it('serves JSON Feed with the JSON content type and next_url', async () => {
    const calls = []
    mockRpc([post('alice', 'one')], calls)
    const response = await handle(new Request('https://banksia.io/tag/hive/feed.json?limit=1'), {
      cache: createMemoryCache()
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/feed+json')
    const json = await response.json()
    expect(json.version).toBe('https://jsonfeed.org/version/1.1')
    expect(json.items).toHaveLength(1)
    expect(json.next_url).toContain('start_author=alice')
    expect(json.next_url).toContain('start_permlink=one')
  })

  it('passes an explicit cursor to the bridge call', async () => {
    const calls = []
    mockRpc([post('bob', 'two')], calls)
    const response = await handle(new Request(
      'https://banksia.io/front/feed.json?limit=1&start_author=alice&start_permlink=one'
    ), { cache: createMemoryCache() })
    expect(response.status).toBe(200)
    expect(calls[0].body.params).toMatchObject({
      sort: 'created',
      limit: 1,
      start_author: 'alice',
      start_permlink: 'one'
    })
  })

  it('serves the front feed and caches repeat reads', async () => {
    const calls = []
    mockRpc([post('alice', 'one')], calls)
    const cache = createMemoryCache()
    const first = await handle(new Request('https://banksia.io/front/feed.xml'), { cache })
    const second = await handle(new Request('https://banksia.io/front/feed.xml'), { cache })
    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(calls).toHaveLength(1)
    expect(await second.text()).toContain('<title>Banksia — Front page</title>')
  })

  it('returns 503 instead of an empty feed when every node fails', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('down') })
    const response = await handle(new Request('https://banksia.io/front/feed.xml'), {
      cache: createMemoryCache()
    })
    expect(response.status).toBe(503)
    expect(response.headers.get('x-hive-meta')).toBe('feed-error')
  })

  it('does not treat unrelated apex routes as feeds', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('should not be called')
    })
    const response = await handle(new Request('https://banksia.io/c/hive-123456'), {
      cache: createMemoryCache()
    })
    expect(response).toBeNull()
  })
})
