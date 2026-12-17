// Community reads and subscriber/role listing.

import { CACHE_TTL } from './chainCache'
import { loadCached } from '../cache'
import {
  apiListAllSubscriptions,
  apiListCommunities,
  bridgeRequest
} from '../api'

function communityCacheScope (observer = null) {
  const account = String(observer || '').trim().toLowerCase()
  return account || 'guest'
}

export function fetchCommunity (name, observer = null, { force = false } = {}) {
  if (!name) return Promise.resolve(null)
  const community = String(name).trim().toLowerCase()
  // `get_community` returns a viewer-specific `context` (role/subscribed). A
  // cache key without the observer would serve a guest's `{}` to a signed-in
  // user (or the reverse) for a minute.
  const params = { name: community, observer: observer || null }
  return loadCached('community:' + community + ':' + communityCacheScope(observer), () => bridgeRequest('get_community', params), {
    ttl: 60000,
    force
  })
}

/** One page of non-guest community roles (team, members and muted users). */
export function fetchCommunityRoles (name, { last = '', limit = 50, force = false } = {}) {
  const community = String(name || '').trim().toLowerCase()
  if (!community) return Promise.resolve([])
  const pageLimit = Math.max(1, Math.min(1000, Number(limit) || 50))
  const key = 'community:' + community + ':roles:' + (last || '') + ':' + pageLimit
  return loadCached(key, async () => {
    const rows = await bridgeRequest('list_community_roles', {
      community,
      last: last || '',
      limit: pageLimit
    })
    return Array.isArray(rows) ? rows.filter(row => Array.isArray(row) && row[0]) : []
  }, {
    ttl: CACHE_TTL.communities,
    force
  })
}

/** One page of community subscribers with role, title and joined date. */
export function fetchCommunitySubscribers (name, { last = '', limit = 100, force = false } = {}) {
  const community = String(name || '').trim().toLowerCase()
  if (!community) return Promise.resolve([])
  const pageLimit = Math.max(1, Math.min(100, Number(limit) || 100))
  const key = 'community:' + community + ':subscribers:' + (last || '') + ':' + pageLimit
  return loadCached(key, async () => {
    // Hivemind rejects `last: ''` with an assert_exception; an empty cursor
    // means the first page, so omit the argument instead of sending a blank
    // account name.
    const params = { community, limit: pageLimit }
    if (last) params.last = last
    const rows = await bridgeRequest('list_subscribers', params)
    return Array.isArray(rows) ? rows.filter(row => Array.isArray(row) && row[0]) : []
  }, {
    ttl: CACHE_TTL.communities,
    force
  })
}

/**
 * Communities an account subscribed to. Hivemind returns short rows:
 * `[name, title, role, guestTitle]`. Malformed rows degrade to an empty list.
 */
export function fetchAccountSubscriptions (account, { force = false } = {}) {
  if (!account) return Promise.resolve([])
  return loadCached('subscriptions:' + account, async () => {
    const rows = await apiListAllSubscriptions({ account })
    if (!Array.isArray(rows)) return []
    return rows
      .filter(row => Array.isArray(row) && typeof row[0] === 'string')
      .map(row => ({
        name: row[0],
        title: typeof row[1] === 'string' && row[1].trim() ? row[1].trim() : row[0],
        role: typeof row[2] === 'string' ? row[2] : '',
        guestTitle: typeof row[3] === 'string' ? row[3] : ''
      }))
  }, {
    ttl: CACHE_TTL.subscriptions,
    force
  })
}

/**
 * Community records from `bridge.list_communities`, keyed by name.
 * `list_communities` has no multi-id lookup, so the ranked pages are walked
 * for communities in good standing; ids that never appear (long-tail or
 * unlisted communities) are then searched by title via `titleFor`. Anything
 * still missing is simply absent from the result map.
 */
async function mapLimited (items, limit, mapper) {
  const source = Array.isArray(items) ? items : []
  if (!source.length) return []
  const results = new Array(source.length)
  let next = 0
  const workers = Array.from({ length: Math.min(Math.max(1, limit), source.length) }, async () => {
    while (next < source.length) {
      const index = next++
      results[index] = await mapper(source[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

export function fetchCommunityInfoBatch (names, {
  force = false,
  limit = 40,
  fallback = true,
  maxPages = 10
} = {}) {
  const unique = [...new Set((Array.isArray(names) ? names : []).filter(name => typeof name === 'string' && name))]
  if (unique.length === 0) return Promise.resolve({})

  const pageSize = Math.max(1, Math.min(100, Number(limit) || 40))
  // A handful of ranked pages is enough for the popular communities in the
  // batch. Walking all ten pages for a short subscription list was the main
  // first-load cost on /@account/communities.
  const pagesNeeded = Math.ceil(unique.length / pageSize) + 1
  const configuredPages = Math.max(1, Math.min(10, Number(maxPages) || 10))
  const pageBudget = fallback ? Math.min(configuredPages, pagesNeeded) : configuredPages
  const cacheKey = 'communities:batch:' + unique.slice().sort().join(',') +
    ':' + pageSize + ':' + pageBudget + ':' + (fallback ? 'full' : 'ranked')

  return loadCached(cacheKey, async () => {
    const found = {}

    // Ranked pages cover the popular communities cheaply.
    let last = ''
    for (let page = 0; page < pageBudget; page++) {
      const batch = await apiListCommunities({ last, limit: pageSize, query: null, sort: 'rank' })
      if (!Array.isArray(batch) || batch.length === 0) break
      for (const community of batch) {
        if (community?.name) found[community.name] = community
      }
      if (unique.every(name => found[name])) break
      const next = batch[batch.length - 1]?.name
      if (!next || next === last) break
      last = next
    }

    // Long-tail communities are not ranked high enough to reach. Fetch each
    // exact record in parallel, with a small cap so a large subscription list
    // cannot flood one API node. Missing records only cost their card stats.
    const missing = fallback ? unique.filter(name => !found[name]) : []
    const records = await mapLimited(missing, 6, async name => {
      try {
        return await fetchCommunity(name, null, { force })
      } catch {
        return null
      }
    })
    for (const record of records) {
      if (record?.name) found[record.name] = record
    }

    return found
  }, {
    ttl: CACHE_TTL.communities,
    force
  }).then(map => map || {})
}
