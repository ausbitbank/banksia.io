import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { Quasar } from 'quasar'
import {
  CACHE_TTL_MS,
  DEFAULT_ORIGIN,
  DEFAULT_PUBLIC_ORIGIN,
  EMBED_CSP,
  createEmbedHandler,
  escapeHtml,
  handleEmbedRequest,
  isValidAccount,
  isValidBlockNum,
  isValidPermlink,
  parseEmbedPath,
  parseOEmbedSourceUrl,
  plainExcerpt,
  renderAccountEmbed,
  renderBlockEmbed,
  renderMarketEmbed,
  renderOEmbed,
  renderPostEmbed,
  safeImageUrl
} from '../../deploy/embeds/server.mjs'
import EmbedBuilder from '../../src/pages/embedBuilder.vue'

const NOW = Date.UTC(2026, 0, 2, 3, 4, 5)

const POST = {
  author: 'alice',
  permlink: 'hello-world',
  title: 'Hello Hive',
  body: '<p>Hello &amp; welcome to Hive.</p>',
  created: '2026-01-02T03:04:05',
  pending_payout_value: '12.345 HBD',
  json_metadata: JSON.stringify({ image: ['https://images.hive.blog/p/thumb.jpg'] })
}

const ACCOUNT = {
  name: 'alice',
  reputation: 72.345,
  posting_json_metadata: JSON.stringify({
    profile: {
      name: 'Alice Builder',
      about: '<p>About Alice</p>',
      profile_image: 'https://images.hive.blog/u/alice/avatar.png'
    }
  })
}

const BLOCK = {
  block_num: 12345678,
  timestamp: '2026-01-02T03:04:05',
  witness: 'good-witness',
  transactions: [{}, {}],
  block_id: '0123456789abcdef'
}

function rpcResponse (result) {
  return {
    ok: true,
    status: 200,
    async json () {
      return { jsonrpc: '2.0', id: 1, result }
    }
  }
}

function rpcErrorResponse (message = 'boom') {
  return {
    ok: true,
    status: 200,
    async json () {
      return { jsonrpc: '2.0', id: 1, error: { code: -32000, message } }
    }
  }
}

function rpcFetch (responder) {
  return vi.fn(async (url, init = {}) => {
    const body = JSON.parse(init.body)
    return rpcResponse(await responder(body, url, init))
  })
}

function postFetch () {
  return rpcFetch(() => POST)
}

function makeRequest (url, extra = {}) {
  return { method: 'GET', url, headers: {}, ...extra }
}

function parseJson (result) {
  return JSON.parse(result.body)
}

describe('embed helpers', () => {
  it('escapes HTML metacharacters', () => {
    expect(escapeHtml(`<script>alert("x")</script> & 'quoted'`))
      .toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quoted&#39;')
    expect(escapeHtml(null)).toBe('')
  })

  it('turns markup and markdown into plain excerpts without angle brackets', () => {
    expect(plainExcerpt('<script>alert(1)</script><p>Hello <b>world</b></p>')).toBe('Hello world')
    expect(plainExcerpt('<img src=x onerror=alert(1)>Safe &amp; sound')).toBe('Safe & sound')
    expect(plainExcerpt('## Heading\n\n![alt](https://example.com/a.png) [link](https://example.com) `code`'))
      .toBe('Heading alt link code')
    expect(plainExcerpt('&lt;script&gt;alert(1)&lt;/script&gt;Text')).not.toMatch(/[<>]/)
    expect(plainExcerpt('<b>1234567890</b>', 5)).toBe('1234…')
    expect(plainExcerpt('anything', 0)).toBe('')
    expect(plainExcerpt(null)).toBe('')
  })

  it('allows only safe allowlisted https image URLs', () => {
    expect(safeImageUrl('https://images.hive.blog/p/abc.jpg?width=100'))
      .toBe('https://images.hive.blog/p/abc.jpg?width=100')
    expect(safeImageUrl('https://cdn.steemitimages.com/a.jpg')).toBe('https://cdn.steemitimages.com/a.jpg')
    expect(safeImageUrl('https://i.peakd.com/a.jpg')).toBe('https://i.peakd.com/a.jpg')
    expect(safeImageUrl('http://images.hive.blog/a.jpg')).toBe('')
    expect(safeImageUrl('javascript:alert(1)')).toBe('')
    expect(safeImageUrl('data:image/png;base64,AAAA')).toBe('')
    expect(safeImageUrl('https://evil.example/a.jpg')).toBe('')
    expect(safeImageUrl('https://images.hive.blog.evil.example/a.jpg')).toBe('')
    expect(safeImageUrl('https://user:pass@images.hive.blog/a.jpg')).toBe('')
    expect(safeImageUrl('https://images.hive.blog:8443/a.jpg')).toBe('')
    expect(safeImageUrl('https://images.hive.blog/a.jpg" onerror="alert(1)')).toBe('')
    expect(safeImageUrl('https://images.hive.blog.evil.example/a.jpg')).toBe('')
    expect(safeImageUrl(null)).toBe('')
  })

  it('validates account, permlink and block inputs strictly', () => {
    expect(isValidAccount('alice')).toBe(true)
    expect(isValidAccount('hive-123')).toBe(true)
    expect(isValidAccount('hive.fund')).toBe(true)
    expect(isValidAccount('alice.bob')).toBe(true)
    expect(isValidAccount('Alice')).toBe(false)
    expect(isValidAccount('al-')).toBe(false)
    expect(isValidAccount('a')).toBe(false)
    expect(isValidAccount('a'.repeat(17))).toBe(false)
    expect(isValidAccount('alice--bob')).toBe(false)
    expect(isValidAccount('.alice')).toBe(false)
    expect(isValidAccount('alice.')).toBe(false)
    expect(isValidAccount('alice..bob')).toBe(false)
    expect(isValidAccount('alice.-bob')).toBe(false)
    expect(isValidAccount('alice.b')).toBe(false)
    expect(isValidPermlink('hello-world')).toBe(true)
    expect(isValidPermlink('hello-')).toBe(false)
    expect(isValidPermlink('Hello')).toBe(false)
    expect(isValidPermlink('a'.repeat(260))).toBe(false)
    expect(isValidBlockNum('12345678')).toBe(true)
    expect(isValidBlockNum(12345678)).toBe(true)
    expect(isValidBlockNum('0')).toBe(false)
    expect(isValidBlockNum('0123')).toBe(false)
    expect(isValidBlockNum('4294967296')).toBe(false)
    expect(isValidBlockNum('-1')).toBe(false)
  })
})

