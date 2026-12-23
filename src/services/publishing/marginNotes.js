// Margin notes: anchored discussions on Hive posts.
//
// A margin note is a normal Hive reply whose `json_metadata` carries a
// `banksia_anchor` block. The anchor stores the selected quote, a little
// surrounding context and the selection offset so the note can be re-located
// after the post is edited. Local notes use the same anchor model and are
// stored per device; nothing here broadcasts or signs a transaction.

import { ignoreError } from 'src/utils/bestEffort'
import { byteLength, isPlainObject, normalizeAccountName } from 'src/utils/primitives'
import { isValidHiveAccountName } from '../blog/blogHost'

export const NOTE_METADATA_KEY = 'banksia_anchor'
export const NOTE_METADATA_VERSION = 1
export const LOCAL_NOTES_STORAGE_KEY = 'banksia.marginNotes.v1'
export const MAX_LOCAL_NOTES = 200
export const MAX_NOTE_BODY = 2000
export const MAX_QUOTE_LENGTH = 2000
export const MAX_CONTEXT_LENGTH = 200
export const MAX_LOCATE_BODY = 500000
export const MAX_FRAGMENT_LENGTH = 1500
export const MAX_FRAGMENT_QUOTE = 500
export const MAX_FRAGMENT_BODY = 600
export const MAX_FRAGMENT_CONTEXT = 80

const DEFAULT_CONTEXT_CHARS = 40
const MAX_NOTE_METADATA_BYTES = 8192
const MAX_METADATA_VERSION = 100
const MAX_LOCATE_OCCURRENCES = 500
const MAX_FUZZY_CONTEXTS = 60
const HASH_RE = /^[0-9a-f]{64}$/
const PERMLINK_RE = /^[a-z0-9][a-z0-9._-]{0,255}$/
const FRAGMENT_RE = /^m1\.([A-Za-z0-9_-]+)\.([0-9a-f]{16})$/
const ALLOWED_META_KEYS = ['v', 'post', 'anchor']
const ALLOWED_POST_KEYS = ['author', 'permlink']
const ALLOWED_ANCHOR_KEYS = ['quote', 'prefix', 'suffix', 'offset', 'hash']
const ALLOWED_PACKET_KEYS = ['v', 'a', 'p', 'q', 'b', 'r', 's', 'o', 'h']

/* --- Deterministic sync hashing fallback --------------------------------- */

function cyrb53 (text, seed) {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0)
}

function hash64Hex (text) {
  const value = String(text ?? '')
  const seeds = [0x9e3779b9, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f]
  return seeds
    .map(seed => cyrb53(value, seed).toString(16).padStart(16, '0'))
    .join('')
    .slice(0, 64)
}

async function hashText (text) {
  if (
    typeof crypto !== 'undefined' &&
    crypto.subtle &&
    typeof crypto.subtle.digest === 'function' &&
    typeof TextEncoder !== 'undefined'
  ) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
      const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
      if (HASH_RE.test(hex)) return hex
    } catch {
      ignoreError()
    }
  }
  return hash64Hex(text)
}

/* --- Validation helpers --------------------------------------------------- */

function normalizePermlink (value) {
  const text = String(value || '').trim().toLowerCase()
  if (!text || !PERMLINK_RE.test(text)) return ''
  return text
}

function normalizePostRef (post) {
  if (!isPlainObject(post)) return null
  const author = normalizeAccountName(post.author)
  const permlink = normalizePermlink(post.permlink)
  if (!isValidHiveAccountName(author) || !permlink) return null
  return { author, permlink }
}

function normalizeContextValue (value) {
  if (typeof value !== 'string') return ''
  return value.length > MAX_CONTEXT_LENGTH ? value.slice(0, MAX_CONTEXT_LENGTH) : value
}

function normalizeBodyText (value, maxLength = MAX_NOTE_BODY) {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength).trimEnd() : trimmed
}

function normalizeFreeText (value, maxLength) {
  if (typeof value !== 'string') return ''
  return value.length > maxLength ? value.slice(0, maxLength) : value
}

function normalizeOffset (value) {
  const offset = Number(value)
  return Number.isInteger(offset) && offset >= 0 ? offset : null
}

