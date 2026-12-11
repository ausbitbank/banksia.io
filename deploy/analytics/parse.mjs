// Pure nginx access-log parsing for Banksia analytics.
//
// The vhost already logs a compact JSON line (`hive_analytics`) with the client
// class, host, URI, referrer and status. This module turns a page-load line into
// one aggregate event: which account, which post, which referrer and a
// daily-rotating visitor hash. Raw IPs never leave this function.

import { createHash } from 'node:crypto'
import {
  decodeBlogLabel,
  isValidHiveAccountName,
  normalizeHostname
} from '../../src/services/blog/blogHost.js'

const APEX_HOSTS = new Set(['banksia.io', 'www.banksia.io', 'hive.ausbit.dev'])
const PAGE_STATUS = new Set([200, 304])
const ASSET_RE = /\.(?:js|mjs|css|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf|map|xml|txt|json|webmanifest|pdf|mp4|webm)$/i

const EXCLUDED_EXACT = new Set([
  '/api',
  '/sw.js',
  '/version.json',
  '/home-snapshot.json',
  '/feed.xml',
  '/robots.txt'
])
const EXCLUDED_PREFIXES = [
  '/assets/',
  '/statics/',
  '/api/',
  '/.well-known/',
  '/csp-report',
  '/sitemap',
  '/rss'
]

// Apex account sub-routes that are not post permlinks.
const ACCOUNT_ROUTES = new Set([
  'wallet', 'posts', 'blog', 'feed', 'replies', 'comments', 'followers',
  'following', 'delegations', 'downvotes', 'upvotes', 'transfers',
  'communities', 'tip', 'pos', 'lightning', 'vibe', 'wrapped', 'recovery',
  'settings'
])

// Blog routes that are not post permlinks.
const BLOG_ROUTES = new Set([
  'about', 'contact', 'portfolio', 'shop', 'p', 'settings', 'rss',
  'rss.xml', 'sitemap.xml', 'robots.txt', 'sw.js', 'assets', 'statics'
])

/**
 * One-way, daily-rotating visitor identity.
 *
 * The digest input is the service's stored random salt, the UTC day, the client
 * IP, the user agent and the host. The digest is never reversed and is not
 * linked across days.
 */
export function analyticsVisitorHash ({ secret, day, ip, ua, host } = {}) {
  return createHash('sha256')
    .update(String(secret || '') + '|' + String(day || '') + '|' +
      String(ip || '') + '|' + String(ua || '') + '|' + String(host || ''))
    .digest('hex')
    .slice(0, 24)
}

export function normalizeReferrer (value, host) {
  const text = String(value || '').trim()
  if (!text) return 'direct'
  try {
    const url = new URL(text)
    const ref = url.hostname.toLowerCase().replace(/^www\./, '')
    if (!ref) return 'direct'
    if (ref === host || ref.endsWith('.' + host)) return 'internal'
    return ref.slice(0, 120)
  } catch {
    return 'direct'
  }
}

// A request URI is attacker-controlled and nginx logs it verbatim, so it may
// contain malformed percent escapes. `decodeURIComponent` throws on those; a
// single bad line must not abort the whole log batch (and pin the cursor), so
// treat an undecodable segment as unattributable.
function safeDecodeURIComponent (value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return ''
  }
}

function apexAttribution (path) {
  const segments = path.split('/').filter(Boolean)
  if (!segments.length) return null
  if (segments[0].startsWith('@')) {
    const account = safeDecodeURIComponent(segments[0]).slice(1).toLowerCase()
    if (!isValidHiveAccountName(account)) return null
    if (segments.length === 2 && !ACCOUNT_ROUTES.has(segments[1])) {
      return { account, post: segments[1].toLowerCase() }
    }
    return { account, post: '' }
  }
  if (segments[0] === 'shorts' && segments.length >= 4 && segments[2].startsWith('@')) {
    const account = segments[2].slice(1).toLowerCase()
    return isValidHiveAccountName(account)
      ? { account, post: segments[3].toLowerCase() }
      : null
  }
  if (segments.length >= 3 && segments[1].startsWith('@')) {
    const account = segments[1].slice(1).toLowerCase()
    return isValidHiveAccountName(account)
      ? { account, post: segments[2].toLowerCase() }
      : null
  }
  return null
}

function blogAttribution (owner, path) {
  if (!owner) return null
  const segments = path.split('/').filter(Boolean)
  if (!segments.length) return { account: owner, post: '' }
  if (segments[0] === 'p' && segments[1]) {
    return { account: owner, post: segments[1].toLowerCase() }
  }
  if (segments[0].startsWith('@') && segments[1]) {
    const author = segments[0].slice(1).toLowerCase()
    return {
      account: owner,
      post: (isValidHiveAccountName(author) ? author + '/' : '') + segments[1].toLowerCase()
    }
  }
  if (segments.length === 1 && !BLOG_ROUTES.has(segments[0]) && !segments[0].includes('.')) {
    return { account: owner, post: segments[0].toLowerCase() }
  }
  return { account: owner, post: '' }
}

function attribute (host, path, resolveAccount) {
  if (APEX_HOSTS.has(host)) return apexAttribution(path)
  if (host.endsWith('.banksia.io')) {
    const label = host.slice(0, -'.banksia.io'.length)
    const owner = decodeBlogLabel(label)
    return isValidHiveAccountName(owner) ? blogAttribution(owner, path) : null
  }
  const owner = resolveAccount ? String(resolveAccount(host) || '').toLowerCase() : ''
  return isValidHiveAccountName(owner) ? blogAttribution(owner, path) : null
}

/**
 * Parse one JSON access-log line.
 *
 * Only GET page loads from non-bot clients on known hosts count. API calls,
 * assets, feeds and sitemaps are ignored before any aggregation work.
 *
 * @returns {{ at: number, day: string, host: string, account: string, post: string, ref: string, visitor: string }|null}
 */
export function parseAnalyticsLine (line, {
  secret = '',
  resolveAccount = null,
  now = Date.now()
} = {}) {
  let record
  try {
    record = JSON.parse(line)
  } catch {
    return null
  }
  if (!record || typeof record !== 'object') return null
  if (String(record.method || '').toUpperCase() !== 'GET') return null
  if (!PAGE_STATUS.has(Number(record.status))) return null

  const klass = String(record.class || '')
  if (klass.startsWith('bot') || klass === 'none') return null

  const host = normalizeHostname(record.host || '')
  if (!host) return null

  const rawUri = String(record.uri || '')
  const path = rawUri.split('?')[0].split('#')[0]
  if (!path.startsWith('/')) return null
  if (EXCLUDED_EXACT.has(path)) return null
  if (EXCLUDED_PREFIXES.some(prefix => path.startsWith(prefix))) return null
  if (ASSET_RE.test(path)) return null

  const parsedAt = Date.parse(String(record.ts || ''))
  const at = Number.isFinite(parsedAt) ? parsedAt : now
  const day = new Date(at).toISOString().slice(0, 10)
  const attribution = attribute(host, path, resolveAccount)
  if (!attribution || !attribution.account) return null

  return {
    at,
    day,
    host,
    path,
    account: attribution.account,
    post: attribution.post || '',
    ref: normalizeReferrer(record.ref, host),
    visitor: analyticsVisitorHash({
      secret,
      day,
      ip: record.ip,
      ua: record.ua,
      host
    })
  }
}
