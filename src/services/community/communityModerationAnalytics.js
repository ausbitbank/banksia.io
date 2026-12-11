// Pure moderation analytics for a community team.
//
// Hivemind only exposes a current muted feed and 90 days of notifications, so
// these summaries describe exactly that window and sample. They never claim to
// be a complete audit or invent a moderator note that the bridge did not send.

import {
  COMMUNITY_MUTE_REASON_LABELS,
  communityModerationContext
} from './communityModeration'
import {
  notificationActor,
  notificationTimestamp,
  notificationTypeLabel
} from '../notifications'

const DAY_MS = 24 * 60 * 60 * 1000

export const MODERATION_NOTIFICATION_TYPES = [
  'flag_post',
  'mute_post',
  'unmute_post',
  'pin_post',
  'unpin_post',
  'set_role',
  'set_title',
  'set_props',
  'error'
]

const TYPE_ORDER = new Map(MODERATION_NOTIFICATION_TYPES.map((type, index) => [type, index]))

function notificationType (item) {
  return String(item?.type || '').toLowerCase()
}

function payloadAfterDash (message) {
  const text = String(message || '')
  const marker = text.indexOf(' - ')
  return marker >= 0 ? text.slice(marker + 3).trim() : ''
}

function postFromUrl (url) {
  const match = String(url || '').match(/@?([a-z0-9.-]+)\/([a-z0-9-]+)/i)
  return match ? { author: match[1].toLowerCase(), permlink: match[2].toLowerCase() } : null
}

/**
 * Summarise moderation notifications inside a rolling window.
 *
 * `counts` includes only types that appeared. Flags carry the note text the
 * bridge put in `msg` and the post parsed from `url` when available.
 */
export function moderationActivitySummary (notifications, { now = Date.now(), days = 90 } = {}) {
  const windowDays = Math.max(1, Math.min(90, Number(days) || 90))
  const current = Number(new Date(now)) || Date.now()
  const cutoff = current - windowDays * DAY_MS
  const last7 = current - 7 * DAY_MS
  const last30 = current - 30 * DAY_MS
  const counts = new Map()
  const actors = new Map()
  const flags = []
  const daysActive = new Set()
  let total = 0
  let recent7 = 0
  let recent30 = 0
  let oldestAt = 0
  let newestAt = 0

  for (const item of Array.isArray(notifications) ? notifications : []) {
    const type = notificationType(item)
    if (!MODERATION_NOTIFICATION_TYPES.includes(type)) continue
    const at = notificationTimestamp(item?.date)
    if (!at || at < cutoff || at > current) continue
    if (!item?.id) continue
    total += 1
    counts.set(type, (counts.get(type) || 0) + 1)
    if (at >= last7) recent7 += 1
    if (at >= last30) recent30 += 1
    daysActive.add(new Date(at).toISOString().slice(0, 10))
    if (!oldestAt || at < oldestAt) oldestAt = at
    if (at > newestAt) newestAt = at
    const actor = notificationActor(item.msg)
    if (actor) actors.set(actor, (actors.get(actor) || 0) + 1)
    if (type === 'flag_post') {
      const post = postFromUrl(item.url)
      flags.push({
        id: String(item.id),
        date: item.date,
        at,
        actor,
        note: payloadAfterDash(item.msg),
        author: post?.author || '',
        permlink: post?.permlink || '',
        url: String(item.url || ''),
        message: String(item.msg || '')
      })
    }
  }

  const rows = [...counts.entries()]
    .map(([type, count]) => ({ type, label: notificationTypeLabel({ type }), count }))
    .sort((a, b) => (TYPE_ORDER.get(a.type) ?? 99) - (TYPE_ORDER.get(b.type) ?? 99) || b.count - a.count)

  return {
    windowDays,
    total,
    recent7,
    recent30,
    oldestAt: oldestAt || null,
    newestAt: newestAt || null,
    daysActive: daysActive.size,
    counts: rows,
    countsByType: Object.fromEntries(rows.map(row => [row.type, row.count])),
    actors: [...actors.entries()]
      .map(([account, count]) => ({ account, count }))
      .sort((a, b) => b.count - a.count || a.account.localeCompare(b.account)),
    flags: flags.sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
  }
}

/** Summarise the current muted-feed sample by author and bridge reason. */
export function mutedAuthorSummary (posts) {
  const authors = new Map()
  const reasons = new Map()
  let muted = 0

  for (const post of Array.isArray(posts) ? posts : []) {
    if (!post?.author || !post?.permlink) continue
    muted += 1
    const author = String(post.author).toLowerCase()
    if (!authors.has(author)) authors.set(author, { author, count: 0, reasons: new Set() })
    authors.get(author).count += 1
    const codes = Array.isArray(post?.stats?.muted_reasons) ? post.stats.muted_reasons : []
    for (const raw of codes) {
      const code = Number(raw)
      if (!Number.isFinite(code)) continue
      reasons.set(code, (reasons.get(code) || 0) + 1)
      authors.get(author).reasons.add(COMMUNITY_MUTE_REASON_LABELS[code] || 'Unknown reason')
    }
  }

  return {
    muted,
    authors: [...authors.values()]
      .map(row => ({ ...row, reasons: [...row.reasons] }))
      .sort((a, b) => b.count - a.count || a.author.localeCompare(b.author)),
    reasons: [...reasons.entries()]
      .map(([code, count]) => ({
        code,
        count,
        label: COMMUNITY_MUTE_REASON_LABELS[code] || 'Unknown reason'
      }))
      .sort((a, b) => b.count - a.count || a.code - b.code)
  }
}

/**
 * Full report for the management console: moderation notification activity,
 * current muted-feed authors and the existing role/reason context.
 */
export function moderationAnalyticsReport ({
  notifications = [],
  mutedPosts = [],
  community = null,
  now = Date.now(),
  days = 90
} = {}) {
  return {
    activity: moderationActivitySummary(notifications, { now, days }),
    muted: mutedAuthorSummary(mutedPosts),
    context: communityModerationContext({ community, posts: mutedPosts })
  }
}