describe('parseEmbedPath', () => {
  it('accepts post, account, block and market paths with encoded/trailing variants', () => {
    expect(parseEmbedPath('/embed/v1/post/@alice/hello-world')).toEqual({
      ok: true, type: 'post', author: 'alice', permlink: 'hello-world'
    })
    expect(parseEmbedPath('/embed/v1/post/alice/hello-world/')).toEqual({
      ok: true, type: 'post', author: 'alice', permlink: 'hello-world'
    })
    expect(parseEmbedPath('/embed/v1/post/%40alice/hello%2Dworld/')).toEqual({
      ok: true, type: 'post', author: 'alice', permlink: 'hello-world'
    })
    expect(parseEmbedPath('/embed/v1/account/@alice')).toEqual({ ok: true, type: 'account', account: 'alice' })
    expect(parseEmbedPath('/embed/v1/account/alice/')).toEqual({ ok: true, type: 'account', account: 'alice' })
    expect(parseEmbedPath('/embed/v1/account/@hive.fund')).toEqual({ ok: true, type: 'account', account: 'hive.fund' })
    expect(parseEmbedPath('/embed/v1/post/@hive.fund/hello-world')).toEqual({
      ok: true, type: 'post', author: 'hive.fund', permlink: 'hello-world'
    })
    expect(parseEmbedPath('/embed/v1/block/12345678')).toEqual({ ok: true, type: 'block', blockNum: 12345678 })
    expect(parseEmbedPath('/embed/v1/market')).toEqual({ ok: true, type: 'market' })
  })

  it('rejects invalid parameters and unknown embed paths', () => {
    expect(parseEmbedPath('/embed/v1/post/@Alice/hello-world')).toMatchObject({ ok: false, status: 400, error: 'invalid_author' })
    expect(parseEmbedPath('/embed/v1/post/@alice/Bad_Permlink')).toMatchObject({ ok: false, error: 'invalid_permlink' })
    expect(parseEmbedPath('/embed/v1/post/@alice')).toMatchObject({ ok: false, error: 'invalid_path' })
    expect(parseEmbedPath('/embed/v1/account/not-valid-account-name')).toMatchObject({ ok: false, error: 'invalid_account' })
    expect(parseEmbedPath('/embed/v1/account/hive.b')).toMatchObject({ ok: false, error: 'invalid_account' })
    expect(parseEmbedPath('/embed/v1/post/@alice.bob/hello-world')).toMatchObject({ ok: true, type: 'post', author: 'alice.bob' })
    expect(parseEmbedPath('/embed/v1/block/0')).toMatchObject({ ok: false, error: 'invalid_block' })
    expect(parseEmbedPath('/embed/v1/block/4294967296')).toMatchObject({ ok: false, error: 'invalid_block' })
    expect(parseEmbedPath('/embed/v1/post/%E0%A4%A/hello')).toMatchObject({ ok: false, error: 'invalid_encoding' })
    expect(parseEmbedPath('/embed/v2/post/@alice/hello-world')).toBeNull()
    expect(parseEmbedPath('/embed/v1/unknown')).toBeNull()
    expect(parseEmbedPath('/somewhere/else')).toBeNull()
    expect(parseEmbedPath(null)).toBeNull()
  })

  it('maps Banksia and Hive URLs for oEmbed only', () => {
    expect(parseOEmbedSourceUrl('https://banksia.io/@alice/hello-world')).toEqual({
      ok: true, type: 'post', author: 'alice', permlink: 'hello-world'
    })
    expect(parseOEmbedSourceUrl('https://www.hive.blog/@alice/hello-world/')).toEqual({
      ok: true, type: 'post', author: 'alice', permlink: 'hello-world'
    })
    expect(parseOEmbedSourceUrl('https://hive.blog/hive-123/@alice/hello-world')).toEqual({
      ok: true, type: 'post', author: 'alice', permlink: 'hello-world'
    })
    expect(parseOEmbedSourceUrl('https://banksia.io/@alice')).toEqual({ ok: true, type: 'account', account: 'alice' })
    expect(parseOEmbedSourceUrl('https://banksia.io/b/12345678')).toEqual({ ok: true, type: 'block', blockNum: 12345678 })
    expect(parseOEmbedSourceUrl('https://banksia.io/account/@alice')).toEqual({ ok: true, type: 'account', account: 'alice' })
    expect(parseOEmbedSourceUrl('https://banksia.io/@hive.fund')).toEqual({ ok: true, type: 'account', account: 'hive.fund' })
    expect(parseOEmbedSourceUrl('https://banksia.io/@hive.fund/hello-world')).toEqual({
      ok: true, type: 'post', author: 'hive.fund', permlink: 'hello-world'
    })
    expect(parseOEmbedSourceUrl('https://banksia.io/embed/v1/post/@alice/hello-world')).toEqual({
      ok: true, type: 'post', author: 'alice', permlink: 'hello-world'
    })
    expect(parseOEmbedSourceUrl('http://banksia.io/@alice/hello-world').ok).toBe(false)
    expect(parseOEmbedSourceUrl('https://evil.example/@alice/hello-world').ok).toBe(false)
    expect(parseOEmbedSourceUrl('not a url').ok).toBe(false)
    expect(parseOEmbedSourceUrl('https://banksia.io/@alice/Bad_Permlink').ok).toBe(false)
    expect(parseOEmbedSourceUrl(null).ok).toBe(false)
  })
})

