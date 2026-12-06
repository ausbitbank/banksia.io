import { afterEach, describe, expect, it, vi } from 'vitest'
import { handle, rewriteHead } from '../../deploy/origin/metadata-core.mjs'

const ORIGIN_HTML = [
  '<!doctype html><html><head>',
  '<title>Banksia</title>',
  '<meta name="description" content="A Hive explorer.">',
  '<link rel="canonical" href="https://banksia.io/">',
  '</head><body><main data-seo-shell><h1>Banksia</h1><p>A Hive explorer.</p></main></body></html>'
].join('')

const ACCOUNT = {  name: 'alice',
  posting_json_metadata: JSON.stringify({
    profile: { name: 'Alice', about: 'Writer and photographer.' },
    'banksia.io': {
      blog: {
        version: 1,
        claimed: true,
        title: 'Alice writes',
        description: 'Notes from the garden.',
        authors: ['bob']
      }
    }
  })
}

const UNCLAIMED_ACCOUNT = {
  name: 'alice',
  posting_json_metadata: JSON.stringify({ profile: { name: 'Alice', about: 'Writer.' } })
}

const PROFILE = {
  name: 'alice',
  metadata: {
    profile: {
      name: 'Alice',
      about: 'Writer and photographer.',
      profile_image: 'https://images.hive.blog/u/alice/avatar'
    }
  }
}

const POST = {
  author: 'alice',
  permlink: 'a-post',
  title: 'A real post',
  body: 'The body of a real post.',
  created: '2026-11-20T10:00:00',
  last_update: '2026-11-20T10:00:00',
  json_metadata: JSON.stringify({ image: ['https://images.hive.blog/cover.png'], tags: ['hive-123456', 'notes'] })
}

function jsonResponse (result) {
  return new Response(JSON.stringify({ result }), {
    status: 200,
    headers: { 'content-type': 'application/json' }
  })
}

function stubNetwork ({ account = ACCOUNT, profile = PROFILE, post = POST, posts = [POST], rankedPosts = [] } = {}) {
  const methods = []
  vi.stubGlobal('fetch', vi.fn(async (input, init = {}) => {
    const body = JSON.parse(init.body)
    methods.push(body.method)
    return jsonResponse(
      body.method === 'condenser_api.get_accounts'
        ? [account]
        : body.method === 'bridge.get_profile'
          ? profile
          : body.method === 'bridge.get_post'
            ? post
            : body.method === 'bridge.get_account_posts'
              ? posts
              : body.method === 'bridge.get_ranked_posts'
                ? rankedPosts
                : null
    )
  }))
  return methods
}

function metadata (request, shell = ORIGIN_HTML) {
  return handle(request, { shell })
}