function strictAnchor (anchor, { requireHash = true } = {}) {
  if (!isPlainObject(anchor)) return null
  const keys = Object.keys(anchor)
  if (keys.some(key => !ALLOWED_ANCHOR_KEYS.includes(key))) return null
  if (typeof anchor.quote !== 'string') return null
  const quote = anchor.quote
  if (!quote.trim() || quote.length > MAX_QUOTE_LENGTH) return null
  if (typeof anchor.prefix !== 'string' || typeof anchor.suffix !== 'string') return null
  if (anchor.prefix.length > MAX_CONTEXT_LENGTH || anchor.suffix.length > MAX_CONTEXT_LENGTH) return null
  if (!Number.isInteger(anchor.offset) || anchor.offset < 0) return null
  const hash = typeof anchor.hash === 'string' ? anchor.hash : ''
  if (anchor.hash !== undefined && anchor.hash !== null && typeof anchor.hash !== 'string') return null
  if (requireHash && !HASH_RE.test(hash)) return null
  if (!requireHash && hash && !HASH_RE.test(hash)) return null
  return {
    quote,
    prefix: anchor.prefix,
    suffix: anchor.suffix,
    offset: anchor.offset,
    hash
  }
}

/* --- Anchors -------------------------------------------------------------- */

/**
 * Create an anchor for `body.slice(start, end)`. Offsets are UTF-16 code-unit
 * indexes (the same units as JavaScript strings), so the same selection maps
 * back to the exact quote without normalising the source text.
 */
export async function createNoteAnchor ({ body, start, end, contextChars = DEFAULT_CONTEXT_CHARS } = {}) {
  if (typeof body !== 'string' || !body.length) return null
  if (!Number.isInteger(start) || !Number.isInteger(end)) return null
  if (start < 0 || end <= start || end > body.length) return null
  if (end - start > MAX_QUOTE_LENGTH) return null
  const requestedContext = Number(contextChars)
  const context = Number.isFinite(requestedContext)
    ? Math.max(0, Math.min(MAX_CONTEXT_LENGTH, Math.trunc(requestedContext)))
    : DEFAULT_CONTEXT_CHARS
  return {
    quote: body.slice(start, end),
    prefix: body.slice(Math.max(0, start - context), start),
    suffix: body.slice(end, Math.min(body.length, end + context)),
    offset: start,
    hash: await hashText(body)
  }
}

function commonPrefixLength (a, b) {
  const length = Math.min(a.length, b.length)
  let index = 0
  while (index < length && a.charCodeAt(index) === b.charCodeAt(index)) index += 1
  return index
}

function commonSuffixLength (a, b) {
  const length = Math.min(a.length, b.length)
  let matched = 0
  while (matched < length && a.charCodeAt(a.length - 1 - matched) === b.charCodeAt(b.length - 1 - matched)) {
    matched += 1
  }
  return matched
}

function contextScore (body, start, end, anchor, { caseInsensitive = false } = {}) {
  const prefix = anchor.prefix || ''
  const suffix = anchor.suffix || ''
  if (!prefix && !suffix) return 0
  let matched = 0
  let total = 0
  if (prefix) {
    const before = body.slice(Math.max(0, start - prefix.length), start)
    const lhs = caseInsensitive ? before.toLowerCase() : before
    const rhs = caseInsensitive ? prefix.toLowerCase() : prefix
    matched += commonSuffixLength(lhs, rhs)
    total += prefix.length
  }
  if (suffix) {
    const after = body.slice(end, end + suffix.length)
    const lhs = caseInsensitive ? after.toLowerCase() : after
    const rhs = caseInsensitive ? suffix.toLowerCase() : suffix
    matched += commonPrefixLength(lhs, rhs)
    total += suffix.length
  }
  return total ? matched / total : 0
}

function proximityScore (start, offset, bodyLength) {
  const span = Math.max(200, Math.min(4000, bodyLength || 200))
  return Math.max(0, 1 - Math.abs(start - offset) / span)
}

function collectOccurrences (haystack, needle, limit = MAX_LOCATE_OCCURRENCES) {
  const found = []
  if (!needle) return found
  const step = Math.max(1, needle.length)
  let index = haystack.indexOf(needle)
  while (index !== -1 && found.length < limit) {
    found.push(index)
    index = haystack.indexOf(needle, index + step)
  }
  return found
}

function normalizeWithMap (text) {
  let normalized = ''
  const starts = []
  const ends = []
  let pendingSpace = false
  for (let i = 0; i < text.length;) {
    const codePoint = text.codePointAt(i)
    const char = String.fromCodePoint(codePoint)
    const width = char.length
    if (/\s/u.test(char)) {
      if (normalized.length > 0) pendingSpace = true
      i += width
      continue
    }
    if (pendingSpace) {
      normalized += ' '
      starts.push(i)
      ends.push(i)
      pendingSpace = false
    }
    const lower = char.toLowerCase()
    for (let index = 0; index < lower.length; index++) {
      normalized += lower[index]
      starts.push(i)
      ends.push(i + width)
    }
    i += width
  }
  return { text: normalized, starts, ends }
}

