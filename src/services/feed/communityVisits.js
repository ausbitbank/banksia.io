// Recent-post reads for community "new since last visit" badges.
//
// Cards render before any post activity is known, so followed communities are
// queried lazily in a small bounded batch. A failed community simply has no
// badge; one failure never blocks the others.

import { fetchRankedPosts } from '../chain/chainData'
import { isCommunityName, normalizeCommunityName } from '../community/communityIdentity'

export const MAX_VISIT_FETCH_COMMUNITIES = 12
export const VISIT_POSTS_PER_COMMUNITY = 10
export const VISIT_FETCH_CONCURRENCY = 3

function normalizeCommunities (communities) {
  const seen = new Set()
  const out = []
  for (const item of Array.isArray(communities) ? communities : []) {
    const name = normalizeCommunityName(item)
    if (!name || !isCommunityName(name) || seen.has(name)) continue
    seen.add(name)
    out.push(name)
    if (out.length >= MAX_VISIT_FETCH_COMMUNITIES) break
  }
  return out
}

async function runPool (names, concurrency, worker) {
  let next = 0
  const runners = Array.from({ length: Math.min(Math.max(1, concurrency), names.length) }, async () => {
    while (next < names.length) {
      const index = next++
      await worker(names[index], index)
    }
  })
  await Promise.all(runners)
}

/**
 * Fetch recent posts for up to 12 communities.
 * Returns `{ [community]: posts }`; failed/empty reads are omitted.
 */
export async function fetchCommunityRecentPosts (communities, {
  limit = VISIT_POSTS_PER_COMMUNITY,
  concurrency = VISIT_FETCH_CONCURRENCY,
  fetchPosts = fetchRankedPosts
} = {}) {
  const names = normalizeCommunities(communities)
  const result = {}
  if (!names.length) return result
  const pageLimit = Math.max(1, Math.min(20, Math.floor(Number(limit)) || VISIT_POSTS_PER_COMMUNITY))
  await runPool(names, Math.floor(Number(concurrency)) || VISIT_FETCH_CONCURRENCY, async name => {
    try {
      const posts = await fetchPosts({ tag: name, sort: 'created', limit: pageLimit })
      if (Array.isArray(posts) && posts.length) result[name] = posts
    } catch {
      // Missing activity data is shown as "no badge" rather than an error.
    }
  })
  return result
}
