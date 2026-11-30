import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setPageMeta } from '../../src/utils/pageMeta'

const { default: BlogPost } = await import('../../src/pages/blog/BlogPost.vue')

function metaContent (selector) {
  return document.head.querySelector(selector)?.getAttribute('content')
}

function context ({ permlink = 'missing-post', author = 'alice', post = null } = {}) {
  return {
    $route: { params: { permlink, author }, path: '/@' + author + '/' + permlink },
    post: null,
    loading: true,
    notFound: false,
    requestId: 0,
    shareMessage: '',
    vaultStoreRef: null,
    vaultMetadata: null,
    publicBody: '',
    blog: {
      accountName: author,
      title: 'Alice writes',
      ogImage: '',
      loadPost: vi.fn(async () => post)
    },
    blogAccountName: author,
    blogTitle: 'Alice writes',
    accountName: author,
    clearShareMessage: vi.fn(),
    resetVault: vi.fn(),
    prepareVault: vi.fn(async () => {}),
    updateMeta: BlogPost.methods.updateMeta,
    updateNotFoundMeta: BlogPost.methods.updateNotFoundMeta
  }
}

function seedPreviousPostMeta () {
  setPageMeta({
    title: 'Old post — Alice writes',
    description: 'A previous post.',
    image: 'https://images.example/old.png',
    url: '/@alice/old-post',
    type: 'article',
    jsonLd: { '@type': 'Article', headline: 'Old post' }
  })
}

beforeEach(() => {
  document.head.innerHTML = ''
})

describe('blog post not-found metadata', () => {
  it('replaces a previous post card with a noindex not-found page', async () => {
    seedPreviousPostMeta()
    const ctx = context()

    await BlogPost.methods.load.call(ctx)

    expect(ctx.notFound).toBe(true)
    expect(ctx.loading).toBe(false)
    expect(document.title).toBe('Post not found — Alice writes')
    expect(metaContent('meta[name="robots"]')).toBe('noindex, follow')
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull()
    expect(document.getElementById('page-json-ld')).toBeNull()
    expect(metaContent('meta[property="og:type"]')).toBe('website')
    expect(metaContent('meta[property="og:title"]')).toBe('Post not found — Alice writes')
    expect(metaContent('meta[property="og:url"]')).toContain('/@alice/missing-post')
    expect(metaContent('meta[property="og:image"]')).not.toContain('old.png')
  })

  it('sets not-found metadata even when the route has no permlink', async () => {
    seedPreviousPostMeta()
    const ctx = context({ permlink: '' })

    await BlogPost.methods.load.call(ctx)

    expect(ctx.notFound).toBe(true)
    expect(ctx.blog.loadPost).not.toHaveBeenCalled()
    expect(metaContent('meta[name="robots"]')).toBe('noindex, follow')
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull()
  })

  it('keeps article metadata when the post loads', async () => {
    const post = { permlink: 'hello', author: 'alice', body: 'Hello' }
    const ctx = context({ permlink: 'hello', post })
    ctx.updateMeta = vi.fn()
    ctx.updateNotFoundMeta = vi.fn()

    await BlogPost.methods.load.call(ctx)

    expect(ctx.notFound).toBe(false)
    expect(ctx.updateMeta).toHaveBeenCalledTimes(1)
    expect(ctx.updateNotFoundMeta).not.toHaveBeenCalled()
  })
})