function betterCandidate (current, next) {
  if (!current) return next
  if (next.score > current.score + 1e-9) return next
  if (Math.abs(next.score - current.score) <= 1e-9 && next.distance < current.distance) return next
  return current
}

/**
 * Re-locate an anchor in the current post body.
 *
 * Order: exact quote (context + distance ranking), then whitespace/case
 * normalised quote, then context-only fuzzy fallback for edits inside the
 * quote. Returns `{ start, end, quote, exact, score }` or null. If the quote
 * was removed entirely the context fallback refuses an empty/low-content gap
 * instead of anchoring neighbouring text.
 */
export function locateAnchor (body, anchor) {
  if (typeof body !== 'string' || !body.length || body.length > MAX_LOCATE_BODY) return null
  const clean = strictAnchor(anchor, { requireHash: false })
  if (!clean) return null
  const quote = clean.quote
  const offset = clean.offset
  let best = null

  // 1. Exact quote occurrences, ranked by context and distance to the old offset.
  const exactPositions = collectOccurrences(body, quote)
  for (const start of exactPositions) {
    const end = start + quote.length
    const score = 0.78 + 0.17 * contextScore(body, start, end, clean) + 0.05 * proximityScore(start, offset, body.length)
    const candidate = {
      start,
      end,
      quote,
      exact: true,
      score,
      distance: Math.abs(start - offset)
    }
    best = betterCandidate(best, candidate)
  }
  if (best) return { start: best.start, end: best.end, quote: best.quote, exact: true, score: best.score }

  // 2. Whitespace and case-insensitive quote matches mapped back to real offsets.
  const normalizedBody = normalizeWithMap(body)
  const normalizedQuote = normalizeWithMap(quote).text
  if (normalizedQuote) {
    for (const index of collectOccurrences(normalizedBody.text, normalizedQuote)) {
      const start = normalizedBody.starts[index]
      const end = normalizedBody.ends[index + normalizedQuote.length - 1]
      if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) continue
      const score = 0.48 + 0.15 * contextScore(body, start, end, clean, { caseInsensitive: true }) +
        0.05 * proximityScore(start, offset, body.length)
      const candidate = {
        start,
        end,
        quote: body.slice(start, end),
        exact: false,
        score,
        distance: Math.abs(start - offset)
      }
      best = betterCandidate(best, candidate)
    }
    if (best) return { start: best.start, end: best.end, quote: best.quote, exact: false, score: best.score }
  }

  // 3. Context-only fuzzy fallback (quote edited inside, not removed).
  return locateByContext(body, clean)
}

function locateByContext (body, anchor) {
  const prefix = anchor.prefix || ''
  const suffix = anchor.suffix || ''
  if (!prefix || !suffix || !prefix.trim() || !suffix.trim()) return null
  const quoteLength = anchor.quote.length
  const maxGap = Math.max(quoteLength * 2, 400)
  const minGap = Math.max(1, Math.floor(quoteLength * 0.25))
  let best = null

  const consider = (start, end) => {
    if (start < 0 || end <= start || end > body.length) return
    const gap = end - start
    if (gap < minGap || gap > maxGap) return
    const gapText = body.slice(start, end)
    if (!gapText.trim()) return
    const context = contextScore(body, start, end, anchor, { caseInsensitive: true })
    const proximity = proximityScore(start, anchor.offset, body.length)
    const gapMatch = 1 - Math.min(1, Math.abs(gap - quoteLength) / Math.max(quoteLength, 1))
    const score = 0.18 + 0.10 * context + 0.05 * proximity + 0.05 * gapMatch
    const candidate = {
      start,
      end,
      quote: gapText,
      exact: false,
      score,
      distance: Math.abs(start - anchor.offset)
    }
    best = betterCandidate(best, candidate)
  }

  const prefixPositions = collectOccurrences(body, prefix, MAX_FUZZY_CONTEXTS)
  const suffixPositions = collectOccurrences(body, suffix, MAX_FUZZY_CONTEXTS)
  for (const prefixStart of prefixPositions) {
    const start = prefixStart + prefix.length
    for (const suffixStart of suffixPositions) {
      if (suffixStart <= start) continue
      consider(start, suffixStart)
      if (best && suffixStart - start > maxGap) break
    }
  }
  if (best) return { start: best.start, end: best.end, quote: best.quote, exact: false, score: best.score }

  // Try normalised context if whitespace or case around the quote changed.
  const normalizedBody = normalizeWithMap(body)
  const prefixNorm = normalizeWithMap(prefix).text
  const suffixNorm = normalizeWithMap(suffix).text
  if (!prefixNorm || !suffixNorm) return null
  const nPrefix = collectOccurrences(normalizedBody.text, prefixNorm, MAX_FUZZY_CONTEXTS)
  const nSuffix = collectOccurrences(normalizedBody.text, suffixNorm, MAX_FUZZY_CONTEXTS)
  for (const prefixIndex of nPrefix) {
    const start = normalizedBody.ends[prefixIndex + prefixNorm.length - 1]
    if (!Number.isInteger(start)) continue
    for (const suffixIndex of nSuffix) {
      if (suffixIndex <= prefixIndex + prefixNorm.length - 1) continue
      const end = normalizedBody.starts[suffixIndex]
      if (!Number.isInteger(end) || end <= start) continue
      consider(start, end)
      if (best && end - start > maxGap) break
    }
  }
  if (best) return { start: best.start, end: best.end, quote: best.quote, exact: false, score: best.score }
  return null
}

