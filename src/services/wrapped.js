// Hive Wrapped: a client-computed year in review.
//
// Everything here is read from public chain data and shaped locally. There is
// no Wrapped service and no per-account backend: the page fetches the account,
// its posts for the year, a filtered slice of account history and its votes,
// then builds the summary in the browser.
//
// The shaping functions are pure so the year window, reply counts, word
// counts, rhythms, vote tallies, rewards and archetype can be tested without
// a node or a DOM.

import { collectAccountHistory } from './account/accountHistory'
import {
  fetchAccount,
  fetchAccountHistoryFiltered,
  fetchAccountPosts,
  fetchCommunity,
  fetchGlobalProps
} from './chain/chainData'
import { makeBitMaskFilter, operations } from './hive/hiveOperations'
import {
  postCommentCount,
  postDisplayTitle,
  postMetadata,
  postPayoutValue,
  postVotes
} from './post/posts'
import { voteDirection } from '../utils/vote'
import { parseAmount, vestsToHp } from './witness/witnesses'
import { t } from '../i18n'

export const WRAPPED_POSTS_PAGE_SIZE = 20
export const WRAPPED_POSTS_MAX_PAGES = 60
export const WRAPPED_HISTORY_MAX_PAGES = 40
export const WRAPPED_VOTES_MAX_PAGES = 40
export const WRAPPED_HISTORY_PAGE_SIZE = 1000

// Only operations Wrapped needs. Votes are fetched in a separate filtered
// walk so a busy curator's vote history cannot push comments or rewards out
// of the page window.
export const WRAPPED_HISTORY_OPERATIONS = Object.freeze([
  operations.comment,
  operations.account_witness_vote,
  operations.update_proposal_votes,
  operations.author_reward,
  operations.curation_reward,
  operations.comment_benefactor_reward,
  operations.transfer_to_vesting,
  operations.fill_vesting_withdraw
])
export const WRAPPED_HISTORY_FILTER = Object.freeze(makeBitMaskFilter(WRAPPED_HISTORY_OPERATIONS))
export const WRAPPED_VOTES_FILTER = Object.freeze(makeBitMaskFilter([operations.vote]))

const MIN_YEAR = 2016
const MAX_YEAR = 2100
const DAY_MS = 24 * 60 * 60 * 1000
const CURATOR_PAYOUT_SHARE = 0.5
const MONTH_LABELS = [
  { get label () { return t('wrapped.month.jan') } },
  { get label () { return t('wrapped.month.feb') } },
  { get label () { return t('wrapped.month.mar') } },
  { get label () { return t('wrapped.month.apr') } },
  { get label () { return t('wrapped.month.may') } },
  { get label () { return t('wrapped.month.jun') } },
  { get label () { return t('wrapped.month.jul') } },
  { get label () { return t('wrapped.month.aug') } },
  { get label () { return t('wrapped.month.sep') } },
  { get label () { return t('wrapped.month.oct') } },
  { get label () { return t('wrapped.month.nov') } },
  { get label () { return t('wrapped.month.dec') } }
]

// Time-of-day buckets, in tie-break order. UTC keeps results identical
// wherever the page is opened.
const TIME_PERIODS = Object.freeze([
  { id: 'early', get label () { return t('wrapped.period.early') }, from: 5, to: 12 },
  { id: 'afternoon', get label () { return t('wrapped.period.afternoon') }, from: 12, to: 18 },
  { id: 'evening', get label () { return t('wrapped.period.evening') }, from: 18, to: 24 },
  { id: 'night', get label () { return t('wrapped.period.night') }, from: 0, to: 5 }
])

const ARCHETYPE_DEFINITIONS = Object.freeze([
  {
    id: 'newcomer',
    get label () { return t('wrapped.archetype.newcomer.label') },
    get title () { return t('wrapped.archetype.newcomer.title') },
    get tagline () { return t('wrapped.archetype.newcomer.tagline') }
  },
  {
    id: 'storyteller',
    get label () { return t('wrapped.archetype.storyteller.label') },
    get title () { return t('wrapped.archetype.storyteller.title') },
    get tagline () { return t('wrapped.archetype.storyteller.tagline') }
  },
  {
    id: 'conversationalist',
    get label () { return t('wrapped.archetype.conversationalist.label') },
    get title () { return t('wrapped.archetype.conversationalist.title') },
    get tagline () { return t('wrapped.archetype.conversationalist.tagline') }
  },
  {
    id: 'curator',
    get label () { return t('walletCuration.eyebrow') },
    get title () { return t('wrapped.archetype.curator.title') },
    get tagline () { return t('wrapped.archetype.curator.tagline') }
  },
  {
    id: 'community',
    get label () { return t('searchPage.communityEyebrow') },
    get title () { return t('wrapped.archetype.community.title') },
    get tagline () { return t('wrapped.archetype.community.tagline') }
  }
])