describe('embed card renderers', () => {
  it('renders a safe post card and escapes XSS while picking only a safe thumbnail', () => {
    const html = renderPostEmbed({
      author: 'alice',
      permlink: 'safe-post',
      title: '<script>alert("x")</script>Hello <b>world</b> & friends',
      body: '<img src=x onerror="alert(1)"><p>Read "this" &amp; that</p><script>alert(2)</script>',
      created: '2026-01-02T03:04:05',
      pending_payout_value: '12.345 HBD',
      json_metadata: JSON.stringify({
        image: ['javascript:alert(1)', 'https://evil.example/x.png', 'https://images.hive.blog/p/safe.jpg']
      })
    }, { theme: 'dark', compact: true, publicOrigin: 'https://banksia.io' })

    expect(html).toContain('<!doctype html>')
    expect(html).toContain('embed-theme--dark')
    expect(html).toContain('embed-card is-compact')
    expect(html).toContain('Hello world &amp; friends')
    expect(html).toContain('Read &quot;this&quot; &amp; that')
    expect(html).toContain('by <span class="embed-author">@alice</span>')
    expect(html).toContain('datetime="2026-01-02T03:04:05.000Z"')
    expect(html).toContain('12.345 HBD')
    expect(html).toContain('src="https://images.hive.blog/p/safe.jpg"')
    expect(html).toContain('href="https://banksia.io/@alice/safe-post"')
    expect(html).toContain('target="_blank" rel="noopener noreferrer"')
    expect(html).not.toMatch(/<script/i)
    expect(html).not.toContain('onerror=')
    expect(html).not.toContain('javascript:')
    expect(html).not.toContain('evil.example')
    expect(html).not.toContain('alert(')
    expect(html).not.toMatch(/<img[^>]+src="(?!https:\/\/images\.hive\.blog\/)/i)
  })

  it('omits unsafe post images and keeps defaults honest', () => {
    const html = renderPostEmbed({
      author: 'alice',
      permlink: 'no-image',
      json_metadata: { image: ['http://images.hive.blog/x.jpg', 'https://evil.example/x.jpg'] }
    }, { publicOrigin: 'https://banksia.io' })

    expect(html).not.toContain('<img')
    expect(html).toContain('>no-image</h1>')
    expect(html).toContain('embed-theme--light')
    expect(html).not.toContain('class="embed-card is-compact"')
  })

  it('renders a safe account card with profile fields and reputation', () => {
    const html = renderAccountEmbed({
      name: 'alice',
      reputation: '72.345',
      json_metadata: JSON.stringify({
        profile: { profile_image: 'https://images.hive.blog/u/alice/avatar.png' }
      }),
      posting_json_metadata: JSON.stringify({
        profile: {
          name: '<b>Alice</b> <script>alert(1)</script>Builder',
          about: '<script>alert(2)</script><p>Hello "friends" &amp; Hive</p>'
        }
      })
    }, { publicOrigin: 'https://banksia.io' })

    expect(html).toContain('Alice Builder')
    expect(html).toContain('@alice')
    expect(html).toContain('Hello &quot;friends&quot; &amp; Hive')
    expect(html).toContain('Reputation 72.3')
    expect(html).toContain('src="https://images.hive.blog/u/alice/avatar.png"')
    expect(html).toContain('href="https://banksia.io/@alice"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).not.toMatch(/<script/i)
    expect(html).not.toContain('alert(')
  })

  it('omits unsafe avatars and supports compact account cards', () => {
    const html = renderAccountEmbed({
      name: 'bob',
      about: 'A long about text that should be shortened for the compact card layout when needed.',
      posting_json_metadata: JSON.stringify({
        profile: { name: 'Bob', profile_image: 'http://images.hive.blog/bob.png' }
      })
    }, { compact: true, publicOrigin: 'https://banksia.io' })

    expect(html).not.toContain('<img')
    expect(html).toContain('Bob')
    expect(html).toContain('embed-card is-compact')
    expect(html).toContain('href="https://banksia.io/@bob"')
  })

  it('renders block facts and escapes untrusted block IDs', () => {
    const html = renderBlockEmbed({
      ...BLOCK,
      block_id: '0123<script>alert(1)</script>'
    }, { publicOrigin: 'https://banksia.io' })

    expect(html).toContain('Block #12345678')
    expect(html).toContain('good-witness')
    expect(html).toContain('2 transactions')
    expect(html).toContain('datetime="2026-01-02T03:04:05.000Z"')
    expect(html).toContain('href="https://banksia.io/b/12345678"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).not.toMatch(/<script/i)
    expect(html).not.toContain('alert(')

    const empty = renderBlockEmbed({}, {})
    expect(empty).toContain('Hive block')
    expect(empty).not.toContain('<time')
    expect(empty).not.toContain('Witness')
  })

  it('renders a market card from ticker values without fabricating fields', () => {
    const html = renderMarketEmbed({
      latest: '0.345',
      percent_change: 2.5,
      lowest_ask: '0.344',
      highest_bid: '0.343',
      volume: '123456.78'
    }, { publicOrigin: 'https://banksia.io' })

    expect(html).toContain('HIVE / HBD market')
    expect(html).toContain('Latest 0.345')
    expect(html).toContain('24h +2.50%')
    expect(html).toContain('Lowest ask 0.344')
    expect(html).toContain('Highest bid 0.343')
    expect(html).toContain('Volume 123456.78')
    expect(html).not.toContain('undefined')

    const empty = renderMarketEmbed({}, {})
    expect(empty).toContain('HIVE / HBD market')
    expect(empty).not.toContain('undefined')
  })
})

describe('renderOEmbed', () => {
  it('builds oEmbed 1.0 rich payloads with escaped iframe HTML', () => {
    const payload = renderOEmbed(
      { ok: true, type: 'post', author: 'alice', permlink: 'hello-world' },
      { publicOrigin: 'https://banksia.io', theme: 'dark', compact: true, maxWidth: 300, maxHeight: 150 }
    )

    expect(payload).toMatchObject({
      type: 'rich',
      version: '1.0',
      provider_name: 'Banksia',
      provider_url: 'https://banksia.io',
      author_name: 'alice',
      author_url: 'https://banksia.io/@alice'
    })
    expect(payload.width).toBeLessThanOrEqual(300)
    expect(payload.height).toBeLessThanOrEqual(150)
    expect(payload.html).toContain('src="https://banksia.io/embed/v1/post/@alice/hello-world?theme=dark&amp;compact=1"')
    expect(payload.html).toContain('title="Post by @alice"')
    expect(payload.html).toContain('width="' + payload.width + '" height="' + payload.height + '"')
    expect(payload.html).not.toMatch(/<script/i)
  })

  it('supports account/block payloads and rejects invalid targets', () => {
    expect(renderOEmbed({ ok: true, type: 'account', account: 'alice' })).toMatchObject({
      html: expect.stringContaining('/embed/v1/account/alice'),
      width: 420,
      height: 320
    })
    expect(renderOEmbed({ ok: true, type: 'block', blockNum: 12345678 })).toMatchObject({
      html: expect.stringContaining('/embed/v1/block/12345678'),
      width: 420,
      height: 200
    })
    expect(renderOEmbed({ ok: true, type: 'post', author: 'Bad', permlink: 'x' })).toBeNull()
    expect(renderOEmbed({ ok: false })).toBeNull()
    expect(renderOEmbed(null)).toBeNull()
  })
})

describe('handleEmbedRequest embeds', () => {
  it('renders a post through injected RPC with strict headers and no scripts', async () => {
    const fetchImpl = postFetch()
    const result = await handleEmbedRequest(
      makeRequest('/embed/v1/post/@alice/hello-world?theme=dark&compact=1'),
      { fetchImpl, now: () => NOW }
    )

    expect(result.status).toBe(200)
    expect(result.headers['content-security-policy']).toBe(EMBED_CSP)
    expect(EMBED_CSP).toBe("default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; form-action 'none'; frame-ancestors *")
    expect(result.headers['cache-control']).toBe('public, max-age=300')
    expect(result.headers.etag).toMatch(/^"[a-f0-9]{32}"$/)
    expect(result.headers['content-type']).toContain('text/html')
    expect(result.headers['set-cookie']).toBeUndefined()
    expect(result.headers['access-control-allow-origin']).toBeUndefined()
    expect(result.body).toContain('Hello Hive')
    expect(result.body).toContain('@alice')
    expect(result.body).toContain('https://images.hive.blog/p/thumb.jpg')
    expect(result.body).toContain('View on Banksia')
    expect(result.body).toContain('embed-theme--dark')
    expect(result.body).toContain('is-compact')
    expect(result.body).not.toMatch(/<script/i)

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe(DEFAULT_ORIGIN)
    expect(init.method).toBe('POST')
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(init.body)).toEqual({
      jsonrpc: '2.0',
      id: 1,
      method: 'bridge.get_post',
      params: { author: 'alice', permlink: 'hello-world', observer: '' }
    })
  })

  it('uses the direct params object for every post endpoint path variant', async () => {
    const paths = [
      { path: '/embed/v1/post/@alice/hello-world', author: 'alice' },
      { path: '/embed/v1/post/alice/hello-world/', author: 'alice' },
      { path: '/embed/v1/post/%40alice/hello%2Dworld/', author: 'alice' },
      { path: '/embed/v1/post/@hive.fund/hello-world/', author: 'hive.fund' }
    ]

    for (const { path, author } of paths) {
      const fetchImpl = postFetch()
      const result = await handleEmbedRequest(makeRequest(path), { fetchImpl, now: () => NOW })
      expect(result.status).toBe(200)
      expect(fetchImpl).toHaveBeenCalledTimes(1)
      const [, init] = fetchImpl.mock.calls[0]
      expect(JSON.parse(init.body)).toEqual({
        jsonrpc: '2.0',
        id: 1,
        method: 'bridge.get_post',
        params: { author, permlink: 'hello-world', observer: '' }
      })
    }
  })

  it('loads account, block and market embeds from Hive RPC', async () => {
    const calls = []
    const fetchImpl = rpcFetch(body => {
      calls.push(body)
      if (body.method === 'condenser_api.get_accounts') return [ACCOUNT]
      if (body.method === 'condenser_api.get_block') return BLOCK
      if (body.method === 'condenser_api.get_ticker') {
        return { latest: '0.345', percent_change: 2.5, lowest_ask: '0.344', highest_bid: '0.343', volume: '123456.78' }
      }
      throw new Error('unexpected method ' + body.method)
    })
    const deps = { fetchImpl, now: () => NOW, cache: new Map() }

    const account = await handleEmbedRequest(makeRequest('/embed/v1/account/@alice?compact=1'), deps)
    expect(account.status).toBe(200)
    expect(account.body).toContain('Alice Builder')
    expect(account.body).toContain('About Alice')
    expect(account.body).toContain('Reputation 72.3')
    expect(account.body).toContain('https://images.hive.blog/u/alice/avatar.png')
    expect(account.body).toContain('rel="noopener noreferrer"')
    expect(account.headers['content-security-policy']).toBe(EMBED_CSP)
    expect(account.headers['cache-control']).toBe('public, max-age=300')

    const block = await handleEmbedRequest(makeRequest('/embed/v1/block/12345678'), deps)
    expect(block.status).toBe(200)
    expect(block.body).toContain('Block #12345678')
    expect(block.body).toContain('Witness @good-witness')
    expect(block.body).toContain('2 transactions')
    expect(block.body).toContain('href="https://banksia.io/b/12345678"')
    expect(block.headers['content-security-policy']).toBe(EMBED_CSP)
    expect(block.headers['cache-control']).toBe('public, max-age=600')
    expect(block.headers['access-control-allow-origin']).toBeUndefined()

    const market = await handleEmbedRequest(makeRequest('/embed/v1/market'), deps)
    expect(market.status).toBe(200)
    expect(market.body).toContain('HIVE / HBD market')
    expect(market.body).toContain('Latest 0.345')
    expect(market.body).toContain('24h +2.50%')
    expect(market.headers['cache-control']).toBe('public, max-age=60')

    expect(calls[0]).toEqual({
      jsonrpc: '2.0',
      id: 1,
      method: 'condenser_api.get_accounts',
      params: [['alice']]
    })
    expect(calls[1]).toEqual({
      jsonrpc: '2.0',
      id: 1,
      method: 'condenser_api.get_block',
      params: [12345678]
    })
    expect(calls[2].method).toBe('condenser_api.get_ticker')
    expect(calls[2].params).toEqual([])
  })

  it('rejects invalid parameters before calling upstream', async () => {
    const fetchImpl = vi.fn()
    const urls = [
      '/embed/v1/post/@Alice/hello-world',
      '/embed/v1/post/@alice/Bad_Permlink',
      '/embed/v1/account/not-valid-account-name',
      '/embed/v1/block/0',
      '/embed/v1/block/4294967296',
      '/embed/v1/post/%E0%A4%A/hello'
    ]

    for (const url of urls) {
      const result = await handleEmbedRequest(makeRequest(url), { fetchImpl })
      expect(result.status).toBe(400)
      expect(result.headers['content-security-policy']).toBe(EMBED_CSP)
      expect(result.headers['cache-control']).toBe('no-store')
      expect(result.headers.etag).toBeUndefined()
      expect(result.body).not.toMatch(/<script/i)
      expect(result.body).not.toContain('Bad_Permlink')
      expect(result.body).not.toContain('not-valid-account-name')
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns honest HTML error cards for missing resources and upstream failures', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(rpcResponse(null))
      .mockResolvedValueOnce(rpcResponse([]))
      .mockRejectedValueOnce(new Error('internal secret upstream token'))
      .mockResolvedValueOnce(rpcErrorResponse('secret rpc error detail'))

    const missingPost = await handleEmbedRequest(
      makeRequest('/embed/v1/post/@alice/hello-world'),
      { fetchImpl, now: () => NOW }
    )
    expect(missingPost.status).toBe(404)
    expect(missingPost.body).toContain('could not be found')
    expect(missingPost.headers['content-security-policy']).toBe(EMBED_CSP)
    expect(missingPost.headers['cache-control']).toBe('no-store')
    expect(missingPost.headers.etag).toBeUndefined()

    const missingAccount = await handleEmbedRequest(
      makeRequest('/embed/v1/account/alice'),
      { fetchImpl, now: () => NOW }
    )
    expect(missingAccount.status).toBe(404)
    expect(missingAccount.body).toContain('could not be found')

    const networkFailure = await handleEmbedRequest(
      makeRequest('/embed/v1/post/@alice/hello-world'),
      { fetchImpl, now: () => NOW }
    )
    expect(networkFailure.status).toBe(502)
    expect(networkFailure.body).toContain('Could not load this post from Hive right now.')
    expect(networkFailure.body).not.toContain('secret')
    expect(networkFailure.headers['content-security-policy']).toBe(EMBED_CSP)
    expect(networkFailure.headers['cache-control']).toBe('no-store')
    expect(networkFailure.body).not.toMatch(/<script/i)

    const rpcFailure = await handleEmbedRequest(
      makeRequest('/embed/v1/account/alice'),
      { fetchImpl, now: () => NOW }
    )
    expect(rpcFailure.status).toBe(502)
    expect(rpcFailure.body).not.toContain('secret')
    expect(rpcFailure.body).not.toContain('rpc error')
    expect(rpcFailure.headers['content-security-policy']).toBe(EMBED_CSP)
  })

  it('returns 404 when bridge.get_post reports that the post does not exist', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      async json () {
        return {
          jsonrpc: '2.0',
          id: 1,
          error: {
            code: -32602,
            message: 'Assert Exception',
            data: {
              code: 10,
              extension: { assertion_expression: 'Post alice/hello-world does not exist' }
            }
          }
        }
      }
    })
    const result = await handleEmbedRequest(
      makeRequest('/embed/v1/post/@alice/hello-world'),
      { fetchImpl, now: () => NOW }
    )
    expect(result.status).toBe(404)
    expect(result.body).toContain('could not be found')
    expect(result.headers['cache-control']).toBe('no-store')
    expect(result.headers['content-security-policy']).toBe(EMBED_CSP)
  })

  it('returns 404 for unknown embed and non-embed routes', async () => {
    const fetchImpl = vi.fn()
    const unknownEmbed = await handleEmbedRequest(makeRequest('/embed/v1/unknown'), { fetchImpl })
    expect(unknownEmbed.status).toBe(404)
    expect(unknownEmbed.headers['content-security-policy']).toBe(EMBED_CSP)

    const elsewhere = await handleEmbedRequest(makeRequest('/somewhere'), { fetchImpl })
    expect(elsewhere.status).toBe(404)
    expect(parseJson(elsewhere)).toEqual({ error: 'not_found' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('answers the health probe without touching upstream', async () => {
    const fetchImpl = vi.fn()
    const get = await handleEmbedRequest(makeRequest('/health'), { fetchImpl })
    expect(get.status).toBe(200)
    expect(get.headers['content-type']).toContain('application/json')
    expect(get.headers['cache-control']).toBe('no-store')
    expect(parseJson(get)).toEqual({ ok: true, service: 'banksia-embeds' })

    const head = await handleEmbedRequest(makeRequest('/health', { method: 'HEAD' }), { fetchImpl })
    expect(head.status).toBe(200)
    expect(head.body).toBe('')

    const post = await handleEmbedRequest(makeRequest('/health', { method: 'POST' }), { fetchImpl })
    expect(post.status).toBe(405)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('times out a hanging upstream and returns 502', async () => {
    let aborted = false
    const fetchImpl = vi.fn((url, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        aborted = true
        reject(new Error('aborted'))
      })
    }))
    const result = await handleEmbedRequest(
      makeRequest('/embed/v1/post/@alice/hello-world'),
      { fetchImpl, timeoutMs: 10 }
    )

    expect(result.status).toBe(502)
    expect(aborted).toBe(true)
    expect(result.body).toContain('Could not load this post from Hive right now.')
    expect(result.headers['content-security-policy']).toBe(EMBED_CSP)
    expect(result.headers['cache-control']).toBe('no-store')
  })

  it('caches successful upstream results and never caches failures', async () => {
    let time = 1000
    const cache = new Map()
    const fetchImpl = postFetch()
    const deps = { fetchImpl, cache, now: () => time }

    const first = await handleEmbedRequest(makeRequest('/embed/v1/post/@alice/hello-world'), deps)
    const second = await handleEmbedRequest(makeRequest('/embed/v1/post/@alice/hello-world'), deps)
    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    time += CACHE_TTL_MS
    const third = await handleEmbedRequest(makeRequest('/embed/v1/post/@alice/hello-world'), deps)
    expect(third.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(2)

    const failing = vi.fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue(rpcResponse(POST))
    const failureCache = new Map()
    const failureDeps = { fetchImpl: failing, cache: failureCache, now: () => 1000 }
    const failed = await handleEmbedRequest(makeRequest('/embed/v1/post/@alice/hello-world'), failureDeps)
    const retried = await handleEmbedRequest(makeRequest('/embed/v1/post/@alice/hello-world'), failureDeps)
    expect(failed.status).toBe(502)
    expect(retried.status).toBe(200)
    expect(failing).toHaveBeenCalledTimes(2)
  })

  it('supports ETag revalidation and HEAD without a body', async () => {
    const fetchImpl = postFetch()
    const deps = { fetchImpl, now: () => NOW, cache: new Map() }
    const url = '/embed/v1/post/@alice/hello-world'

    const get = await handleEmbedRequest(makeRequest(url), deps)
    expect(get.status).toBe(200)
    expect(get.headers.etag).toMatch(/^"[a-f0-9]{32}"$/)

    const notModified = await handleEmbedRequest(
      makeRequest(url, { headers: { 'If-None-Match': get.headers.etag } }),
      deps
    )
    expect(notModified.status).toBe(304)
    expect(notModified.body).toBe('')
    expect(notModified.headers.etag).toBe(get.headers.etag)
    expect(notModified.headers['content-length']).toBeUndefined()
    expect(notModified.headers['content-security-policy']).toBe(EMBED_CSP)

    const weakListMatch = await handleEmbedRequest(
      makeRequest(url, { headers: { 'if-none-match': 'W/"other", ' + get.headers.etag } }),
      deps
    )
    expect(weakListMatch.status).toBe(304)

    const other = await handleEmbedRequest(
      makeRequest(url, { headers: { 'If-None-Match': '"not-matching"' } }),
      deps
    )
    expect(other.status).toBe(200)
    expect(other.body).toContain('Hello Hive')

    const head = await handleEmbedRequest(makeRequest(url, { method: 'HEAD' }), deps)
    expect(head.status).toBe(200)
    expect(head.body).toBe('')
    expect(head.headers['content-length']).toBe(String(Buffer.byteLength(get.body)))
    expect(head.headers.etag).toBe(get.headers.etag)
    expect(head.headers['content-security-policy']).toBe(EMBED_CSP)
  })

  it('rejects non-GET/HEAD methods and oversized requests', async () => {
    const fetchImpl = vi.fn()

    const post = await handleEmbedRequest(
      makeRequest('/embed/v1/post/@alice/hello-world', { method: 'POST' }),
      { fetchImpl }
    )
    expect(post.status).toBe(405)
    expect(post.headers.allow).toBe('GET, HEAD')
    expect(post.headers['content-security-policy']).toBe(EMBED_CSP)
    expect(post.body).toContain('only supports GET and HEAD')

    const oembedOptions = await handleEmbedRequest(
      makeRequest('/oembed?url=https%3A%2F%2Fbanksia.io%2F%40alice', { method: 'OPTIONS' }),
      { fetchImpl }
    )
    expect(oembedOptions.status).toBe(405)
    expect(oembedOptions.headers.allow).toBe('GET, HEAD')
    expect(oembedOptions.headers['access-control-allow-origin']).toBe('*')

    const longUrl = await handleEmbedRequest(
      makeRequest('/embed/v1/post/@alice/' + 'a'.repeat(2100)),
      { fetchImpl }
    )
    expect(longUrl.status).toBe(414)
    expect(longUrl.headers['content-security-policy']).toBe(EMBED_CSP)
    expect(longUrl.headers['cache-control']).toBe('no-store')

    const longQuery = await handleEmbedRequest(
      makeRequest('/oembed?url=' + 'x'.repeat(1100)),
      { fetchImpl }
    )
    expect(longQuery.status).toBe(414)
    expect(longQuery.headers['access-control-allow-origin']).toBe('*')

    const longEmbedQuery = await handleEmbedRequest(
      makeRequest('/embed/v1/post/@alice/hello-world?theme=' + 'x'.repeat(1100)),
      { fetchImpl }
    )
    expect(longEmbedQuery.status).toBe(414)
    expect(longEmbedQuery.headers['content-security-policy']).toBe(EMBED_CSP)

    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('oEmbed endpoint', () => {
  it('returns oEmbed 1.0 JSON with CORS, cache and iframe HTML', async () => {
    const fetchImpl = vi.fn()
    const result = await handleEmbedRequest(
      makeRequest('/oembed?url=' + encodeURIComponent('https://banksia.io/@alice/hello-world')),
      { fetchImpl }
    )

    expect(result.status).toBe(200)
    expect(result.headers['content-type']).toContain('application/json')
    expect(result.headers['access-control-allow-origin']).toBe('*')
    expect(result.headers['cache-control']).toBe('public, max-age=300')
    expect(result.headers.etag).toMatch(/^"[a-f0-9]{32}"$/)
    expect(result.headers['content-security-policy']).toBeUndefined()
    expect(fetchImpl).not.toHaveBeenCalled()

    const payload = parseJson(result)
    expect(payload).toMatchObject({
      type: 'rich',
      version: '1.0',
      provider_name: 'Banksia',
      provider_url: DEFAULT_PUBLIC_ORIGIN,
      title: 'Post by @alice',
      author_name: 'alice',
      author_url: 'https://banksia.io/@alice',
      width: 480,
      height: 400
    })
    expect(payload.html).toContain('<iframe src="https://banksia.io/embed/v1/post/@alice/hello-world"')
    expect(payload.html).toContain('title="Post by @alice"')
    expect(payload.html).toContain('width="480" height="400"')
    expect(payload.html).toContain('referrerpolicy="no-referrer"')
    expect(payload.html).not.toMatch(/<script/i)
  })

  it('maps Hive URLs and applies theme/compact/max dimensions', async () => {
    const result = await handleEmbedRequest(makeRequest(
      '/oembed?url=' + encodeURIComponent('https://hive.blog/hive-123/@alice/hello-world/') +
      '&theme=dark&compact=1&maxwidth=300&maxheight=150'
    ), { fetchImpl: vi.fn() })

    expect(result.status).toBe(200)
    const payload = parseJson(result)
    expect(payload.author_name).toBe('alice')
    expect(payload.width).toBeLessThanOrEqual(300)
    expect(payload.height).toBeLessThanOrEqual(150)
    expect(payload.html).toContain('/embed/v1/post/@alice/hello-world?theme=dark&amp;compact=1')
    expect(payload.html).toContain('width="' + payload.width + '" height="' + payload.height + '"')
  })

  it('inherits theme and compact from an embed source URL when not set at the top level', async () => {
    const result = await handleEmbedRequest(makeRequest(
      '/oembed?url=' + encodeURIComponent('https://banksia.io/embed/v1/account/alice?theme=dark&compact=1')
    ), {})

    expect(result.status).toBe(200)
    const payload = parseJson(result)
    expect(payload.width).toBe(380)
    expect(payload.height).toBe(260)
    expect(payload.html).toContain('/embed/v1/account/alice?theme=dark&amp;compact=1')
  })

  it('supports account and block URLs and ETag/HEAD', async () => {
    const account = await handleEmbedRequest(
      makeRequest('/oembed?url=' + encodeURIComponent('https://banksia.io/@alice')),
      {}
    )
    expect(account.status).toBe(200)
    expect(parseJson(account).html).toContain('/embed/v1/account/alice')

    const blockUrl = '/oembed?url=' + encodeURIComponent('https://banksia.io/b/12345678')
    const block = await handleEmbedRequest(makeRequest(blockUrl), {})
    expect(block.status).toBe(200)
    const blockPayload = parseJson(block)
    expect(blockPayload.html).toContain('/embed/v1/block/12345678')
    expect(blockPayload.author_name).toBe('Hive')

    const notModified = await handleEmbedRequest(
      makeRequest(blockUrl, { headers: { 'If-None-Match': block.headers.etag } }),
      {}
    )
    expect(notModified.status).toBe(304)
    expect(notModified.body).toBe('')
    expect(notModified.headers['access-control-allow-origin']).toBe('*')

    const head = await handleEmbedRequest(makeRequest(blockUrl, { method: 'HEAD' }), {})
    expect(head.status).toBe(200)
    expect(head.body).toBe('')
    expect(head.headers['access-control-allow-origin']).toBe('*')
  })

  it('returns JSON errors for missing and unsupported URLs', async () => {
    const fetchImpl = vi.fn()

    const missing = await handleEmbedRequest(makeRequest('/oembed'), { fetchImpl })
    expect(missing.status).toBe(400)
    expect(parseJson(missing)).toEqual({ error: 'missing_url' })
    expect(missing.headers['access-control-allow-origin']).toBe('*')
    expect(missing.headers['cache-control']).toBe('no-store')

    const unsupported = await handleEmbedRequest(
      makeRequest('/oembed?url=' + encodeURIComponent('https://evil.example/@alice/hello-world')),
      { fetchImpl }
    )
    expect(unsupported.status).toBe(404)
    expect(parseJson(unsupported)).toEqual({ error: 'unsupported_url' })
    expect(unsupported.headers['access-control-allow-origin']).toBe('*')

    const unsupportedType = await handleEmbedRequest(
      makeRequest('/oembed?url=' + encodeURIComponent('https://banksia.io/explore')),
      { fetchImpl }
    )
    expect(unsupportedType.status).toBe(404)
    expect(parseJson(unsupportedType)).toEqual({ error: 'unsupported_url' })

    const httpUrl = await handleEmbedRequest(
      makeRequest('/oembed?url=' + encodeURIComponent('http://banksia.io/@alice/hello-world')),
      { fetchImpl }
    )
    expect(httpUrl.status).toBe(404)

    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('createEmbedHandler adapter', () => {
  function fakeResponse () {
    return {
      headersSent: false,
      status: null,
      headers: null,
      body: '',
      writeHead (status, headers) {
        this.status = status
        this.headers = headers
        this.headersSent = true
      },
      end (body) {
        if (body) this.body += body
      }
    }
  }

  it('writes status, headers and body to an HTTP-like response', async () => {
    const fetchImpl = rpcFetch(body => body.method === 'condenser_api.get_accounts' ? [ACCOUNT] : null)
    const handler = createEmbedHandler({
      fetchImpl,
      origin: 'https://api.hive.blog',
      publicOrigin: 'https://banksia.io',
      now: () => NOW
    })

    const res = fakeResponse()
    await handler({ method: 'GET', url: '/embed/v1/account/alice', headers: {} }, res)
    expect(res.status).toBe(200)
    expect(res.headers['content-security-policy']).toBe(EMBED_CSP)
    expect(res.headers['cache-control']).toBe('public, max-age=300')
    expect(res.body).toContain('Alice Builder')
    expect(res.body).not.toMatch(/<script/i)

    const headRes = fakeResponse()
    await handler({ method: 'HEAD', url: '/embed/v1/account/alice', headers: {} }, headRes)
    expect(headRes.status).toBe(200)
    expect(headRes.headers['content-security-policy']).toBe(EMBED_CSP)
    expect(headRes.body).toBe('')

    const postRes = fakeResponse()
    await handler({ method: 'POST', url: '/embed/v1/account/alice', headers: {} }, postRes)
    expect(postRes.status).toBe(405)
    expect(postRes.headers.allow).toBe('GET, HEAD')
    expect(postRes.body).toContain('only supports GET and HEAD')
  })

  it('fails fast on an insecure or credentialed RPC origin', () => {
    expect(() => createEmbedHandler({ origin: 'http://evil.example' })).toThrow()
    expect(() => createEmbedHandler({ origin: 'https://user:pass@api.hive.blog' })).toThrow()
    expect(() => createEmbedHandler({ origin: 'not-a-url' })).toThrow()
  })
})

describe('embed builder page', () => {
  it('renders one h1, previews snippets and updates options without network calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('page must not fetch')
    })
    const wrapper = mount(EmbedBuilder, {
      global: { plugins: [[Quasar, {}]] }
    })

    try {
      const headings = wrapper.findAll('h1')
      expect(headings).toHaveLength(1)
      expect(headings[0].text()).toBe('Banksia Embeds')
      expect(wrapper.text()).toContain('Read-only by design')
      expect(wrapper.text()).toContain('No scripts, cookies, analytics')
      expect(wrapper.text()).toContain('never asks for keys')

      expect(wrapper.vm.embedUrl).toBe('https://banksia.io/embed/v1/post/@hiveio/hive-5-celebrating-our-5th-anniversary-as-hive?theme=light')
      expect(wrapper.vm.iframeSnippet).toContain('src="https://banksia.io/embed/v1/post/@hiveio/hive-5-celebrating-our-5th-anniversary-as-hive?theme=light"')
      expect(wrapper.vm.iframeSnippet).toContain('width="480" height="400"')
      expect(wrapper.vm.iframeSnippet).toContain('title="Hive post by @hiveio"')
      expect(wrapper.vm.oEmbedUrl).toBe(
        'https://banksia.io/oembed?url=' +
        encodeURIComponent('https://banksia.io/embed/v1/post/@hiveio/hive-5-celebrating-our-5th-anniversary-as-hive') +
        '&theme=light'
      )

      wrapper.vm.embedType = 'account'
      wrapper.vm.account = '@hiveio'
      wrapper.vm.theme = 'dark'
      wrapper.vm.compact = true
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.embedUrl).toBe('https://banksia.io/embed/v1/account/hiveio?theme=dark&compact=1')
      expect(wrapper.vm.iframeSnippet).toContain('width="380" height="260"')
      expect(wrapper.vm.iframeSnippet).toContain('title="@hiveio on Hive"')
      expect(wrapper.vm.oEmbedUrl).toContain('theme=dark')
      expect(wrapper.vm.oEmbedUrl).not.toContain('theme%3Ddark')

      wrapper.vm.account = '@hive.fund'
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.embedUrl).toBe('https://banksia.io/embed/v1/account/hive.fund?theme=dark&compact=1')
      expect(wrapper.vm.validationMessage).toBe('')

      wrapper.vm.account = 'hive.b'
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.embedUrl).toBe('')
      expect(wrapper.vm.validationMessage).toContain('lowercase Hive account name')

      wrapper.vm.embedType = 'post'
      wrapper.vm.author = 'hive.fund'
      wrapper.vm.permlink = 'hello-world'
      wrapper.vm.compact = false
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.embedUrl).toBe('https://banksia.io/embed/v1/post/@hive.fund/hello-world?theme=dark')
      expect(wrapper.vm.validationMessage).toBe('')

      wrapper.vm.embedType = 'block'
      wrapper.vm.blockNum = '0'
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.embedUrl).toBe('')
      expect(wrapper.vm.iframeSnippet).toBe('')
      expect(wrapper.vm.validationMessage).toContain('positive whole number')

      wrapper.vm.blockNum = '12345678'
      wrapper.vm.compact = false
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.embedUrl).toBe('https://banksia.io/embed/v1/block/12345678?theme=dark')
      expect(wrapper.vm.iframeSnippet).toContain('width="420" height="200"')

      wrapper.vm.embedType = 'market'
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.embedUrl).toBe('https://banksia.io/embed/v1/market?theme=dark')
      expect(wrapper.vm.iframeSnippet).toContain('src="https://banksia.io/embed/v1/market?theme=dark"')
      expect(wrapper.vm.iframeSnippet).toContain('width="420" height="200"')
      expect(wrapper.vm.oEmbedUrl).toBe('')
      expect(wrapper.vm.validationMessage).toBe('')
      expect(wrapper.text()).toContain('Market cards are iframe-only')
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
      fetchSpy.mockRestore()
    }
  })
})
