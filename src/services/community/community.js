// Community insight helpers and API wrapper.
//
// `bridge.get_ranked_posts` already powers the community feed, so the insight
// panel reuses it with a larger page instead of introducing another data
// source. All aggregation is pure and defensive: bridge responses vary between
// nodes and a missing payout field should degrade to zero, not NaN.

import { numberFrom } from 'src/utils/primitives'

import { bridgeRequest } from '../api'
import { postPayoutValue } from '../post/posts'
import { communityTypeKey, communityTypeLabel } from './communityIdentity'
import { parseCommunitySettings } from './communitySettings'
import { stripMarkdownImages, stripMarkdownLinks } from '../../utils/media'
import dayjs from '../../utils/dayjs'

const DAY_MS = 24 * 60 * 60 * 1000

function postPayout (post) {
  // Bridge rows carry a numeric `payout`; condenser-style rows report the
  // settled author and curator shares separately. Use the shared helper so a
  // paid post is not counted as zero.
  return postPayoutValue(post)
}

function postPendingPayout (post) {
  if (!post) return 0
  // Bridge rows flag settled posts with `is_paidout`; older rows only expose a
  // pending value. A paid-out post never contributes to pending concentration.
  if (post.is_paidout === true || post.is_paidout === 'true') return 0
  return Math.max(0, numberFrom(post.pending_payout_value))
}

function postTime (post) {
  const value = post?.created || post?.updated
  if (!value) return null
  const parsed = dayjs.utc(value)
  return parsed.isValid() ? parsed.valueOf() : null
}

function topLevelPosts (posts) {
  return (Array.isArray(posts) ? posts : []).filter(post => {
    if (!post?.author || !post?.permlink) return false
    return !post.parent_author || post.parent_author === ''
  })
}

function utcDayKey (timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10)
}

/**
 * Aggregate a community's recent posts into the insight card's shape.
 */
export function communityInsights (posts, options = {}) {
  const now = options.now ? Number(new Date(options.now)) : Date.now()
  const communityInfo = options.communityInfo || null
  const mutedPosts = options.mutedPosts || []
  const list = topLevelPosts(posts)
  const days = Math.max(1, Math.min(30, Number(options.days) || 14))

  const authorMap = new Map()
  let totalPayout = 0
  let posts7d = 0
  let posts30d = 0
  let lastPostAt = null

  for (const post of list) {
    const created = postTime(post)
    const payout = postPayout(post)
    const author = post.author
    totalPayout += payout

    if (created !== null) {
      if (now - created <= 7 * DAY_MS) posts7d += 1
      if (now - created <= 30 * DAY_MS) posts30d += 1
      if (lastPostAt === null || created > lastPostAt) lastPostAt = created
    }

    if (!authorMap.has(author)) {
      authorMap.set(author, { author, posts: 0, payout: 0, replies: 0, votes: 0, lastPostAt: null })
    }
    const row = authorMap.get(author)
    row.posts += 1
    row.payout += payout
    row.replies += numberFrom(post.children ?? post.replies)
    row.votes += numberFrom(post.active_votes?.length ?? post.votes)
    if (created !== null && (row.lastPostAt === null || created > row.lastPostAt)) row.lastPostAt = created
  }

  const authors = [...authorMap.values()]
    .sort((a, b) => b.posts - a.posts || b.payout - a.payout || a.author.localeCompare(b.author))
  const activeAuthors7d = authors.filter(row => row.lastPostAt !== null && now - row.lastPostAt <= 7 * DAY_MS).length

  const payouts = list.map(postPayout).sort((a, b) => a - b)
  const medianPayout = payouts.length
    ? (payouts.length % 2 === 1
        ? payouts[(payouts.length - 1) / 2]
        : (payouts[payouts.length / 2 - 1] + payouts[payouts.length / 2]) / 2)
    : 0
  const averagePayout = payouts.length ? totalPayout / payouts.length : 0
  const pendingPayouts = list
    .map(postPendingPayout)
    .filter(value => value > 0)
    .sort((a, b) => a - b)
  const pendingTotal = pendingPayouts.reduce((sum, value) => sum + value, 0)
  const pendingTopTenCount = Math.max(1, Math.ceil(pendingPayouts.length * 0.1))
  const pendingTopTenPayout = pendingPayouts
    .slice(-pendingTopTenCount)
    .reduce((sum, value) => sum + value, 0)

  const cadence = []
  const today = new Date(now)
  for (let offset = days - 1; offset >= 0; offset--) {
    const timestamp = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset)
    cadence.push({
      key: utcDayKey(timestamp),
      timestamp,
      label: new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
      count: 0
    })
  }
  const cadenceByKey = new Map(cadence.map(row => [row.key, row]))
  for (const post of list) {
    const created = postTime(post)
    if (created === null) continue
    const row = cadenceByKey.get(utcDayKey(created))
    if (row) row.count += 1
  }

  const settings = parseCommunitySettings(communityInfo?.settings)
  const typeId = Number(communityInfo?.type_id) || 1
  const restricted = typeId === 2 || typeId === 3
  const mutedCount = Array.isArray(mutedPosts) ? mutedPosts.filter(post => post?.author).length : 0
  const flagText = String(settings.flag_text || communityInfo?.flag_text || '').trim()

  return {
    subscribers: numberFrom(communityInfo?.subscribers),
    pendingRewards: numberFrom(communityInfo?.sum_pending),
    pendingPosts: numberFrom(communityInfo?.num_pending),
    createdAt: communityInfo?.created_at || null,
    typeId,
    type: communityTypeKey(typeId),
    typeLabel: communityTypeLabel(typeId),
    postCount: list.length,
    posts7d,
    posts30d,
    activeAuthors7d,
    totalAuthors: authors.length,
    totalPayout,
    medianPayout,
    averagePayout,
    topTenShare: pendingTotal > 0 ? pendingTopTenPayout / pendingTotal : 0,
    lastPostAt,
    cadence,
    peakCadence: cadence.reduce((max, row) => Math.max(max, row.count), 0),
    authors: authors.slice(0, 8),
    mutedCount,
    flagText,
    nsfw: Boolean(settings.nsfw || communityInfo?.is_nsfw),
    restricted,
    moderationSignals: (flagText ? 1 : 0) + (mutedCount > 0 ? 1 : 0) + (settings.nsfw ? 1 : 0) + (restricted ? 1 : 0)
  }
}

