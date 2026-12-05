import { describe, expect, it } from 'vitest'
import { buildPostSitemap, isIndexablePost } from '../../scripts/lib/post-sitemap.mjs'

function post (overrides = {}) {
  return {
    author: 'alice',
    permlink: 'a-post',
    created: '2026-12-01T10:00:00',
    depth: 0,
    json_metadata: '{}',
    ...overrides
  }
}

describe('isIndexablePost', () => {
  it('accepts a top-level public article', () => {
    expect(isIndexablePost(post())).toBe(true)
  })

  it('rejects comments, products, vault containers and reserved permlinks', () => {
    expect(isIndexablePost(post({ parent_author: 'bob' }))).toBe(false)
    expect(isIndexablePost(post({ depth: 1 }))).toBe(false)
    expect(isIndexablePost(post({ json_metadata: JSON.stringify({ content_type: 'product' }) }))).toBe(false)
    expect(isIndexablePost(post({ json_metadata: JSON.stringify({ banksia_vault_container: true }) }))).toBe(false)
    expect(isIndexablePost(post({ permlink: 'wallet' }))).toBe(false)
  })

  it('rejects malformed identifiers', () => {
    expect(isIndexablePost(post({ author: 'A' }))).toBe(false)
    expect(isIndexablePost(post({ permlink: 'not a permlink' }))).toBe(false)
    expect(isIndexablePost(null)).toBe(false)
  })
})

describe('buildPostSitemap', () => {
  it('lists canonical apex post URLs with their creation date', () => {
    const xml = buildPostSitemap({ posts: [post()] })

    expect(xml).toContain('<loc>https://banksia.io/@alice/a-post</loc>')
    expect(xml).toContain('<lastmod>2026-12-01</lastmod>')
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
  })

  it('deduplicates posts and applies the limit', () => {
    const posts = [
      post(),
      post(),
      post({ permlink: 'second' }),
      post({ permlink: 'third' })
    ]
    const xml = buildPostSitemap({ posts, limit: 2 })

    expect(xml.match(/<loc>/g)).toHaveLength(2)
    expect(xml).toContain('/@alice/a-post')
    expect(xml).toContain('/@alice/second')
    expect(xml).not.toContain('/@alice/third')
  })

  it('falls back to the build date when a post has no created value', () => {
    const xml = buildPostSitemap({ posts: [post({ created: '' })], lastmod: '2026-12-05' })
    expect(xml).toContain('<lastmod>2026-12-05</lastmod>')
  })

  it('returns a valid empty urlset when the read failed', () => {
    const xml = buildPostSitemap({ posts: [] })
    expect(xml).toContain('<urlset')
    expect(xml).not.toContain('<loc>')
    expect(xml.trim().endsWith('</urlset>')).toBe(true)
  })
})
