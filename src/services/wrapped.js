// Hive Wrapped: a client-computed year in review.
//
// Everything here is read from public chain data and shaped locally. There is
// no Wrapped service and no per-account backend: the page fetches the account,
// its posts for the year and a filtered slice of account history, then builds
// the summary in the browser.
//
// The shaping functions are pure so the year window, reply counts, sats
// accounting and HP maths can be tested without a node or a DOM.

import { collectAccountHistory } from './accountHistory'
import {
  fetchAccount,
  fetchAccountHistoryFiltered,
  fetchAccountPosts,
  fetchGlobalProps
} from './chainData'
import { makeBitMaskFilter, operations } from './hiveOperations'
import { parseKeepsatsCustomJson } from './keepsats'
import {
  postCommentCount,
  postDisplayTitle,
  postMetadata,
  postPayoutValue,
  postVotes,
  voteDirection
} from './posts'
import { parseAmount, vestsToHp } from './witnesses'

export const WRAPPED_POSTS_PAGE_SIZE = 20
export const WRAPPED_POSTS_MAX_PAGES = 60
export const WRAPPED_HISTORY_MAX_PAGES = 40
export const WRAPPED_HISTORY_PAGE_SIZE = 1000

// Only operations Wrapped needs. Votes are deliberately omitted: a busy
// account can cast thousands a year and would push everything else out of the
// page window.
export const WRAPPED_HISTORY_OPERATIONS = Object.freeze([
  operations.comment,
  operations.custom_json,
  operations.author_reward,
  operations.curation_reward,
  operations.comment_benefactor_reward,
  operations.transfer_to_vesting,
  operations.fill_vesting_withdraw
])
export const WRAPPED_HISTORY_FILTER = Object.freeze(makeBitMaskFilter(WRAPPED_HISTORY_OPERATIONS))

const MIN_YEAR = 2016
const MAX_YEAR = 2100

function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@+/, '').toLowerCase()
}

function round (value, digits = 3) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  const factor = Math.pow(10, digits)
  return Math.round(number * factor) / factor
}