// -- Profile community directory ---------------------------------------------
//
// The profile "communities" view shows one card per subscription plus a feed
// merged from the communities the account belongs to. Both are pure views of
// the bridge responses so they can be unit-tested without a node.

const ROLE_WEIGHT = { owner: 4, admin: 3, mod: 2, member: 1, guest: 0 }

export function communityRoleWeight (role) {
  return ROLE_WEIGHT[String(role || '').toLowerCase()] ?? 0
}

export function cleanCommunityText (value) {
  if (typeof value !== 'string') return ''
  return stripMarkdownLinks(stripMarkdownImages(value))
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Merge subscription rows with community records into display cards. Official
 * roles sort first so the communities an account runs come before ones it
 * merely follows; ties fall back to subscriber count and then name.
 */
export function buildCommunityCards (subscriptions, infoByName = {}, options = {}) {
  const rows = Array.isArray(subscriptions) ? subscriptions : []
  const info = infoByName && typeof infoByName === 'object' ? infoByName : {}
  const limit = Number(options.aboutLength) || 200

  return rows
    .map(row => {
      const name = row?.name
      if (!name) return null
      const record = info[name] || null
      const settings = parseCommunitySettings(record?.settings)
      const typeId = Number(record?.type_id) || 1
      const role = String(row.role || '').toLowerCase()
      const roleLabel = row.guestTitle && role === 'guest'
        ? row.guestTitle
        : (role ? role.charAt(0).toUpperCase() + role.slice(1) : '')
      return {
        name,
        title: cleanCommunityText(record?.title) || row.title || name,
        about: cleanCommunityText(record?.about).slice(0, limit),
        role,
        roleLabel,
        subscribed: Boolean(record?.context?.subscribed || role),
        context: record?.context || null,
        typeId,
        type: communityTypeKey(typeId),
        typeLabel: communityTypeLabel(typeId),
        weight: communityRoleWeight(role),
        subscribers: numberFrom(record?.subscribers),
        authors: numberFrom(record?.num_authors),
        pendingRewards: numberFrom(record?.sum_pending),
        pendingPosts: numberFrom(record?.num_pending),
        nsfw: Boolean(record?.is_nsfw || settings.nsfw),
        restricted: typeId === 2 || typeId === 3,
        settings,
        known: Boolean(record),
        link: '/c/' + name + '/trending'
      }
    })
    .filter(Boolean)
    .sort((a, b) =>
      b.weight - a.weight ||
      b.subscribers - a.subscribers ||
      a.title.localeCompare(b.title, 'en', { sensitivity: 'base' })
    )
    .map((card, index) => ({ ...card, order: index }))
}

/**
 * Merge per-community ranked feeds into one "my communities" timeline.
 *
 * Posts are grouped by community so one busy tag cannot fill the whole page,
 * then taken round-robin in each community's own sort order. Every community
 * contributes its pinned post first, and links to the community that provided
 * the post even when `get_ranked_posts` omits `community`.
 */
export function mergeCommunityFeeds (feeds, options = {}) {
  const limit = Math.max(1, Number(options.limit) || 30)
  const includePinned = options.includePinned !== false
  const seen = new Set()
  const pinned = []
  const grouped = []

  for (const feed of Array.isArray(feeds) ? feeds : []) {
    const name = feed?.name
    if (!name) continue
    const posts = []
    for (const post of Array.isArray(feed.posts) ? feed.posts : []) {
      if (!post?.author || !post?.permlink) continue
      const postKey = post.author + '/' + post.permlink
      if (seen.has(postKey)) continue
      seen.add(postKey)
      const entry = {
        ...post,
        community: post.community || name,
        community_title: post.community_title || feed.title || name
      }
      if (post?.stats?.is_pinned) {
        if (includePinned) pinned.push(entry)
      } else {
        posts.push(entry)
      }
    }
    if (posts.length) grouped.push(posts)
  }

  const merged = []
  let index = 0
  while (merged.length < limit) {
    let added = false
    for (const posts of grouped) {
      if (index < posts.length) {
        merged.push(posts[index])
        added = true
        if (merged.length >= limit) break
      }
    }
    if (!added) break
    index += 1
  }

  return [...pinned, ...merged].slice(0, limit)
}

export async function fetchCommunityInsightData (name, options = {}) {
  if (!name) return { posts: [], mutedPosts: [], pages: 0, truncated: false }

  // bridge.get_ranked_posts caps `limit` at 20 on public nodes. Page through
  // the created feed until a page is short, the oldest post is outside the
  // 30-day window, or the page budget is reached.
  const pageSize = Math.max(1, Math.min(20, Number(options.pageSize) || 20))
  const maxPages = Math.max(1, Math.min(10, Number(options.maxPages) || 5))
  const now = options.now ? Number(new Date(options.now)) : Date.now()
  const oldestUseful = now - 31 * 24 * 60 * 60 * 1000
  const posts = []
  let startAuthor = ''
  let startPermlink = ''
  let pages = 0
  let truncated = false

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
    const params = { sort: 'created', tag: name, limit: pageSize }
    if (startAuthor) {
      params.start_author = startAuthor
      params.start_permlink = startPermlink
    }

    let page
    try {
      page = await bridgeRequest('get_ranked_posts', params)
    } catch (error) {
      if (pageIndex === 0 || options.throwOnError) throw error
      break
    }

    if (!Array.isArray(page)) {
      if (pageIndex === 0) throw new Error('Unexpected community feed response')
      break
    }
    if (page.length === 0) break
    pages += 1
    posts.push(...page)

    const last = page[page.length - 1]
    if (page.length < pageSize || !last?.author || !last?.permlink) break

    const lastCreated = postTime(last)
    if (lastCreated !== null && lastCreated < oldestUseful) break

    startAuthor = last.author
    startPermlink = last.permlink
    if (pageIndex === maxPages - 1) truncated = true
  }

  const seen = new Set()
  const uniquePosts = posts.filter(post => {
    if (!post?.author || !post?.permlink) return false
    const key = post.author + '/' + post.permlink
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  let mutedPosts = []
  try {
    mutedPosts = await bridgeRequest('get_ranked_posts', { sort: 'muted', tag: name, limit: 20 })
  } catch (error) {
    if (options.throwOnError) throw error
  }

  return {
    posts: uniquePosts,
    mutedPosts: Array.isArray(mutedPosts) ? mutedPosts : [],
    pages,
    truncated
  }
}
