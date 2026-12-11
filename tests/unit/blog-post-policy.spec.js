import { describe, expect, it } from 'vitest'
import { apexCanonicalUrl, isPostPublishedByBlog } from '../../src/services/blog/blogPostPolicy'

function account (blog = {}, name = 'alice') {
  return {
    name,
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

function post (overrides = {}) {
  return {
    author: 'alice',
    permlink: 'a-post',
    title: 'A real post',
    body: 'The body.',
    json_metadata: JSON.stringify({ tags: ['notes'] }),
    ...overrides
  }
}

describe('apex canonical policy', () => {
  it('defers to the author’s claimed blog when it publishes the post', () => {
    expect(apexCanonicalUrl(post(), account())).toBe('https://alice.banksia.io/a-post')
  })

  it('uses the blog /p fallback for a route-colliding permlink', () => {
    expect(apexCanonicalUrl(post({ permlink: 'about' }), account()))
      .toBe('https://alice.banksia.io/p/about')
  })

  it('stays on the apex URL for an unclaimed blog', () => {
    const unclaimed = {
      name: 'alice',
      posting_json_metadata: JSON.stringify({ profile: { name: 'Alice' } })
    }
    expect(apexCanonicalUrl(post(), unclaimed)).toBe('')
  })

  it('stays on the apex URL when the claimed blog hides the post', () => {
    expect(apexCanonicalUrl(post(), account({ hiddenPosts: ['a-post'] }))).toBe('')
    expect(apexCanonicalUrl(post(), account({ hiddenTags: ['notes'] }))).toBe('')
  })

  it('stays on the apex URL for comments, Vault containers and products', () => {
    expect(apexCanonicalUrl(post({ parent_author: 'bob', depth: 1 }), account())).toBe('')
    expect(apexCanonicalUrl(post({
      json_metadata: JSON.stringify({ banksia_vault_container: true })
    }), account())).toBe('')
    expect(apexCanonicalUrl(post({
      json_metadata: JSON.stringify({ content_type: 'product' })
    }), account())).toBe('')
  })

  it('stays on the apex URL for another author’s post', () => {
    expect(apexCanonicalUrl(post({ author: 'bob' }), account())).toBe('')
  })

  it('prefers the stable blog host over a declared custom domain', () => {
    expect(apexCanonicalUrl(post(), account({ customDomain: 'blog.example.com' })))
      .toBe('https://alice.banksia.io/a-post')
  })
})

describe('blog post publication policy', () => {
  it('accepts the owner and curated contributors', () => {
    const settings = { authors: ['bob'] }
    expect(isPostPublishedByBlog(post(), settings, 'alice')).toBe(true)
    expect(isPostPublishedByBlog(post({ author: 'bob' }), settings, 'alice')).toBe(true)
  })

  it('accepts a post in the configured community', () => {
    const settings = { community: 'hive-123456' }
    const communityPost = post({
      author: 'carol',
      category: 'hive-123456',
      community: 'hive-123456'
    })
    expect(isPostPublishedByBlog(communityPost, settings, 'alice')).toBe(true)
  })

  it('rejects an unrelated author, comments and hidden posts', () => {
    expect(isPostPublishedByBlog(post({ author: 'carol' }), { authors: ['bob'] }, 'alice')).toBe(false)
    expect(isPostPublishedByBlog(post({ parent_author: 'bob', depth: 1 }), {}, 'alice')).toBe(false)
    expect(isPostPublishedByBlog(post(), { hiddenPosts: ['a-post'] }, 'alice')).toBe(false)
  })
})
