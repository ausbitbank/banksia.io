#!/usr/bin/env node
// Banksia Embeds — read-only, server-rendered Hive cards + oEmbed 1.0.
//
// Public endpoints (loopback by default, proxied at /embed and /oembed):
//   GET /embed/v1/post/@author/permlink
//   GET /embed/v1/account/:account
//   GET /embed/v1/block/:blockNum
//   GET /embed/v1/market
//   GET /oembed?url=...
//   GET /health
//
// The service never signs, never queues or broadcasts a transaction, never
// reads Vault/private/draft data and never asks for a key. It talks only to
// the configured public Hive RPC endpoint, renders escaped HTML with no
// scripts, sets a strict CSP and sets no cookies.

import http from 'node:http'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { isValidAccountName } from '../../src/services/hive/hiveNames.js'

export const EMBED_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; form-action 'none'; frame-ancestors *"
export const DEFAULT_ORIGIN = 'https://api.hive.blog'
export const DEFAULT_PUBLIC_ORIGIN = 'https://banksia.io'
export const DEFAULT_TIMEOUT_MS = 8000
export const CACHE_TTL_MS = 60_000
export const MAX_CACHE_ENTRIES = 500
export const MAX_URL_LENGTH = 2048
export const MAX_QUERY_LENGTH = 1024
export const MAX_OEMBED_URL_LENGTH = 1024

export const CACHE_CONTROL = {
  post: 'public, max-age=300',
  account: 'public, max-age=300',
  block: 'public, max-age=600',
  market: 'public, max-age=60'
}

const OEMBED_HOSTS = new Set(['banksia.io', 'www.banksia.io', 'hive.blog', 'www.hive.blog'])
const PERMLINK_RE = /^[a-z0-9][a-z0-9-]{0,254}$/
const BLOCK_RE = /^[1-9][0-9]{0,9}$/
const TAG_RE = /^[a-z0-9][a-z0-9-]{0,31}$/
const MAX_BLOCK_NUM = 0xffffffff

// Thumbnails are loaded by the reader's browser, so only well-known Hive
// image hosts are allowed. A post image on an arbitrary host is omitted.
const IMAGE_HOSTS = new Set([
  'images.hive.blog',
  'files.peakd.com',
  'cdn.steemitimages.com',
  'steemitimages.com',
  'images.ecency.com',
  'i.imgur.com',
  'imgur.com',
  'ipfs.io',
  'gateway.ipfs.io',
  'cloudflare-ipfs.com',
  'dweb.link',
  'w3s.link',
  'gateway.pinata.cloud',
  'ipfs.ecency.com'
])
const IMAGE_HOST_SUFFIXES = ['hive.blog', 'peakd.com', 'ecency.com']

const EMBED_CSS = `
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;line-height:1.45;background:#f4f6f8;color:#1e2833}
body.embed-theme--dark{background:#0d1114;color:#e4eaed}
.embed-card{width:100%;max-width:720px;margin:0 auto;padding:1.25rem;background:#ffffff;border:1px solid #d8dee5;border-radius:12px;overflow:hidden}
.embed-theme--dark .embed-card{background:#151c21;border-color:#2a3942}
.embed-card.is-compact{padding:.85rem}
.embed-kicker{margin:0 0 .3rem;font-size:.68rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#5b6b7c}
.embed-theme--dark .embed-kicker{color:#9fb0bf}
.embed-title{margin:0 0 .4rem;font-size:1.15rem;line-height:1.25;word-break:break-word;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.embed-card.is-compact .embed-title{font-size:1.02rem}
.embed-byline,.embed-handle{margin:0 0 .45rem;font-size:.85rem;color:#4a5a6a}
.embed-theme--dark .embed-byline,.embed-theme--dark .embed-handle{color:#a8b8c5}
.embed-author{font-weight:600;color:#0b65c6}
.embed-theme--dark .embed-author{color:#81d4fa}
.embed-excerpt{margin:0 0 .75rem;font-size:.92rem;word-break:break-word;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.embed-card.is-compact .embed-excerpt{font-size:.84rem;margin-bottom:.55rem;-webkit-line-clamp:1}
.embed-meta{display:flex;flex-wrap:wrap;gap:.35rem .75rem;margin:0 0 .65rem;font-size:.8rem;color:#556575}
.embed-theme--dark .embed-meta{color:#a8b8c5}
.embed-image{display:block;width:100%;max-height:120px;object-fit:cover;margin:0 0 .75rem;border-radius:8px;background:#e9eef3}
.embed-card.is-compact .embed-image{max-height:80px;margin-bottom:.5rem}
.embed-theme--dark .embed-image{background:#1f2a32}
.embed-avatar{display:block;width:48px;height:48px;border-radius:50%;object-fit:cover;margin:0 0 .55rem;background:#e9eef3}
.embed-card.is-compact .embed-avatar{width:40px;height:40px;margin-bottom:.4rem}
.embed-theme--dark .embed-avatar{background:#1f2a32}
.embed-id{margin:0 0 .65rem;font-size:.78rem;color:#556575;word-break:break-all}
.embed-theme--dark .embed-id{color:#a8b8c5}
.embed-id code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.76rem}
.embed-footer{margin:.35rem 0 0;font-size:.8rem}
.embed-card a{color:#0b65c6;text-decoration:none;font-weight:600}
.embed-theme--dark .embed-card a{color:#81d4fa}
.embed-card a:hover,.embed-card a:focus{text-decoration:underline}
`

const UPSTREAM_ERRORS = {
  post: 'Could not load this post from Hive right now.',
  account: 'Could not load this account from Hive right now.',
  block: 'Could not load this block from Hive right now.',
  market: 'Could not load market data from Hive right now.'
}

const NOT_FOUND_MESSAGES = {
  post: 'This Hive post could not be found.',
  account: 'This Hive account could not be found.',
  block: 'This Hive block could not be found.',
  market: 'Market data is unavailable right now.'
}

const INVALID_MESSAGES = {
  invalid_encoding: 'The embed path could not be decoded.',
  invalid_path: 'The embed path is not complete.',
  invalid_author: 'The author must be a valid Hive account name.',
  invalid_account: 'The account must be a valid Hive account name.',
  invalid_permlink: 'The permlink is not valid.',
  invalid_block: 'The block number is not valid.'
}

class EmbedUpstreamError extends Error {
  constructor (code) {
    super(code || 'upstream_error')
    this.name = 'EmbedUpstreamError'
    this.code = code || 'upstream_error'
  }
}

