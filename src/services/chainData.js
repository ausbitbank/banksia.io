// Cached read models for chain data used across pages and the store.

import { apiCache, clearCache, invalidateCache, loadCached } from './cache'
import {
  apiBlockHeader,
  apiGetAccountHistory,
  apiGetAccountHistoryFiltered,
  apiGetAccounts,
  apiGetContent,
  apiGetFollowCount,
  apiGetFollowers,
  apiGetFollowing,
  apiGetFeedHistory,
  apiGetGlobalProps,
  apiGetMedianHistoryPrice,
  apiGetOpenOrders,
  apiGetRewardFund,
  apiGetTicker,
  apiGetWitnessByAccount,
  apiGetWitnessesByVote,
  apiListAllSubscriptions,
  apiListCommunities,
  apiLookupAccounts,
  apiRankedPosts,
  bridgeRequest
} from './api'
import { searchReadKey } from './unifiedSearch'
import { fetchSimilarPosts, resolveHiveSenseHosts, searchHiveSenseAuthors, searchHiveSensePosts } from './hiveSense'
import { makeBitMaskFilter, operations as operationIds } from './hiveOperations'
import { isValidTag } from '../utils/hiveTag'

export const CACHE_TTL = {
  globalProps: 15000,
  account: 15000,
  witnesses: 60000,
  posts: 30000,
  followCount: 60000,
  connections: 60000,
  ticker: 15000,
  median: 15000,
  searchAccounts: 120000,
  searchCommunities: 120000,
  communities: 300000,
  subscriptions: 60000,
  searchPosts: 60000,
  blockHeader: 600000,
  accountHistory: 60000
}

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
  const [propsResult, witnessesResult] = await Promise.allSettled([
    fetchGlobalProps({ force: true }),
    fetchWitnessesByVote(limit, { force: true })
  ])

  if (witnessesResult.status === 'rejected') throw witnessesResult.reason

  const globalProps = propsResult.status === 'fulfilled' ? propsResult.value : null
  return {
    globalProps: globalProps || null,
    witnesses: Array.isArray(witnessesResult.value) ? witnessesResult.value : [],
    headBlock: Number(globalProps?.head_block_number) || 0,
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
    ? () => apiGetAccountHistoryFiltered(name, from, count, lowMask, highMask)
    : () => apiGetAccountHistory(name, from, count)
  return loadCached(
    'history-filter:' + name + ':' + from + ':' + count + ':' + (lowMask || '0') + ':' + (highMask || '0'),
    () => read().catch(() => apiGetAccountHistory(name, from, count)),
    { ttl: CACHE_TTL.accountHistory, force }
  ).then(rows => (Array.isArray(rows) ? rows : []))
}

export const KE_REWARD_HISTORY_PAGE_SIZE = 1000
export const KE_REWARD_HISTORY_MAX_PAGES = 10
export const KE_REWARD_HISTORY_TTL_MS = 2 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

// The reward streams the accountability view counts. `comment_reward` is
// deliberately absent: it is the post's total payout summary, so adding it
// alongside `author_reward`, `curation_reward` and `comment_benefactor_reward`
// would count the same payout two or three times.
const KE_REWARD_OPERATION_IDS = [
  operationIds.author_reward,
  operationIds.curation_reward,
  operationIds.comment_benefactor_reward,
  operationIds.interest,
  operationIds.producer_reward,
  operationIds.proposal_pay
]

// Curation is fetched separately so the upvotes page can match each reward to
// the post it came from without paging through author and witness rewards.
const CURATION_REWARD_OPERATION_IDS = [operationIds.curation_reward]

