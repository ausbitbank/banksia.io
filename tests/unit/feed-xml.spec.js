import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildFeedRss, FEED_DEFAULT_ITEMS, FEED_MAX_ITEMS } from '../../src/services/feedXml'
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
