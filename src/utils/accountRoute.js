// Keep the reader in the same kind of place when the signed-in identity
// changes. Only "own account" routes move; a public post or another user's
// profile stays put.

const ACCOUNT_SUBPAGES = new Set([
  '',
  'wallet',
  'transfers',
  'posts',
  'blog',
  'feed',
  'replies',
  'comments',
  'followers',
  'following',
  'communities',
  'delegations',
  'downvotes',
  'upvotes',
  'tip',
  'pos',
  'lightning'
])

function normalizedName (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function ownAccountSegment (segments) {
  const candidate = segments[1]
  if (!candidate || candidate[0] !== '@') return -1
  const subpage = String(segments[2] || '').toLowerCase()
  return ACCOUNT_SUBPAGES.has(subpage) ? 1 : -1
}

/**
 * Return a new location for a switch, or null when the current route does not
 * belong to the account. `path`, `query` and `hash` come from the router.
 */
export function accountRouteTarget (location, previousUsername, nextUsername) {
  const from = normalizedName(previousUsername)
  const to = normalizedName(nextUsername)
  if (!from || !to || from === to) return null

  const path = String(location?.path || '/')
  const segments = path.split('/')
  const accountSegment = ownAccountSegment(segments)
  if (accountSegment > 0) segments[accountSegment] = '@' + to
  const nextPath = segments.join('/')

  let changed = nextPath !== path
  const nextQuery = {}
  for (const [key, value] of Object.entries(location?.query || {})) {
    if (typeof value === 'string') {
      const hasAt = value.startsWith('@')
      if (normalizedName(value) === from) {
        nextQuery[key] = (hasAt ? '@' : '') + to
        changed = true
        continue
      }
    }
    nextQuery[key] = value
  }

  if (!changed) return null
  return {
    path: nextPath,
    query: nextQuery,
    hash: location?.hash || ''
  }
}
