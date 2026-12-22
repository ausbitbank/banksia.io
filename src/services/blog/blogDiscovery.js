// Pure in-blog discovery helpers.
//
// The blog home filters the posts already loaded from Hive, and the post page
// derives related posts and prev/next only from that same loaded archive. All
// visibility rules stay in `blogVisibility` so hidden posts/tags can never
// leak back through search, filters, related cards or navigation.

import { postTags } from '../post/posts'
import {
  blogPostDate,
  blogPostExcerpt,
  blogPostTitle,
  isBlogPost,
  vaultSummary
} from './blogPosts'
import { isBlogPostVisible } from './blogVisibility'

function normalizeValue (value) {
  return String(value ?? '').trim().toLowerCase()
}

function postTime (post) {
  const raw = blogPostDate(post)
  if (!raw) return 0
  const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(raw) ? raw : raw + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

/** Stable key for a post inside the loaded archive. */
export function blogPostKey (post) {
  if (!post || !post.author || !post.permlink) return ''
  return normalizeValue(post.author) + '/' + normalizeValue(post.permlink)
}

function postAuthor (post) {
  return normalizeValue(post && post.author)
}

function postTagsFor (post) {
  return (Array.isArray(post && post.json_metadata?.tags)
    ? post.json_metadata.tags
    : [])
    .map(normalizeValue)
    .filter(Boolean)
}

function postTagNames (post) {
  const out = []
  const add = (value) => {
    const tag = normalizeValue(value).replace(/^#+/, '')
    if (tag && !out.includes(tag)) out.push(tag)
  }
  for (const value of postTags(post, 100)) add(value)
  for (const value of postTagsFor(post)) add(value)
  add(post && post.category)
  add(post && post.community)
  return out
}

function searchableText (post) {
  const tags = postTagNames(post)
  return [
    blogPostTitle(post),
    blogPostExcerpt(post, 400),
    post.author,
    post.permlink,
    ...tags
  ].join(' ').toLowerCase()
}

function visiblePosts (posts, { settings = {}, owner = '' } = {}) {
  if (!Array.isArray(posts)) return []
  return posts.filter(post => isBlogPost(post) && isBlogPostVisible(post, settings, owner))
}

/** Counts for tag filter controls, over the loaded visible archive. */
export function discoveryTagOptions (posts, { settings = {}, owner = '' } = {}) {
  const counts = new Map()
  for (const post of visiblePosts(posts, { settings, owner })) {
    for (const tag of postTagNames(post)) {
      counts.set(tag, (counts.get(tag) || 0) + 1)
    }
  }
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .map(([tag, count]) => ({ tag, count }))
}

/** Counts for contributor filter controls, over the loaded visible archive. */
export function discoveryAuthorOptions (posts, { settings = {}, owner = '' } = {}) {
  const counts = new Map()
  for (const post of visiblePosts(posts, { settings, owner })) {
    const author = postAuthor(post)
    if (!author) continue
    counts.set(author, (counts.get(author) || 0) + 1)
  }
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .map(([author, count]) => ({ author, count }))
}

/**
 * Filter visible loaded posts by free text, tag and contributor.
 *
 * Search tokens are ANDed and match title, excerpt, author, permlink and tags.
 * `tag` matches any tag/category/community on the post; `author` matches the
 * contributor exactly (case-insensitively). `membersOnly` keeps only Vault
 * teasers. `settings` and `owner` feed `isBlogPostVisible` so hidden posts and
 * hidden tags are always excluded.
 */
export function filterBlogPosts (posts, {
  query = '',
  tag = '',
  author = '',
  membersOnly = false,
  settings = {},
  owner = ''
} = {}) {
  const tokens = normalizeValue(query).split(/\s+/).filter(Boolean)
  const wantedTag = normalizeValue(tag).replace(/^#+/, '')
  const wantedAuthor = normalizeValue(author).replace(/^@+/, '')
  return visiblePosts(posts, { settings, owner }).filter(post => {
    if (membersOnly && !vaultSummary(post && post.json_metadata)) return false
    if (wantedAuthor && postAuthor(post) !== wantedAuthor) return false
    if (wantedTag && !postTagNames(post).includes(wantedTag)) return false
    if (tokens.length) {
      const haystack = searchableText(post)
      if (!tokens.every(token => haystack.includes(token))) return false
    }
    return true
  })
}

/**
 * Up to `limit` related posts from the loaded visible archive that share at
 * least one tag with `current`. Posts without a shared tag are never suggested.
 */
export function relatedBlogPosts (posts, current, {
  limit = 3,
  settings = {},
  owner = ''
} = {}) {
  const currentKey = blogPostKey(current)
  if (!currentKey) return []
  const cap = Math.max(0, Math.min(10, Math.floor(Number(limit) || 3)))
  if (!cap) return []
  const currentTags = new Set(postTagNames(current))
  if (!currentTags.size) return []

  return visiblePosts(posts, { settings, owner })
    .map((post, index) => {
      const key = blogPostKey(post)
      if (!key || key === currentKey) return null
      const shared = postTagNames(post).filter(tag => currentTags.has(tag)).length
      if (!shared) return null
      return { post, shared, index }
    })
    .filter(Boolean)
    .sort((left, right) => (
      right.shared - left.shared ||
      postTime(right.post) - postTime(left.post) ||
      left.index - right.index
    ))
    .slice(0, cap)
    .map(item => item.post)
}

/**
 * Prev/next within the loaded visible archive, or nulls when the current post
 * is not part of that loaded list. Adjacency is never guessed for a post that
 * only arrived via a direct link.
 */
export function blogPostNeighbors (posts, current, { settings = {}, owner = '' } = {}) {
  const currentKey = blogPostKey(current)
  const list = visiblePosts(posts, { settings, owner })
  const index = currentKey ? list.findIndex(post => blogPostKey(post) === currentKey) : -1
  if (index === -1) return { previous: null, next: null, known: false }
  return {
    previous: list[index - 1] || null,
    next: list[index + 1] || null,
    known: true
  }
}