/* --- Note metadata -------------------------------------------------------- */

function validMetadataVersion (value) {
  const version = Number(value)
  return Number.isInteger(version) && version >= 1 && version <= MAX_METADATA_VERSION
}

/**
 * Build the `banksia_anchor` metadata object for a reply. Returns null when
 * the anchor, post reference or version is invalid.
 */
export function buildNoteMetadata ({ anchor, post, version = NOTE_METADATA_VERSION } = {}) {
  const cleanAnchor = strictAnchor(anchor, { requireHash: true })
  const cleanPost = normalizePostRef(post)
  if (!cleanAnchor || !cleanPost || !validMetadataVersion(version)) return null
  return {
    v: Number(version),
    post: { author: cleanPost.author, permlink: cleanPost.permlink },
    anchor: cleanAnchor
  }
}

/**
 * Parse `json_metadata` (JSON string or plain object) and return the strict
 * `banksia_anchor` block, or null when absent, malformed or oversized.
 */
export function parseNoteMetadata (jsonMetadata) {
  if (jsonMetadata === null || jsonMetadata === undefined) return null
  let metadata = jsonMetadata
  if (typeof jsonMetadata === 'string') {
    if (byteLength(jsonMetadata) > MAX_NOTE_METADATA_BYTES) return null
    const text = jsonMetadata.trim()
    if (!text) return null
    try {
      metadata = JSON.parse(text)
    } catch {
      return null
    }
  }
  if (!isPlainObject(metadata)) return null
  let metadataText
  try {
    metadataText = JSON.stringify(metadata)
  } catch {
    return null
  }
  if (byteLength(metadataText) > MAX_NOTE_METADATA_BYTES) return null
  const note = metadata[NOTE_METADATA_KEY]
  if (!isPlainObject(note)) return null
  if (Object.keys(note).some(key => !ALLOWED_META_KEYS.includes(key))) return null
  if (!validMetadataVersion(note.v)) return null
  if (!isPlainObject(note.post)) return null
  if (Object.keys(note.post).some(key => !ALLOWED_POST_KEYS.includes(key))) return null
  const post = normalizePostRef(note.post)
  if (!post) return null
  const anchor = strictAnchor(note.anchor, { requireHash: true })
  if (!anchor) return null
  return {
    v: Number(note.v),
    post,
    anchor
  }
}

/**
 * Attach a built note metadata block to existing comment `json_metadata` and
 * return the serialized JSON string. Malformed existing metadata is treated as
 * an empty object; oversized or invalid note metadata returns null.
 */
export function attachNoteMetadata (jsonMetadata, anchorMeta) {
  const note = buildNoteMetadata({
    anchor: anchorMeta && anchorMeta.anchor ? anchorMeta.anchor : anchorMeta,
    post: anchorMeta && anchorMeta.post,
    version: anchorMeta && anchorMeta.v !== undefined ? anchorMeta.v : NOTE_METADATA_VERSION
  })
  if (!note) return null
  let metadata = {}
  if (isPlainObject(jsonMetadata)) {
    metadata = { ...jsonMetadata }
  } else if (typeof jsonMetadata === 'string' && jsonMetadata.trim()) {
    try {
      const parsed = JSON.parse(jsonMetadata)
      if (isPlainObject(parsed)) metadata = { ...parsed }
    } catch {
      metadata = {}
    }
  }
  const next = { ...metadata, [NOTE_METADATA_KEY]: note }
  let serialized
  try {
    serialized = JSON.stringify(next)
  } catch {
    return null
  }
  if (byteLength(serialized) > MAX_NOTE_METADATA_BYTES) return null
  return serialized
}

/* --- Reply operation ------------------------------------------------------ */

