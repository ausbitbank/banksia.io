// Cached read models for chain data used across pages and the store.


import { apiCache, clearCache, invalidateCache, loadCached } from '../cache'
import {
  apiGetAccountHistory,
  apiGetAccountHistoryFiltered,
  apiGetAccounts,
  apiGetContent,
  apiGetFollowCount,
  apiGetFollowers,
  apiGetFollowing,
  apiGetFeedHistory,
  apiGetGlobalProps,
  apiGetHardforkVersion,
  apiGetMedianHistoryPrice,
  apiGetOpenOrders,
  apiGetRewardFund,
  apiGetTicker,
  apiGetWitnessByAccount,
  apiGetWitnessesByVote,
  bridgeRequest
} from '../api'
import { isValidTag } from '../../utils/hiveTag'

import { CACHE_TTL } from './chainCache'

export * from './chainCache'
export * from './chainRewards'
export * from './chainCommunity'
export * from './chainSearch'


function accountKey (name) {
  return 'account:' + String(name || '').toLowerCase()
}

export function fetchGlobalProps ({ force = false, onStale = null } = {}) {
  return loadCached('globalProps', () => apiGetGlobalProps(), {
    ttl: CACHE_TTL.globalProps,
    force,
    onStale
  })
}

export function fetchAccount (name, { force = false, onStale = null } = {}) {
  if (!name) return Promise.resolve(null)
  return loadCached(accountKey(name), async () => {
    const accounts = await apiGetAccounts([name])
    return Array.isArray(accounts) ? accounts[0] || null : null
  }, {
    ttl: CACHE_TTL.account,
    force,
    onStale
  })
}

/**
 * One post with its full body and full active-vote rows.
 *
 * Bridge feed rows omit vote timestamps/percentages and snapshots truncate the
 * body, so the quick-look peek hydrates through condenser. The result is safe
 * to merge into the feed card's existing post object.
 */
export function fetchPostContent (author, permlink, { force = false } = {}) {
  if (!author || !permlink) return Promise.resolve(null)
  return loadCached('post:content:' + author + '/' + permlink, () => apiGetContent(author, permlink), {
    ttl: CACHE_TTL.posts,
    force
  })
}

const ACCOUNT_BATCH_SIZE = 500

function cacheAccounts (response) {
  if (!Array.isArray(response)) return
  response.forEach(account => {
    if (account?.name) apiCache.set(accountKey(account.name), account, { ttl: CACHE_TTL.account })
  })
}

/**
 * Fetch many accounts using individual cache entries. Missing accounts are
 * requested in batches and stale entries can be refreshed in the background.
 *
 * Results are collected locally as well as cached. The cache is deliberately
 * small, so callers such as the Theme Wall must still receive every account
 * when a follow list is larger than the cache. Returning only values that
 * survived in `apiCache` silently dropped the oldest accounts in that case.
 */
export async function fetchAccounts (names, { force = false } = {}) {
  const unique = [...new Set((Array.isArray(names) ? names : []).filter(Boolean))]
  if (unique.length === 0) return []

  const resolved = new Map()
  if (!force) {
    for (const name of unique) {
      const account = apiCache.get(accountKey(name))?.value
      if (account) resolved.set(name.toLowerCase(), account)
    }
  }

  const missing = unique.filter(name => !resolved.has(name.toLowerCase()))
  const stale = unique.filter(name => {
    const entry = apiCache.get(accountKey(name))
    return entry && entry.age > CACHE_TTL.account
  })

  if (missing.length > 0) {
    for (let index = 0; index < missing.length; index += ACCOUNT_BATCH_SIZE) {
      const response = await apiGetAccounts(missing.slice(index, index + ACCOUNT_BATCH_SIZE))
      cacheAccounts(response)
      if (Array.isArray(response)) {
        for (const account of response) {
          if (account?.name) resolved.set(account.name.toLowerCase(), account)
        }
      }
    }
  } else if (stale.length > 0 && !force) {
    // Stale-while-revalidate for batch callers such as follower lists.
    Promise.resolve()
      .then(async () => {
        for (let index = 0; index < stale.length; index += ACCOUNT_BATCH_SIZE) {
          cacheAccounts(await apiGetAccounts(stale.slice(index, index + ACCOUNT_BATCH_SIZE)))
        }
      })
      .catch(() => {})
  }

  return unique.map(name => resolved.get(name.toLowerCase())).filter(Boolean)
}

export function fetchWitnessesByVote (limit = 200, { force = false, onStale = null } = {}) {
  return loadCached('witnesses:' + limit, () => apiGetWitnessesByVote(limit), {
    ttl: CACHE_TTL.witnesses,
    force,
    onStale
  })
}

export function fetchWitnessByAccount (owner, { force = false } = {}) {
  if (!owner) return Promise.resolve(null)
  return loadCached('witness:' + owner, () => apiGetWitnessByAccount(owner), {
    ttl: CACHE_TTL.witnesses,
    force
  })
}