class EmbedConfigError extends Error {
  constructor (message) {
    super(message)
    this.name = 'EmbedConfigError'
  }
}

function textValue (value) {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

export function escapeHtml (value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

// Convert HTML/Markdown-ish post content into a short single-line plain-text
// excerpt. No angle brackets survive, so the result is safe to interpolate
// after escapeHtml() and is also safe to show as plain text elsewhere.
export function plainExcerpt (value, maxLength = 220) {
  const limit = Number.isFinite(maxLength) ? Math.max(0, Math.floor(maxLength)) : 220
  if (limit === 0) return ''
  if (value === null || value === undefined) return ''

  let text = String(value)
  text = text.replace(/<!--[\s\S]*?-->/g, ' ')
  text = text.replace(/<(script|style|noscript|template|iframe|object|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
  text = text.replace(/<(script|style|noscript|template|iframe|object|svg)\b[^>]*>[\s\S]*$/gi, ' ')

  // Markdown images/links/code and list/heading markers.
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  text = text.replace(/```[\s\S]*?```/g, ' ')
  text = text.replace(/`([^`]*)`/g, '$1')
  text = text.replace(/^[ \t]{0,3}(?:#{1,6}|>+|[-*+]|\d+\.)[ \t]+/gm, ' ')

  // Strip tags, then decode common entities and strip any decoded tags.
  text = text.replace(/<\/?[a-z][a-z0-9:-]*(?:\s[^>]*)?\/?>/gi, ' ')
  text = text.replace(/<[^>]*>/g, ' ')
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
  text = text.replace(/<[^>]*>/g, ' ')
  text = text.replace(/[<>]/g, ' ')
  text = text.replace(/\p{Cc}/gu, ' ')
  text = text.replace(/\s+/g, ' ').trim()
  if (!text) return ''

  const chars = Array.from(text)
  if (chars.length <= limit) return text
  return chars.slice(0, Math.max(0, limit - 1)).join('').trimEnd() + '…'
}

export function isValidAccount (value) {
  if (typeof value !== 'string') return false
  return isValidAccountName(value) && !value.includes('--')
}

export function isValidPermlink (value) {
  if (typeof value !== 'string') return false
  return PERMLINK_RE.test(value) && !value.endsWith('-')
}

export function isValidBlockNum (value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 && value <= MAX_BLOCK_NUM
  }
  if (typeof value !== 'string' || !BLOCK_RE.test(value)) return false
  const number = Number(value)
  return Number.isSafeInteger(number) && number > 0 && number <= MAX_BLOCK_NUM
}

function isAllowedImageHost (hostname) {
  const host = String(hostname || '').toLowerCase()
  if (!host) return false
  if (IMAGE_HOSTS.has(host)) return true
  return IMAGE_HOST_SUFFIXES.some(suffix => host.endsWith('.' + suffix))
}

export function safeImageUrl (value) {
  if (typeof value !== 'string') return ''
  const raw = value.trim()
  if (!raw || raw.length > 1024) return ''
  if (/[\p{Cc}"'<>`\\]/u.test(raw)) return ''
  let url
  try {
    url = new URL(raw)
  } catch {
    return ''
  }
  if (url.protocol !== 'https:') return ''
  if (url.username || url.password) return ''
  if (url.port) return ''
  if (!isAllowedImageHost(url.hostname)) return ''
  return url.href
}

function decodePathSegment (value) {
  return decodeURIComponent(value)
}

// Returns null when the path is not under /embed/, an { ok: false } result
// for malformed embed routes, and { ok: true, type, ... } for a valid target.
export function parseEmbedPath (pathname) {
  if (typeof pathname !== 'string') return null
  let path = pathname.split('?')[0].split('#')[0]
  if (!path.startsWith('/embed/')) return null
  while (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1)
  const rawSegments = path.split('/').slice(1)
  if (rawSegments.length < 3 || rawSegments[0] !== 'embed') return null

  let segments
  try {
    segments = rawSegments.map(decodePathSegment)
  } catch {
    return { ok: false, status: 400, error: 'invalid_encoding' }
  }
  if (segments[0] !== 'embed' || segments[1] !== 'v1') return null

  const type = segments[2]
  if (type === 'market') {
    if (segments.length !== 3) return { ok: false, status: 400, error: 'invalid_path' }
    return { ok: true, type: 'market' }
  }

  if (type === 'post') {
    if (segments.length !== 5) return { ok: false, status: 400, error: 'invalid_path' }
    const authorRaw = segments[3].startsWith('@') ? segments[3].slice(1) : segments[3]
    const permlink = segments[4]
    if (!isValidAccount(authorRaw)) return { ok: false, status: 400, error: 'invalid_author' }
    if (!isValidPermlink(permlink)) return { ok: false, status: 400, error: 'invalid_permlink' }
    return { ok: true, type: 'post', author: authorRaw, permlink }
  }

  if (type === 'account') {
    if (segments.length !== 4) return { ok: false, status: 400, error: 'invalid_path' }
    const account = segments[3].startsWith('@') ? segments[3].slice(1) : segments[3]
    if (!isValidAccount(account)) return { ok: false, status: 400, error: 'invalid_account' }
    return { ok: true, type: 'account', account }
  }

  if (type === 'block') {
    if (segments.length !== 4) return { ok: false, status: 400, error: 'invalid_path' }
    const block = segments[3]
    if (!isValidBlockNum(block)) return { ok: false, status: 400, error: 'invalid_block' }
    return { ok: true, type: 'block', blockNum: Number(block) }
  }

  return null
}

// Parse a canonical Banksia/Hive URL for oEmbed. Public Hive post, account
// and block URLs only; everything else is unsupported (404 JSON).
export function parseOEmbedSourceUrl (value) {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw || raw.length > MAX_OEMBED_URL_LENGTH) return { ok: false }
  let url
  try {
    url = new URL(raw)
  } catch {
    return { ok: false }
  }
  if (url.protocol !== 'https:') return { ok: false }
  if (url.username || url.password || url.port) return { ok: false }
  if (!OEMBED_HOSTS.has(url.hostname.toLowerCase())) return { ok: false }

  const rawSegments = url.pathname.split('/').slice(1)
  while (rawSegments.length && rawSegments[rawSegments.length - 1] === '') rawSegments.pop()
  let segments
  try {
    segments = rawSegments.map(decodePathSegment)
  } catch {
    return { ok: false }
  }

  if (segments.length >= 4 && segments[0] === 'embed' && segments[1] === 'v1') {
    const embedTarget = parseEmbedPath('/' + segments.join('/'))
    if (embedTarget && embedTarget.ok && embedTarget.type !== 'market') return embedTarget
    if (embedTarget && embedTarget.type === 'market') return { ok: false }
  }

  if (segments.length === 2 && segments[0] === 'account' && segments[1].startsWith('@')) {
    const account = segments[1].slice(1)
    if (!isValidAccount(account)) return { ok: false }
    return { ok: true, type: 'account', account }
  }

  if (segments.length === 1) {
    if (!segments[0].startsWith('@')) return { ok: false }
    const account = segments[0].slice(1)
    if (!isValidAccount(account)) return { ok: false }
    return { ok: true, type: 'account', account }
  }

  if (segments.length === 2) {
    if (segments[0].startsWith('@')) {
      const author = segments[0].slice(1)
      const permlink = segments[1]
      if (!isValidAccount(author) || !isValidPermlink(permlink)) return { ok: false }
      return { ok: true, type: 'post', author, permlink }
    }
    if (segments[0] === 'b' || segments[0] === 'block') {
      if (!isValidBlockNum(segments[1])) return { ok: false }
      return { ok: true, type: 'block', blockNum: Number(segments[1]) }
    }
    return { ok: false }
  }

  if (segments.length === 3) {
    const [tag, authorPart, permlink] = segments
    if (!TAG_RE.test(tag) || !authorPart.startsWith('@')) return { ok: false }
    const author = authorPart.slice(1)
    if (!isValidAccount(author) || !isValidPermlink(permlink)) return { ok: false }
    return { ok: true, type: 'post', author, permlink }
  }

  return { ok: false }
}

