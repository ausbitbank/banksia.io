// Recent-post sitemap source of truth.
//
// The static sitemap deliberately omits unbounded account/post URLs. A small
// recent-posts sitemap lets crawlers discover fresh articles without pretending
// to enumerate the chain. It is generated at build time and fails soft: a Hive
// outage produces a valid empty urlset rather than a broken build.

export const POST_SITEMAP_FILE = 'sitemap-posts.xml'
// Hive's bridge caps `get_ranked_posts` at 20 rows per call.
export const POST_SITEMAP_LIMIT = 20

// Permlinks that collide with fixed account sub-routes cannot live at
// `/@author/permlink` without being treated as a sub-page.
const RESERVED_PERMLINKS = new Set([
  'wallet', 'lightning', 'delegations', 'transfers', 'followers', 'following',
  'posts', 'blog', 'feed', 'replies', 'comments', 'communities', 'pos',
  'upvotes', 'downvotes', 'tip', 'wrapped', 'vibe'
])

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const PERMLINK_RE = /^[a-z0-9][a-z0-9._-]*$/

function escapeXml (value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function parseMetadata (value) {
  if (value && typeof value === 'object') return value
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

/** True when a bridge row is a public top-level article we want to advertise. */
export function isIndexablePost (post) {
  if (!post || typeof post !== 'object') return false
  const author = String(post.author || '').trim().toLowerCase()
  const permlink = String(post.permlink || '').trim().toLowerCase()
  if (!ACCOUNT_RE.test(author) || !PERMLINK_RE.test(permlink)) return false
  if (RESERVED_PERMLINKS.has(permlink)) return false
  if (post.parent_author || Number(post.depth || 0) !== 0) return false
  const metadata = parseMetadata(post.json_metadata)
  if (metadata.banksia_vault_container === true) return false
  if (String(metadata.content_type || '').toLowerCase() === 'product') return false
  return true
}

/**
 * Build the recent-posts sitemap. Duplicate author/permlink pairs are removed
 * and entries are ordered as received (newest first).
 */
export function buildPostSitemap ({
  posts = [],
  base = 'https://banksia.io',
  lastmod = new Date().toISOString().slice(0, 10),
  limit = POST_SITEMAP_LIMIT
} = {}) {
  const origin = String(base).replace(/\/+$/, '')
  const seen = new Set()
  const entries = []
  for (const post of Array.isArray(posts) ? posts : []) {
    if (entries.length >= Math.max(1, Number(limit) || POST_SITEMAP_LIMIT)) break
    if (!isIndexablePost(post)) continue
    const author = String(post.author).trim().toLowerCase()
    const permlink = String(post.permlink).trim()
    const key = author + '/' + permlink.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const created = String(post.created || '').slice(0, 10)
    entries.push(
      '  <url>\n' +
      '    <loc>' + escapeXml(origin + '/@' + author + '/' + permlink) + '</loc>\n' +
      '    <lastmod>' + escapeXml(created || lastmod) + '</lastmod>\n' +
      '    <changefreq>weekly</changefreq>\n' +
      '  </url>'
    )
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!-- Recent public posts. Generated at build time; the full archive is discovered through internal links. -->\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    entries.join('\n') + (entries.length ? '\n' : '') +
    '</urlset>\n'
}