function blogRequest (path, { host = 'alice.banksia.io', userAgent = 'Twitterbot/1.0', accept = '*/*' } = {}) {
  return new Request('https://' + host + path, {
    headers: { accept, 'user-agent': userAgent }
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('blog host metadata', () => {
  it('describes the blog root from on-chain settings', async () => {
    const methods = stubNetwork()
    const response = await metadata(blogRequest('/'))
    const html = await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('blog')
    expect(html).toContain('<title>Alice writes — Hive blog</title>')
    expect(html).toContain('<link rel="canonical" href="https://alice.banksia.io/">')
    expect(html).toContain('property="og:url" content="https://alice.banksia.io/"')
    expect(html).toContain('property="og:site_name" content="Alice writes"')
    expect(html).toContain('property="og:image" content="https://banksia.io/statics/og-blog-paper.png"')
    expect(html).toContain('property="og:image:width" content="1200"')
    expect(html).toContain('property="og:image:height" content="630"')
    expect(html).toContain('rel="alternate" type="application/rss+xml"')
    expect(html).toContain('href="https://alice.banksia.io/rss.xml"')
    expect(methods).toContain('condenser_api.get_accounts')
    expect(methods).toContain('bridge.get_profile')
  })

  it('describes the portfolio and shop pages', async () => {
    const account = {
      ...ACCOUNT,
      posting_json_metadata: JSON.stringify({
        profile: { name: 'Alice' },
        'banksia.io': {
          blog: {
            version: 1,
            claimed: true,
            title: 'Alice writes',
            description: 'Notes.',
            portfolio: { enabled: true, title: 'Work', description: 'Selected work.' },
            shop: { enabled: true, title: 'Shop', description: 'Buy things.' }
          }
        }
      })
    }
    stubNetwork({ account })

    const portfolio = await metadata(blogRequest('/portfolio'))
    const portfolioHtml = await portfolio.text()
    expect(portfolioHtml).toContain('<title>Portfolio — Alice writes</title>')
    expect(portfolioHtml).toContain('<link rel="canonical" href="https://alice.banksia.io/portfolio">')

    const shop = await metadata(blogRequest('/shop'))
    const shopHtml = await shop.text()
    expect(shopHtml).toContain('<title>Shop — Alice writes</title>')
    expect(shopHtml).toContain('<link rel="canonical" href="https://alice.banksia.io/shop">')
  })

  it('prefers the generated social card over the profile cover', async () => {    const account = {
      ...ACCOUNT,
      posting_json_metadata: JSON.stringify({
        profile: { name: 'Alice' },
        'banksia.io': {
          blog: {
            version: 1,
            claimed: true,
            title: 'Alice writes',
            ogImage: 'https://images.hive.blog/social-card.png'
          }
        }
      })
    }
    stubNetwork({
      account,
      profile: {
        ...PROFILE,
        metadata: {
          profile: {
            ...PROFILE.metadata.profile,
            cover_image: 'https://images.hive.blog/cover.png'
          }
        }
      }
    })
    const response = await metadata(blogRequest('/'))
    const html = await response.text()

    expect(html).toContain('property="og:image" content="https://images.hive.blog/social-card.png"')
    expect(html).toContain('property="og:image:width" content="1200"')
    expect(html).not.toContain('content="https://images.hive.blog/cover.png"')
  })

  it('gives a post its own canonical blog URL', async () => {
    stubNetwork()
    const response = await metadata(blogRequest('/a-post'))
    const html = await response.text()

    expect(html).toContain('<title>A real post — Alice writes</title>')
    expect(html).toContain('<link rel="canonical" href="https://alice.banksia.io/a-post">')
    expect(html).toContain('https://images.hive.blog/800x0/https://images.hive.blog/cover.png')
      })

  it('advertises the post content language with hreflang', async () => {
    stubNetwork({
      post: {
        ...POST,
        json_metadata: JSON.stringify({
          image: ['https://images.hive.blog/cover.png'],
          tags: ['hive-123456', 'notes'],
          language: 'es'
        })
      }
    })
    const html = await (await metadata(blogRequest('/a-post'))).text()

    expect(html).toContain('<html lang="es">')
    expect(html).toContain('property="og:locale" content="es_ES"')
    expect(html).toContain('<link rel="alternate" hreflang="es" href="https://alice.banksia.io/a-post">')
    expect(html).toContain('<link rel="alternate" hreflang="x-default" href="https://alice.banksia.io/a-post">')
    expect(html).toContain('"inLanguage":"es"')
  })

  it('detects a post language from its Hive tag and writes it into the document', async () => {
    stubNetwork({
      post: {
        ...POST,
        json_metadata: JSON.stringify({
          image: ['https://images.hive.blog/cover.png'],
          tags: ['hive-123456', 'cn']
        })
      }
    })
    const html = await (await metadata(blogRequest('/a-post'))).text()

    expect(html).toContain('<html lang="zh-hans">')
    expect(html).toContain('property="og:locale" content="zh_CN"')
    expect(html).toContain('<link rel="alternate" hreflang="zh-hans" href="https://alice.banksia.io/a-post">')
    expect(html).toContain('"inLanguage":"zh-hans"')
  })

  it('does not inherit the shell locale for an article with unknown language', async () => {
    stubNetwork()
    const shell = ORIGIN_HTML.replace('</head>', '<meta property="og:locale" content="en_US"></head>')
    const html = await (await metadata(blogRequest('/a-post'), shell)).text()

    expect(html).not.toContain('property="og:locale"')
    expect(html).not.toContain('hreflang=')
  })

  it('serves blog metadata when the client does not advertise HTML', async () => {
    stubNetwork()
    const response = await metadata(blogRequest('/', { userAgent: 'curl/8.0', accept: '*/*' }))
    const html = await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('blog')
    expect(html).toContain('<title>Alice writes — Hive blog</title>')
  })

  it('keeps a contributor post on the author path', async () => {
    stubNetwork({ post: { ...POST, author: 'bob' } })
    const response = await metadata(blogRequest('/@bob/a-post'))
    const html = await response.text()

    expect(html).toContain('<link rel="canonical" href="https://alice.banksia.io/@bob/a-post">')
  })

  it('canonicalises a reserved permlink to the /p/ fallback', async () => {
    stubNetwork({ post: { ...POST, permlink: 'about' } })
    const response = await metadata(blogRequest('/p/about'))
    const html = await response.text()

    expect(html).toContain('<link rel="canonical" href="https://alice.banksia.io/p/about">')
  })

  it('keeps a claimed blog indexable and fed when unrelated settings fail validation', async () => {
    const account = {
      name: 'alice',
      posting_json_metadata: JSON.stringify({
        profile: { name: 'Alice', about: 'Writer and photographer.' },
        'banksia.io': {
          blog: { version: 1, claimed: true, title: 'Alice writes', width: 'extra-wide' }
        }
      })
    }
    stubNetwork({ account })

    const rss = await metadata(blogRequest('/rss.xml'))
    expect(rss.status).toBe(200)
    expect(await rss.text()).toContain('<title>Alice writes</title>')
    expect((await metadata(blogRequest('/sitemap.xml'))).status).toBe(200)

    const html = await (await metadata(blogRequest('/'))).text()
    expect(html).toContain('<link rel="canonical" href="https://alice.banksia.io/">')
    expect(html).not.toContain('name="robots" content="noindex, follow"')
  })

  it('serves an RSS feed for the blog', async () => {
    stubNetwork()
    const response = await metadata(blogRequest('/rss.xml'))
    const xml = await response.text()

    expect(response.headers.get('content-type')).toContain('application/xml')
    expect(response.headers.get('content-type')).not.toContain('application/rss+xml')
    expect(response.headers.get('x-hive-meta')).toBe('blog-rss')
    expect(xml).toContain('<title>Alice writes</title>')
    expect(xml).toContain('<link>https://alice.banksia.io/a-post</link>')
    expect(xml).toContain('<category>notes</category>')
  })

  it('omits hidden posts and hidden tags from metadata, RSS and sitemap', async () => {
    const account = {
      ...ACCOUNT,
      posting_json_metadata: JSON.stringify({
        profile: { name: 'Alice', about: 'Writer and photographer.' },
        'banksia.io': {
          blog: {
            version: 1,
            claimed: true,
            title: 'Alice writes',
            description: 'Notes from the garden.',
            authors: ['bob'],
            hiddenPosts: ['a-post'],
            hiddenTags: ['notes']
          }
        }
      })
    }
    stubNetwork({ account })

    const postResponse = await metadata(blogRequest('/a-post'))
    expect(postResponse.headers.get('x-hive-meta')).toBe('blog-miss')

    const rss = await metadata(blogRequest('/rss.xml'))
    expect(await rss.text()).not.toContain('https://alice.banksia.io/a-post')

    const sitemap = await metadata(blogRequest('/sitemap.xml'))
    expect(await sitemap.text()).not.toContain('https://alice.banksia.io/a-post')
  })

  it('serves a sitemap for the blog', async () => {
    stubNetwork()
    const response = await metadata(blogRequest('/sitemap.xml'))
    const xml = await response.text()

    expect(response.headers.get('content-type')).toContain('application/xml')
    expect(response.headers.get('x-hive-meta')).toBe('blog-sitemap')
    expect(xml).toContain('<loc>https://alice.banksia.io/</loc>')
    expect(xml).toContain('<loc>https://alice.banksia.io/about</loc>')
    expect(xml).toContain('<loc>https://alice.banksia.io/a-post</loc>')
  })

  it('lists the visible archive beyond the first feed page', async () => {
    const posts = Array.from({ length: 25 }, (_, index) => ({
      ...POST,
      permlink: 'post-' + index,
      created: '2026-11-' + String(index + 1).padStart(2, '0') + 'T10:00:00'
    }))
    stubNetwork({ posts })

    const xml = await (await metadata(blogRequest('/sitemap.xml'))).text()

    expect(xml).toContain('<loc>https://alice.banksia.io/post-0</loc>')
    expect(xml).toContain('<loc>https://alice.banksia.io/post-24</loc>')
  })

  it('marks a blog miss noindex and drops the shell canonical', async () => {
    stubNetwork({ account: null, profile: null, posts: [] })
    const response = await metadata(blogRequest('/no-such-post'))
    const html = await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('blog-miss')
    expect(response.headers.get('x-robots-tag')).toBe('noindex, follow')
    expect(html).toContain('<meta name="robots" content="noindex, follow">')
    expect(html).not.toContain('<link rel="canonical" href="https://banksia.io/">')
    expect(html).toContain('Page not found — Banksia')
  })

  it('lists enabled portfolio and shop pages, but not disabled sections', async () => {
    const account = {
      ...ACCOUNT,
      posting_json_metadata: JSON.stringify({
        profile: { name: 'Alice' },
        'banksia.io': {
          blog: {
            version: 1,
            claimed: true,
            title: 'Alice writes',
            portfolio: { enabled: true, title: 'Work' },
            shop: { enabled: false, title: 'Shop' }
          }
        }
      })
    }
    stubNetwork({ account })
    const xml = await (await metadata(blogRequest('/sitemap.xml'))).text()

    expect(xml).toContain('<loc>https://alice.banksia.io/portfolio</loc>')
    expect(xml).not.toContain('<loc>https://alice.banksia.io/shop</loc>')
  })

  it('includes a configured community’s visible posts in the feed and sitemap', async () => {
    const account = {
      ...ACCOUNT,
      posting_json_metadata: JSON.stringify({
        profile: { name: 'Alice' },
        'banksia.io': {
          blog: {
            version: 1,
            claimed: true,
            title: 'Alice writes',
            community: 'hive-123456'
          }
        }
      })
    }
    stubNetwork({
      account,
      rankedPosts: [{
        ...POST,
        author: 'bob',
        permlink: 'community-post',
        title: 'A community post',
        category: 'hive-123456',
        community: 'hive-123456'
      }]
    })

    const rss = await (await metadata(blogRequest('/rss.xml'))).text()
    expect(rss).toContain('<link>https://alice.banksia.io/@bob/community-post</link>')

    const sitemap = await (await metadata(blogRequest('/sitemap.xml'))).text()
    expect(sitemap).toContain('<loc>https://alice.banksia.io/@bob/community-post</loc>')
  })

  it('allows crawlers and points to the sitemap for a claimed blog', async () => {
    stubNetwork()
    const response = await metadata(blogRequest('/robots.txt'))
    const text = await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('blog-robots')
    expect(text).toContain('Allow: /')
    expect(text).toContain('Sitemap: https://alice.banksia.io/sitemap.xml')
  })

  it('disallows crawlers on an unclaimed preview', async () => {
    stubNetwork({ account: UNCLAIMED_ACCOUNT })
    const response = await metadata(blogRequest('/robots.txt'))
    const text = await response.text()

    expect(text).toContain('Disallow: /')
    expect(text).not.toContain('Sitemap:')
  })

  it('marks an unclaimed preview noindex and drops its canonical', async () => {
    stubNetwork({ account: UNCLAIMED_ACCOUNT })
    const response = await metadata(blogRequest('/'))
    const html = await response.text()

    expect(html).toContain('name="robots" content="noindex, follow"')
    expect(html).not.toContain('rel="canonical"')
    expect(html).toContain('<title>Alice — Hive blog</title>')
  })

  it('serves an unclaimed preview feed while keeping its sitemap unavailable', async () => {
    stubNetwork({ account: UNCLAIMED_ACCOUNT })
    const html = await (await metadata(blogRequest('/a-post'))).text()
    expect(html).toContain('name="robots" content="noindex, follow"')
    expect(html).not.toContain('rel="canonical" href="https://alice.banksia.io/a-post"')

    const rss = await metadata(blogRequest('/rss.xml'))
    expect(rss.status).toBe(200)
    expect(rss.headers.get('x-hive-meta')).toBe('blog-rss')
    expect(rss.headers.get('x-robots-tag')).toBe('noindex, follow')
    expect(await rss.text()).toContain('<link>https://alice.banksia.io/a-post</link>')

    expect((await metadata(blogRequest('/sitemap.xml'))).status).toBe(404)
  })

  it('does not canonicalise a contributor the blog has not curated', async () => {
    stubNetwork({ post: { ...POST, author: 'carol', permlink: 'guest' } })
    const html = await (await metadata(blogRequest('/@carol/guest'))).text()
    expect(html).not.toContain('rel="canonical" href="https://alice.banksia.io/@carol/guest"')
    expect(html).not.toContain('"@type":"Article"')
  })

  it('uses the /p fallback for reserved and dotted permlinks', async () => {
    stubNetwork({ post: { ...POST, permlink: 'rss' } })
    const rssPost = await (await metadata(blogRequest('/p/rss'))).text()
    expect(rssPost).toContain('rel="canonical" href="https://alice.banksia.io/p/rss"')

    stubNetwork({ post: { ...POST, permlink: 'report.pdf' } })
    const dotted = await (await metadata(blogRequest('/p/report.pdf'))).text()
    expect(dotted).toContain('rel="canonical" href="https://alice.banksia.io/p/report.pdf"')
  })

  it('drops the apex dashboard snapshot from the blog shell', async () => {
    const shell = ORIGIN_HTML.replace(
      '</head>',
      '<script type="application/json" id="home-snapshot">{"big":"payload"}</script></head>'
    )
    stubNetwork()
    const response = await handle(blogRequest('/'), { shell })
    const html = await response.text()

    expect(html).not.toContain('home-snapshot')
    expect(html).not.toContain('payload')
  })

  it('treats dollar sequences in metadata as literal text', () => {
    const html = rewriteHead(ORIGIN_HTML, {
      title: "x$'y",
      description: 'd$&e',
      image: 'https://cdn.example/a.png',
      path: '/blog',
      type: 'website',
      origin: 'https://alice.banksia.io'
    })

    expect(html.match(/<title>/g)).toHaveLength(1)
    expect(html).toContain("<title>x$'y</title>")
    expect(html).toContain('d$&amp;e')
    expect(html).toContain('<h1>x$\'y</h1>')
    expect(html.match(/<script\b/g)?.length || 0).toBe(0)
    // The document suffix must not be expanded into the title.
    expect(html).not.toContain('Banksia</title><meta')
  })
})