function normalizeRpcEndpoint (origin) {
  const raw = typeof origin === 'string' ? origin.trim().replace(/\/+$/, '') : ''
  if (!raw) throw new EmbedConfigError('RPC origin is empty')
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new EmbedConfigError('RPC origin is not a URL')
  }
  const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1'
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new EmbedConfigError('RPC origin must be an https URL')
  }
  if (url.username || url.password) throw new EmbedConfigError('RPC origin must not contain credentials')
  const path = url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, '')
  return url.origin + path
}

function normalizePublicOrigin (value) {
  if (typeof value !== 'string' || !value.trim()) return DEFAULT_PUBLIC_ORIGIN
  try {
    const url = new URL(value.trim())
    const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1'
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) return DEFAULT_PUBLIC_ORIGIN
    if (url.username || url.password) return DEFAULT_PUBLIC_ORIGIN
    return url.origin
  } catch {
    return DEFAULT_PUBLIC_ORIGIN
  }
}

function normalizeTheme (value) {
  return value === 'dark' ? 'dark' : 'light'
}

function isCompactFlag (value) {
  return value === '1' || value === 'true'
}

function parseJsonObject (value) {
  if (!value) return null
  if (typeof value === 'object' && !Array.isArray(value)) return value
  if (typeof value !== 'string') return null
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function accountProfile (account) {
  if (!account || typeof account !== 'object') return {}
  const posting = parseJsonObject(account.posting_json_metadata)
  const json = parseJsonObject(account.json_metadata)
  const direct = account.profile && typeof account.profile === 'object' ? account.profile : {}
  const fromPosting = posting && posting.profile && typeof posting.profile === 'object' ? posting.profile : {}
  const fromJson = json && json.profile && typeof json.profile === 'object' ? json.profile : {}
  const topLevel = json && (json.name || json.about || json.profile_image) ? json : {}
  return { ...topLevel, ...direct, ...fromJson, ...fromPosting }
}

function simpleReputation (value) {
  let number
  if (typeof value === 'number') number = value
  else if (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim())) number = Number(value)
  else return ''
  if (!Number.isFinite(number) || Math.abs(number) > 100) return ''
  return String(Math.round(number * 10) / 10)
}

function parseTimestamp (value) {
  let text = typeof value === 'string' ? value.trim() : ''
  if (!text) return null
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(text)) text += 'Z'
  const date = new Date(text)
  if (Number.isNaN(date.getTime())) return null
  const iso = date.toISOString()
  return { iso, label: iso.slice(0, 10) }
}

function payoutLabel (post) {
  if (!post || typeof post !== 'object') return ''
  const candidates = [
    post.payout,
    post.pending_payout_value,
    post.total_payout_value,
    post.pending_payout,
    post.total_payout
  ]
  let zero = ''
  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined) continue
    let amount
    let unit = 'HBD'
    if (typeof candidate === 'number') {
      if (!Number.isFinite(candidate)) continue
      amount = candidate
    } else if (typeof candidate === 'string') {
      const match = candidate.trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*(HBD|HIVE)?$/i)
      if (!match) continue
      amount = Number(match[1])
      if (match[2]) unit = match[2].toUpperCase()
    } else {
      continue
    }
    if (!Number.isFinite(amount) || amount < 0) continue
    const trimmed = Number(amount.toFixed(3)).toString()
    const label = trimmed + ' ' + unit
    if (amount > 0) return label
    if (!zero) zero = label
  }
  return zero
}

function firstPostImage (post) {
  if (!post || typeof post !== 'object') return ''
  const candidates = []
  const push = value => {
    if (typeof value === 'string' && value.trim()) candidates.push(value.trim())
    else if (Array.isArray(value)) {
      for (const item of value) if (typeof item === 'string' && item.trim()) candidates.push(item.trim())
    }
  }
  const metadata = parseJsonObject(post.json_metadata)
  if (metadata) {
    push(metadata.image)
    push(metadata.images)
    push(metadata.thumbnail)
  }
  push(post.image)
  push(post.thumbnail)
  for (const candidate of candidates) {
    const safe = safeImageUrl(candidate)
    if (safe) return safe
  }
  return ''
}

function formatTickerNumber (value, digits = 4) {
  let number
  if (typeof value === 'number') number = value
  else if (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim())) number = Number(value)
  else return ''
  if (!Number.isFinite(number)) return ''
  const fixed = number.toFixed(digits)
  if (!fixed.includes('.')) return fixed
  return fixed.replace(/0+$/, '').replace(/\.$/, '')
}

function formatTickerChange (value) {
  let number
  if (typeof value === 'number') number = value
  else if (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim())) number = Number(value)
  else return ''
  if (!Number.isFinite(number)) return ''
  const sign = number > 0 ? '+' : number < 0 ? '-' : ''
  return sign + Math.abs(number).toFixed(2) + '%'
}