function normalizeAccount (value) {
  return String(value || '').trim().replace(/^@+/, '').toLowerCase()
}

function round (value, digits = 3) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  const factor = Math.pow(10, digits)
  return Math.round(number * factor) / factor
}

function clampScore (value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.max(0, Math.min(100, Math.round(number)))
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

/**
 * Count words in a post or comment body. Markdown links keep their label,
 * image URLs and bare URLs are dropped, HTML tags are ignored, and CJK
 * characters count individually so long Chinese/Japanese/Korean posts are not
 * collapsed into one token.
 */
export function countWords (value) {
  const source = String(value || '')
  if (!source.trim()) return 0
  const cleaned = source
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[#>*_`~|]+/g, ' ')
  const tokens = cleaned.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || []
  let count = 0
  for (const token of tokens) {
    const cjk = token.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g)
    if (cjk) count += cjk.length
    else count += 1
  }
  return count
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

/** Decode history rows once and keep only operations inside the year window. */
function activeHistoryOps (rows, window) {
  const ops = []
  for (const entry of Array.isArray(rows) ? rows : []) {
    const op = historyOperation(entry)
    if (op && inWindow(op.timestamp, window)) ops.push(op)
  }
  return ops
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

function postCommunityId (post) {
  const raw = post?.community || postMetadata(post).community || post?.category || ''
  const id = String(raw || '').trim().toLowerCase()
  return /^hive-\d+$/.test(id) ? id : ''
}

function communitiesFor (posts) {
  const counts = new Map()
  for (const post of posts) {
    const id = postCommunityId(post)
    if (!id) continue
    const entry = counts.get(id) || { id, count: 0 }
    entry.count += 1
    counts.set(id, entry)
  }
  const list = [...counts.values()]
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
  return { list: list.slice(0, 5), total: list.length }
}

function isAuthoredComment (op, accountName) {
  if (op.type !== 'comment') return false
  const parent = normalizeAccount(op.data.parent_author)
  if (!parent) return false
  const author = normalizeAccount(op.data.author)
  return !accountName || !author || author === accountName
}

function authoredCommentsFor (ops, accountName) {
  const comments = []
  for (const op of ops) {
    if (!isAuthoredComment(op, accountName)) continue
    comments.push({
      timestamp: op.timestamp,
      body: typeof op.data.body === 'string' ? op.data.body : '',
      parentAuthor: normalizeAccount(op.data.parent_author)
    })
  }
  return comments
}

function replySummary (ops, accountName) {
  const partnerCounts = new Map()
  const commenterCounts = new Map()
  let count = 0
  let received = 0
  // Short-form containers publish periodical feeds; comments addressed to
  // them are microblogs, not replies to a person in a conversation.
  const containerAccounts = new Set([
    'peak.snaps',
    'peakd.snaps',
    'ecency.waves',
    'liketu.moments'
  ])

  for (const op of ops) {
    if (op.type !== 'comment') continue
    const parent = normalizeAccount(op.data.parent_author)
    if (!parent) continue
    const author = normalizeAccount(op.data.author)
    const authored = !accountName || !author || author === accountName

    if (authored) {
      count += 1
      if (parent === accountName || containerAccounts.has(parent)) continue
      const row = partnerCounts.get(parent) || { account: parent, count: 0 }
      row.count += 1
      partnerCounts.set(parent, row)
      continue
    }

    // History includes comments other people left on this account's posts and
    // comments. They count as received, not written.
    if (parent === accountName) {
      received += 1
      const row = commenterCounts.get(author) || { account: author, count: 0 }
      row.count += 1
      commenterCounts.set(author, row)
    }
  }

  const rank = (map) => [...map.values()]
    .sort((a, b) => b.count - a.count || a.account.localeCompare(b.account))
  const topPartners = rank(partnerCounts).slice(0, 5)
  const topCommenters = rank(commenterCounts).slice(0, 5)

  return {
    count,
    top: topPartners[0] || null,
    topPartners,
    distinctPartners: partnerCounts.size,
    received,
    topCommenters
  }
}

function wordsSummary (posts, authoredComments) {
  let postWords = 0
  for (const post of posts) postWords += countWords(post?.body)
  let commentWords = 0
  for (const comment of authoredComments) commentWords += countWords(comment.body)
  return {
    posts: postWords,
    comments: commentWords,
    total: postWords + commentWords,
    averagePerPost: posts.length ? Math.round(postWords / posts.length) : 0
  }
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

function hpSummary (ops, globalProps, accountName = '') {
  let authorHp = 0
  let curationHp = 0
  let benefactorHp = 0
  let authorHbd = 0
  let authorHive = 0
  let benefactorHbd = 0
  let benefactorHive = 0
  let poweredUp = 0
  let poweredDown = 0

  for (const op of ops) {
    switch (op.type) {
      case 'author_reward':
        authorHp += vestsToHp(op.data.vesting_payout, globalProps)
        authorHbd += parseAmount(op.data.hbd_payout)
        authorHive += parseAmount(op.data.hive_payout)
        break
      case 'curation_reward':
        curationHp += vestsToHp(op.data.reward, globalProps)
        break
      case 'comment_benefactor_reward':
        // Newer nodes emit `vesting_payout`; older rows carry `reward`.
        benefactorHp += vestsToHp(op.data.vesting_payout ?? op.data.reward, globalProps)
        benefactorHbd += parseAmount(op.data.hbd_payout)
        benefactorHive += parseAmount(op.data.hive_payout)
        break
      case 'transfer_to_vesting':
        poweredUp += parseAmount(op.data.amount)
        break
      case 'fill_vesting_withdraw':
        if (accountName && normalizeAccount(op.data.from_account) === accountName) {
          const deposited = String(op.data.deposited ?? '').trim()
          const unit = deposited.split(/\s+/).pop().toUpperCase()
          const amount = parseAmount(deposited)
          poweredDown += unit === 'VESTS' ? vestsToHp(amount, globalProps) : amount
        }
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
    poweredDown: round(poweredDown),
    hbd: round(authorHbd + benefactorHbd),
    hive: round(authorHive + benefactorHive),
    authorHbd: round(authorHbd),
    authorHive: round(authorHive),
    benefactorHbd: round(benefactorHbd),
    benefactorHive: round(benefactorHive)
  }
}

function governanceSummary (ops) {
  let witnessVotes = 0
  let proposalVotes = 0
  for (const op of ops) {
    if (op.type === 'account_witness_vote' && op.data.approve !== false) {
      witnessVotes += 1
    } else if (op.type === 'update_proposal_votes' && op.data.approve !== false) {
      const ids = Array.isArray(op.data.proposal_ids) ? op.data.proposal_ids : []
      proposalVotes += ids.length || 1
    }
  }
  return { witnessVotes, proposalVotes }
}

/**
 * Top boosters of the year's posts, derived from each post's `active_votes`.
 * Estimated HBD assumes the 50% curator share and splits it by positive
 * rshares; it is a ranking estimate, not a settlement figure.
 */
function voterSummary (posts, accountName) {
  const counts = new Map()
  for (const post of posts) {
    const votes = Array.isArray(post?.active_votes) ? post.active_votes : []
    if (!votes.length) continue
    const payout = postPayoutValue(post)
    let positiveRshares = 0
    for (const vote of votes) {
      const rshares = Number(vote?.rshares)
      if (Number.isFinite(rshares) && rshares > 0) positiveRshares += rshares
    }
    for (const vote of votes) {
      const voter = normalizeAccount(vote?.voter)
      if (!voter || (accountName && voter === accountName)) continue
      const rshares = Number(vote?.rshares)
      if (!Number.isFinite(rshares) || rshares <= 0) continue
      const row = counts.get(voter) || { account: voter, votes: 0, rshares: 0, estimatedHbd: 0 }
      row.votes += 1
      row.rshares += rshares
      if (positiveRshares > 0 && payout > 0) {
        row.estimatedHbd += payout * CURATOR_PAYOUT_SHARE * (rshares / positiveRshares)
      }
      counts.set(voter, row)
    }
  }
  const rows = [...counts.values()]
    .sort((a, b) => b.rshares - a.rshares || b.votes - a.votes || a.account.localeCompare(b.account))
  return {
    totalVotes: rows.reduce((sum, row) => sum + row.votes, 0),
    distinct: rows.length,
    top: rows.slice(0, 5).map(row => ({
      account: row.account,
      votes: row.votes,
      rshares: Math.round(row.rshares),
      estimatedHbd: round(row.estimatedHbd, 2)
    }))
  }
}

function votesSummary (voteOps, accountName) {
  const counts = new Map()
  let cast = 0
  let upvotes = 0
  let downvotes = 0
  for (const op of voteOps) {
    if (op.type !== 'vote') continue
    const voter = normalizeAccount(op.data.voter)
    if (!voter || voter !== accountName) continue
    cast += 1
    const weight = Number(op.data.weight)
    if (weight < 0) downvotes += 1
    else if (weight > 0) upvotes += 1
    const author = normalizeAccount(op.data.author)
    if (!author || author === accountName) continue
    const row = counts.get(author) || { account: author, count: 0 }
    row.count += 1
    counts.set(author, row)
  }
  const top = [...counts.values()]
    .sort((a, b) => b.count - a.count || a.account.localeCompare(b.account))
  return {
    cast,
    upvotes,
    downvotes,
    distinctAuthors: counts.size,
    top: top.slice(0, 5)
  }
}

function dayKey (timestamp) {
  const day = Math.floor(timestamp / DAY_MS)
  return { day, iso: new Date(day * DAY_MS).toISOString().slice(0, 10) }
}

function rhythmSummary ({ yearPosts, authoredComments, voteOps }) {
  const monthly = MONTH_LABELS.map((month, index) => ({
    month: index + 1,
    label: month.label,
    posts: 0,
    comments: 0,
    votes: 0
  }))
  const activeDays = new Map()
  const hours = new Array(24).fill(0)
  let writingEvents = 0

  const addWriting = (timestamp, kind) => {
    if (!timestamp) return
    const date = new Date(timestamp)
    const bucket = monthly[date.getUTCMonth()]
    if (kind === 'posts') bucket.posts += 1
    else bucket.comments += 1
    writingEvents += 1
    hours[date.getUTCHours()] += 1
    const key = dayKey(timestamp)
    activeDays.set(key.day, key.iso)
  }

  for (const post of yearPosts) addWriting(wrappedTimestamp(post.created), 'posts')
  for (const comment of authoredComments) addWriting(comment.timestamp, 'comments')
  for (const op of voteOps) {
    if (!op.timestamp) continue
    monthly[new Date(op.timestamp).getUTCMonth()].votes += 1
  }

  const sortedDays = [...activeDays.keys()].sort((a, b) => a - b)
  let longestStreak = { days: 0, start: null, end: null }
  let runStart = null
  let runLength = 0
  let previous = null
  for (const day of sortedDays) {
    if (previous !== null && day === previous + 1) {
      runLength += 1
    } else {
      runStart = day
      runLength = 1
    }
    if (runLength > longestStreak.days) {
      longestStreak = {
        days: runLength,
        start: activeDays.get(runStart),
        end: activeDays.get(day)
      }
    }
    previous = day
  }

  let busiestMonth = null
  for (const row of monthly) {
    const total = row.posts + row.comments
    if (total > 0 && (!busiestMonth || total > busiestMonth.total)) {
      busiestMonth = {
        month: row.month,
        label: row.label,
        total,
        posts: row.posts,
        comments: row.comments
      }
    }
  }

  let peakHour = null
  for (let hour = 0; hour < 24; hour += 1) {
    if (hours[hour] > 0 && (!peakHour || hours[hour] > peakHour.count)) {
      peakHour = { hour, count: hours[hour] }
    }
  }

  let peakPeriod = null
  for (const period of TIME_PERIODS) {
    let count = 0
    for (let hour = period.from; hour < period.to; hour += 1) count += hours[hour]
    if (count > 0 && (!peakPeriod || count > peakPeriod.count)) {
      peakPeriod = { id: period.id, label: period.label, count }
    }
  }

  return {
    writingEvents,
    activeDays: activeDays.size,
    longestStreak,
    monthly,
    busiestMonth,
    peakHour,
    peakPeriod
  }
}

/**
 * Pick the year's archetype from the computed summary. Every score is a
 * transparent 0-100 heuristic over observable activity; the highest trait
 * wins, ties follow the ARCHETYPE_DEFINITIONS order (Newcomer first, so a
 * first-year account's 100 beats a saturated writing score).
 */
export function buildWrappedArchetype ({ summary = null, account = null, window = null } = {}) {
  const posts = Number(summary?.posts?.count) || 0
  const comments = Number(summary?.replies?.count) || 0
  const received = Number(summary?.replies?.received) || 0
  const votesCast = Number(summary?.votes?.cast) || 0
  const curationHp = Number(summary?.hp?.curation) || 0
  const totalItems = posts + comments
  if (!totalItems && !votesCast && !curationHp) return null

  const words = summary?.words || {}
  const postWords = Number(words.posts) || 0
  const averagePerPost = Number(words.averagePerPost) || 0
  const communities = Number(summary?.communitiesTotal) || 0
  const partners = Number(summary?.replies?.distinctPartners) || 0
  const commentRatio = totalItems ? comments / totalItems : 0
  const receivedPerPost = posts ? received / posts : received
  const createdInYear = Boolean(window && account && inWindow(wrappedTimestamp(account.created), window))

  // Scales are calibrated against active Hive accounts so a heavy year
  // approaches 100 without every long-lived account saturating Curation and
  // Storyteller at the same time and falling back to array-order ties.
  const scores = {
    newcomer: createdInYear ? 100 : 0,
    storyteller: clampScore(Math.min(70, postWords / 1000) + Math.min(30, averagePerPost / 20)),
    conversationalist: clampScore(commentRatio * 70 + Math.min(30, receivedPerPost * 3)),
    curator: clampScore(Math.min(60, votesCast / 100) + Math.min(40, curationHp / 500)),
    community: clampScore(Math.min(70, communities * 14) + Math.min(30, partners * 2))
  }

  const ranked = ARCHETYPE_DEFINITIONS
    .map(definition => ({ ...definition, score: scores[definition.id] || 0 }))
    .sort((a, b) => b.score - a.score || ARCHETYPE_DEFINITIONS.indexOf(a) - ARCHETYPE_DEFINITIONS.indexOf(b))

  const top = ranked[0]
  if (!top || top.score <= 0) return null
  return {
    id: top.id,
    title: top.title,
    tagline: top.tagline,
    score: top.score,
    traits: ranked.slice(0, 3).map(trait => ({
      id: trait.id,
      label: trait.label,
      score: trait.score
    }))
  }
}

/**
 * Shape one year of posts, history and votes into the Wrapped summary.
 *
 * `posts` is the account's `get_account_posts` feed (any rows outside the year
 * are ignored). `history` is the filtered account history and `votes` is the
 * separate vote-filtered history walk. Missing fields contribute zero rather
 * than NaN, and `truncated` flags explain partial data.
 */
export function buildWrappedSummary ({
  year,
  account = null,
  posts = [],
  history = [],
  votes = [],
  globalProps = null,
  postsTruncated = false,
  historyTruncated = false,
  votesTruncated = false,
  votesAvailable = true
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

  // The conversation magnet: most comments on a single post, with payout and
  // recency as tie-breakers. Posts with no comments are not a "most discussed"
  // result, so they collapse to null and the UI can say so plainly.
  const discussed = yearPosts
    .map(post => postReference(post))
    .filter(ref => ref.comments > 0)
    .sort((a, b) => (
      b.comments - a.comments ||
      b.payoutHbd - a.payoutHbd ||
      wrappedTimestamp(b.created) - wrappedTimestamp(a.created)
    ))[0] || null

  const activityOps = activeHistoryOps(history, window)
  const authoredComments = authoredCommentsFor(activityOps, accountName)
  const replies = replySummary(activityOps, accountName)
  const words = wordsSummary(yearPosts, authoredComments)
  const hp = hpSummary(activityOps, globalProps, accountName)
  const governance = governanceSummary(activityOps)
  const communitySummary = communitiesFor(yearPosts)
  const supporters = voterSummary(yearPosts, accountName)

  const authoredVotes = activeHistoryOps(votes, window)
    .filter(op => op.type === 'vote' && normalizeAccount(op.data.voter) === accountName)
  const voteTotals = votesSummary(authoredVotes, accountName)
  const rhythm = rhythmSummary({ yearPosts, authoredComments, voteOps: authoredVotes })

  const summary = {
    year: window.year,
    author: accountName,
    posts: {
      count: yearPosts.length,
      truncated: Boolean(postsTruncated),
      first: firstPost,
      last: lastPost,
      top: topPost ? topPost.ref : null
    },
    tags: topTagsFor(yearPosts),
    replies,
    words,
    communities: communitySummary.list,
    communitiesTotal: communitySummary.total,
    rhythm,
    supporters,
    votes: {
      ...voteTotals,
      truncated: Boolean(votesTruncated),
      available: votesAvailable !== false
    },
    governance,
    discussed,
    controversial: controversialRef,
    hp,
    historyTruncated: Boolean(historyTruncated),
    hasData: Boolean(
      yearPosts.length ||
      replies.count ||
      replies.received ||
      words.total ||
      voteTotals.cast ||
      hp.grown ||
      governance.witnessVotes ||
      governance.proposalVotes ||
      topTagsFor(yearPosts).length
    )
  }

  summary.archetype = buildWrappedArchetype({ summary, account, window })
  return summary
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
 * Walk the vote-filtered history back to 1 January. Account history includes
 * votes on the account's posts as well as votes it cast; the summary keeps
 * only the cast ones.
 */
export async function fetchWrappedVotes (account, year, {
  fetchPage = (name, params) => fetchAccountHistoryFiltered(name, {
    ...params,
    low: WRAPPED_VOTES_FILTER[0],
    high: WRAPPED_VOTES_FILTER[1]
  }),
  pages = WRAPPED_VOTES_MAX_PAGES,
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
 * Fetch and shape a Wrapped summary. Account failure is fatal; post/history/
 * vote failure degrades to an empty section so the page can still render.
 */
export async function fetchWrappedSummary (accountName, year, {
  fetchAccountFn = fetchAccount,
  fetchGlobalPropsFn = fetchGlobalProps,
  fetchPostsFn = fetchWrappedPosts,
  fetchHistoryFn = fetchWrappedHistory,
  fetchVotesFn = fetchWrappedVotes,
  fetchCommunityFn = fetchCommunity,
  force = false
} = {}) {
  const name = normalizeAccount(accountName)
  if (!name) throw new Error('A Hive account is required for Wrapped.')
  const normalizedYear = normalizeWrappedYear(year)

  const [accountResult, globalResult, postsResult, historyResult, votesResult] = await Promise.allSettled([
    fetchAccountFn(name, { force }),
    fetchGlobalPropsFn({ force }),
    fetchPostsFn(name, normalizedYear, { force }),
    fetchHistoryFn(name, normalizedYear, { force }),
    fetchVotesFn(name, normalizedYear, { force })
  ])

  if (accountResult.status !== 'fulfilled' || !accountResult.value) {
    throw new Error('Could not load @' + name + ' from Hive.')
  }

  const account = accountResult.value
  const globalProps = globalResult.status === 'fulfilled' ? globalResult.value : null
  const posts = postsResult.status === 'fulfilled' ? postsResult.value : { posts: [], truncated: false }
  const history = historyResult.status === 'fulfilled' ? historyResult.value : { rows: [], truncated: false }
  const votes = votesResult.status === 'fulfilled' && votesResult.value
    ? { ...votesResult.value, available: true }
    : { rows: [], truncated: false, available: false }

  const summary = buildWrappedSummary({
    year: normalizedYear,
    account,
    posts: posts.posts,
    history: history.rows,
    votes: votes.rows,
    globalProps,
    postsTruncated: posts.truncated,
    historyTruncated: history.truncated,
    votesTruncated: votes.truncated,
    votesAvailable: votes.available
  })

  // Community ids are readable but a title makes the chapter warmer. Failures
  // fall back to the id; titles are cached by chainData for a minute.
  if (summary.communities.length && typeof fetchCommunityFn === 'function') {
    summary.communities = await Promise.all(summary.communities.map(async community => {
      if (!/^hive-\d+$/.test(community.id)) return community
      try {
        const record = await fetchCommunityFn(community.id)
        return record?.title ? { ...community, title: String(record.title) } : community
      } catch {
        return community
      }
    }))
  }

  return { account, summary }
}
