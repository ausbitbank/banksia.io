// Merge several Hive feeds into one local "my topics" timeline.
//
// A local follow is a tag or a community; local author follows add a person's
// posts through `bridge.get_account_posts`. `bridge.get_ranked_posts` accepts
// a tag or community as `tag`, so every source is one cached read. The merge is
// explicit: dedupe by `author/permlink`, sort by time or payout, and never
// invent a cross-community score. A failed source is reported instead of
// silently shortening the feed.

import { fetchAccountPosts, fetchRankedPosts } from './chain/chainData'
import { postPayoutValue } from './post/posts'
import { isValidTag } from '../utils/hiveTag'
import { isCommunityName, normalizeCommunityName } from './community/communityIdentity'
import { normalizeLocalAuthor } from './localAuthors'

export const MAX_MERGE_SOURCES = 10
export const MAX_MERGE_LIMIT = 50
export const MAX_SOURCE_LIMIT = 20
export const MERGE_CONCURRENCY = 4
export const MERGE_SORTS = ['created', 'top']

function cleanTag (value) {
  return String(value ?? '')
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
}

/** Normalize one `{ type, value }` follow into a source with a stable key. */
export function normalizeMergeSource (source) {
  if (!source || typeof source !== 'object') return null
  const type = source.type === 'community'
    ? 'community'
    : source.type === 'author'
      ? 'author'
      : source.type === 'tag' ? 'tag' : ''
  if (!type) return null
  let value
  if (type === 'community') value = normalizeCommunityName(source.value)
  else if (type === 'author') value = normalizeLocalAuthor(source.value)
  else value = cleanTag(source.value)
  if (type === 'community' && !isCommunityName(value)) return null
  if (type === 'author' && !value) return null
  if (type === 'tag' && !isValidTag(value)) return null
  return { type, value, key: type + ':' + value }
}

/** Dedupe by source key, preserve order and cap the fan-out. */
export function normalizeMergeSources (sources) {
  const seen = new Set()
  const out = []
  for (const item of Array.isArray(sources) ? sources : []) {
    const source = normalizeMergeSource(item)
    if (!source || seen.has(source.key)) continue
    seen.add(source.key)
    out.push(source)
    if (out.length >= MAX_MERGE_SOURCES) break
  }
  return out
}

/** Human label for a source: `#hive`, the community id or `@author`. */
export function mergeSourceLabel (source) {
  const clean = normalizeMergeSource(source)
  if (!clean) return ''
  if (clean.type === 'community') return clean.value
  if (clean.type === 'author') return '@' + clean.value
  return '#' + clean.value
}

/** Combine local follows with read-only account communities, deduped by key. */
export function mergeFollowSources ({ local = [], chain = [] } = {}) {
  const seen = new Set()
  const out = []
  for (const item of [...(Array.isArray(local) ? local : []), ...(Array.isArray(chain) ? chain : [])]) {
    const source = normalizeMergeSource(item)
    if (!source || seen.has(source.key)) continue
    seen.add(source.key)
    out.push(source)
    if (out.length >= MAX_MERGE_SOURCES) break
  }
  return out
}

export function createMergeState () {
  return { cursors: {}, exhausted: {}, rest: [] }
}

