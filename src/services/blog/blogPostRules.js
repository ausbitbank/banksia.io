// Shared, dependency-free rules for classifying blog feed posts.
//
// Imported by the SPA helpers (blogPosts) and the edge RSS generator
// (blogFeed), so the two surfaces cannot drift on what counts as a post or as
// Vault/product plumbing.

function isObject (value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** The post's json_metadata as an object; malformed or absent data becomes {}. */
export function postMetadataObject (post) {
  const metadata = post && post.json_metadata
  if (isObject(metadata)) return metadata
  if (typeof metadata !== 'string' || !metadata.trim()) return {}
  try {
    const parsed = JSON.parse(metadata)
    return isObject(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

/** A top-level post, not a comment, reply or other depth-bearing row. */
export function isTopLevelPost (post) {
  return Boolean(post && post.author && post.permlink && !post.parent_author && Number(post.depth || 0) === 0)
}

/**
 * Vault containers and HOM products are plumbing, never feed content.
 * This is metadata-only so it stays usable outside the browser.
 */
export function isHiddenBlogPost (post) {
  const metadata = postMetadataObject(post)
  return metadata.banksia_vault_container === true ||
    String(metadata.content_type || '').toLowerCase() === 'product'
}