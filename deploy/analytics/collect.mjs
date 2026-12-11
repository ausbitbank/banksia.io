// Validation and normalisation for consented client event batches.
//
// The browser never supplies an IP, visitor id or country. The server adds those
// from the request and the daily salt. Invalid events are dropped individually
// so one malformed item cannot lose a whole batch.

import { analyticsVisitorHash, normalizeReferrer } from './parse.mjs'
import { isValidHiveAccountName } from '../../src/services/blog/blogHost.js'
import { normalizeProductRef } from '../../src/services/entitlements.js'

const MAX_EVENTS = 50
const MAX_DURATION_MS = 3_600_000

const EVENT_TYPES = new Set([
  'route_view',
  'content_view',
  'product_view',
  'read',
  'share',
  'action',
  'search',
  'web_vitals',
  'js_error'
])

const CONTENT_TYPES = new Set([
  'post',
  'blog_post',
  'product',
  'profile',
  'blog',
  'shop',
  'portfolio',
  'membership',
  'page'
])

const PATH_RE = /^\/[A-Za-z0-9/_@.:-]{0,299}$/
const ROUTE_RE = /^[A-Za-z0-9_-]{1,80}$/
const SESSION_RE = /^[A-Za-z0-9_-]{8,64}$/

function accountName (value) {
  const name = String(value || '').trim().replace(/^@/, '').toLowerCase()
  return isValidHiveAccountName(name) ? name : ''
}

function contentRef (value) {
  const ref = normalizeProductRef(String(value || '').trim())
  return ref ? ref.ref : ''
}

function deviceFromUa (ua) {
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) return 'tablet'
  if (/Mobile|Android|iPhone|iPod|Windows Phone/i.test(ua)) return 'mobile'
  return 'desktop'
}

function browserFromUa (ua) {
  if (/Edg\//.test(ua)) return 'Edge'
  if (/OPR\//.test(ua)) return 'Opera'
  if (/Firefox\//.test(ua)) return 'Firefox'
  if (/Chrome\//.test(ua)) return 'Chrome'
  if (/Safari\//.test(ua)) return 'Safari'
  return 'Other'
}

function finiteNumber (value, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.max(min, Math.min(max, number))
}

/**
 * @returns {{ events: object[], rejected: string[] }}
 */
export function normalizeCollectBody (body, {
  now = Date.now(),
  secret = '',
  ip = '',
  ua = '',
  host = '',
  country = ''
} = {}) {
  const events = []
  const rejected = []
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { events, rejected: ['body'] }
  }

  const session = SESSION_RE.test(String(body.session || '')) ? String(body.session) : ''
  const signedIn = body.signed_in === true || body.signed_in === 1
  const list = Array.isArray(body.events) ? body.events.slice(0, MAX_EVENTS) : []
  const day = new Date(now).toISOString().slice(0, 10)
  const visitor = analyticsVisitorHash({ secret, day, ip, ua, host })
  const countryCode = /^[A-Za-z]{2}$/.test(String(country || ''))
    ? String(country).toUpperCase()
    : ''

  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      rejected.push('event')
      continue
    }
    const type = EVENT_TYPES.has(item.type) ? item.type : ''
    if (!type) {
      rejected.push('type')
      continue
    }
    const path = PATH_RE.test(String(item.path || '')) ? String(item.path) : ''
    if (!path) {
      rejected.push('path')
      continue
    }
    const route = ROUTE_RE.test(String(item.route || '')) ? String(item.route) : ''
    const contentType = CONTENT_TYPES.has(item.content_type) ? item.content_type : ''

    events.push({
      ts: now,
      day,
      type,
      source: 'client',
      owner: accountName(item.owner),
      post: contentRef(item.post),
      product: contentRef(item.product),
      content_type: contentType,
      path,
      route,
      ref: normalizeReferrer(item.ref, host),
      country: countryCode,
      device: deviceFromUa(ua),
      browser: browserFromUa(ua),
      session,
      visitor,
      signed_in: signedIn ? 1 : 0,
      duration_ms: finiteNumber(item.duration_ms, 0, MAX_DURATION_MS),
      scroll_pct: finiteNumber(item.scroll_pct, 0, 100),
      meta: null
    })
  }

  return { events, rejected }
}

export { MAX_EVENTS }