function permlinkSlug (value, maxLength = 32) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '')
}

function uniqueShortId (text) {
  return hash64Hex(text).slice(0, 10)
}

/** Deterministic reply permlink for one margin note. */
export function marginReplyPermlink ({ account, parentAuthor, parentPermlink, body, anchor } = {}) {
  const who = normalizeAccountName(account)
  const parentWho = normalizeAccountName(parentAuthor)
  const parent = normalizePermlink(parentPermlink)
  if (!isValidHiveAccountName(who) || !isValidHiveAccountName(parentWho) || !parent) return null
  const text = normalizeBodyText(body)
  if (!text) return null
  const cleanAnchor = strictAnchor(anchor, { requireHash: false })
  if (!cleanAnchor) return null
  const parentPart = permlinkSlug(parent, 36) || 'post'
  const slug = permlinkSlug(text, 32) || permlinkSlug(cleanAnchor.quote, 32) || 'note'
  const shortId = uniqueShortId([
    who,
    parentWho,
    parent,
    cleanAnchor.quote,
    cleanAnchor.offset,
    cleanAnchor.hash,
    text
  ].join('\n'))
  const raw = ('re-' + parentPart + '-' + slug + '-' + shortId).slice(0, 256)
  const permlink = raw.replace(/[^a-z0-9-]+/g, '-').replace(/-+$/g, '')
  return PERMLINK_RE.test(permlink) ? permlink : null
}

function normalizeTags (tags) {
  if (!Array.isArray(tags)) return []
  const seen = new Set()
  const out = []
  for (const tag of tags) {
    if (typeof tag !== 'string') continue
    const clean = tag.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean.slice(0, 32))
    if (out.length >= 10) break
  }
  return out
}

function safeExtraMetadata (extra) {
  if (!isPlainObject(extra)) return {}
  const out = {}
  for (const [key, value] of Object.entries(extra)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue
    if (key === NOTE_METADATA_KEY) continue
    out[key] = value
  }
  return out
}

/**
 * Build the queue-ready posting operation for a margin-note reply.
 *
 * Returns `[account, 'posting', ['comment', {...}]]` so callers can hand it to
 * the signing queue directly. This never broadcasts anything.
 */
export function buildMarginReplyOperation ({
  account,
  parentAuthor,
  parentPermlink,
  body,
  anchor,
  title: _title = '',
  tags = [],
  jsonMetadataExtra = {}
} = {}) {
  const who = normalizeAccountName(account)
  const parentWho = normalizeAccountName(parentAuthor)
  const parent = normalizePermlink(parentPermlink)
  if (!isValidHiveAccountName(who) || !isValidHiveAccountName(parentWho) || !parent) return null
  const text = normalizeBodyText(body)
  if (!text) return null
  const note = buildNoteMetadata({
    anchor,
    post: { author: parentWho, permlink: parent }
  })
  if (!note) return null
  const permlink = marginReplyPermlink({
    account: who,
    parentAuthor: parentWho,
    parentPermlink: parent,
    body: text,
    anchor: note.anchor
  })
  if (!permlink) return null
  const metadata = {
    ...safeExtraMetadata(jsonMetadataExtra),
    app: 'banksia.io',
    format: 'markdown'
  }
  const cleanTags = normalizeTags(tags)
  if (cleanTags.length) metadata.tags = cleanTags
  const jsonMetadata = attachNoteMetadata(metadata, note)
  if (!jsonMetadata) return null
  const operation = ['comment', {
    parent_author: parentWho,
    parent_permlink: parent,
    author: who,
    permlink,
    title: '',
    body: text,
    json_metadata: jsonMetadata,
    comment_options: {
      author: who,
      permlink,
      max_accepted_payout: '100000.000 HBD',
      percent_hbd: 10000,
      allow_votes: true,
      allow_curation_rewards: true,
      extensions: []
    }
  }]
  return [who, 'posting', operation]
}

/* --- Share URLs and self-contained local fragments ------------------------ */

function utf8ToBase64Url (text) {
  const bytes = typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(text)
    : Uint8Array.from(unescape(encodeURIComponent(text)), char => char.charCodeAt(0))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  let base64
  if (typeof btoa === 'function') {
    base64 = btoa(binary)
  } else if (typeof Buffer !== 'undefined') {
    base64 = Buffer.from(bytes).toString('base64')
  } else {
    return ''
  }
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64UrlToText (value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return ''
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4)
  try {
    let binary = ''
    if (typeof atob === 'function') {
      binary = atob(padded)
    } else if (typeof Buffer !== 'undefined') {
      binary = Buffer.from(padded, 'base64').toString('binary')
    } else {
      return ''
    }
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
    if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes)
    return decodeURIComponent(escape(binary))
  } catch {
    return ''
  }
}

