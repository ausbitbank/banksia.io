// Convert links from Hive frontends into frontend-agnostic relative paths.
//
// A Hive post lives at `/@author/permlink` on every Hive app. Authors paste
// post URLs from peakd.com, ecency.com, hive.blog and similar frontends; using
// a relative path keeps the link pointing at whichever app renders the post
// instead of hard-coding one frontend's origin.

import { BRAND } from '../config/brand'

const FRONTEND_HOSTS = Object.freeze(Array.from(new Set([
  'hive.blog',
  'peakd.com',
  'ecency.com',
  'ecency.app',
  'inleo.io',
  'leofinance.io',
  'actifit.io',
  'liketu.com',
  'travelfeed.io',
  'travelfeed.com',
  'dapplr.com',
  'openhive.network',
  'blog.openhive.network',
  String(BRAND.domain || '').toLowerCase().replace(/^www\./, ''),
  String(BRAND.legacyHost || '').toLowerCase().replace(/^www\./, '')
].filter(Boolean))))

const ACCOUNT_RE = /^@[a-z0-9][a-z0-9.-]{0,19}$/i
const PERMLINK_RE = /^[a-z0-9][a-z0-9-]*$/i
const MARKDOWN_LINK_RE = /\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/gi
const BARE_URL_RE = /https?:\/\/[^\s<>"')\]]+/gi
const TRAILING_PUNCTUATION_RE = /[.,;:!?]+$/

function normaliseHost (hostname) {
  return String(hostname || '').toLowerCase().replace(/^www\./, '')
}

/**
 * Return the frontend-agnostic relative path for a supported Hive frontend
 * URL, or an empty string when the URL is not a convertible Hive link.
 */
export function hiveRelativePath (value) {
  const raw = String(value || '').trim()
  if (!raw || !/^https?:\/\//i.test(raw)) return ''
  let url
  try {
    url = new URL(raw)
  } catch {
    return ''
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
  if (!FRONTEND_HOSTS.includes(normaliseHost(url.hostname))) return ''

  const hash = url.hash || ''
  const pathname = url.pathname || '/'
  if (pathname === '/') return '/' + hash

  const segments = pathname.split('/').filter(Boolean)
  if (!segments.length) return '/' + hash

  const atIndex = segments.findIndex(segment => segment.startsWith('@'))
  // Allow an optional category segment before `/@author`.
  if (atIndex === -1 || atIndex > 1) return ''
  const account = segments[atIndex]
  if (!ACCOUNT_RE.test(account)) return ''

  const rest = segments.slice(atIndex + 1)
  if (rest.length > 1) return ''
  if (rest.length === 1 && !PERMLINK_RE.test(rest[0])) return ''

  return '/' + [account, ...rest].join('/') + hash
}

function convertBareMatch (match) {
  let url = match
  let suffix = ''
  const trailing = match.match(TRAILING_PUNCTUATION_RE)
  if (trailing) {
    suffix = trailing[0]
    url = match.slice(0, -suffix.length)
  }
  const relative = hiveRelativePath(url)
  if (!relative) return match
  // A bare homepage URL reads badly as `[/](/)`; keep its original text.
  const label = relative === '/' ? url : relative
  return '[' + label + '](' + relative + ')' + suffix
}

/**
 * Convert Hive frontend URLs inside pasted Markdown or plain text.
 * Existing Markdown links keep their label; bare URLs become
 * `[relative-path](relative-path)` links.
 */
export function convertHiveLinksInText (value) {
  const source = String(value ?? '')
  if (!source || !/https?:\/\//i.test(source)) return source

  const withMarkdown = source.replace(MARKDOWN_LINK_RE, (match, label, url) => {
    const relative = hiveRelativePath(url)
    return relative ? '[' + label + '](' + relative + ')' : match
  })
  return withMarkdown.replace(BARE_URL_RE, convertBareMatch)
}

/**
 * Rewrite anchor hrefs inside pasted HTML from Hive frontends to relative
 * paths. Non-Hive anchors and the pasted link text stay untouched.
 */
export function convertHiveLinksInHtml (value) {
  const source = String(value ?? '')
  if (!source || typeof DOMParser === 'undefined') return source
  const doc = new DOMParser().parseFromString(source, 'text/html')
  let changed = false
  for (const anchor of doc.querySelectorAll('a[href]')) {
    const relative = hiveRelativePath(anchor.getAttribute('href'))
    if (!relative) continue
    anchor.setAttribute('href', relative)
    changed = true
  }
  return changed ? doc.body.innerHTML : source
}

/**
 * When the cursor sits inside a Markdown link destination (`[label](here)`),
 * return the destination range so a pasted URL replaces the whole URL instead
 * of nesting a second link inside it.
 */
export function markdownLinkDestinationRange (value, position) {
  const source = String(value ?? '')
  const cursor = Math.max(0, Math.min(source.length, Number(position) || 0))
  const before = source.slice(0, cursor)
  const open = before.lastIndexOf('](')
  if (open === -1) return null

  const destinationBefore = before.slice(open + 2)
  if (/[)\s]/.test(destinationBefore)) return null

  const close = source.indexOf(')', cursor)
  if (close === -1) return null
  if (/\s/.test(source.slice(cursor, close))) return null

  return { start: open + 2, end: close }
}
