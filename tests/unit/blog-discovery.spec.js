import { describe, expect, it } from 'vitest'
import {
  blogPostKey,
  blogPostNeighbors,
  discoveryAuthorOptions,
  discoveryTagOptions,
  filterBlogPosts,
  relatedBlogPosts
} from '../../src/services/blog/blogDiscovery'

function post (overrides = {}) {
  const author = overrides.author || 'alice'
  const permlink = overrides.permlink || 'a-post'
  return {
    author,
    permlink,
    title: 'A post',
    body: 'Hello world.',
    depth: 0,
    parent_author: '',
    created: '2026-11-20T10:00:00',
    json_metadata: {},
    ...overrides
  }
}

function tagged (permlink, tags, extra = {}) {
  return post({
    permlink,
    title: permlink,
    body: 'Body of ' + permlink,
    json_metadata: { tags },
    ...extra
  })
}

describe('blog discovery filters', () => {
  const posts = [
    tagged('art-one', ['art', 'hive'], { author: 'alice', created: '2026-11-20T10:00:00' }),
    tagged('art-two', ['art'], { author: 'bob', title: 'Painting notes', created: '2026-11-19T10:00:00' }),
    tagged('music-one', ['music'], { author: 'bob', created: '2026-11-18T10:00:00' }),
    tagged('member-one', ['art'], {
      author: 'carol',
      created: '2026-11-17T10:00:00',
      json_metadata: {
        tags: ['art'],
        banksia_vault: { v: 1, mode: 'section' }
      }
    })
  ]

  it('searches title, excerpt, tags and author case-insensitively', () => {
    expect(filterBlogPosts(posts, { query: 'PAINTING' }).map(row => row.permlink))
      .toEqual(['art-two'])
    expect(filterBlogPosts(posts, { query: 'art' }).map(row => row.permlink))
      .toEqual(['art-one', 'art-two', 'member-one'])
    expect(filterBlogPosts(posts, { query: 'bob music' }).map(row => row.permlink))
      .toEqual(['music-one'])
  })

  it('filters by tag and contributor and combines with membersOnly', () => {
    expect(filterBlogPosts(posts, { tag: '#Art' }).map(row => row.permlink))
      .toEqual(['art-one', 'art-two', 'member-one'])
    expect(filterBlogPosts(posts, { author: '@Bob' }).map(row => row.permlink))
      .toEqual(['art-two', 'music-one'])
    expect(filterBlogPosts(posts, { tag: 'art', author: 'bob' }).map(row => row.permlink))
      .toEqual(['art-two'])
    expect(filterBlogPosts(posts, { membersOnly: true }).map(row => row.permlink))
      .toEqual(['member-one'])
    expect(filterBlogPosts(posts, { tag: 'art', membersOnly: true, author: 'bob' }))
      .toEqual([])
  })

  it('excludes hidden posts and hidden tags using blog visibility', () => {
    const settings = {
      hiddenPosts: ['alice/art-one'],
      hiddenTags: ['music']
    }
    expect(filterBlogPosts(posts, { settings, owner: 'alice' }).map(row => row.permlink))
      .toEqual(['art-two', 'member-one'])
    expect(filterBlogPosts(posts, { settings, owner: 'alice', tag: 'music' }))
      .toEqual([])
  })

  it('builds tag and contributor options from visible loaded posts', () => {
    expect(discoveryTagOptions(posts)).toEqual([
      { tag: 'art', count: 3 },
      { tag: 'hive', count: 1 },
      { tag: 'music', count: 1 }
    ])
    expect(discoveryAuthorOptions(posts)).toEqual([
      { author: 'bob', count: 2 },
      { author: 'alice', count: 1 },
      { author: 'carol', count: 1 }
    ])
    expect(discoveryTagOptions(posts, { settings: { hiddenTags: ['art'] }, owner: 'alice' }))
      .toEqual([{ tag: 'music', count: 1 }])
  })
})

describe('blog related posts and neighbors', () => {
  const posts = [
    tagged('current', ['art', 'coast'], { author: 'alice', created: '2026-11-20T10:00:00' }),
    tagged('two-tags', ['art', 'coast'], { author: 'alice', created: '2026-11-18T10:00:00' }),
    tagged('one-tag-new', ['art'], { author: 'bob', created: '2026-11-19T10:00:00' }),
    tagged('one-tag-old', ['coast'], { author: 'carol', created: '2026-11-10T10:00:00' }),
    tagged('unrelated', ['music'], { author: 'dave', created: '2026-11-21T10:00:00' }),
    tagged('hidden', ['art'], { author: 'eve', created: '2026-11-22T10:00:00' })
  ]

  it('ranks related posts by shared tags, avoids current and never invents matches', () => {
    const related = relatedBlogPosts(posts, posts[0], {
      limit: 3,
      settings: { hiddenPosts: ['eve/hidden'] },
      owner: 'alice'
    })
    expect(related.map(row => row.permlink)).toEqual(['two-tags', 'one-tag-new', 'one-tag-old'])
    expect(relatedBlogPosts(posts, posts[4], { settings: { hiddenPosts: ['eve/hidden'] } }))
      .toEqual([])
    expect(relatedBlogPosts(posts, posts[0], { limit: 1 }).map(row => row.permlink))
      .toEqual(['two-tags'])
  })

  it('returns prev/next only when the current post is in the loaded visible archive', () => {
    const neighbors = blogPostNeighbors(posts, posts[2], {
      settings: { hiddenPosts: ['eve/hidden'] },
      owner: 'alice'
    })
    expect(neighbors.known).toBe(true)
    expect(neighbors.previous && neighbors.previous.permlink).toBe('two-tags')
    expect(neighbors.next && neighbors.next.permlink).toBe('one-tag-old')

    const last = blogPostNeighbors(posts, posts[3], { settings: { hiddenPosts: ['eve/hidden'] } })
    expect(last.previous && last.previous.permlink).toBe('one-tag-new')
    expect(last.next && last.next.permlink).toBe('unrelated')

    const directLink = blogPostNeighbors(posts, post({ permlink: 'not-loaded' }))
    expect(directLink).toEqual({ previous: null, next: null, known: false })
  })

  it('skips hidden posts in neighbor adjacency', () => {
    const list = [
      tagged('first', ['art']),
      tagged('hidden-middle', ['art']),
      tagged('last', ['art'])
    ]
    const neighbors = blogPostNeighbors(list, list[0], {
      settings: { hiddenPosts: ['alice/hidden-middle'] },
      owner: 'alice'
    })
    expect(neighbors.next && neighbors.next.permlink).toBe('last')
  })

  it('builds stable keys case-insensitively', () => {
    expect(blogPostKey(post({ author: 'Alice', permlink: 'Post' }))).toBe('alice/post')
    expect(blogPostKey(null)).toBe('')
  })
})