function normalizeFragmentAnchor (anchor) {
  if (!isPlainObject(anchor)) return null
  if (typeof anchor.quote !== 'string') return null
  const quote = anchor.quote
  if (!quote.trim() || quote.length > MAX_FRAGMENT_QUOTE) return null
  const prefix = normalizeFreeText(anchor.prefix, MAX_FRAGMENT_CONTEXT)
  const suffix = normalizeFreeText(anchor.suffix, MAX_FRAGMENT_CONTEXT)
  if (anchor.prefix !== undefined && typeof anchor.prefix !== 'string') return null
  if (anchor.suffix !== undefined && typeof anchor.suffix !== 'string') return null
  if (anchor.prefix && anchor.prefix.length > MAX_FRAGMENT_CONTEXT) return null
  if (anchor.suffix && anchor.suffix.length > MAX_FRAGMENT_CONTEXT) return null
  const offset = normalizeOffset(anchor.offset ?? 0)
  if (offset === null) return null
  const hash = typeof anchor.hash === 'string' ? anchor.hash : ''
  if (hash && !HASH_RE.test(hash)) return null
  return { quote, prefix, suffix, offset, hash }
}

function packetForNote (note) {
  if (!note || typeof note !== 'object') return null
  const post = note.post && typeof note.post === 'object'
    ? { author: note.post.author, permlink: note.post.permlink }
    : { author: note.postAuthor ?? note.author, permlink: note.postPermlink ?? note.permlink }
  const postRef = normalizePostRef(post)
  if (!postRef) return null
  const anchor = normalizeFragmentAnchor(note.anchor || note)
  if (!anchor) return null
  const body = note.body === undefined ? '' : note.body
  if (typeof body !== 'string') return null
  const text = body.trim()
  if (text.length > MAX_FRAGMENT_BODY) return null
  const packet = {
    v: 1,
    a: postRef.author,
    p: postRef.permlink,
    q: anchor.quote,
    b: text,
    r: anchor.prefix,
    s: anchor.suffix,
    o: anchor.offset,
    h: anchor.hash
  }
  return packet
}

/**
 * Encode a local note (quote, context, body, post reference) into a bounded
 * self-contained anchor fragment. Returns null when the packet is invalid or
 * would exceed the URL fragment budget.
 */
export function encodeLocalNoteFragment (note) {
  const packet = packetForNote(note)
  if (!packet) return null
  let serialized
  try {
    serialized = JSON.stringify(packet)
  } catch {
    return null
  }
  const payload = utf8ToBase64Url(serialized)
  if (!payload) return null
  const checksum = hash64Hex(serialized).slice(0, 16)
  const encoded = 'm1.' + payload + '.' + checksum
  return encoded.length <= MAX_FRAGMENT_LENGTH ? encoded : null
}

/**
 * Decode and verify an anchor fragment produced by `encodeLocalNoteFragment`.
 * Rejects oversized, malformed or tampered fragments.
 */
export function decodeLocalNoteFragment (input) {
  if (typeof input !== 'string') return null
  let value = input.trim()
  if (!value || value.length > MAX_FRAGMENT_LENGTH + 32) return null
  if (value.startsWith('#')) value = value.slice(1)
  if (value.startsWith('anchor=')) value = value.slice('anchor='.length)
  if (value.includes('%')) {
    try {
      value = decodeURIComponent(value)
    } catch {
      return null
    }
  }
  value = value.slice(0, MAX_FRAGMENT_LENGTH + 1)
  if (value.length > MAX_FRAGMENT_LENGTH) return null
  const match = FRAGMENT_RE.exec(value)
  if (!match) return null
  const serialized = base64UrlToText(match[1])
  if (!serialized || serialized.length > MAX_FRAGMENT_LENGTH) return null
  if (hash64Hex(serialized).slice(0, 16) !== match[2]) return null
  let packet
  try {
    packet = JSON.parse(serialized)
  } catch {
    return null
  }
  if (!isPlainObject(packet)) return null
  if (Object.keys(packet).some(key => !ALLOWED_PACKET_KEYS.includes(key))) return null
  if (packet.v !== 1) return null
  const post = normalizePostRef({ author: packet.a, permlink: packet.p })
  if (!post) return null
  if (typeof packet.q !== 'string' || !packet.q.trim() || packet.q.length > MAX_FRAGMENT_QUOTE) return null
  if (typeof packet.b !== 'string' || packet.b.length > MAX_FRAGMENT_BODY) return null
  if (typeof packet.r !== 'string' || packet.r.length > MAX_FRAGMENT_CONTEXT) return null
  if (typeof packet.s !== 'string' || packet.s.length > MAX_FRAGMENT_CONTEXT) return null
  if (!Number.isInteger(packet.o) || packet.o < 0) return null
  if (typeof packet.h !== 'string' || (packet.h && !HASH_RE.test(packet.h))) return null
  return {
    postAuthor: post.author,
    postPermlink: post.permlink,
    anchor: {
      quote: packet.q,
      prefix: packet.r,
      suffix: packet.s,
      offset: packet.o,
      hash: packet.h
    },
    body: packet.b
  }
}

