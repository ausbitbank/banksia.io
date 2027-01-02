// Pure helpers for the notification inbox.

import { t } from '../i18n'

export const NOTIFICATION_FILTERS = [
  { value: 'all', labelKey: 'notifications.filter.all' },
  { value: 'votes', labelKey: 'notifications.filter.votes' },
  { value: 'replies', labelKey: 'notifications.filter.replies' },
  { value: 'mentions', labelKey: 'notifications.filter.mentions' },
  { value: 'communities', labelKey: 'notifications.filter.communities' },
  { value: 'other', labelKey: 'notifications.filter.other' }
]

const FILTER_TYPES = {
  votes: ['vote', 'unvote'],
  replies: ['reply', 'reply_comment'],
  mentions: ['mention'],
  communities: [
    'new_community',
    'set_role',
    'set_props',
    'set_title',
    'mute_post',
    'unmute_post',
    'pin_post',
    'unpin_post',
    'flag_post',
    'subscribe',
    'error'
  ],
  other: ['follow', 'reblog', 'transfer', 'unfollow']
}

export function plainNotificationMessage (value, max = 160) {
  const text = String(value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > max ? text.slice(0, max - 1) + '…' : text
}

export function notificationActor (message) {
  const match = String(message || '').match(/@([a-z0-9][a-z0-9.-]*)/i)
  return match ? match[1] : ''
}

/** Turn a bridge notification URL into a safe in-app path. */
export function notificationPath (url) {
  const cleaned = String(url || '').trim().replace(/^\/+/, '')
  if (!cleaned || /^[a-z][a-z0-9+.-]*:/i.test(cleaned)) return '/'
  return '/' + cleaned
}

export function notificationCategory (notification) {
  const type = String(notification?.type || '').toLowerCase()
  for (const [category, types] of Object.entries(FILTER_TYPES)) {
    if (types.includes(type)) return category
  }
  return 'other'
}

const NOTIFICATION_TYPE_KEYS = {
  vote: 'notifications.type.vote',
  unvote: 'notifications.type.unvote',
  reply: 'notifications.type.reply',
  reply_comment: 'notifications.type.reply',
  mention: 'notifications.type.mention',
  follow: 'notifications.type.follow',
  reblog: 'notifications.type.reblog',
  transfer: 'notifications.type.transfer',
  new_community: 'notifications.type.newCommunity',
  set_role: 'notifications.type.setRole',
  set_props: 'notifications.type.setProps',
  set_title: 'notifications.type.setTitle',
  mute_post: 'notifications.type.mutePost',
  unmute_post: 'notifications.type.unmutePost',
  pin_post: 'notifications.type.pinPost',
  unpin_post: 'notifications.type.unpinPost',
  flag_post: 'notifications.type.flagPost',
  subscribe: 'notifications.type.subscribe',
  error: 'notifications.type.error'
}

export function notificationTypeLabel (notification) {
  const type = String(notification?.type || 'activity').toLowerCase()
  const key = NOTIFICATION_TYPE_KEYS[type]
  return key ? t(key) : type.replace(/_/g, ' ')
}

/** Parse Hive dates that may use either `YYYY-MM-DD HH:mm:ss` or ISO `T` form. */
export function notificationTimestamp (value) {
  if (!value) return 0
  if (typeof value === 'number') return value
  const text = String(value).trim()
  const bare = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}$/.test(text)
  // A bare timestamp with no zone is UTC from bridge; anything else (such as an
  // appended "+00:00") is parsed as written.
  const normalised = bare ? text.replace(' ', 'T') + 'Z' : text
  const parsed = Date.parse(normalised)
  return Number.isFinite(parsed) ? parsed : 0
}

export function unreadNotificationIds (notifications, lastReadAt, unreadCount = 0) {
  const list = Array.isArray(notifications) ? notifications : []
  const lastRead = notificationTimestamp(lastReadAt)
  if (lastRead > 0) {
    return new Set(
      list
        .filter(item => notificationTimestamp(item?.date) > lastRead)
        .map(item => item.id)
    )
  }
  // `unread_notifications` gives a count but not per-item flags, and read and
  // unread rows are interleaved. Only mark the displayed rows when every one of
  // them is covered by the unread count; otherwise make no per-item claim.
  const count = Number(unreadCount) || 0
  if (list.length > 0 && count >= list.length) {
    return new Set(list.map(item => item.id))
  }
  return new Set()
}

export function filterNotifications (notifications, {
  filter = 'all',
  unreadOnly = false,
  unreadIds = new Set()
} = {}) {
  const list = Array.isArray(notifications) ? notifications : []
  return list.filter(item => {
    if (filter !== 'all' && notificationCategory(item) !== filter) return false
    if (unreadOnly && !unreadIds.has(item.id)) return false
    return true
  })
}

/** Merge a page into an existing list, de-duplicating by id and newest first. */
export function mergeNotifications (existing, incoming) {
  const byId = new Map()
  for (const item of Array.isArray(existing) ? existing : []) {
    if (item?.id) byId.set(item.id, item)
  }
  for (const item of Array.isArray(incoming) ? incoming : []) {
    if (item?.id) byId.set(item.id, item)
  }
  return [...byId.values()].sort((a, b) => {
    const timeA = notificationTimestamp(a.date)
    const timeB = notificationTimestamp(b.date)
    if (timeB !== timeA) return timeB - timeA
    return String(b.id).localeCompare(String(a.id))
  })
}

/**
 * Recent notifications for one account, using the bridge plugin.
 * `items` are the raw bridge rows (newest first); `unread` is the bridge's
 * unread count. Both requests run together so a slow inbox does not delay the
 * count.
 */
export async function notifyAccountNotifications (account, { limit = 5, minScore = null, call = null } = {}) {
  const invoke = call || (async (method, params) => {
    const { hive } = await import('./hive/hive')
    return hive.api.callAsync(method, params)
  })
  const params = { account, limit }
  // Role/title notifications are score 15 when the target is not subscribed;
  // the bridge default of 25 hides them. A community/mod inbox opts into a
  // lower floor explicitly.
  if (Number.isFinite(Number(minScore))) params.min_score = Number(minScore)
  const [items, unread] = await Promise.all([
    invoke('bridge.account_notifications', params),
    invoke('bridge.unread_notifications', { account }).catch(() => null)
  ])
  return {
    items: Array.isArray(items) ? items : [],
    unread: Number(unread?.unread) || 0
  }
}