function hasMarketData (ticker) {
  if (!ticker || typeof ticker !== 'object') return false
  return Boolean(
    formatTickerNumber(ticker.latest) ||
    formatTickerChange(ticker.percent_change) ||
    formatTickerNumber(ticker.lowest_ask) ||
    formatTickerNumber(ticker.highest_bid) ||
    formatTickerNumber(ticker.volume, 2)
  )
}

function transactionCount (block) {
  if (!block || typeof block !== 'object') return null
  if (Array.isArray(block.transactions)) return block.transactions.length
  if (Array.isArray(block.transaction_ids)) return block.transaction_ids.length
  if (Number.isInteger(block.transaction_count) && block.transaction_count >= 0) return block.transaction_count
  return null
}

function renderDocument ({ type, title, theme, compact, body }) {
  const themeClass = theme === 'dark' ? 'embed-theme--dark' : 'embed-theme--light'
  const compactClass = compact ? ' is-compact' : ''
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(title)}</title>
<style>${EMBED_CSS}</style>
</head>
<body class="embed-theme ${themeClass}">
<main class="embed-card${compactClass}" data-embed-type="${escapeHtml(type)}">
${body}
</main>
</body>
</html>`
}

function renderErrorCard ({ status = 500, title = 'Unavailable', message = 'This embed is unavailable right now.', theme = 'light' } = {}) {
  const safeTitle = plainExcerpt(title, 80) || 'Unavailable'
  const safeMessage = plainExcerpt(message, 200) || 'This embed is unavailable right now.'
  const body = `<p class="embed-kicker">Banksia embed</p>
<h1 class="embed-title">${escapeHtml(safeTitle)}</h1>
<p class="embed-excerpt">${escapeHtml(safeMessage)}</p>
<p class="embed-meta"><span>Status ${escapeHtml(String(Number.isInteger(status) ? status : 500))}</span></p>`
  return renderDocument({
    type: 'error',
    title: safeTitle + ' — Banksia embed',
    theme: normalizeTheme(theme),
    compact: false,
    body
  })
}

export function renderPostEmbed (post, options = {}) {
  const raw = post && typeof post === 'object' ? post : {}
  const theme = normalizeTheme(options.theme)
  const compact = Boolean(options.compact)
  const publicBase = normalizePublicOrigin(options.publicOrigin)

  const authorRaw = typeof raw.author === 'string' ? raw.author : ''
  const permlinkRaw = typeof raw.permlink === 'string' ? raw.permlink : ''
  const title = plainExcerpt(textValue(raw.title), 200) || plainExcerpt(permlinkRaw, 200) || 'Untitled post'
  const authorDisplay = plainExcerpt(authorRaw.replace(/^@/, ''), 64)
  const bodyText = typeof raw.body === 'string' ? raw.body : typeof raw.excerpt === 'string' ? raw.excerpt : ''
  const excerpt = plainExcerpt(bodyText, compact ? 100 : 220)
  const timestamp = parseTimestamp(raw.created ?? raw.created_at ?? raw.timestamp)
  const payout = payoutLabel(raw)
  const image = firstPostImage(raw)

  const canonical = isValidAccount(authorRaw) && isValidPermlink(permlinkRaw)
    ? publicBase + '/@' + authorRaw + '/' + permlinkRaw
    : ''

  const parts = []
  if (image) {
    parts.push(`<img class="embed-image" src="${escapeHtml(image)}" alt="${escapeHtml(title)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`)
  }
  parts.push('<p class="embed-kicker">Hive post</p>')
  parts.push(`<h1 class="embed-title">${escapeHtml(title)}</h1>`)
  if (authorDisplay) {
    parts.push(`<p class="embed-byline">by <span class="embed-author">@${escapeHtml(authorDisplay)}</span></p>`)
  }
  if (excerpt) parts.push(`<p class="embed-excerpt">${escapeHtml(excerpt)}</p>`)

  const meta = []
  if (timestamp) {
    meta.push(`<time datetime="${escapeHtml(timestamp.iso)}">${escapeHtml(timestamp.label)}</time>`)
  }
  if (payout) meta.push(`<span>${escapeHtml(payout)}</span>`)
  if (meta.length) parts.push(`<div class="embed-meta">${meta.join('')}</div>`)

  if (canonical) {
    parts.push(`<p class="embed-footer"><a href="${escapeHtml(canonical)}" target="_blank" rel="noopener noreferrer">View on Banksia</a></p>`)
  }

  return renderDocument({
    type: 'post',
    title: title + ' — Banksia embed',
    theme,
    compact,
    body: parts.join('\n')
  })
}

export function renderAccountEmbed (account, options = {}) {
  const raw = account && typeof account === 'object' ? account : {}
  const theme = normalizeTheme(options.theme)
  const compact = Boolean(options.compact)
  const publicBase = normalizePublicOrigin(options.publicOrigin)

  const profile = accountProfile(raw)
  const handleRaw = typeof raw.name === 'string' ? raw.name : typeof raw.account === 'string' ? raw.account : ''
  const handle = plainExcerpt(handleRaw.replace(/^@/, ''), 64)
  const displayName = plainExcerpt(textValue(profile.name), 80) || handle || 'Hive account'
  const about = plainExcerpt(
    textValue(profile.about) || textValue(profile.description) || textValue(raw.about),
    compact ? 100 : 180
  )
  const avatar = safeImageUrl(
    textValue(profile.profile_image) ||
    textValue(profile.avatar) ||
    textValue(raw.profile_image) ||
    textValue(raw.avatar)
  )
  const reputation = simpleReputation(raw.reputation ?? profile.reputation)
  const canonical = isValidAccount(handleRaw) ? publicBase + '/@' + handleRaw : ''

  const parts = []
  if (avatar) {
    parts.push(`<img class="embed-avatar" src="${escapeHtml(avatar)}" alt="${escapeHtml(displayName)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`)
  }
  parts.push('<p class="embed-kicker">Hive account</p>')
  parts.push(`<h1 class="embed-title">${escapeHtml(displayName)}</h1>`)
  if (handle) parts.push(`<p class="embed-handle">@${escapeHtml(handle)}</p>`)
  if (about) parts.push(`<p class="embed-excerpt">${escapeHtml(about)}</p>`)

  const meta = []
  if (reputation) meta.push(`<span>Reputation ${escapeHtml(reputation)}</span>`)
  if (meta.length) parts.push(`<div class="embed-meta">${meta.join('')}</div>`)

  if (canonical) {
    parts.push(`<p class="embed-footer"><a href="${escapeHtml(canonical)}" target="_blank" rel="noopener noreferrer">View on Banksia</a></p>`)
  }

  return renderDocument({
    type: 'account',
    title: displayName + ' — Banksia embed',
    theme,
    compact,
    body: parts.join('\n')
  })
}

