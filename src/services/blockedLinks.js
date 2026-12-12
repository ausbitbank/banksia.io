// Site-level phishing link block.
//
// The active campaigns rotate subdomains under a stable registered domain, so
// matching is suffix-based: each listed domain and every `*.<domain>`.
// Some campaigns instead put a single phishing page on a shared host (a Linktree
// profile, a GitHub Pages project). Blocking the whole shared host would break
// unrelated users, so those are listed as exact `host/path` targets.
// This module is pure and read-only; the list is deliberately short and visible
// in the moderation settings page. It is applied as part of the existing
// phishing safety floor, so a viewer can still override an individual item.
// It also exposes the hive.blog impersonation check used to defang a link whose
// text claims hive.blog while the destination is another host.

import { ignoreError } from 'src/utils/bestEffort'

export const BLOCKED_LINK_DOMAINS = Object.freeze([
  'claim-hive.blog',
  'get-hive.blog',
  'hive-rewards.github.io',
  'hive-recovery.github.io',
  'wallet-hive.blog',
  'airdrop-blurt.blog'
])

export const BLOCKED_LINK_URLS = Object.freeze([
  'linktr.ee/hive.blog'
])

export const BLOCKED_LINK_SOURCE = Object.freeze({
  id: 'active-phishing-links',
  title: 'Active phishing link block',
  asOf: '2026-12-12',
  caution: 'Narrow list of domains and hosted pages used by active phishing campaigns.'
})

const MAX_DOMAINS = 50
const MAX_URL_TARGETS = 50
const MAX_HITS = 8
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g
const DOT_OBFUSCATION = /(?:\s*\[\s*\.\s*\]\s*|\s*\(\s*\.\s*\)\s*|\s*\{\s*\.\s*\}\s*)/g
// URL parsers treat these as a full stop (`hive。blog`, `hive｡blog`).
const DOT_VARIANTS = /[\u3002\uFF0E\uFF61]/g
const PERCENT_RUN = /(?:%[0-9a-f]{2})+/gi
const HIVE_BLOG_CLAIM = /(?:^|[^a-z0-9-])hive\.blog(?![a-z0-9-])/i
const patternCache = new Map()
const urlPatternCache = new Map()

function decodePercentRun (run) {
  try {
    return decodeURIComponent(run)
  } catch {
    return run.replace(/%([0-9a-f]{2})/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16)
      return Number.isInteger(code) ? String.fromCharCode(code) : ''
    })
  }
}

function decodeCodepoint (value, radix) {
  const code = Number.parseInt(value, radix)
  if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff) return ''
  try {
    return String.fromCodePoint(code)
  } catch {
    return ''
  }
}

/**
 * Make lightly obfuscated references scannable. This is only used for matching,
 * never for display. HTML entities, percent-encoding, full-width characters,
 * zero-width characters and bracketed dots (`claim-hive[.]blog`) all normalise
 * back to the plain domain.
 */
export function decodeObfuscatedText (value) {
  return String(value ?? '')
    .replace(/&amp;/gi, '&')
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => decodeCodepoint(hex, 16))
    .replace(/&#([0-9]+);?/g, (_, decimal) => decodeCodepoint(decimal, 10))
    .replace(/&(?:period|dot|fullstop);/gi, '.')
    .replace(/&colon;/gi, ':')
    .replace(/&sol;/gi, '/')
    .replace(PERCENT_RUN, decodePercentRun)
    .normalize('NFKC')
    .replace(DOT_VARIANTS, '.')
    .replace(ZERO_WIDTH, '')
    .replace(DOT_OBFUSCATION, '.')
    .replace(/\s*\.\s*/g, '.')
}