function historyTimestamp (value) {
  const text = String(value || '').trim()
  if (!text) return 0
  const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

function historyEntryTimestamp (entry) {
  const transaction = Array.isArray(entry) ? entry[1] : entry
  return historyTimestamp(transaction?.timestamp)
}

function gapSequence (error) {
  const sequence = error?.data?.stack?.[0]?.data?.sequence
  const number = Number(sequence)
  return Number.isFinite(number) && number >= 0 ? number : null
}

async function readRewardHistoryPage (account, cursor, limit, signal, filter) {
  const [low, high] = filter
  try {
    return await apiGetAccountHistoryFiltered(account, cursor, limit, low, high, { signal })
  } catch (error) {
    const sequence = gapSequence(error)
    if (sequence === null) throw error
    // A filtered query can land on a gap in very old history. Resume from the
    // sequence the node reports instead of failing the whole card.
    return apiGetAccountHistoryFiltered(account, sequence, limit, low, high, { signal })
  }
}

/**
 * Reward operations inside a window, paged backwards with the history bitmask.
 *
 * A single 1,000-row page is not a window: a top-20 witness earns a
 * `producer_reward` every minute, so one page is under a day and a 365-day
 * request would silently report minutes as a year. Pages are therefore walked
 * until the window start is reached or the page budget is spent. When the
 * budget is spent, `truncated` is true and the caller must present the result
 * as a sample rather than as the whole window.
 *
 * A failure after at least one successful page keeps the rows already read and
 * sets `failed`, so a flaky node degrades to a labelled partial result instead
 * of throwing away usable reward history.
 */
export function fetchAccountRewardHistory (account, {
  windowDays = 90,
  maxPages = KE_REWARD_HISTORY_MAX_PAGES,
  force = false,
  signal = null,
  now = Date.now(),
  operations = KE_REWARD_OPERATION_IDS,
  cacheKeyPrefix = 'history:rewards'
} = {}) {
  const name = String(account || '').trim().replace(/^@/, '').toLowerCase()
  const requestedDays = Number(windowDays)
  const days = Number.isFinite(requestedDays) && requestedDays > 0 ? requestedDays : 90
  const pageCount = Math.max(1, Math.min(KE_REWARD_HISTORY_MAX_PAGES, Number(maxPages) || KE_REWARD_HISTORY_MAX_PAGES))
  if (!name) {
    return Promise.resolve({ rows: [], pages: 0, truncated: false, complete: true, failed: '', windowDays: days })
  }

  const ids = Array.isArray(operations) && operations.length ? operations : KE_REWARD_OPERATION_IDS
  const filter = makeBitMaskFilter(ids)
  const key = cacheKeyPrefix + ':' + name + ':' + days + ':' + pageCount
  return loadCached(key, async () => {
    const cutoff = (Number.isFinite(Number(now)) ? Number(now) : Date.now()) - days * DAY_MS
    const rows = []
    const seen = new Set()
    let cursor = -1
    let pages = 0
    let reachedCutoff = false
    let exhausted = false
    let failed = ''

    while (pages < pageCount) {
      let response
      try {
        response = await readRewardHistoryPage(name, cursor, KE_REWARD_HISTORY_PAGE_SIZE, signal, filter)
        pages += 1
      } catch (error) {
        if (signal?.aborted || error?.name === 'AbortError') throw error
        if (rows.length === 0) throw error
        // Keep what we have. The widget labels it as partial and offers a retry.
        failed = error?.message || 'Could not read the rest of the reward history.'
        break
      }

      if (!Array.isArray(response)) {
        if (rows.length === 0) throw new Error('Unexpected reward history response')
        failed = 'Unexpected reward history response.'
        break
      }
      if (response.length === 0) {
        exhausted = true
        break
      }

      let oldestInPage = Infinity
      for (const entry of response) {
        const index = Array.isArray(entry) ? Number(entry[0]) : NaN
        if (Number.isFinite(index)) {
          const rowKey = 'i:' + index
          if (seen.has(rowKey)) continue
          seen.add(rowKey)
        }
        rows.push(entry)
        const stamp = historyEntryTimestamp(entry)
        if (stamp > 0 && stamp < oldestInPage) oldestInPage = stamp
      }

      if (oldestInPage <= cutoff) {
        reachedCutoff = true
        break
      }

      const firstIndex = Number(Array.isArray(response[0]) ? response[0][0] : NaN)
      if (!Number.isFinite(firstIndex) || firstIndex <= 0) {
        exhausted = true
        break
      }
      cursor = firstIndex - 1
      if (response.length < KE_REWARD_HISTORY_PAGE_SIZE) {
        exhausted = true
        break
      }
    }

    // `exhausted` means the account has no older reward operations, so this is
    // every reward row the window can contain, not a truncated sample.
    const truncated = !reachedCutoff && !exhausted
    return {
      rows,
      pages,
      truncated,
      complete: reachedCutoff || exhausted,
      failed,
      windowDays: days,
      fetchedAt: Date.now()
    }
  }, {
    ttl: KE_REWARD_HISTORY_TTL_MS,
    force
  })
}

/**
 * Curation-only reward history. Uses the same paging and cache semantics as
 * `fetchAccountRewardHistory`, but a separate cache key and bitmask so the
 * upvotes page never waits for author/witness rows it does not need.
 */
export function fetchAccountCurationRewards (account, {
  windowDays = 90,
  maxPages = KE_REWARD_HISTORY_MAX_PAGES,
  force = false,
  signal = null,
  now = Date.now()
} = {}) {
  return fetchAccountRewardHistory(account, {
    windowDays,
    maxPages,
    force,
    signal,
    now,
    operations: CURATION_REWARD_OPERATION_IDS,
    cacheKeyPrefix: 'history:curation'
  })
}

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

  const pageSize = Math.max(1, Number(limit) || 40)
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

export function invalidateSearchCache () {
  return invalidateCache('search:')
}

// --- HiveSense semantic search --------------------------------------------
//
// These reads degrade to an empty list when the service is unreachable so the
// caller keeps whatever local keyword results it already has.

async function hiveSenseHosts () {
  try {
    return await resolveHiveSenseHosts()
  } catch {
    return undefined
  }
}

/** Semantic post results for a free-text query, in HiveSense relevance order. */
export function fetchHiveSenseSearch (query, { limit = 20, truncate = 400, observer = '', fromBlock = '', toBlock = '', force = false } = {}) {
  const text = String(query || '').trim().toLowerCase()
  if (text.length < 2) return Promise.resolve({ ok: false, posts: [], error: 'Query too short' })
  const key = 'search:hivesense:' + text + ':' + limit + ':' + truncate + ':' + observer + ':' + fromBlock + ':' + toBlock
  return loadCached(key, async () => {
    const hosts = await hiveSenseHosts()
    return searchHiveSensePosts(text, { limit, truncate, observer, fromBlock, toBlock, hosts })
  }, { ttl: CACHE_TTL.searchPosts, force })
}

/** Posts semantically similar to one post. */
export function fetchHiveSenseSimilar (author, permlink, { limit = 8, truncate = 400, observer = '', force = false } = {}) {
  const name = String(author || '').trim().toLowerCase().replace(/^@/, '')
  const slug = String(permlink || '').trim()
  if (!name || !slug) return Promise.resolve({ ok: false, posts: [], error: 'Missing post' })
  const key = 'hivesense:similar:' + name + '/' + slug + ':' + limit + ':' + truncate + ':' + observer
  return loadCached(key, async () => {
    const hosts = await hiveSenseHosts()
    return fetchSimilarPosts(name, slug, { limit, truncate, observer, hosts })
  }, { ttl: CACHE_TTL.searchPosts, force })
}

/** Accounts who write about a topic, for the search expertise hint. */
export function fetchHiveSenseAuthors (topic, { limit = 6, observer = '', force = false } = {}) {
  const text = String(topic || '').trim().toLowerCase()
  if (text.length < 2) return Promise.resolve({ ok: false, authors: [], error: 'Topic too short' })
  const key = 'search:hivesense:authors:' + text + ':' + limit + ':' + observer
  return loadCached(key, async () => {
    const hosts = await hiveSenseHosts()
    return searchHiveSenseAuthors(text, { limit, observer, hosts })
  }, { ttl: CACHE_TTL.searchPosts, force })
}