/**
 * Build the internal URL for a published note or a self-contained local note.
 * Published notes use `?note=author/permlink#n-...`; local notes embed the
 * bounded anchor packet in `#anchor=...`.
 */
export function shareNoteUrl ({
  postAuthor,
  postPermlink,
  noteAuthor = '',
  notePermlink = '',
  anchor = null,
  localNote = null,
  fragment = '',
  quote = '',
  prefix = '',
  suffix = '',
  offset = 0,
  hash = '',
  body = ''
} = {}) {
  const post = normalizePostRef({ author: postAuthor, permlink: postPermlink })
  if (!post) return null
  const base = '/@' + encodeURIComponent(post.author) + '/' + encodeURIComponent(post.permlink) + '/notes'
  const noteRef = normalizePostRef({ author: noteAuthor, permlink: notePermlink })
  if (noteRef) {
    return base + '?note=' + encodeURIComponent(noteRef.author + '/' + noteRef.permlink) +
      '#n-' + noteRef.author + '-' + noteRef.permlink
  }
  let encoded
  if (fragment) {
    const decoded = decodeLocalNoteFragment(fragment)
    if (!decoded) return null
    encoded = encodeLocalNoteFragment(decoded)
  } else {
    const source = localNote || {
      postAuthor: post.author,
      postPermlink: post.permlink,
      anchor: anchor || { quote, prefix, suffix, offset, hash },
      body
    }
    encoded = encodeLocalNoteFragment(source)
  }
  if (!encoded) return null
  return base + '#anchor=' + encoded
}

/**
 * Parse an internal margin-note share URL (absolute or relative).
 */
export function parseShareNoteUrl (input) {
  if (typeof input !== 'string' || !input.trim()) return null
  let url
  try {
    url = new URL(input.trim(), 'https://banksia.io')
  } catch {
    return null
  }
  const match = /^\/@([^/]+)\/([^/]+)\/notes\/?$/.exec(url.pathname)
  if (!match) return null
  let author
  let permlink
  try {
    author = normalizeAccountName(decodeURIComponent(match[1]))
    permlink = normalizePermlink(decodeURIComponent(match[2]))
  } catch {
    return null
  }
  if (!isValidHiveAccountName(author) || !permlink) return null
  let noteAuthor = ''
  let notePermlink = ''
  const queryNote = url.searchParams.get('note')
  if (queryNote) {
    const slash = queryNote.indexOf('/')
    if (slash > 0) {
      const candidate = normalizePostRef({
        author: queryNote.slice(0, slash),
        permlink: queryNote.slice(slash + 1)
      })
      if (candidate) {
        noteAuthor = candidate.author
        notePermlink = candidate.permlink
      }
    }
  }
  const hash = url.hash ? url.hash.slice(1) : ''
  let localNote = null
  if (hash.startsWith('anchor=')) {
    localNote = decodeLocalNoteFragment(hash)
    if (!localNote) return null
  }
  return {
    postAuthor: author,
    postPermlink: permlink,
    noteAuthor,
    notePermlink,
    note: noteAuthor && notePermlink ? { author: noteAuthor, permlink: notePermlink } : null,
    localNote,
    hash
  }
}

/* --- Local device notes --------------------------------------------------- */

function newId () {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}

function normalizeLocalAnchor (anchor) {
  if (!isPlainObject(anchor)) return null
  if (typeof anchor.quote !== 'string') return null
  const quote = anchor.quote.slice(0, MAX_QUOTE_LENGTH)
  if (!quote.trim()) return null
  const prefix = normalizeContextValue(typeof anchor.prefix === 'string' ? anchor.prefix : '')
  const suffix = normalizeContextValue(typeof anchor.suffix === 'string' ? anchor.suffix : '')
  const offset = normalizeOffset(anchor.offset ?? 0)
  if (offset === null) return null
  const hash = typeof anchor.hash === 'string' && HASH_RE.test(anchor.hash) ? anchor.hash : ''
  return { quote, prefix, suffix, offset, hash }
}