export function renderBlockEmbed (block, options = {}) {
  const raw = block && typeof block === 'object' ? block : {}
  const theme = normalizeTheme(options.theme)
  const compact = Boolean(options.compact)
  const publicBase = normalizePublicOrigin(options.publicOrigin)

  const blockNumRaw = raw.block_num ?? raw.blockNum ?? options.blockNum
  const hasBlockNum = isValidBlockNum(blockNumRaw)
  const blockNum = hasBlockNum ? Number(blockNumRaw) : null
  const heading = blockNum !== null ? 'Block #' + blockNum : 'Hive block'
  const timestamp = parseTimestamp(raw.timestamp)
  const witness = plainExcerpt(textValue(raw.witness), 64).replace(/^@/, '')
  const blockId = plainExcerpt(textValue(raw.block_id), 80)
  const txCount = transactionCount(raw)
  const canonical = blockNum !== null ? publicBase + '/b/' + blockNum : ''

  const parts = []
  parts.push('<p class="embed-kicker">Hive block</p>')
  parts.push(`<h1 class="embed-title">${escapeHtml(heading)}</h1>`)

  const meta = []
  if (timestamp) meta.push(`<time datetime="${escapeHtml(timestamp.iso)}">${escapeHtml(timestamp.label)}</time>`)
  if (witness) meta.push(`<span>Witness @${escapeHtml(witness)}</span>`)
  if (txCount !== null) meta.push(`<span>${escapeHtml(String(txCount))} ${txCount === 1 ? 'transaction' : 'transactions'}</span>`)
  if (meta.length) parts.push(`<div class="embed-meta">${meta.join('')}</div>`)

  if (blockId) parts.push(`<p class="embed-id">Block ID <code>${escapeHtml(blockId)}</code></p>`)

  if (canonical) {
    parts.push(`<p class="embed-footer"><a href="${escapeHtml(canonical)}" target="_blank" rel="noopener noreferrer">View on Banksia</a></p>`)
  }

  return renderDocument({
    type: 'block',
    title: heading + ' — Banksia embed',
    theme,
    compact,
    body: parts.join('\n')
  })
}

export function renderMarketEmbed (ticker, options = {}) {
  const raw = ticker && typeof ticker === 'object' ? ticker : {}
  const theme = normalizeTheme(options.theme)
  const compact = Boolean(options.compact)
  const publicBase = normalizePublicOrigin(options.publicOrigin)
  const heading = 'HIVE / HBD market'

  const latest = formatTickerNumber(raw.latest)
  const change = formatTickerChange(raw.percent_change)
  const lowestAsk = formatTickerNumber(raw.lowest_ask)
  const highestBid = formatTickerNumber(raw.highest_bid)
  const volume = formatTickerNumber(raw.volume, 2)

  const parts = []
  parts.push('<p class="embed-kicker">Hive market</p>')
  parts.push(`<h1 class="embed-title">${escapeHtml(heading)}</h1>`)

  const meta = []
  if (latest) meta.push(`<span>Latest ${escapeHtml(latest)}</span>`)
  if (change) meta.push(`<span>24h ${escapeHtml(change)}</span>`)
  if (lowestAsk) meta.push(`<span>Lowest ask ${escapeHtml(lowestAsk)}</span>`)
  if (highestBid) meta.push(`<span>Highest bid ${escapeHtml(highestBid)}</span>`)
  if (volume) meta.push(`<span>Volume ${escapeHtml(volume)}</span>`)
  if (meta.length) parts.push(`<div class="embed-meta">${meta.join('')}</div>`)

  parts.push(`<p class="embed-footer"><a href="${escapeHtml(publicBase + '/market')}" target="_blank" rel="noopener noreferrer">View on Banksia</a></p>`)

  return renderDocument({
    type: 'market',
    title: heading + ' — Banksia embed',
    theme,
    compact,
    body: parts.join('\n')
  })
}

export function renderOEmbed (target, options = {}) {
  if (!target || typeof target !== 'object' || target.ok === false) return null
  const publicBase = normalizePublicOrigin(options.publicOrigin)
  const themeOption = options.theme === 'dark' || options.theme === 'light' ? options.theme : ''
  const compact = Boolean(options.compact)

  let path
  let title
  let authorName
  let authorUrl
  let dimensions

  if (target.type === 'post') {
    if (!isValidAccount(target.author) || !isValidPermlink(target.permlink)) return null
    path = '/embed/v1/post/@' + target.author + '/' + target.permlink
    title = 'Post by @' + target.author
    authorName = target.author
    authorUrl = publicBase + '/@' + target.author
    dimensions = compact ? [420, 300] : [480, 400]
  } else if (target.type === 'account') {
    if (!isValidAccount(target.account)) return null
    path = '/embed/v1/account/' + target.account
    title = '@' + target.account + ' on Hive'
    authorName = target.account
    authorUrl = publicBase + '/@' + target.account
    dimensions = compact ? [380, 260] : [420, 320]
  } else if (target.type === 'block') {
    if (!isValidBlockNum(target.blockNum)) return null
    path = '/embed/v1/block/' + Number(target.blockNum)
    title = 'Hive block ' + Number(target.blockNum)
    authorName = 'Hive'
    authorUrl = publicBase + '/b/' + Number(target.blockNum)
    dimensions = compact ? [380, 180] : [420, 200]
  } else {
    return null
  }

  const params = []
  if (themeOption) params.push('theme=' + themeOption)
  if (compact) params.push('compact=1')
  const src = publicBase + path + (params.length ? '?' + params.join('&') : '')

  let [width, height] = dimensions
  const maxWidth = Number(options.maxWidth)
  if (Number.isFinite(maxWidth) && maxWidth > 0 && maxWidth < width) {
    width = Math.max(120, Math.round(maxWidth))
    height = Math.max(90, Math.round(height * width / dimensions[0]))
  }
  const maxHeight = Number(options.maxHeight)
  if (Number.isFinite(maxHeight) && maxHeight > 0 && maxHeight < height) {
    height = Math.max(90, Math.round(maxHeight))
    width = Math.min(width, Math.max(120, Math.round(width * height / dimensions[1])))
  }

  const iframeTitle = title
  const html = `<iframe src="${escapeHtml(src)}" width="${width}" height="${height}" loading="lazy" title="${escapeHtml(iframeTitle)}" referrerpolicy="no-referrer" style="border:0;max-width:100%"></iframe>`

  const payload = {
    type: 'rich',
    version: '1.0',
    provider_name: 'Banksia',
    provider_url: publicBase,
    title,
    author_name: authorName,
    author_url: authorUrl,
    html,
    width,
    height
  }
  return payload
}

