import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_HIVE_RPCS, configureHiveRpcs, createMemoryCache, handle, parseHiveRpcs } from '../../deploy/origin/metadata-core.mjs'

const ORIGIN_HTML = [
  '<!doctype html><html><head>',
  '<title>@alice: a-post — Hive post</title>',
  '<meta name="description" content="Hive post by @alice: a-post.">',
  '<meta name="twitter:title" content="@alice: a-post — Hive post">',
  '<meta name="twitter:image" content="https://images.hive.blog/u/alice/avatar">',
  '<link rel="canonical" href="https://hive.ausbit.dev/@alice/a-post">',
  '</head><body><main data-seo-shell><h1>@alice: a-post</h1><p>Hive post</p></main></body></html>'
].join('')

const POST = {
  author: 'alice',
  permlink: 'a-post',
  title: 'A real post title',
  body: 'The body of a real post.',
  created: '2026-11-23T10:00:00',
  last_update: '2026-11-23T10:00:00',
  json_metadata: JSON.stringify({ image: ['https://images.hive.blog/cover.png'] })
}

function previewRequest (userAgent, accept = '*/*') {
  return new Request('https://hive.ausbit.dev/@alice/a-post', {
    method: 'GET',
    headers: { accept, 'user-agent': userAgent }
  })
}