/**
 * The ranked witness rows and the chain head they should be judged against.
 *
 * Witness health compares `last_confirmed_block_num` with `head_block_number`.
 * Reading them through separate caches lets an SPA navigation pair a stale
 * witness list (60s TTL, stale-while-revalidate) with a much newer head, which
 * makes every scheduled witness look like it missed blocks. Both reads are
 * forced and started together so the comparison describes one moment.
 *
 * A failed head read returns `headBlock: 0` rather than the old cached head:
 * callers then skip the missed-block check instead of inventing a gap.
 */
export async function fetchWitnessSnapshot (limit = 200) {
  const [propsResult, witnessesResult, hardforkResult] = await Promise.allSettled([
    fetchGlobalProps({ force: true }),
    fetchWitnessesByVote(limit, { force: true }),
    apiGetHardforkVersion()
  ])

  if (witnessesResult.status === 'rejected') throw witnessesResult.reason

  const globalProps = propsResult.status === 'fulfilled' ? propsResult.value : null
  return {
    globalProps: globalProps || null,
    witnesses: Array.isArray(witnessesResult.value) ? witnessesResult.value : [],
    headBlock: Number(globalProps?.head_block_number) || 0,
    hardforkVersion: hardforkResult.status === 'fulfilled' ? String(hardforkResult.value || '') : '',
    fetchedAt: Date.now()
  }
}

export function fetchFollowCount (account, { force = false } = {}) {
  if (!account) return Promise.resolve(null)
  return loadCached('followCount:' + account, () => apiGetFollowCount(account), {
    ttl: CACHE_TTL.followCount,
    force
  })
}

export function fetchConnections (account, type, { start = '', limit = 100, force = false } = {}) {
  if (!account) return Promise.resolve([])
  const kind = type === 'followers' ? 'followers' : 'following'
  const page = String(start || '').toLowerCase()
  const size = Math.min(1000, Math.max(1, Number(limit) || 100))
  return loadCached('connections:' + kind + ':' + account + ':' + page + ':' + size, () => (
    kind === 'followers'
      ? apiGetFollowers(account, start, size)
      : apiGetFollowing(account, start, size)
  ), {
    ttl: CACHE_TTL.connections,
    force
  })
}

const FOLLOWING_PAGE_SIZE = 1000
const FOLLOWING_MAX_PAGES = 10

function followingKey (account) {
  return 'following:' + String(account || '').toLowerCase()
}

/**
 * Every account the viewer follows, as one cached snapshot. Grids of cards
 * then answer "am I following this account?" with a local membership check
 * instead of one `get_relationship_between_accounts` call per card.
 */
export function fetchFollowingNames (account, { force = false } = {}) {
  if (!account) return Promise.resolve([])
  return loadCached(followingKey(account), async () => {
    const names = []
    const seen = new Set()
    let start = ''
    for (let page = 0; page < FOLLOWING_MAX_PAGES; page++) {
      const rows = await apiGetFollowing(account, start, FOLLOWING_PAGE_SIZE)
      if (!Array.isArray(rows) || rows.length === 0) break
      for (const row of rows) {
        const name = typeof row === 'string' ? row : row?.following
        if (!name || typeof name !== 'string' || seen.has(name)) continue
        seen.add(name)
        names.push(name)
      }
      if (rows.length < FOLLOWING_PAGE_SIZE) break
      const last = rows[rows.length - 1]
      const cursor = typeof last === 'string' ? last : last?.following
      if (!cursor || cursor === start) break
      start = cursor
    }
    return names
  }, {
    ttl: CACHE_TTL.connections,
    force
  })
}

/**
 * Keep the cached snapshot in step with an optimistic follow/unfollow so the
 * next card render and the next page visit agree with the queued action.
 */
export function rememberFollowing (account, target, follows) {
  if (!account || !target) return false
  const entry = apiCache.get(followingKey(account))
  const names = entry && entry.value
  if (!Array.isArray(names)) return false
  const index = names.indexOf(target)
  if (follows && index === -1) names.push(target)
  else if (!follows && index !== -1) names.splice(index, 1)
  return true
}

export function fetchMedianHistoryPrice ({ force = false } = {}) {
  return loadCached('medianHistory', () => apiGetMedianHistoryPrice(), {
    ttl: CACHE_TTL.median,
    force
  })
}

/**
 * The full feed history includes both the witness median (`market_median_history`)
 * and the chain's effective, haircut-corrected median (`current_median_history`).
 * The debt ratio must use the uncorrected value to detect an active haircut.
 */
export function fetchFeedHistory ({ force = false, onStale = null } = {}) {
  return loadCached('feedHistory', () => apiGetFeedHistory(), {
    ttl: CACHE_TTL.median,
    force,
    onStale
  })
}

export function fetchRewardFund (name = 'post', { force = false } = {}) {
  return loadCached('rewardFund:' + name, () => apiGetRewardFund(name), {
    ttl: CACHE_TTL.median,
    force
  })
}

export function fetchTicker ({ force = false } = {}) {
  return loadCached('ticker', () => apiGetTicker(), {
    ttl: CACHE_TTL.ticker,
    force
  })
}