/** Chain timestamps are UTC even when they have no zone suffix. */
export function wrappedTimestamp (value) {
  const text = String(value || '').trim()
  if (!text) return 0
  const parsed = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

export function normalizeWrappedYear (value, now = Date.now()) {
  const year = Number.parseInt(String(value ?? '').trim(), 10)
  if (Number.isInteger(year) && year >= MIN_YEAR && year <= MAX_YEAR) return year
  return new Date(Number.isFinite(Number(now)) ? Number(now) : Date.now()).getUTCFullYear()
}

/** UTC half-open window: [1 Jan 00:00, 1 Jan next year 00:00). */
export function wrappedWindow (year) {
  const normalized = normalizeWrappedYear(year)
  return {
    year: normalized,
    start: Date.UTC(normalized, 0, 1),
    end: Date.UTC(normalized + 1, 0, 1)
  }
}

/** The year a seasonal banner should point at on a given date. */
export function wrappedSeasonYear (now = Date.now()) {
  const date = new Date(Number.isFinite(Number(now)) ? Number(now) : Date.now())
  const month = date.getUTCMonth()
  const year = date.getUTCFullYear()
  // December celebrates the year that is ending; January still points at it.
  return month === 0 ? year - 1 : year
}

function historyOperation (entry) {
  const transaction = Array.isArray(entry) ? entry[1] : entry
  if (!transaction || !Array.isArray(transaction.op)) return null
  const [type, data] = transaction.op
  if (typeof type !== 'string' || !type) return null
  return {
    type,
    data: data && typeof data === 'object' ? data : {},
    timestamp: wrappedTimestamp(transaction.timestamp)
  }
}

function inWindow (timestamp, window) {
  return timestamp > 0 && timestamp >= window.start && timestamp < window.end
}

function postWithinWindow (post, window) {
  return inWindow(wrappedTimestamp(post?.created), window)
}

function postReference (post) {
  if (!post) return null
  return {
    title: postDisplayTitle(post),
    author: String(post.author || ''),
    permlink: String(post.permlink || ''),
    created: post.created || '',
    payoutHbd: round(postPayoutValue(post), 2),
    votes: postVotes(post),
    comments: postCommentCount(post)
  }
}

function postSortValue (post) {
  return wrappedTimestamp(post?.created) || 0
}

function topTagsFor (posts) {
  const counts = new Map()
  for (const post of posts) {
    const tags = postMetadata(post).tags
    if (!Array.isArray(tags)) continue
    const seen = new Set()
    for (const raw of tags) {
      if (typeof raw !== 'string') continue
      const tag = raw.trim()
      if (!tag || tag.startsWith('hive-') || tag.length > 48) continue
      const key = tag.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      const entry = counts.get(key) || { tag, count: 0 }
      entry.count += 1
      counts.set(key, entry)
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 5)
}

function replySummary (history, accountName, window) {
  const counts = new Map()
  let total = 0
  for (const entry of Array.isArray(history) ? history : []) {
    const op = historyOperation(entry)
    if (!op || op.type !== 'comment' || !inWindow(op.timestamp, window)) continue
    const parent = String(op.data.parent_author || '').trim().toLowerCase()
    if (!parent) continue
    const author = String(op.data.author || '').trim().toLowerCase()
    if (author && author !== accountName) continue
    total += 1
    if (parent === accountName) continue
    const row = counts.get(parent) || { account: parent, count: 0 }
    row.count += 1
    counts.set(parent, row)
  }
  const top = [...counts.values()].sort((a, b) => b.count - a.count || a.account.localeCompare(b.account))[0] || null
  return { count: total, top }
}

function controversyFor (post) {
  const stats = post?.stats && typeof post.stats === 'object' ? post.stats : {}
  const flagWeight = Math.abs(Number(stats.flag_weight) || 0)
  const votes = Array.isArray(post?.active_votes) ? post.active_votes : []
  let downvotes = 0
  let upvotes = 0
  for (const vote of votes) {
    const direction = voteDirection(vote)
    if (direction < 0) downvotes += 1
    else if (direction > 0) upvotes += 1
  }
  const netVotes = Number(post?.net_votes)
  const negativeNet = Number.isFinite(netVotes) && netVotes < 0 ? Math.abs(netVotes) : 0
  const score = flagWeight > 0
    ? flagWeight
    : downvotes > 0
      ? downvotes * 1e12
      : negativeNet * 1e9
  if (score <= 0) return null
  return {
    post,
    score,
    downvotes,
    upvotes,
    flagWeight
  }
}

function satsSummary (history, accountName, window) {
  let tipped = 0
  let received = 0
  for (const entry of Array.isArray(history) ? history : []) {
    const op = historyOperation(entry)
    if (!op || op.type !== 'custom_json' || !inWindow(op.timestamp, window)) continue
    const transfer = parseKeepsatsCustomJson(op.data)
    if (!transfer || transfer.notification) continue
    const sats = Number(transfer.sats)
    if (!Number.isFinite(sats) || sats <= 0) continue
    const from = String(transfer.from || '').toLowerCase()
    const to = String(transfer.to || '').toLowerCase()
    if (from === accountName && to !== accountName) tipped += sats
    else if (to === accountName && from !== accountName) received += sats
  }
  return {
    tipped: Math.round(tipped),
    received: Math.round(received)
  }
}

function hpSummary (history, globalProps, window) {
  let authorHp = 0
  let curationHp = 0
  let benefactorHp = 0
  let poweredUp = 0
  let poweredDown = 0

  for (const entry of Array.isArray(history) ? history : []) {
    const op = historyOperation(entry)
    if (!op || !inWindow(op.timestamp, window)) continue
    switch (op.type) {
      case 'author_reward':
        authorHp += vestsToHp(op.data.vesting_payout, globalProps)
        break
      case 'curation_reward':
        curationHp += vestsToHp(op.data.reward, globalProps)
        break
      case 'comment_benefactor_reward':
        benefactorHp += vestsToHp(op.data.reward, globalProps)
        break
      case 'transfer_to_vesting':
        poweredUp += parseAmount(op.data.amount)
        break
      case 'fill_vesting_withdraw':
        poweredDown += parseAmount(op.data.deposited)
        break
      default:
        break
    }
  }

  const rewards = authorHp + curationHp + benefactorHp
  return {
    // "Grown" counts additions: rewards and power-ups. Power-downs are kept
    // separately so the page can explain them without making the headline
    // number look like a loss of earnings.
    grown: round(rewards + poweredUp),
    rewards: round(rewards),
    author: round(authorHp),
    curation: round(curationHp),
    benefactor: round(benefactorHp),
    poweredUp: round(poweredUp),
    poweredDown: round(poweredDown)
  }
}

/**
 * Shape one year of posts and history into the Wrapped summary.
 *
 * `posts` is the account's `get_account_posts` feed (any rows outside the year
 * are ignored). `history` is the filtered account history. Missing fields
 * contribute zero rather than NaN, and `truncated` flags explain partial data.
 */
export function buildWrappedSummary ({
  year,
  account = null,
  posts = [],
  history = [],
  globalProps = null,
  postsTruncated = false,
  historyTruncated = false
} = {}) {
  const window = wrappedWindow(year)
  const accountName = normalizeAccount(account?.name)
  const yearPosts = (Array.isArray(posts) ? posts : [])
    .filter(post => post && postWithinWindow(post, window))
    .sort((a, b) => postSortValue(a) - postSortValue(b))

  const firstPost = postReference(yearPosts[0] || null)
  const lastPost = postReference(yearPosts[yearPosts.length - 1] || null)
  const topPost = yearPosts
    .map(post => ({ post, ref: postReference(post) }))
    .sort((a, b) => b.ref.payoutHbd - a.ref.payoutHbd || a.ref.title.localeCompare(b.ref.title))[0] || null

  const controversial = yearPosts
    .map(post => controversyFor(post))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || postSortValue(a.post) - postSortValue(b.post))[0]

  const controversialRef = controversial
    ? {
        ...postReference(controversial.post),
        downvotes: controversial.downvotes,
        upvotes: controversial.upvotes,
        flagWeight: controversial.flagWeight
      }
    : null

  const replies = replySummary(history, accountName, window)
  const sats = satsSummary(history, accountName, window)
  const hp = hpSummary(history, globalProps, window)
  const tags = topTagsFor(yearPosts)

  return {
    year: window.year,
    author: accountName,
    posts: {
      count: yearPosts.length,
      truncated: Boolean(postsTruncated),
      first: firstPost,
      last: lastPost,
      top: topPost ? topPost.ref : null
    },
    tags,
    replies,
    controversial: controversialRef,
    sats,
    hp,
    historyTruncated: Boolean(historyTruncated),
    hasData: Boolean(
      yearPosts.length ||
      replies.count ||
      sats.tipped ||
      sats.received ||
      hp.grown ||
      tags.length
    )
  }
}

/**
 * Page through `bridge.get_account_posts` until the year start is reached.
 * `fetchPage` receives the bridge params and returns an array of posts.
 */
export async function fetchWrappedPosts (account, year, {
  fetchPage = (params, options) => fetchAccountPosts(params, options),
  pageSize = WRAPPED_POSTS_PAGE_SIZE,
  maxPages = WRAPPED_POSTS_MAX_PAGES,
  force = false
} = {}) {
  const name = normalizeAccount(account)
  if (!name) return { posts: [], truncated: false }
  const window = wrappedWindow(year)
  const size = Math.max(1, Math.min(20, Number(pageSize) || WRAPPED_POSTS_PAGE_SIZE))
  const pages = Math.max(1, Math.min(500, Number(maxPages) || WRAPPED_POSTS_MAX_PAGES))
  const seen = new Set()
  const posts = []
  let cursor = null
  let truncated = false

  for (let page = 0; page < pages; page += 1) {
    const params = { sort: 'posts', account: name, limit: size }
    if (cursor) {
      params.start_author = cursor.author
      params.start_permlink = cursor.permlink
    }
    const rows = await fetchPage(params, { force })
    const list = Array.isArray(rows) ? rows : []
    for (const post of list) {
      if (!post || !post.permlink) continue
      const key = String(post.author || name) + '/' + post.permlink
      if (seen.has(key)) continue
      seen.add(key)
      if (!postWithinWindow(post, window)) continue
      posts.push(post)
    }
    if (list.length < size) break
    const last = list[list.length - 1]
    if (!last || !last.author || !last.permlink) break
    cursor = { author: last.author, permlink: last.permlink }
    const lastTime = wrappedTimestamp(last.created)
    if (lastTime && lastTime < window.start) break
    if (page === pages - 1) truncated = true
  }

  return { posts, truncated }
}

/**
 * Walk the filtered account history back to 1 January of the year.
 * The operation filter keeps votes out, so a busy account stays affordable.
 */
export async function fetchWrappedHistory (account, year, {
  fetchPage = (name, params) => fetchAccountHistoryFiltered(name, {
    ...params,
    low: WRAPPED_HISTORY_FILTER[0],
    high: WRAPPED_HISTORY_FILTER[1]
  }),
  pages = WRAPPED_HISTORY_MAX_PAGES,
  limit = WRAPPED_HISTORY_PAGE_SIZE,
  force = false
} = {}) {
  const name = normalizeAccount(account)
  if (!name) return { rows: [], truncated: false }
  const window = wrappedWindow(year)
  const result = await collectAccountHistory({
    account: name,
    fetchPage,
    pages,
    limit,
    since: window.start,
    force
  })
  return {
    rows: result.rows,
    truncated: Boolean(result.truncated || !result.complete)
  }
}

/**
 * Fetch and shape a Wrapped summary. Account failure is fatal; post/history
 * failure degrades to an empty section so the page can still render.
 */
export async function fetchWrappedSummary (accountName, year, {
  fetchAccountFn = fetchAccount,
  fetchGlobalPropsFn = fetchGlobalProps,
  fetchPostsFn = fetchWrappedPosts,
  fetchHistoryFn = fetchWrappedHistory,
  force = false
} = {}) {
  const name = normalizeAccount(accountName)
  if (!name) throw new Error('A Hive account is required for Wrapped.')
  const normalizedYear = normalizeWrappedYear(year)

  const [accountResult, globalResult, postsResult, historyResult] = await Promise.allSettled([
    fetchAccountFn(name, { force }),
    fetchGlobalPropsFn({ force }),
    fetchPostsFn(name, normalizedYear, { force }),
    fetchHistoryFn(name, normalizedYear, { force })
  ])

  if (accountResult.status !== 'fulfilled' || !accountResult.value) {
    throw new Error('Could not load @' + name + ' from Hive.')
  }

  const account = accountResult.value
  const globalProps = globalResult.status === 'fulfilled' ? globalResult.value : null
  const posts = postsResult.status === 'fulfilled' ? postsResult.value : { posts: [], truncated: false }
  const history = historyResult.status === 'fulfilled' ? historyResult.value : { rows: [], truncated: false }

  return {
    account,
    summary: buildWrappedSummary({
      year: normalizedYear,
      account,
      posts: posts.posts,
      history: history.rows,
      globalProps,
      postsTruncated: posts.truncated,
      historyTruncated: history.truncated
    })
  }
}

export default buildWrappedSummary