function timestamp (post) {
  const raw = String(post?.created || post?.last_update || '').trim()
  if (!raw) return 0
  const text = raw.includes('T') ? raw : raw.replace(' ', 'T')
  const parsed = Date.parse(/[zZ]$|[+-][0-9]{2}:?[0-9]{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

function postKey (post) {
  const author = String(post?.author || '')
  const permlink = String(post?.permlink || '')
  return author && permlink ? author + '/' + permlink : ''
}

/** Sort comparator used by the merge and by tests. */
export function compareMergedPosts (a, b, sort = 'created') {
  if (sort === 'top') {
    const payout = postPayoutValue(b) - postPayoutValue(a)
    if (payout) return payout
  }
  return timestamp(b) - timestamp(a)
}

/**
 * Merge any number of post lists.
 *
 * Duplicate `author/permlink` rows keep the copy with the higher payout, which
 * also folds a reblog and its original into one row.
 */
export function mergePosts (lists, { sort = 'created', limit = 1000 } = {}) {
  const byKey = new Map()
  for (const list of Array.isArray(lists) ? lists : []) {
    for (const post of Array.isArray(list) ? list : []) {
      const key = postKey(post)
      if (!key) continue
      const existing = byKey.get(key)
      if (!existing || postPayoutValue(post) > postPayoutValue(existing)) byKey.set(key, post)
    }
  }
  return [...byKey.values()]
    .sort((a, b) => compareMergedPosts(a, b, sort))
    .slice(0, Math.max(1, Number(limit) || 1000))
}

async function defaultFetchSource (source, { limit, sort, startAuthor, startPermlink }) {
  if (source.type === 'author') {
    // Account post feeds have no payout sort; fetch a created page and let the
    // merge comparator rank by payout when the caller asked for "top".
    return fetchAccountPosts({
      account: source.value,
      sort: 'posts',
      limit,
      start_author: startAuthor,
      start_permlink: startPermlink
    })
  }
  return fetchRankedPosts({
    tag: source.value,
    sort,
    limit,
    start_author: startAuthor,
    start_permlink: startPermlink
  })
}

async function runPool (items, concurrency, worker) {
  const results = new Array(items.length)
  let next = 0
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      try {
        results[index] = { value: await worker(items[index]) }
      } catch (error) {
        results[index] = { error }
      }
    }
  })
  await Promise.all(runners)
  return results
}

/**
 * Load one page of a merged timeline.
 *
 * Call again with the returned `state` for the next page. The function returns
 * at most `limit` posts; the remainder stays in `state.rest` so a page is not
 * re-fetched just to fill a gap.
 *
 * @returns {Promise<{ posts: object[], state: object, failed: Array<{ source: object, error: unknown }>, exhausted: boolean }>}
 */
export async function loadMergedPosts ({
  sources = [],
  sort = 'created',
  limit = 20,
  state = createMergeState(),
  fetchSource = defaultFetchSource,
  concurrency = MERGE_CONCURRENCY
} = {}) {
  const cleanSources = normalizeMergeSources(sources)
  const pageSize = Math.max(1, Math.min(MAX_MERGE_LIMIT, Number(limit) || 20))
  const sourceLimit = Math.max(1, Math.min(MAX_SOURCE_LIMIT, pageSize))
  const next = {
    cursors: { ...(state?.cursors || {}) },
    exhausted: { ...(state?.exhausted || {}) },
    rest: Array.isArray(state?.rest) ? state.rest.slice() : []
  }
  const failed = []
  const attempted = new Set()

  if (!cleanSources.length) {
    return { posts: [], state: next, failed, exhausted: true }
  }

  let pool = mergePosts([next.rest], { sort, limit: 1000 })
  next.rest = []

  for (let pass = 0; pass < 4 && pool.length < pageSize; pass++) {
    const pending = cleanSources.filter(source => !next.exhausted[source.key] && !attempted.has(source.key))
    if (!pending.length) break

    const results = await runPool(pending, Math.max(1, Number(concurrency) || 1), async source => {
      attempted.add(source.key)
      const cursor = next.cursors[source.key] || {}
      return fetchSource(source, {
        limit: sourceLimit,
        sort,
        startAuthor: cursor.start_author,
        startPermlink: cursor.start_permlink
      })
    })

    const lists = []
    results.forEach((result, index) => {
      const source = pending[index]
      if (result?.error) {
        failed.push({ source, error: result.error })
        return
      }
      const list = Array.isArray(result?.value) ? result.value : []
      if (list.length < sourceLimit) next.exhausted[source.key] = true
      const last = list[list.length - 1]
      if (last && last.author && last.permlink) {
        next.cursors[source.key] = { start_author: last.author, start_permlink: last.permlink }
      } else {
        next.exhausted[source.key] = true
      }
      lists.push(list)
    })

    if (!lists.length) break
    pool = mergePosts([pool, ...lists], { sort, limit: 1000 })
  }

  // Do not drop posts silently: the overflow stays for the next call.
  next.rest = pool.slice(pageSize)
  const exhausted = cleanSources.every(source => next.exhausted[source.key]) && !next.rest.length
  return { posts: pool.slice(0, pageSize), state: next, failed, exhausted }
}
