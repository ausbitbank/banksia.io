import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('src/services/chain/chainData', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, fetchAccount: vi.fn() }
})

const { fetchAccount } = await import('src/services/chain/chainData')
const { default: Post } = await import('../../src/pages/post.vue')

const POST = {
  author: 'alice',
  permlink: 'a-post',
  title: 'A real post',
  body: 'The body of the post.',
  created: '2026-11-20T10:00:00',
  json_metadata: JSON.stringify({ image: ['https://images.hive.blog/cover.png'] })
}

function claimedAccount (blog = {}) {
  return {
    name: 'alice',
    posting_json_metadata: JSON.stringify({
      profile: { name: 'Alice' },
      'banksia.io': {
        blog: { version: 1, claimed: true, title: 'Alice writes', ...blog }
      }
    })
  }
}

function context () {
  return {
    author: 'alice',
    permlink: 'a-post',
    post: null,
    postToken: 1,
    getPostMeta: Post.methods.getPostMeta,
    updatePageMeta: vi.fn()
  }
}

function canonical () {
  return document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')
}

beforeEach(() => {
  document.head.innerHTML = ''
  vi.mocked(fetchAccount).mockReset()
})

describe('apex post metadata', () => {
  it('writes the blog canonical into the link, og:url and Article JSON-LD', () => {
    Post.methods.updatePageMeta.call(context(), POST, 'https://alice.banksia.io/a-post')

    expect(canonical()).toBe('https://alice.banksia.io/a-post')
    expect(document.head.querySelector('meta[property="og:url"]').getAttribute('content'))
      .toBe('https://alice.banksia.io/a-post')

    const jsonLd = JSON.parse(document.getElementById('page-json-ld').textContent)
    const nodes = Array.isArray(jsonLd) ? jsonLd : [jsonLd]
    const article = nodes.find(node => node['@type'] === 'Article')
    expect(article.url).toBe('https://alice.banksia.io/a-post')
    expect(article.mainEntityOfPage['@id']).toBe('https://alice.banksia.io/a-post')
    // The post page also advertises a breadcrumb trail for richer results.
    expect(nodes.some(node => node['@type'] === 'BreadcrumbList')).toBe(true)
  })

  it('keeps the apex URL canonical by default', () => {
    Post.methods.updatePageMeta.call(context(), POST)

    expect(canonical()).toBe('https://banksia.io/@alice/a-post')
  })

  it('uses the post language for Open Graph, hreflang and JSON-LD', () => {
    const chinese = {
      ...POST,
      title: '中文标题',
      body: '这是一篇用中文写的帖子，用来验证内容语言能够被正确识别。',
      json_metadata: JSON.stringify({ tags: ['hive-123456', 'cn'] })
    }
    Post.methods.updatePageMeta.call(context(), chinese)

    expect(document.head.querySelector('meta[property="og:locale"]')?.getAttribute('content')).toBe('zh_CN')
    expect(document.head.querySelector('link[rel="alternate"][hreflang="zh-hans"]')).toBeTruthy()

    const jsonLd = JSON.parse(document.getElementById('page-json-ld').textContent)
    const nodes = Array.isArray(jsonLd) ? jsonLd : [jsonLd]
    const article = nodes.find(node => node['@type'] === 'Article')
    expect(article.inLanguage).toBe('zh-hans')
  })

  it('does not claim English when the post language is unknown', () => {
    Post.methods.updatePageMeta.call(context(), POST)

    expect(document.head.querySelector('meta[property="og:locale"]')).toBeNull()
    expect(document.head.querySelector('link[rel="alternate"][hreflang]')).toBeNull()

    const jsonLd = JSON.parse(document.getElementById('page-json-ld').textContent)
    const nodes = Array.isArray(jsonLd) ? jsonLd : [jsonLd]
    const article = nodes.find(node => node['@type'] === 'Article')
    expect(article.inLanguage).toBeUndefined()
  })

  it('upgrades to the blog canonical once the author’s claimed blog is known', async () => {
    const ctx = context()
    ctx.post = POST
    vi.mocked(fetchAccount).mockResolvedValue(claimedAccount())

    await Post.methods.applyApexCanonical.call(ctx, POST)

    expect(ctx.updatePageMeta).toHaveBeenCalledWith(POST, 'https://alice.banksia.io/a-post')
  })

  it('gives an archived revision a self URL, noindex, and no Article JSON-LD', () => {
    const revision = {
      version: 2,
      title: 'An older title',
      body: 'Old revision body',
      timestamp: '2026-11-20T10:05:00',
      metadata: { tags: ['hive-123456', 'history'] }
    }
    const ctx = {
      ...context(),
      isRevisionView: true,
      revisionVersion: 2,
      activeRevision: revision
    }

    Post.methods.updatePageMeta.call(ctx, POST)

    expect(document.title).toContain('Revision 2')
    expect(document.title).toContain('An older title')
    expect(canonical()).toBeUndefined()
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, follow')
    expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe('https://banksia.io/@alice/a-post/v/2')
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toContain('Old revision body')

    const jsonLd = JSON.parse(document.getElementById('page-json-ld').textContent)
    const nodes = Array.isArray(jsonLd) ? jsonLd : [jsonLd]
    expect(nodes.some(node => node['@type'] === 'Article')).toBe(false)
    expect(nodes.some(node => node['@type'] === 'BreadcrumbList')).toBe(true)
  })

  it('does not rewrite a later post when an earlier account read wins the race', async () => {
    const ctx = context()
    ctx.post = POST
    let resolve
    vi.mocked(fetchAccount).mockReturnValue(new Promise(done => { resolve = done }))

    const pending = Post.methods.applyApexCanonical.call(ctx, POST)
    ctx.postToken = 2
    resolve(claimedAccount())
    await pending

    expect(ctx.updatePageMeta).not.toHaveBeenCalled()
  })
})