function stubNetwork () {
  const calls = { rpc: 0 }
  vi.stubGlobal('fetch', vi.fn(async () => {
    calls.rpc += 1
    return new Response(JSON.stringify({ result: POST }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  }))
  return calls
}

function claimedAccount (blog = {}) {
  return {
    name: 'alice',
    posting_json_metadata: JSON.stringify({
      profile: { name: 'Alice' },
      'banksia.io': {
        blog: {
          version: 1,
          claimed: true,
          title: 'Alice writes',
          ...blog
        }
      }
    })
  }
}

/** The apex post path reads the post first, then the author account. */
function stubApexNetwork ({ account = claimedAccount(), post = POST } = {}) {
  vi.stubGlobal('fetch', vi.fn(async (input, init = {}) => {
    const body = JSON.parse(init.body)
    const result = body.method === 'condenser_api.get_accounts'
      ? (account ? [account] : [])
      : body.method === 'bridge.get_post'
        ? post
        : null
    return new Response(JSON.stringify({ result }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  }))
}

/** A chain that answers every RPC with a null result (unknown account/post). */
function stubNullNetwork () {
  const calls = { rpc: 0 }
  vi.stubGlobal('fetch', vi.fn(async () => {
    calls.rpc += 1
    return new Response(JSON.stringify({ result: null }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  }))
  return calls
}

function blogRequest (pathname = '/no-such-post', method = 'GET') {
  return new Request('https://alice.banksia.io' + pathname, {
    method,
    headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0' }
  })
}

function apexAccountRequest (account = 'nobody') {
  return new Request('https://banksia.io/@' + account, {
    headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0' }
  })
}

function apexRequest (pathname) {
  return new Request('https://banksia.io' + pathname, {
    headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0' }
  })
}

function stubEntityNetwork (results) {
  vi.stubGlobal('fetch', vi.fn(async (input, init = {}) => {
    const body = JSON.parse(init.body)
    return new Response(JSON.stringify({ result: results[body.method] ?? null }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  }))
}

afterEach(() => {
  configureHiveRpcs('')
  vi.unstubAllGlobals()
})

describe('origin metadata service', () => {
  it('rewrites metadata for X/Twitter, whose crawler does not ask for text/html', async () => {
    const calls = stubNetwork()
    const response = await handle(previewRequest('Twitterbot/1.0'), { shell: ORIGIN_HTML })
    const html = await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('hit')
    expect(calls.rpc).toBe(2)
    expect(html).toContain('A real post title')
    expect(html).toContain('<meta name="twitter:image" content="https://images.hive.blog/800x0/https://images.hive.blog/cover.png">')
    expect(html).toContain('"publisher":{"@type":"Organization","name":"Banksia"')
    expect(html).toContain('"isPartOf":{"@type":"Blog"')
    expect(html).toContain('"@type":"BreadcrumbList"')
    expect(html).toContain('"position":1,"name":"Home"')
  })

  it('canonicalises an apex post that the author’s claimed blog publishes', async () => {
    stubApexNetwork()
    const html = await (await handle(previewRequest('Twitterbot/1.0'), { shell: ORIGIN_HTML })).text()

    expect(html).toContain('<link rel="canonical" href="https://alice.banksia.io/a-post">')
    expect(html).toContain('property="og:url" content="https://alice.banksia.io/a-post"')
    expect(html).toContain('"mainEntityOfPage":{"@type":"WebPage","@id":"https://alice.banksia.io/a-post"}')
    expect(html).toContain('"url":"https://alice.banksia.io/a-post"')
  })

  it('keeps an apex post self-canonical while the author’s blog is unclaimed', async () => {
    stubApexNetwork({
      account: {
        name: 'alice',
        posting_json_metadata: JSON.stringify({ profile: { name: 'Alice' } })
      }
    })
    const html = await (await handle(previewRequest('Twitterbot/1.0'), { shell: ORIGIN_HTML })).text()

    expect(html).toContain('<link rel="canonical" href="https://banksia.io/@alice/a-post">')
    expect(html).not.toContain('alice.banksia.io/a-post')
  })

  it('keeps an apex post self-canonical when the claimed blog hides it', async () => {
    stubApexNetwork({ account: claimedAccount({ hiddenPosts: ['a-post'] }) })
    const html = await (await handle(previewRequest('Twitterbot/1.0'), { shell: ORIGIN_HTML })).text()

    expect(html).toContain('<link rel="canonical" href="https://banksia.io/@alice/a-post">')
    expect(html).not.toContain('alice.banksia.io/a-post')
  })

  it('does not hand a comment URL to the blog canonical', async () => {
    stubApexNetwork({ post: { ...POST, parent_author: 'bob', depth: 1 } })
    const html = await (await handle(previewRequest('Twitterbot/1.0'), { shell: ORIGIN_HTML })).text()

    expect(html).toContain('<link rel="canonical" href="https://banksia.io/@alice/a-post">')
    expect(html).not.toContain('alice.banksia.io/a-post')
  })

  it('rewrites a blog product detail with Product/Offer JSON-LD', async () => {
    const account = {
      name: 'alice',
      posting_json_metadata: JSON.stringify({
        'banksia.io': {
          blog: { version: 1, claimed: true, title: 'Alice writes', shop: { enabled: true, title: 'Shop' } }
        }
      })
    }
    const product = {
      author: 'alice',
      permlink: 'managed-hosting',
      title: 'Managed hosting',
      body: 'Hosting for a Hive project.',
      created: '2026-11-18T10:00:00',
      json_metadata: JSON.stringify({
        content_type: 'product',
        version: 0.1,
        currency: 'HIVE:HBD',
        price: 25,
        subscription: 0,
        status: 1,
        image: ['https://images.hive.blog/hosting.png']
      })
    }
    vi.stubGlobal('fetch', vi.fn(async (input, init = {}) => {
      const body = JSON.parse(init.body)
      let result = null
      if (body.method === 'condenser_api.get_accounts') result = [account]
      else if (body.method === 'bridge.get_profile') result = { name: 'alice', metadata: { profile: { name: 'Alice' } } }
      else if (body.method === 'bridge.get_post') result = product
      return new Response(JSON.stringify({ result }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    }))

    const response = await handle(new Request('http://alice.banksia.io/shop/managed-hosting', {
      headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0' }
    }), { shell: ORIGIN_HTML })
    const html = await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('blog')
    expect(html).toContain('<title>Managed hosting — Shop — Alice writes</title>')
    expect(html).toContain('<link rel="canonical" href="https://alice.banksia.io/shop/managed-hosting">')
    expect(html).toContain('"@type":"Product"')
    expect(html).toContain('"price":"25.000"')
    expect(html).toContain('"priceCurrency":"HBD"')
    expect(html).toContain('https://schema.org/InStock')
  })

  it('serves real metadata to clients that do not send text/html', async () => {
    const calls = stubNetwork()
    const response = await handle(previewRequest('SomeScript/1.0'), { shell: ORIGIN_HTML })

    expect(response.headers.get('x-hive-meta')).toBe('hit')
    expect(calls.rpc).toBe(2)
    expect(await response.text()).toContain('A real post title')
  })

  it('serves a repeated preview from the in-process cache', async () => {
    const calls = stubNetwork()
    const cache = createMemoryCache()

    await (await handle(previewRequest('Twitterbot/1.0'), { shell: ORIGIN_HTML, cache })).text()
    await (await handle(previewRequest('Twitterbot/1.0'), { shell: ORIGIN_HTML, cache })).text()

    expect(calls.rpc).toBe(2)
  })

  it('coalesces concurrent producers for the same key', async () => {
    let calls = 0
    let release
    const gate = new Promise(resolve => { release = resolve })
    const cache = createMemoryCache()
    const producer = async () => {
      calls += 1
      await gate
      return { ok: true }
    }
    const first = cache.coalesce('same-key', producer)
    const second = cache.coalesce('same-key', producer)
    release()
    expect(await first).toEqual({ ok: true })
    expect(await second).toEqual({ ok: true })
    expect(calls).toBe(1)
  })

  it('evicts by bytes as well as entry count', () => {
    const cache = createMemoryCache({ max: 10, maxBytes: 10 })
    cache.set('a', { status: 200, headers: {}, body: '12345' })
    cache.set('b', { status: 200, headers: {}, body: '12345' })
    expect(cache.size).toBe(2)
    expect(cache.bytes).toBe(10)

    cache.set('c', { status: 200, headers: {}, body: '12345' })
    expect(cache.size).toBe(2)
    expect(cache.bytes).toBe(10)
    expect(cache.get('a')).toBeNull()
    expect(cache.get('b')).not.toBeNull()
    expect(cache.get('c')).not.toBeNull()
  })

  it('does not cache a body larger than the byte budget', () => {
    const cache = createMemoryCache({ maxBytes: 4 })
    cache.set('big', { status: 200, headers: {}, body: '12345' })
    expect(cache.size).toBe(0)
    expect(cache.bytes).toBe(0)
  })

  it('replaces an entry without double-counting its bytes', () => {
    const cache = createMemoryCache({ maxBytes: 100 })
    cache.set('a', { status: 200, headers: {}, body: '12345' })
    cache.set('a', { status: 200, headers: {}, body: '1234567890' })
    expect(cache.size).toBe(1)
    expect(cache.bytes).toBe(10)
  })

  it('keeps underscores inside words in titles', async () => {
    stubApexNetwork({ post: { ...POST, title: 'snake_case and _emphasis_' } })
    const response = await handle(previewRequest('Twitterbot/1.0'), { shell: ORIGIN_HTML })
    const html = await response.text()
    expect(html).toContain('snake_case and emphasis')
    expect(html).not.toContain('snakecase')
  })

  it('handles Fediverse preview fetchers that do not send text/html either', async () => {
    const calls = stubNetwork()
    const response = await handle(previewRequest('http.rb/5.1.1 (Mastodon/4.2.0; +https://mastodon.social/)'), { shell: ORIGIN_HTML })
    const html = await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('hit')
    expect(calls.rpc).toBe(2)
    expect(html).toContain('A real post title')
  })

  it('negative-caches a blog miss so a repeated request stops calling Hive', async () => {
    const calls = stubNullNetwork()
    const cache = createMemoryCache()

    const first = await handle(blogRequest('/no-such-post'), { shell: ORIGIN_HTML, cache })
    await first.text()
    // 3 endpoints for get_accounts + 3 for get_profile, all returning null.
    expect(calls.rpc).toBe(6)

    const second = await handle(blogRequest('/no-such-post'), { shell: ORIGIN_HTML, cache })
    const html = await second.text()

    expect(calls.rpc).toBe(6)
    expect(second.headers.get('x-hive-meta')).toBe('blog-miss')
    expect(html).toContain('data-seo-shell')
  })

  it('marks a blog miss as a short-lived public response', async () => {
    stubNullNetwork()
    const response = await handle(blogRequest('/no-such-post'), {
      shell: ORIGIN_HTML,
      cache: createMemoryCache()
    })
    await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('blog-miss')
    expect(response.headers.get('cache-control')).toContain('public')
    expect(response.headers.get('cache-control')).toContain('max-age=30')
  })

  it('marks an unknown apex account noindex and drops the homepage canonical', async () => {
    stubNullNetwork()
    const response = await handle(apexAccountRequest(), { shell: ORIGIN_HTML, cache: createMemoryCache() })
    const html = await response.text()

    expect(response.headers.get('x-robots-tag')).toBe('noindex, follow')
    expect(html).toContain('<meta name="robots" content="noindex, follow">')
    expect(html).not.toContain('rel="canonical"')
    expect(html).not.toContain('hive.ausbit.dev/@alice/a-post')
    expect(html).toContain('Page not found — Banksia')
  })

  it('negative-caches an unknown apex account', async () => {
    const calls = stubNullNetwork()
    const cache = createMemoryCache()

    const first = await handle(apexAccountRequest(), { shell: ORIGIN_HTML, cache })
    await first.text()
    expect(first.headers.get('x-hive-meta')).toBe('miss')
    expect(first.headers.get('cache-control')).toContain('max-age=30')
    expect(calls.rpc).toBe(3)

    const second = await handle(apexAccountRequest(), { shell: ORIGIN_HTML, cache })
    await second.text()

    expect(second.headers.get('x-hive-meta')).toBe('miss')
    expect(calls.rpc).toBe(3)
  })

  it('does not negative-cache a HEAD blog miss', async () => {
    const calls = stubNullNetwork()
    const cache = createMemoryCache()

    const head = await handle(blogRequest('/no-such-post', 'HEAD'), { shell: ORIGIN_HTML, cache })
    await head.text()
    expect(head.headers.get('cache-control')).toBe('no-cache')
    expect(calls.rpc).toBe(6)

    // The HEAD response was not stored, so the first GET still performs the lookups.
    const get = await handle(blogRequest('/no-such-post'), { shell: ORIGIN_HTML, cache })
    await get.text()
    expect(get.headers.get('x-hive-meta')).toBe('blog-miss')
    expect(calls.rpc).toBe(12)
  })

  it('rewrites a real block from its chain header', async () => {
    stubEntityNetwork({
      'condenser_api.get_block_header': {
        previous: '0123456789abcdef',
        timestamp: '2026-12-05T10:00:00',
        witness: 'blocktrades'
      }
    })
    const response = await handle(apexRequest('/b/98765432'), { shell: ORIGIN_HTML })
    const html = await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('hit')
    expect(html).toContain('<title>Hive block 98765432 by @blocktrades</title>')
    expect(html).toContain('produced at 2026-12-05T10:00:00')
    expect(html).toContain('<link rel="canonical" href="https://banksia.io/b/98765432">')
    expect(html).toContain('"@type":"WebPage"')
    expect(html).toContain('"@type":"BreadcrumbList"')
  })

  it('rewrites a real transaction with its block and operation count', async () => {
    const txid = 'ab'.repeat(32)
    stubEntityNetwork({
      'condenser_api.get_transaction': {
        transaction_id: txid,
        block_num: 98765432,
        transaction: { operations: [['vote', {}], ['comment', {}]] }
      }
    })
    const response = await handle(apexRequest('/tx/' + txid), { shell: ORIGIN_HTML })
    const html = await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('hit')
    expect(html).toContain('<title>Hive transaction abababababababab…</title>')
    expect(html).toContain('in block 98765432 with 2 operations')
    expect(html).toContain('<link rel="canonical" href="https://banksia.io/tx/' + txid + '">')
  })

  it('rewrites a real proposal with its subject and status', async () => {
    stubEntityNetwork({
      'database_api.find_proposals': {
        proposals: [{
          id: 42,
          subject: 'Fund a public Hive API',
          creator: 'alice',
          status: 'active',
          daily_pay: '100.000 HBD'
        }]
      }
    })
    const response = await handle(apexRequest('/proposals/42'), { shell: ORIGIN_HTML })
    const html = await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('hit')
    expect(html).toContain('<title>Fund a public Hive API — Hive proposal</title>')
    expect(html).toContain('by @alice, status: active, daily pay 100.000 HBD')
    expect(html).toContain('<link rel="canonical" href="https://banksia.io/proposals/42">')
  })

  it('marks missing blocks, transactions and proposals noindex', async () => {
    const paths = ['/b/999999999', '/tx/' + 'a'.repeat(64), '/proposals/999999']
    for (const path of paths) {
      stubNullNetwork()
      const response = await handle(apexRequest(path), { shell: ORIGIN_HTML, cache: createMemoryCache() })
      const html = await response.text()

      expect(response.status).toBe(200)
      expect(response.headers.get('x-hive-meta')).toBe('miss')
      expect(response.headers.get('x-robots-tag')).toBe('noindex, follow')
      expect(html).toContain('<meta name="robots" content="noindex, follow">')
      expect(html).not.toContain('rel="canonical"')
      expect(html).toContain('Page not found — Banksia')
    }
  })

  it('parses operator HIVE_RPC_URLS with validation and public fallbacks', () => {
    expect(parseHiveRpcs('')).toEqual(DEFAULT_HIVE_RPCS)
    expect(parseHiveRpcs('  ,  ')).toEqual(DEFAULT_HIVE_RPCS)
    expect(parseHiveRpcs('ftp://rpc.invalid,not-a-url')).toEqual(DEFAULT_HIVE_RPCS)
    expect(parseHiveRpcs('https://rpc.one.example, not-a-url, ftp://rpc.two.example, https://rpc.one.example')).toEqual(['https://rpc.one.example'])
  })

  it('uses configured HIVE_RPC_URLS endpoints for metadata lookups', async () => {
    configureHiveRpcs('https://rpc.one.example,https://rpc.two.example')
    const urls = []
    vi.stubGlobal('fetch', vi.fn(async input => {
      urls.push(String(input))
      return new Response(JSON.stringify({ result: POST }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    }))

    const response = await handle(previewRequest('Twitterbot'), { shell: ORIGIN_HTML, cache: createMemoryCache() })
    await response.text()

    expect(urls.length).toBeGreaterThan(0)
    expect(urls.every(url => url === 'https://rpc.one.example')).toBe(true)
  })

  it('falls back to public RPC defaults when HIVE_RPC_URLS contains no valid endpoint', async () => {
    configureHiveRpcs('not-a-url')
    const urls = []
    vi.stubGlobal('fetch', vi.fn(async input => {
      urls.push(String(input))
      return new Response(JSON.stringify({ result: POST }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    }))

    const response = await handle(previewRequest('Twitterbot'), { shell: ORIGIN_HTML, cache: createMemoryCache() })
    await response.text()

    expect(urls[0]).toBe(DEFAULT_HIVE_RPCS[0])
  })

  it('fails open to the noindex shell when the RPC is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('rpc down')
    }))
    const response = await handle(apexRequest('/b/98765432'), { shell: ORIGIN_HTML })
    const html = await response.text()

    expect(response.status).toBe(200)
    expect(response.headers.get('x-robots-tag')).toBe('noindex, follow')
    expect(html).toContain('Page not found — Banksia')
    expect(html).not.toContain('Hive block 98765432')
  })
})