function makeEtag (body) {
  const digest = createHash('sha256').update(body).digest('hex').slice(0, 32)
  return '"' + digest + '"'
}

function etagMatches (header, etag) {
  if (!header || !etag) return false
  const values = String(Array.isArray(header) ? header.join(',') : header)
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
  return values.some(value => {
    if (value === '*') return true
    const normalized = value.startsWith('W/') ? value.slice(2) : value
    return normalized === etag
  })
}

function getHeader (headers, name) {
  if (!headers) return ''
  if (typeof headers.get === 'function') return headers.get(name) || ''
  const target = name.toLowerCase()
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === target) return headers[key]
  }
  return ''
}

function htmlResult (status, body, { cacheControl = '', etag = false } = {}) {
  const headers = {
    'content-type': 'text/html; charset=utf-8',
    'content-length': String(Buffer.byteLength(body)),
    'cache-control': cacheControl || 'no-store',
    'content-security-policy': EMBED_CSP,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer'
  }
  if (etag) headers.etag = makeEtag(body)
  return { status, headers, body }
}

function jsonResult (status, value, extraHeaders = {}) {
  const body = JSON.stringify(value)
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(Buffer.byteLength(body)),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    ...extraHeaders
  }
  return { status, headers, body }
}

function htmlErrorResult (status, title, message, theme = 'light') {
  const body = renderErrorCard({ status, title, message, theme })
  return htmlResult(status, body)
}

function finalizeResult (result, method, requestHeaders) {
  if (
    result.status === 200 &&
    result.headers &&
    result.headers.etag &&
    etagMatches(getHeader(requestHeaders, 'if-none-match'), result.headers.etag)
  ) {
    const headers = { ...result.headers }
    delete headers['content-length']
    return { status: 304, headers, body: '' }
  }
  if (method === 'HEAD' && result.body) {
    return { ...result, body: '' }
  }
  return result
}

async function fetchTimed (fetchImpl, url, init, timeoutMs) {
  if (typeof fetchImpl !== 'function') throw new EmbedConfigError('fetch is not available')
  const controller = new AbortController()
  const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS
  let timer = null
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        try {
          controller.abort()
        } catch {}
        reject(new EmbedUpstreamError('timeout'))
      }, limit)
    })
    return await Promise.race([
      fetchImpl(url, { ...init, signal: controller.signal }),
      timeout
    ])
  } finally {
    clearTimeout(timer)
  }
}

function createRpcClient ({ fetchImpl, endpoint, timeoutMs }) {
  return async function rpc (method, params) {
    const response = await fetchTimed(fetchImpl, endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'user-agent': 'banksia-embeds/1 (+https://banksia.io)'
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    }, timeoutMs)
    if (!response || typeof response !== 'object') throw new EmbedUpstreamError('invalid_response')
    if (response.ok === false || (typeof response.status === 'number' && response.status >= 400)) {
      throw new EmbedUpstreamError('http_error')
    }
    let payload
    try {
      payload = await response.json()
    } catch {
      throw new EmbedUpstreamError('invalid_json')
    }
    if (!payload || typeof payload !== 'object') throw new EmbedUpstreamError('invalid_payload')
    if (payload.error) {
      const error = new EmbedUpstreamError('rpc_error')
      error.rpcError = payload.error
      throw error
    }
    if (!Object.prototype.hasOwnProperty.call(payload, 'result')) throw new EmbedUpstreamError('missing_result')
    return payload.result
  }
}

function cacheGet (cache, key, at) {
  if (!cache || typeof cache.get !== 'function') return undefined
  const hit = cache.get(key)
  if (!hit) return undefined
  if (!Number.isFinite(hit.expiresAt) || hit.expiresAt <= at) {
    if (typeof cache.delete === 'function') cache.delete(key)
    return undefined
  }
  return hit.value
}

function cacheSet (cache, key, value, at) {
  if (!cache || typeof cache.set !== 'function') return
  if (cache.size >= MAX_CACHE_ENTRIES && typeof cache.entries === 'function' && typeof cache.delete === 'function') {
    const expired = []
    for (const [entryKey, entry] of cache.entries()) {
      if (!entry || !Number.isFinite(entry.expiresAt) || entry.expiresAt <= at) expired.push(entryKey)
    }
    for (const entryKey of expired) cache.delete(entryKey)
    while (cache.size >= MAX_CACHE_ENTRIES) {
      if (typeof cache.keys !== 'function') break
      const first = cache.keys().next()
      if (first.done) break
      cache.delete(first.value)
    }
  }
  cache.set(key, { value, expiresAt: at + CACHE_TTL_MS })
}

async function loadCached (cache, key, now, loader) {
  const at = now()
  const cached = cacheGet(cache, key, at)
  if (cached !== undefined) return cached
  const value = await loader()
  cacheSet(cache, key, value, at)
  return value
}

function isMissingPostRpcError (rpcError) {
  if (!rpcError || typeof rpcError !== 'object') return false
  const extension = rpcError.data && typeof rpcError.data === 'object' ? rpcError.data.extension : null
  const message = String(
    (extension && typeof extension === 'object' && extension.assertion_expression) ||
    rpcError.message ||
    ''
  )
  return /post\b.*\bdoes not exist/i.test(message)
}

async function loadPost (rpc, target) {
  let result
  try {
    result = await rpc('bridge.get_post', { author: target.author, permlink: target.permlink, observer: '' })
  } catch (error) {
    if (error instanceof EmbedUpstreamError && isMissingPostRpcError(error.rpcError)) return null
    throw error
  }
  if (result === null || result === undefined) return null
  if (typeof result !== 'object' || Array.isArray(result)) throw new EmbedUpstreamError('invalid_post')
  if (!result.author && !result.permlink && !result.title && !result.body && !result.created) return null
  return { ...result, author: target.author, permlink: target.permlink }
}