/** Normalise one configured domain: no scheme, wildcard, path, port or trailing dot. */
export function normalizeBlockedDomain (value) {
  let raw = String(value ?? '').trim().toLowerCase()
  if (!raw) return ''
  raw = raw
    .replace(/^\*\.?/, '')
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[/?#]/, 1)[0]
    .replace(/:\d+$/, '')
    .replace(/\.$/, '')

  const labels = raw.split('.')
  if (labels.length < 2) return ''
  if (!labels.every(label => HOST_LABEL.test(label))) return ''
  return labels.join('.')
}

export function normalizeBlockedDomains (value) {
  const list = typeof value === 'string' ? [value] : Array.isArray(value) ? value : []
  const seen = new Set()
  const out = []
  for (const item of list) {
    const domain = normalizeBlockedDomain(item)
    if (!domain || seen.has(domain)) continue
    seen.add(domain)
    out.push(domain)
    if (out.length >= MAX_DOMAINS) break
  }
  return out
}

/**
 * Normalise one configured URL target to `host/path`: no scheme, query,
 * fragment or trailing slash. A path is required, because a bare host belongs
 * in BLOCKED_LINK_DOMAINS.
 */
export function normalizeBlockedUrl (value) {
  let raw = String(value ?? '').trim().toLowerCase()
  if (!raw) return ''
  raw = raw
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[?#]/, 1)[0]
    .replace(/\/+$/, '')
  const slash = raw.indexOf('/')
  const host = normalizeBlockedDomain(slash === -1 ? raw : raw.slice(0, slash))
  if (!host) return ''
  const path = slash === -1 ? '' : raw.slice(slash)
  if (!path || path === '/') return ''
  return host + path
}

export function normalizeBlockedUrls (value) {
  const list = typeof value === 'string' ? [value] : Array.isArray(value) ? value : []
  const seen = new Set()
  const out = []
  for (const item of list) {
    const target = normalizeBlockedUrl(item)
    if (!target || seen.has(target)) continue
    seen.add(target)
    out.push(target)
    if (out.length >= MAX_URL_TARGETS) break
  }
  return out
}

function domainsOrDefault (value) {
  return value === null || value === undefined
    ? BLOCKED_LINK_DOMAINS
    : normalizeBlockedDomains(value)
}

function urlsOrDefault (value) {
  return value === null || value === undefined
    ? BLOCKED_LINK_URLS
    : normalizeBlockedUrls(value)
}

function splitUrlTarget (target) {
  const slash = target.indexOf('/')
  return slash === -1
    ? { domain: target, path: '' }
    : { domain: target.slice(0, slash), path: target.slice(slash) }
}

function escapeRegExp (value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function patternFor (domain) {
  if (patternCache.has(domain)) return patternCache.get(domain)
  const escaped = escapeRegExp(domain)
  const labels = '(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)*'
  const pattern = new RegExp('(?:^|[^a-z0-9-])(' + labels + escaped + ')(?![a-z0-9-])', 'i')
  patternCache.set(domain, pattern)
  return pattern
}

function urlPatternFor (target) {
  if (urlPatternCache.has(target)) return urlPatternCache.get(target)
  const { domain, path } = splitUrlTarget(target)
  const labels = '(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)*'
  // Match the configured path and any deeper path, but not a lookalike
  // (`linktr.ee/hive.blogger`).
  const pattern = new RegExp(
    '(?:^|[^a-z0-9-])(' + labels + escapeRegExp(domain) + escapeRegExp(path) +
    ')(?=$|[/?#\\s"\'<>)\\]}.,;:!])(?!\\.[a-z0-9])',
    'i'
  )
  urlPatternCache.set(target, pattern)
  return pattern
}

function pathMatches (pathname, targetPath) {
  const path = String(pathname ?? '').toLowerCase().replace(/\/+$/, '')
  return path === targetPath || path.startsWith(targetPath + '/')
}

/** Return the configured domain when a hostname is that domain or a subdomain. */
export function isBlockedHostname (hostname, domains = BLOCKED_LINK_DOMAINS) {
  const host = String(hostname ?? '').trim().toLowerCase().replace(/\.$/, '')
  if (!host) return ''
  for (const domain of domainsOrDefault(domains)) {
    if (host === domain || host.endsWith('.' + domain)) return domain
  }
  return ''
}

/**
 * Find blocked references in raw post/comment text (markdown, HTML or plain
 * text). Returns one hit per blocked domain, with the full matched hostname so
 * the notice can name the rotating subdomain without exposing the URL.
 */
export function findBlockedLinks (value, domains = BLOCKED_LINK_DOMAINS, urls = BLOCKED_LINK_URLS) {
  const text = decodeObfuscatedText(value)
  if (!text) return []
  const hits = []
  for (const domain of domainsOrDefault(domains)) {
    const match = patternFor(domain).exec(text)
    if (!match) continue
    const host = String(match[1] || domain).toLowerCase().replace(/\.$/, '')
    hits.push({ domain, host })
    if (hits.length >= MAX_HITS) break
  }
  for (const target of urlsOrDefault(urls)) {
    if (hits.length >= MAX_HITS) break
    const match = urlPatternFor(target).exec(text)
    if (!match) continue
    const host = String(match[1] || target).toLowerCase().replace(/\.$/, '')
    hits.push({ domain: target, host })
  }
  return hits
}

/**
 * Resolve a link target (absolute, protocol-relative or relative text) to a
 * blocked domain, or to a `host/path` target when only one page is blocked.
 */
export function blockedDomainForUrl (value, domains = BLOCKED_LINK_DOMAINS, urls = BLOCKED_LINK_URLS) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  try {
    const url = new URL(raw, 'https://banksia.io/')
    const blocked = isBlockedHostname(url.hostname, domains)
    if (blocked) return blocked
    for (const target of urlsOrDefault(urls)) {
      const { domain, path } = splitUrlTarget(target)
      if (isBlockedHostname(url.hostname, [domain]) && pathMatches(url.pathname, path)) {
        return target
      }
    }
  } catch {
    // Fall through to the text scan for malformed/relative values.
    ignoreError()
  }
  const hit = findBlockedLinks(raw, domains, urls)[0]
  return hit ? hit.domain : ''
}

/**
 * Host a link opens when its text claims to be `hive.blog` but the destination
 * is somewhere else (`hive.blog` text pointing at `hive.blog.evil.example`).
 * Returns '' for honest links, internal/relative links and non-http(s) targets.
 */
export function hiveBlogImpersonation (href, text, base) {
  const raw = String(href ?? '').trim()
  if (!raw || !HIVE_BLOG_CLAIM.test(decodeObfuscatedText(text))) return ''

  let url
  let baseUrl
  try {
    baseUrl = new URL(base || 'https://banksia.io/')
    url = new URL(raw, baseUrl)
  } catch {
    return ''
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
  // Relative links resolve to the current site; they are not impersonation.
  if (url.origin === baseUrl.origin) return ''

  const host = url.hostname.toLowerCase().replace(/\.+$/, '')
  if (!host || host === 'hive.blog' || host.endsWith('.hive.blog')) return ''
  return host
}
