// Bounded analytics aggregation.
//
// One event increments a view counter, a post counter and a referrer counter.
// Unique readers use a 1024-register HyperLogLog per account per day, so the
// store stays small even with a long retention window; the estimate is close
// enough for a creator dashboard and never stores a visitor identifier.

import { createHash } from 'node:crypto'

export const HLL_BITS = 10
export const HLL_SIZE = 1 << HLL_BITS
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_DAYS = 90

export function emptyAnalytics () {
  return {
    version: 1,
    salt: '',
    days: {},
    cursors: {},
    updatedAt: ''
  }
}

export function emptyHll () {
  return Buffer.alloc(HLL_SIZE)
}

export function decodeHll (value) {
  if (typeof value !== 'string' || !value) return emptyHll()
  const buffer = Buffer.from(value, 'base64')
  return buffer.length === HLL_SIZE ? buffer : emptyHll()
}

export function encodeHll (buffer) {
  return buffer.toString('base64')
}

/** Add one visitor hash to a register set. */
export function addHll (buffer, visitor) {
  if (!Buffer.isBuffer(buffer) || buffer.length !== HLL_SIZE) return buffer
  const digest = createHash('sha256').update(String(visitor || '')).digest()
  const value = digest.readUInt32BE(0)
  const index = value & (HLL_SIZE - 1)
  const remaining = value >>> HLL_BITS
  const rank = Math.clz32(remaining) - HLL_BITS + 1
  if (rank > buffer[index]) buffer[index] = rank
  return buffer
}

/** Estimate cardinality from the register set. */
export function estimateHll (buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length !== HLL_SIZE) return 0
  const m = HLL_SIZE
  let sum = 0
  let zeros = 0
  for (const register of buffer) {
    sum += 2 ** -register
    if (register === 0) zeros++
  }
  const alpha = 0.7213 / (1 + 1.079 / m)
  let estimate = alpha * m * m / sum
  if (estimate <= 2.5 * m && zeros > 0) {
    estimate = m * Math.log(m / zeros)
  }
  return Math.max(0, Math.round(estimate))
}

function pruneDays (state, retentionDays, now) {
  const days = Math.max(1, Math.min(365, Number(retentionDays) || 90))
  const cutoff = new Date(now - days * DAY_MS).toISOString().slice(0, 10)
  for (const key of Object.keys(state.days)) {
    if (key < cutoff) delete state.days[key]
  }
}

/**
 * Apply one parsed event to the aggregate.
 *
 * @returns {boolean} false when the event is incomplete.
 */
export function applyAnalyticsEvent (state, event, { retentionDays = 90, now = Date.now() } = {}) {
  if (!state || !event || !event.day || !event.account) return false
  if (!state.days || typeof state.days !== 'object') state.days = {}
  const day = state.days[event.day] || (state.days[event.day] = { accounts: {}, hosts: {} })
  if (!day.accounts) day.accounts = {}
  if (!day.hosts) day.hosts = {}
  const account = day.accounts[event.account] || (day.accounts[event.account] = {
    views: 0,
    hll: '',
    posts: {},
    refs: {}
  })

  account.views = (Number(account.views) || 0) + 1
  if (event.visitor) {
    const hll = decodeHll(account.hll)
    addHll(hll, event.visitor)
    account.hll = encodeHll(hll)
  }
  if (event.post) {
    const post = account.posts[event.post] || (account.posts[event.post] = { views: 0 })
    post.views = (Number(post.views) || 0) + 1
  }
  if (event.ref) {
    account.refs[event.ref] = (Number(account.refs[event.ref]) || 0) + 1
  }
  day.hosts[event.host] = (Number(day.hosts[event.host]) || 0) + 1
  pruneDays(state, retentionDays, now)
  state.updatedAt = new Date(now).toISOString()
  return true
}

function clampDays (value) {
  const days = Number(value)
  if (!Number.isInteger(days)) return 30
  return Math.max(1, Math.min(MAX_DAYS, days))
}

function topEntries (map, limit) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, Math.max(1, limit))
}

/**
 * Summarise one account over the last `days` UTC days.
 *
 * `uniques` is the sum of each day's HLL estimate. It is a reader-day count, not
 * a cross-day deduplicated audience; the field name and UI copy say so.
 */
export function summariseAnalytics (state, account, {
  days = 30,
  now = Date.now(),
  maxPosts = 10,
  maxRefs = 8
} = {}) {
  const owner = String(account || '').trim().replace(/^@/, '').toLowerCase()
  const span = clampDays(days)
  const end = new Date(now)
  const series = []
  const posts = new Map()
  const refs = new Map()
  let views = 0
  let uniques = 0

  for (let offset = span - 1; offset >= 0; offset--) {
    const date = new Date(Date.UTC(
      end.getUTCFullYear(),
      end.getUTCMonth(),
      end.getUTCDate() - offset
    ))
    const key = date.toISOString().slice(0, 10)
    const day = state && state.days ? state.days[key] : null
    const row = day && day.accounts ? day.accounts[owner] : null
    const dayViews = row ? Number(row.views) || 0 : 0
    const dayUniques = row ? estimateHll(decodeHll(row.hll)) : 0
    views += dayViews
    uniques += dayUniques
    series.push({ day: key, views: dayViews, uniques: dayUniques })
    if (row && row.posts) {
      for (const [post, value] of Object.entries(row.posts)) {
        posts.set(post, (posts.get(post) || 0) + (Number(value && value.views) || 0))
      }
    }
    if (row && row.refs) {
      for (const [ref, value] of Object.entries(row.refs)) {
        refs.set(ref, (refs.get(ref) || 0) + (Number(value) || 0))
      }
    }
  }

  return {
    account: owner,
    days: span,
    from: series.length ? series[0].day : '',
    to: series.length ? series[series.length - 1].day : '',
    views,
    uniques,
    uniqueMode: 'daily-hll',
    posts: topEntries(posts, maxPosts).map(([post, count]) => ({ post, views: count })),
    referrers: topEntries(refs, maxRefs).map(([host, count]) => ({ host, views: count })),
    series
  }
}

export { MAX_DAYS }