async function loadAccount (rpc, target) {
  const result = await rpc('condenser_api.get_accounts', [[target.account]])
  if (result === null || result === undefined) return null
  if (!Array.isArray(result)) throw new EmbedUpstreamError('invalid_account')
  const account = result[0]
  if (!account) return null
  if (typeof account !== 'object' || Array.isArray(account)) throw new EmbedUpstreamError('invalid_account')
  return { ...account, name: target.account }
}

async function loadBlock (rpc, target) {
  const result = await rpc('condenser_api.get_block', [target.blockNum])
  if (result === null || result === undefined) return null
  if (typeof result !== 'object' || Array.isArray(result)) throw new EmbedUpstreamError('invalid_block')
  if (!result.timestamp && !result.witness && !result.block_id && result.transactions === undefined && result.transaction_ids === undefined) {
    return null
  }
  return { ...result, block_num: target.blockNum }
}

async function loadMarket (rpc) {
  const result = await rpc('condenser_api.get_ticker', [])
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new EmbedUpstreamError('invalid_ticker')
  }
  if (!hasMarketData(result)) throw new EmbedUpstreamError('empty_ticker')
  return result
}

function buildRuntime (deps = {}) {
  const fetchImpl = typeof deps.fetchImpl === 'function' ? deps.fetchImpl : globalThis.fetch
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now()
  let endpoint
  try {
    endpoint = normalizeRpcEndpoint(deps.origin ?? DEFAULT_ORIGIN)
  } catch {
    endpoint = ''
  }
  const timeoutMs = Number.isFinite(deps.timeoutMs) && deps.timeoutMs > 0 ? deps.timeoutMs : DEFAULT_TIMEOUT_MS
  return {
    fetchImpl,
    cache: deps.cache,
    now,
    endpoint,
    timeoutMs,
    publicOrigin: normalizePublicOrigin(deps.publicOrigin)
  }
}

async function routeEmbed (url, runtime, headers) {
  const theme = normalizeTheme(url.searchParams.get('theme'))
  const compact = isCompactFlag(url.searchParams.get('compact'))
  const target = parseEmbedPath(url.pathname)

  if (!target) {
    return htmlErrorResult(404, 'Not found', 'This embed route does not exist.', theme)
  }
  if (!target.ok) {
    const status = target.status || 400
    const message = INVALID_MESSAGES[target.error] || 'This embed request is not valid.'
    return htmlErrorResult(status, status === 400 ? 'Invalid embed' : 'Not found', message, theme)
  }

  if (!runtime.endpoint || typeof runtime.fetchImpl !== 'function') {
    return htmlErrorResult(500, 'Unavailable', 'The embed service is not configured correctly.', theme)
  }

  const rpc = createRpcClient({
    fetchImpl: runtime.fetchImpl,
    endpoint: runtime.endpoint,
    timeoutMs: runtime.timeoutMs
  })
  const renderOptions = {
    theme,
    compact,
    publicOrigin: runtime.publicOrigin
  }

  try {
    let body

    if (target.type === 'post') {
      const key = 'post:' + target.author + '/' + target.permlink
      const post = await loadCached(runtime.cache, key, runtime.now, () => loadPost(rpc, target))
      if (!post) {
        return htmlErrorResult(404, 'Not found', NOT_FOUND_MESSAGES.post, theme)
      }
      body = renderPostEmbed(post, renderOptions)
    } else if (target.type === 'account') {
      const key = 'account:' + target.account
      const account = await loadCached(runtime.cache, key, runtime.now, () => loadAccount(rpc, target))
      if (!account) {
        return htmlErrorResult(404, 'Not found', NOT_FOUND_MESSAGES.account, theme)
      }
      body = renderAccountEmbed(account, renderOptions)
    } else if (target.type === 'block') {
      const key = 'block:' + target.blockNum
      const block = await loadCached(runtime.cache, key, runtime.now, () => loadBlock(rpc, target))
      if (!block) {
        return htmlErrorResult(404, 'Not found', NOT_FOUND_MESSAGES.block, theme)
      }
      body = renderBlockEmbed(block, { ...renderOptions, blockNum: target.blockNum })
    } else {
      const ticker = await loadCached(runtime.cache, 'market', runtime.now, () => loadMarket(rpc))
      body = renderMarketEmbed(ticker, renderOptions)
    }

    const result = htmlResult(200, body, {
      cacheControl: CACHE_CONTROL[target.type] || 'public, max-age=300',
      etag: true
    })
    return finalizeResult(result, 'GET', headers)
  } catch (error) {
    if (error instanceof EmbedConfigError) {
      return htmlErrorResult(500, 'Unavailable', 'The embed service is not configured correctly.', theme)
    }
    return htmlErrorResult(502, 'Unavailable', UPSTREAM_ERRORS[target.type] || 'Could not load this embed right now.', theme)
  }
}

function parseDimension (value) {
  if (typeof value !== 'string' || !/^[0-9]{1,4}$/.test(value.trim())) return 0
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return 0
  return Math.min(1600, number)
}

function parseOEmbedSourceOptions (value) {
  try {
    const source = new URL(String(value || '').trim())
    return {
      theme: source.searchParams.get('theme'),
      compact: source.searchParams.get('compact')
    }
  } catch {
    return { theme: null, compact: null }
  }
}

function routeOEmbed (url, runtime) {
  const cors = { 'access-control-allow-origin': '*' }
  const urlParam = url.searchParams.get('url')
  if (urlParam === null || !urlParam.trim()) {
    return jsonResult(400, { error: 'missing_url' }, { ...cors, 'cache-control': 'no-store' })
  }
  if (urlParam.length > MAX_OEMBED_URL_LENGTH) {
    return jsonResult(414, { error: 'url_too_long' }, { ...cors, 'cache-control': 'no-store' })
  }
  const target = parseOEmbedSourceUrl(urlParam)
  if (!target.ok) {
    return jsonResult(404, { error: 'unsupported_url' }, { ...cors, 'cache-control': 'no-store' })
  }
  const sourceOptions = parseOEmbedSourceOptions(urlParam)
  const theme = url.searchParams.get('theme') || sourceOptions.theme
  const compact = url.searchParams.get('compact') || sourceOptions.compact
  const payload = renderOEmbed(target, {
    publicOrigin: runtime.publicOrigin,
    theme: theme === 'dark' || theme === 'light' ? theme : '',
    compact: isCompactFlag(compact),
    maxWidth: parseDimension(url.searchParams.get('maxwidth')),
    maxHeight: parseDimension(url.searchParams.get('maxheight'))
  })
  if (!payload) {
    return jsonResult(404, { error: 'unsupported_url' }, { ...cors, 'cache-control': 'no-store' })
  }
  const result = jsonResult(200, payload, {
    ...cors,
    'cache-control': 'public, max-age=300'
  })
  result.headers.etag = makeEtag(result.body)
  return result
}