export function fetchOpenOrders (account, { force = false } = {}) {
  if (!account) return Promise.resolve([])
  return loadCached('openOrders:' + account, () => apiGetOpenOrders(account), {
    ttl: 5000,
    force
  })
}

function postCacheKey (method, params) {
  return 'posts:' + method + ':' + JSON.stringify(params || {})
}

export function fetchRankedPosts (params, { force = false } = {}) {
  // Hivemind asserts on invalid tag strings, so a legacy tag such as
  // `banksia.io` must not reach `bridge.get_ranked_posts`.
  if (params && params.tag && !isValidTag(params.tag)) return Promise.resolve([])
  return loadCached(postCacheKey('bridge.get_ranked_posts', params), () => bridgeRequest('get_ranked_posts', params), {
    ttl: CACHE_TTL.posts,
    force
  })
}

export function fetchAccountPosts (params, { force = false } = {}) {
  return loadCached(postCacheKey('bridge.get_account_posts', params), () => bridgeRequest('get_account_posts', params), {
    ttl: CACHE_TTL.posts,
    force
  })
}

/**
 * One page of account history, cached briefly.
 *
 * Two dashboard widgets (creator stats and the contextual KE view) read the
 * same 1,000-row page, so sharing the read keeps a dashboard from fetching it
 * twice. `historyTruncated` is the caller's concern: the returned count is the
 * honest signal.
 */
export function fetchAccountHistory (account, {
  from = -1,
  limit = 1000,
  force = false
} = {}) {
  const name = String(account || '').trim().replace(/^@/, '').toLowerCase()
  if (!name) return Promise.resolve([])
  const count = Math.max(1, Math.min(1000, Number(limit) || 1000))
  return loadCached(
    'history:' + name + ':' + from + ':' + count,
    () => apiGetAccountHistory(name, from, count),
    { ttl: CACHE_TTL.accountHistory, force }
  ).then(rows => (Array.isArray(rows) ? rows : []))
}

// Hive's operation filter is two uint64 values. JavaScript numbers lose
// precision above 2^53, and a rounded mask silently drops low-numbered
// operations such as `comment` while keeping high-numbered rewards. Keep the
// decimal string exactly as the node expects it.
function historyMask (value) {
  if (value === null || value === undefined || value === '') return null
  const text = String(value).trim()
  if (!/^\d+$/.test(text) || /^0+$/.test(text)) return null
  return text
}

/**
 * One page of account history restricted to an operation bitmask.
 *
 * Vault uses this to skip votes/comments so a payment is not pushed out of the
 * page window. `low`/`high` are the two uint64 halves of Hive's operation filter.
 */
export function fetchAccountHistoryFiltered (account, {
  from = -1,
  limit = 1000,
  low = 0,
  high = 0,
  force = false
} = {}) {
  const name = String(account || '').trim().replace(/^@/, '').toLowerCase()
  if (!name) return Promise.resolve([])
  const count = Math.max(1, Math.min(1000, Number(limit) || 1000))
  const lowMask = historyMask(low)
  const highMask = historyMask(high)
  const read = lowMask || highMask
    ? () => apiGetAccountHistoryFiltered(name, { from, limit: count, low: lowMask, high: highMask })
    : () => apiGetAccountHistory(name, from, count)
  return loadCached(
    'history-filter:' + name + ':' + from + ':' + count + ':' + (lowMask || '0') + ':' + (highMask || '0'),
    read,
    { ttl: CACHE_TTL.accountHistory, force }
  ).then(rows => (Array.isArray(rows) ? rows : []))
}


export function invalidateAccountCache (name = null) {
  return invalidateCache(name ? accountKey(name) : 'account:')
}

export function invalidateGlobalPropsCache () {
  return invalidateCache('globalProps')
}

export function invalidateWitnessCache () {
  return invalidateCache('witness') + invalidateCache('witnessSchedule')
}

export function invalidatePostCache () {
  // Feed rows live under `posts:` while hydrated single posts live under
  // `post:content:`. A vote/comment/edit must clear both.
  return invalidateCache('posts:') + invalidateCache('post:content:')
}

export function invalidateCommunityCache (name = null) {
  const removed = invalidateCache(name ? 'community:' + name : 'community:')
  return removed + invalidateCache('communities:') + invalidateCache('subscriptions:')
}

export function invalidateFollowCountCache (account = null) {
  return invalidateCache(account ? 'followCount:' + account : 'followCount:')
}

export function invalidateFollowingCache (account = null) {
  return invalidateCache(account ? followingKey(account) : 'following:')
}

export function invalidateTickerCache () {
  return invalidateCache('ticker')
}

export function invalidateMedianCache () {
  return invalidateCache('medianHistory') + invalidateCache('feedHistory')
}

export function invalidateOpenOrderCache (account = null) {
  return invalidateCache(account ? 'openOrders:' + account : 'openOrders:')
}

export function invalidateAllChainData () {
  return clearCache(apiCache)
}

// -- Unified search reads -----------------------------------------------------

/** Accounts whose name starts with a prefix, via `condenser_api.lookup_accounts`. */