function normalizeLocalRecord (raw) {
  if (!isPlainObject(raw)) return null
  const post = normalizePostRef({ author: raw.postAuthor, permlink: raw.postPermlink })
  if (!post) return null
  const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 100) : ''
  if (!id) return null
  const anchor = normalizeLocalAnchor(raw.anchor)
  if (!anchor) return null
  const body = normalizeBodyText(raw.body)
  if (!body) return null
  const createdAt = Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0 ? Number(raw.createdAt) : Date.now()
  const updatedAt = Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0 ? Number(raw.updatedAt) : createdAt
  return {
    id,
    postAuthor: post.author,
    postPermlink: post.permlink,
    anchor,
    body,
    resolved: Boolean(raw.resolved),
    createdAt,
    updatedAt
  }
}

function readLocalRecords () {
  if (typeof localStorage === 'undefined') return []
  let parsed
  try {
    parsed = JSON.parse(localStorage.getItem(LOCAL_NOTES_STORAGE_KEY) || '[]')
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const seen = new Set()
  const out = []
  for (const raw of parsed) {
    const record = normalizeLocalRecord(raw)
    if (!record || seen.has(record.id)) continue
    seen.add(record.id)
    out.push(record)
    if (out.length >= MAX_LOCAL_NOTES) break
  }
  return out
}

function writeLocalRecords (records) {
  if (typeof localStorage === 'undefined') return false
  try {
    localStorage.setItem(LOCAL_NOTES_STORAGE_KEY, JSON.stringify(records.slice(0, MAX_LOCAL_NOTES)))
    return true
  } catch {
    // Keep the UI usable if storage is full or blocked, but report the failure.
    ignoreError()
    return false
  }
}

function sortLocalNotes (records) {
  return records.slice().sort((a, b) => {
    if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt
    return b.updatedAt - a.updatedAt
  })
}

function matchesScope (record, postAuthor, postPermlink) {
  if (!postAuthor && !postPermlink) return true
  const post = normalizePostRef({ author: postAuthor, permlink: postPermlink })
  if (!post) return false
  return record.postAuthor === post.author && record.postPermlink === post.permlink
}

/** Save a local margin note for a post. Never publishes or queues anything. */
export function addLocalNote ({
  postAuthor,
  postPermlink,
  anchor,
  quote,
  prefix,
  suffix,
  offset,
  hash,
  body
} = {}) {
  const post = normalizePostRef({ author: postAuthor, permlink: postPermlink })
  if (!post) return null
  const cleanAnchor = normalizeLocalAnchor(anchor || { quote, prefix, suffix, offset, hash })
  if (!cleanAnchor) return null
  const text = normalizeBodyText(body)
  if (!text) return null
  const now = Date.now()
  const record = {
    id: newId(),
    postAuthor: post.author,
    postPermlink: post.permlink,
    anchor: cleanAnchor,
    body: text,
    resolved: false,
    createdAt: now,
    updatedAt: now
  }
  const existing = readLocalRecords().filter(item => item.id !== record.id)
  const next = sortLocalNotes([record, ...existing]).slice(0, MAX_LOCAL_NOTES)
  if (!writeLocalRecords(next)) return null
  return record
}

/** List local notes, optionally filtered to one post. Newest first. */
export function listLocalNotes ({ postAuthor, postPermlink } = {}) {
  const records = readLocalRecords()
  if (!postAuthor && !postPermlink) return sortLocalNotes(records)
  const post = normalizePostRef({ author: postAuthor, permlink: postPermlink })
  if (!post) return []
  return sortLocalNotes(records.filter(record => matchesScope(record, post.author, post.permlink)))
}

export function removeLocalNote (id, { postAuthor, postPermlink } = {}) {
  const targetId = typeof id === 'string' ? id.trim() : ''
  if (!targetId) return false
  const records = readLocalRecords()
  const next = records.filter(record => {
    if (record.id !== targetId) return true
    return !matchesScope(record, postAuthor, postPermlink)
  })
  if (next.length === records.length) return false
  return writeLocalRecords(next)
}

export function markResolved (id, resolved = true, { postAuthor, postPermlink } = {}) {
  const targetId = typeof id === 'string' ? id.trim() : ''
  if (!targetId) return null
  const records = readLocalRecords()
  let updated = null
  const next = records.map(record => {
    if (record.id !== targetId || !matchesScope(record, postAuthor, postPermlink)) return record
    updated = { ...record, resolved: Boolean(resolved), updatedAt: Date.now() }
    return updated
  })
  if (!updated) return null
  return writeLocalRecords(next) ? updated : null
}