function methodNotAllowed (isEmbed, isOEmbed) {
  if (isOEmbed) {
    const result = jsonResult(405, { error: 'method_not_allowed' }, {
      'access-control-allow-origin': '*',
      allow: 'GET, HEAD'
    })
    result.headers.allow = 'GET, HEAD'
    return result
  }
  if (isEmbed) {
    const result = htmlErrorResult(405, 'Method not allowed', 'This embed endpoint only supports GET and HEAD.', 'light')
    result.headers.allow = 'GET, HEAD'
    return result
  }
  const result = jsonResult(405, { error: 'method_not_allowed' })
  result.headers.allow = 'GET, HEAD'
  return result
}

function tooLarge (isEmbed, isOEmbed) {
  if (isOEmbed) {
    return jsonResult(414, { error: 'url_too_long' }, {
      'access-control-allow-origin': '*',
      'cache-control': 'no-store'
    })
  }
  if (isEmbed) {
    return htmlErrorResult(414, 'Request too large', 'The embed URL or query string is too long.', 'light')
  }
  return jsonResult(414, { error: 'url_too_long' })
}

export async function handleEmbedRequest (request = {}, deps = {}) {
  const method = String(request.method || 'GET').toUpperCase()
  const headers = request.headers || {}
  const rawUrl = typeof request.url === 'string' && request.url ? request.url : '/'
  const runtime = buildRuntime(deps)

  const pathGuess = rawUrl.split('?')[0]
  const looksEmbed = pathGuess === '/embed' || pathGuess.startsWith('/embed/')
  const looksOEmbed = pathGuess === '/oembed' || pathGuess.startsWith('/oembed/')

  if (rawUrl.length > MAX_URL_LENGTH) {
    return finalizeResult(tooLarge(looksEmbed, looksOEmbed), method, headers)
  }

  let url
  try {
    url = new URL(rawUrl, 'http://embed.invalid')
  } catch {
    return finalizeResult(
      looksEmbed ? htmlErrorResult(400, 'Invalid embed', 'The request URL is not valid.', 'light') : jsonResult(400, { error: 'invalid_url' }),
      method,
      headers
    )
  }

  const isOEmbed = url.pathname === '/oembed' || url.pathname === '/oembed/'
  const isEmbed = url.pathname === '/embed' || url.pathname.startsWith('/embed/')

  if (method !== 'GET' && method !== 'HEAD') {
    const result = methodNotAllowed(isEmbed, isOEmbed)
    if (isOEmbed) result.headers['access-control-allow-origin'] = '*'
    return finalizeResult(result, method, headers)
  }

  if (url.pathname === '/health') {
    return finalizeResult(jsonResult(200, { ok: true, service: 'banksia-embeds' }), method, headers)
  }

  if (url.search.length > MAX_QUERY_LENGTH) {
    return finalizeResult(tooLarge(isEmbed, isOEmbed), method, headers)
  }

  let result
  if (isOEmbed) {
    result = routeOEmbed(url, runtime)
    result.headers['access-control-allow-origin'] = '*'
  } else if (isEmbed) {
    result = await routeEmbed(url, runtime, headers)
  } else {
    result = jsonResult(404, { error: 'not_found' })
  }
  return finalizeResult(result, method, headers)
}

export function createEmbedHandler ({
  fetchImpl = globalThis.fetch,
  cache,
  now = () => Date.now(),
  origin = DEFAULT_ORIGIN,
  publicOrigin = DEFAULT_PUBLIC_ORIGIN,
  timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) {
  // Fail fast when the operator points ORIGIN at a non-https endpoint.
  normalizeRpcEndpoint(origin)
  const sharedCache = cache || new Map()
  return async function embedHandler (req, res) {
    let result
    try {
      result = await handleEmbedRequest(
        { method: req.method, url: req.url, headers: req.headers },
        { fetchImpl, cache: sharedCache, now, origin, publicOrigin, timeoutMs }
      )
    } catch {
      result = htmlErrorResult(500, 'Unavailable', 'The embed service could not complete this request.', 'light')
    }
    if (res.headersSent) return
    res.writeHead(result.status, result.headers)
    if (!result.body || String(req.method || '').toUpperCase() === 'HEAD' || result.status === 304) {
      res.end()
      return
    }
    res.end(result.body)
  }
}

export function startEmbedServer ({
  port = Number(process.env.PORT) || 8793,
  host = process.env.HOST || '127.0.0.1',
  origin = process.env.ORIGIN || DEFAULT_ORIGIN,
  publicOrigin = process.env.PUBLIC_ORIGIN || DEFAULT_PUBLIC_ORIGIN,
  timeoutMs = Number(process.env.EMBED_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch
} = {}) {
  const handler = createEmbedHandler({ fetchImpl, origin, publicOrigin, timeoutMs })
  const server = http.createServer(handler)
  return new Promise((resolve, reject) => {
    const onError = error => {
      server.removeListener('listening', onListening)
      reject(error)
    }
    const onListening = () => {
      server.removeListener('error', onError)
      resolve(server)
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, host)
  })
}

const isMain = Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href

if (isMain) {
  startEmbedServer().then(server => {
    const address = server.address()
    console.log(JSON.stringify({
      type: 'banksia-embeds-listen',
      host: address && typeof address === 'object' ? address.address : undefined,
      port: address && typeof address === 'object' ? address.port : undefined
    }))
    const shutdown = signal => {
      console.log(JSON.stringify({ type: 'banksia-embeds-shutdown', signal }))
      server.close(() => process.exit(0))
      setTimeout(() => process.exit(0), 2000).unref()
    }
    process.on('SIGTERM', () => shutdown('SIGTERM'))
    process.on('SIGINT', () => shutdown('SIGINT'))
  }).catch(error => {
    console.error(JSON.stringify({
      type: 'banksia-embeds-fatal',
      error: error && error.message
    }))
    process.exit(1)
  })
}
