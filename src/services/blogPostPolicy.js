// One rule for "does this blog publish this post?".
//
// The blog archive, direct post routes, RSS, sitemap, the origin metadata
// service and the apex canonical decision all need the same answer. Keep it in
// one pure module so a route, a feed or the canonical tag cannot drift.
//
// Apex canonical policy (documented in docs/workstreams/W168-seo-social-correctness.md):
// the apex post URL stays canonical by default. It only defers to the author's
// own claimed blog when that blog publishes this exact post and is indexable.
// Contributor posts on someone else's blog keep the apex canonical because a
// post can appear in several blogs; there is no single blog URL to prefer.

import { blogBaseUrl, blogPostPathFor } from './blogHost'
import { readBlogSettings } from './blogSettings'
import { isBlogPostVisible } from './blogVisibility'

function isPlainObject (value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** Parse `json_metadata` from a bridge object or a condenser string. */
export function blogPostMetadata (post) {
  const metadata = post && post.json_metadata
  if (isPlainObject(metadata)) return metadata
  if (typeof metadata !== 'string' || !metadata.trim()) return {}
  try {
    const parsed = JSON.parse(metadata)
    return isPlainObject(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

/** A top-level article, not a comment, Vault container or HOM product. */
export function isBlogArticle (post) {
  if (!post || !post.author || !post.permlink) return false
  if (post.parent_author || Number(post.depth || 0) !== 0) return false
  const metadata = blogPostMetadata(post)
  if (metadata.banksia_vault_container === true) return false
  if (String(metadata.content_type || '').toLowerCase() === 'product') return false
  return true
}

/**
 * True when the blog owner publishes the post: their own article, a curated
 * contributor's article, or a post in the configured community. Posts hidden by
 * `hiddenPosts` or `hiddenTags` are not published even when the author matches.
 */
export function isPostPublishedByBlog (post, settings, owner) {
  if (!isBlogArticle(post)) return false
  const postAuthor = String(post.author || '').trim().toLowerCase()
  const ownerName = String(owner || '').trim().toLowerCase()
  const allowedAuthors = (Array.isArray(settings?.authors) ? settings.authors : [])
    .map(name => String(name || '').trim().toLowerCase())
  const community = String(settings?.community || '').trim().toLowerCase()
  const inCommunity = Boolean(community) &&
    [post.community, post.category].some(value => String(value || '').trim().toLowerCase() === community)
  if (postAuthor !== ownerName && !allowedAuthors.includes(postAuthor) && !inCommunity) return false
  return isBlogPostVisible(post, settings, ownerName)
}

/**
 * Canonical blog URL for an apex post, or '' when the apex URL stays canonical.
 *
 * Conservative rules:
 * - the author must own the blog (no cross-blog canonical for contributors);
 * - the blog must be explicitly claimed, so an unclaimed noindex preview never
 *   becomes the canonical target;
 * - the post must actually be published there (not hidden, not Vault/product
 *   plumbing, not a comment);
 * - the stable `<account>.banksia.io` host is used rather than a declared
 *   custom domain, because the origin cannot verify the custom domain's paid
 *   status from chain data alone.
 */
export function apexCanonicalUrl (post, account) {
  if (!post || !account) return ''
  const owner = String(account.name || '').trim().toLowerCase()
  const author = String(post.author || '').trim().toLowerCase()
  if (!owner || !author || author !== owner) return ''
  const read = readBlogSettings(account)
  if (!read.claimed) return ''
  if (!isPostPublishedByBlog(post, read.settings, owner)) return ''
  const base = blogBaseUrl(owner)
  if (!base) return ''
  return base + blogPostPathFor(post.permlink, post.author, owner)
}
