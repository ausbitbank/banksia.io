// Shared blog visibility rules.
//
// The subdomain archive, pinned lists, direct post routes, portfolio, RSS and
// sitemap must all agree on what the owner has hidden. Keep the rule in one
// pure module so the browser and the origin metadata service cannot drift.

import { postMetadata } from '../post/posts'

function normalize (value) {
  return String(value || '').trim().toLowerCase()
}

/** Lowercase tags used for the hidden-tag check, including category/community. */
export function postVisibilityTags (post) {
  if (!post) return []
  const metadata = postMetadata(post)
  const values = [
    ...(Array.isArray(metadata.tags) ? metadata.tags : []),
    post.category,
    post.community
  ]
  const out = []
  for (const value of values) {
    const tag = normalize(value).replace(/^#+/, '')
    if (tag && !out.includes(tag)) out.push(tag)
  }
  return out
}

/**
 * True when a post is excluded from the blog by a hidden reference or tag.
 *
 * A bare permlink hides the owner's post. A contributor is hidden with
 * `author/permlink`, which is also what a pasted post URL normalises to.
 */
export function isBlogPostHidden (post, settings, owner = '') {
  if (!post) return false
  const author = normalize(post.author)
  const permlink = normalize(post.permlink)
  const ownerName = normalize(owner)
  const full = author + '/' + permlink

  const hiddenPosts = Array.isArray(settings?.hiddenPosts) ? settings.hiddenPosts : []
  for (const value of hiddenPosts) {
    const reference = normalize(value)
    if (!reference) continue
    if (reference === full) return true
    if (!reference.includes('/') && author === ownerName && reference === permlink) return true
  }

  const hiddenTags = Array.isArray(settings?.hiddenTags) ? settings.hiddenTags : []
  if (hiddenTags.length) {
    const hidden = new Set(hiddenTags.map(normalize).filter(Boolean))
    if (postVisibilityTags(post).some(tag => hidden.has(tag))) return true
  }
  return false
}

export function isBlogPostVisible (post, settings, owner = '') {
  return Boolean(post) && !isBlogPostHidden(post, settings, owner)
}
