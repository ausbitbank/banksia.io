// Account, community and post search reads.

import { CACHE_TTL } from './chainCache'
import { loadCached } from '../cache'
import {
  apiBlockHeader,
  apiGetAccounts,
  apiListCommunities,
  apiLookupAccounts,
  apiRankedPosts
} from '../api'
import { fetchCommunity } from './chainCommunity'
import { searchReadKey } from '../unifiedSearch'

export function fetchAccountNameSearch (prefix, limit = 10, { force = false } = {}) {
  const needle = String(prefix || '').trim().toLowerCase()
  if (!needle) return Promise.resolve([])
  const key = 'search:accounts:' + needle + ':' + limit
  return loadCached(key, async () => {
    const names = await apiLookupAccounts(needle, limit)
    const list = Array.isArray(names) ? names : []
    if (!list.length) return []
    const accounts = await apiGetAccounts(list)
    return Array.isArray(accounts) ? accounts.filter(Boolean) : []
  }, {
    ttl: CACHE_TTL.searchAccounts,
    force
  })
}

/** Communities matching a query, ranked by Hivemind's `rank` sort. */
export function fetchCommunitySearch (query, limit = 6, { force = false } = {}) {
  const needle = String(query || '').trim().toLowerCase()
  const key = 'search:communities:' + needle + ':' + limit
  return loadCached(key, async () => {
    const params = {
      last: '',
      limit: Math.min(20, Math.max(1, limit)),
      query: needle || null,
      sort: needle ? 'subs' : 'rank'
    }
    const response = await apiListCommunities(params)
    return Array.isArray(response) ? response.filter(Boolean) : []
  }, {
    ttl: CACHE_TTL.searchCommunities,
    force
  })
}

/**
 * One page of the public community directory.
 *
 * `sort` is limited to the three sorts Hivemind supports (`rank`, `new`,
 * `subs`). The query filters community titles and descriptions; exact
 * `hive-123456` lookups are handled by the page with `fetchCommunity`.
 */
export function fetchCommunityDirectoryPage ({
  sort = 'rank',
  query = '',
  last = '',
  limit = 36,
  observer = '',
  force = false
} = {}) {
  const safeSort = ['rank', 'new', 'subs'].includes(sort) ? sort : 'rank'
  const needle = String(query || '').trim()
  const pageLimit = Math.max(1, Math.min(100, Number(limit) || 36))
  const viewer = String(observer || '').trim().toLowerCase()
  const key = 'communities:directory:' + safeSort + ':' + pageLimit + ':' +
    (last || '') + ':' + needle.toLowerCase() + ':' + (viewer || 'guest')

  return loadCached(key, async () => {
    const params = {
      last: last || '',
      limit: pageLimit,
      query: needle || null,
      sort: safeSort
    }
    if (viewer) params.observer = viewer
    const rows = await apiListCommunities(params)
    return Array.isArray(rows)
      ? rows.filter(community => community && typeof community.name === 'string' && community.name)
      : []
  }, {
    ttl: CACHE_TTL.communities,
    force
  })
}

/**
 * Communities whose account name starts with a `hive-123` prefix.
 *
 * `bridge.list_communities` only queries titles and descriptions, so a partial
 * community id would otherwise find nothing. Community accounts are ordinary
 * Hive accounts, so `lookup_accounts` supplies the names and `get_community`
 * fills in the display records.
 */
export function fetchCommunityNameMatches (prefix, limit = 12, { force = false, observer = '' } = {}) {
  const needle = String(prefix || '').trim().toLowerCase()
  if (!/^hive-\d+$/.test(needle)) return Promise.resolve([])

  const count = Math.max(1, Math.min(20, Number(limit) || 12))
  const viewer = String(observer || '').trim().toLowerCase()
  const key = 'communities:names:' + needle + ':' + count + ':' + (viewer || 'guest')

  return loadCached(key, async () => {
    const names = await apiLookupAccounts(needle, Math.min(100, count * 3))
    const matches = (Array.isArray(names) ? names : [])
      .filter(name => typeof name === 'string' && /^hive-\d+$/.test(name) && name.startsWith(needle))
      .slice(0, count)

    const records = await Promise.all(
      matches.map(name => fetchCommunity(name, viewer || null).catch(() => null))
    )
    return records.filter(record => record && record.name)
  }, {
    ttl: CACHE_TTL.communities,
    force
  })
}

/**
 * Candidate posts for a search. Tag/community queries page the chronological
 * feed so relevance ranking has enough of the newest posts to work with; those
 * pages are fetched sequentially and kept locally per request.
 */
/**
 * Hive bridge rejects `get_ranked_posts` for a tag that does not exist. That is
 * an empty feed, not an outage: a keyword search that happens to look like a
 * tag must show "No results", not "could not be loaded".
 */
function isUnknownTagError (error) {
  const data = error?.cause?.data || error?.data || {}
  const extension = data?.extension || {}
  const message = [
    data?.message,
    data?.detail,
    extension?.assertion_expression,
    extension?.message,
    error?.message
  ].filter(Boolean).join(' ')
  return /does not exist/i.test(message) && /tag/i.test(message)
}

export function fetchPostSearch (plan, { force = false } = {}) {
  const tag = String(plan?.communities || plan?.tags || '').trim().toLowerCase()
  // A tag/keyword feed ignores the other plan fields; canonicalise the key so
  // the analytics, posts and tag groups in one search share a single read.
  const key = tag
    ? 'search:posts:tag:' + tag
    : 'search:posts:' + searchReadKey(plan || {}, { sort: plan?.sort })
  return loadCached(key, async () => {
    const limit = 20
    const tag = plan?.communities || plan?.tags

    if (tag) {
      const posts = []
      let startAuthor = ''
      let startPermlink = ''
      for (let page = 0; page < 2; page++) {
        const params = { sort: 'created', tag, limit }
        if (startAuthor) {
          params.start_author = startAuthor
          params.start_permlink = startPermlink
        }
        try {
          const batch = await apiRankedPosts(params)
          if (!Array.isArray(batch) || !batch.length) break
          posts.push(...batch)
          const last = batch[batch.length - 1]
          if (batch.length < limit) break
          if (!last?.author || !last?.permlink) break
          startAuthor = last.author
          startPermlink = last.permlink
        } catch (error) {
          if (isUnknownTagError(error)) return posts
          throw error
        }
      }
      return posts
    }

    // Keyword queries: combine trending, newest and hot feeds, then rank the
    // union locally because public nodes do not enable `search_ranked_posts`.
    const feeds = await Promise.all(
      ['trending', 'created', 'hot'].map(sort => apiRankedPosts({ sort, limit }).catch(() => []))
    )
    const seen = new Set()
    const posts = []
    for (const feed of feeds) {
      for (const post of Array.isArray(feed) ? feed : []) {
        if (!post?.author || !post?.permlink) continue
        const postKey = post.author + '/' + post.permlink
        if (seen.has(postKey)) continue
        seen.add(postKey)
        posts.push(post)
      }
    }
    return posts
  }, {
    ttl: CACHE_TTL.searchPosts,
    force
  })
}

/** Block header for a numeric search, used to confirm the block exists. */
export function fetchBlockHeader (blockNum, { force = false } = {}) {
  const number = Number(blockNum)
  if (!Number.isInteger(number) || number < 1) return Promise.resolve(null)
  return loadCached('search:block:' + number, () => apiBlockHeader(number), {
    ttl: CACHE_TTL.blockHeader,
    force
  })
}
