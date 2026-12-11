import { describe, expect, it } from 'vitest'
import {
  isBlogPostHidden,
  isBlogPostVisible,
  postVisibilityTags
} from '../../src/services/blog/blogVisibility'

function post (overrides = {}) {
  return {
    author: 'alice',
    permlink: 'a-post',
    category: 'hive-123456',
    community: 'hive-123456',
    json_metadata: JSON.stringify({ tags: ['hive-123456', 'garden', 'Notes'] }),
    ...overrides
  }
}

describe('blog visibility', () => {
  it('is visible with no rules', () => {
    expect(isBlogPostVisible(post(), {}, 'alice')).toBe(true)
  })

  it('hides an owner post by bare permlink', () => {
    expect(isBlogPostHidden(post(), { hiddenPosts: ['a-post'] }, 'alice')).toBe(true)
    expect(isBlogPostHidden(post({ permlink: 'other' }), { hiddenPosts: ['a-post'] }, 'alice')).toBe(false)
  })

  it('hides a contributor only by author/permlink', () => {
    const guest = post({ author: 'bob', permlink: 'guest-post' })
    expect(isBlogPostHidden(guest, { hiddenPosts: ['guest-post'] }, 'alice')).toBe(false)
    expect(isBlogPostHidden(guest, { hiddenPosts: ['bob/guest-post'] }, 'alice')).toBe(true)
  })

  it('accepts a full owner reference too', () => {
    expect(isBlogPostHidden(post(), { hiddenPosts: ['alice/a-post'] }, 'alice')).toBe(true)
  })

  it('hides posts by tag case-insensitively, including category and community', () => {
    expect(isBlogPostHidden(post(), { hiddenTags: ['garden'] }, 'alice')).toBe(true)
    expect(isBlogPostHidden(post(), { hiddenTags: ['notes'] }, 'alice')).toBe(true)
    expect(isBlogPostHidden(post(), { hiddenTags: ['hive-123456'] }, 'alice')).toBe(true)
    expect(isBlogPostHidden(post(), { hiddenTags: ['unrelated'] }, 'alice')).toBe(false)
  })

  it('collects unique visibility tags', () => {
    expect(postVisibilityTags(post())).toEqual(['hive-123456', 'garden', 'notes'])
  })
})
