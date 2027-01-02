// Banksia Wire — provenance-linked syndication and republish helpers.
//
// The source post stays canonical. A republish carries a visible provenance
// banner plus a `json_metadata.banksia.syndication` record (version 1) whose
// contentHash is the SHA-256 of the normalized source title and body. Nothing
// here signs or broadcasts: the page builds an explicit posting-key queue
// action only after the creator reviews and confirms it.

import { sha256 } from '@noble/hashes/sha2.js'
import { metadataOf } from '../../utils/hiveMetadata'
import { isPlainObject } from '../../utils/primitives'
import { sanitizeTag } from '../../utils/hiveTag'
import { safeExternalUrl } from '../../utils/safeUrl'
import { browserStorage, readStoredJson, storageSetJson } from '../../utils/storage'
import { MAX_BODY_BYTES, MAX_TAGS, MAX_TITLE_CHARS, normalizeTags } from '../drafts'
import { buildCommentOptions, createPostPermlink } from '../publish'
import { t } from '../../i18n'

export const SYNDICATION_FORMAT = 'banksia-syndication'
export const SYNDICATION_VERSION = 1
export const SYNDICATION_KEY = 'syndication'
export const WIRE_TAG = 'banksia-wire'
export const WIRE_FEED_TAG = WIRE_TAG
export const WIRE_LEDGER_STORAGE_KEY = 'banksiaWireLedger'
export const WIRE_LEDGER_VERSION = 1
export const MAX_WIRE_LEDGER_ENTRIES = 50
export const MAX_SYNDICATION_NOTE = 1000
export const MAX_SYNDICATION_EXCERPT = 500
export const MAX_SYNDICATION_LICENSE = 80
export const MAX_SYNDICATION_URL = 500
export const MAX_REVISION_FIELD = 64

export const WIRE_STATUSES = Object.freeze({
  PREPARED: 'prepared',
  QUEUED: 'queued',
  PUBLISHED: 'published'
})

const STATUS_VALUES = new Set(Object.values(WIRE_STATUSES))

export const LICENSE_OPTIONS = Object.freeze([
  { value: 'CC-BY-4.0', get label () { return t('publishingWire.license.ccBy4') }, url: 'https://creativecommons.org/licenses/by/4.0/' },
  { value: 'CC-BY-SA-4.0', get label () { return t('publishingWire.license.ccBySa4') }, url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  { value: 'CC0-1.0', get label () { return t('publishingWire.license.cc0') }, url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  { value: 'All rights reserved', get label () { return t('publishingWire.license.allRightsReserved') }, url: '' },
  { value: 'custom', get label () { return t('publishingWire.license.custom') }, url: '' }
])

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const PERMLINK_RE = /^[a-z0-9][a-z0-9-]{0,254}$/
const HASH64_RE = /^[a-f0-9]{64}$/
const REVISION_HASH_RE = /^[a-f0-9]{8,128}$/
const MAX_LOCAL_BODY = 200000

/** Lowercase and validate a Hive account name. */
export function normalizeWireAccount (value) {
  const account = String(value ?? '').trim().toLowerCase()
  if (!ACCOUNT_RE.test(account)) return ''
  if (account.startsWith('.') || account.endsWith('.')) return ''
  if (/--|\.\.|-\.|\.-/.test(account)) return ''
  return account
}

function sourceParts (authorValue, permlinkValue) {
  const author = normalizeWireAccount(authorValue)
  const permlink = String(permlinkValue ?? '').trim().toLowerCase()
  if (!author || !PERMLINK_RE.test(permlink)) return null
  return { author, permlink }
}

/** Canonical public link used in provenance metadata and banners. */
export function sourceUrlFor (author, permlink) {
  const parts = sourceParts(author, permlink)
  if (!parts) return ''
  return 'https://hive.blog/@' + parts.author + '/' + parts.permlink
}

/**
 * Parse a Hive post URL (`/@author/permlink`, optionally after a community
 * segment on hive.blog/peakd/ecency and similar front ends), or a bare
 * `@author/permlink` / `author/permlink`. Returns `{ author, permlink }` or
 * null; query strings, hashes and trailing slashes are ignored.
 */
export function extractSourceFromUrl (value) {
  const text = String(value ?? '').trim()
  if (!text || text.length > 2048 || /\s/.test(text)) return null
  if (text.startsWith('//')) return null

  let candidate = text
  if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    const bare = candidate.match(/^@?([a-z0-9][a-z0-9.-]*)\/([a-z0-9-]+)$/i)
    if (bare) return sourceParts(bare[1], bare[2])
    if (/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(candidate)) candidate = 'https://' + candidate
    else return null
  }

  let parsed
  try {
    parsed = new URL(candidate)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
  if (parsed.username || parsed.password) return null

  const segments = parsed.pathname.split('/').filter(Boolean)
  const at = segments.findIndex(segment => segment.startsWith('@'))
  if (at === -1 || at !== segments.length - 2) return null
  const authorRaw = segments[at].slice(1)
  const permlinkRaw = segments[at + 1]
  if (!/^[a-z0-9.-]+$/i.test(authorRaw) || !/^[a-z0-9-]+$/i.test(permlinkRaw)) return null
  return sourceParts(authorRaw, permlinkRaw)
}

function normalizeSourceRef (source) {
  if (typeof source === 'string') {
    const parsed = extractSourceFromUrl(source)
    if (!parsed) throw new Error(t('publishingWire.error.sourceUrlInvalid'))
    return { ...parsed, url: sourceUrlFor(parsed.author, parsed.permlink) }
  }
  if (!isPlainObject(source)) throw new Error(t('publishingWire.error.sourceRefRequired'))
  const parsed = sourceParts(source.author, source.permlink)
  if (!parsed) throw new Error(t('publishingWire.error.sourceAuthorPermlinkRequired'))
  let url = sourceUrlFor(parsed.author, parsed.permlink)
  if (source.url !== undefined && source.url !== null && String(source.url).trim()) {
    const declared = extractSourceFromUrl(source.url)
    if (!declared || declared.author !== parsed.author || declared.permlink !== parsed.permlink) {
      throw new Error(t('publishingWire.error.sourceUrlMismatch'))
    }
    const safe = safeExternalUrl(String(source.url).trim())
    if (!safe || safe.length > MAX_SYNDICATION_URL) throw new Error(t('publishingWire.error.sourceUrlNotValid'))
    url = safe
  }
  return { ...parsed, url }
}

/** Normalize a source title for the canonical hash (Unicode NFC, single spaces). */
export function normalizeSourceTitle (value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Normalize a source body for the canonical hash (line endings and trailing spaces). */
export function normalizeSourceBody (value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/^\n+|\n+$/g, '')
}

/** Stable input whose SHA-256 identifies a source version. */
export function canonicalSyndicationContent ({ title = '', body = '' } = {}) {
  return JSON.stringify({
    title: normalizeSourceTitle(title),
    body: normalizeSourceBody(body)
  })
}

function toHex (bytes) {
  let out = ''
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0')
  return out
}

/** SHA-256 hex of the normalized source title and body. Never fabricated. */
export function syndicationContentHash ({ title = '', body = '' } = {}) {
  const input = canonicalSyndicationContent({ title, body })
  return toHex(sha256(new TextEncoder().encode(input)))
}

/** Default license URL for a known license identifier, or ''. */
export function defaultLicenseUrl (license) {
  const match = LICENSE_OPTIONS.find(option => option.value === String(license ?? '').trim())
  return match ? match.url : ''
}

function cleanOneLine (value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function deriveTitle (sourceBody, author, permlink) {
  const lines = normalizeSourceBody(sourceBody).split('\n')
  for (const line of lines) {
    const heading = line.match(/^\s*#{1,6}\s+(.+?)\s*#*\s*$/)
    if (heading) return cleanOneLine(heading[1].replace(/[*_`~]/g, ''), MAX_TITLE_CHARS)
  }
  const first = lines.find(line => line.trim())
  if (first) {
    const plain = first
      .replace(/^[\s>*\-+\d.]+/, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_`~]/g, '')
    const title = cleanOneLine(plain, MAX_TITLE_CHARS)
    if (title) return title
  }
  return ((author || 'source') + '/' + (permlink || 'post')).slice(0, MAX_TITLE_CHARS)
}

/** Plain-text excerpt of the source body for provenance previews. */
export function syndicationExcerpt (sourceBody, max = 200) {
  const text = String(sourceBody ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/^[\s>*\-+#|]+/gm, ' ')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return ''
  if (text.length <= max) return text
  const clipped = text.slice(0, max)
  const lastSpace = clipped.lastIndexOf(' ')
  return clipped.slice(0, lastSpace > max * 0.6 ? lastSpace : clipped.length).trimEnd() + '…'
}

function toIsoDate (value, label = 'date') {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new Error(t('publishingWire.error.fieldInvalid', { field: label }))
    return value.toISOString()
  }
  if (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim()))) {
    const ms = Number(value)
    if (!Number.isFinite(ms)) throw new Error(t('publishingWire.error.fieldInvalid', { field: label }))
    return new Date(ms).toISOString()
  }
  const text = String(value ?? '').trim()
  if (!text) throw new Error(t('publishingWire.error.fieldRequired', { field: label }))
  const ms = Date.parse(text)
  if (!Number.isFinite(ms)) throw new Error(t('publishingWire.error.fieldInvalid', { field: label }))
  return new Date(ms).toISOString()
}

function normalizeRevisionVersion (value) {
  if (value === undefined || value === null || value === '') return ''
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) throw new Error(t('publishingWire.error.revisionVersionInvalid'))
    return String(value)
  }
  if (typeof value !== 'string') throw new Error(t('publishingWire.error.revisionVersionType'))
  const text = value.trim()
  if (!text) return ''
  if (text.length > MAX_REVISION_FIELD) throw new Error(t('publishingWire.error.revisionVersionTooLong'))
  return text
}

function normalizeHashField (value, length, label) {
  if (value === undefined || value === null || value === '') return ''
  if (typeof value !== 'string') throw new Error(t('publishingWire.error.hexString', { field: label }))
  const hash = value.trim().toLowerCase()
  const pattern = length === 64 ? HASH64_RE : REVISION_HASH_RE
  if (!pattern.test(hash)) throw new Error(t('publishingWire.error.invalidHash', { field: label }))
  return hash
}

/**
 * Build `json_metadata.banksia.syndication` version 1 from a source post and
 * its body. Throws on invalid input; the content hash is always derived from
 * the source title/body rather than trusted from the caller.
 */
export function buildSyndicationMetadata ({
  source,
  sourceTitle = '',
  sourceBody,
  license,
  licenseUrl = '',
  note = '',
  publishedAt = '',
  now = Date.now()
} = {}) {
  const rawSource = isPlainObject(source) ? source : {}
  const ref = normalizeSourceRef(source)
  if (typeof sourceBody !== 'string') throw new Error(t('publishingWire.error.sourceBodyRequiredMetadata'))

  const titleInput = sourceTitle || rawSource.title || ''
  let title = normalizeSourceTitle(titleInput)
  if (!title) title = deriveTitle(sourceBody, ref.author, ref.permlink)
  if (title.length > MAX_TITLE_CHARS) throw new Error(t('publishingWire.error.titleLimit', { max: MAX_TITLE_CHARS }))

  const licenseText = String(license ?? '').trim()
  if (!licenseText) throw new Error(t('publishingWire.error.chooseLicense'))
  if (licenseText.length > MAX_SYNDICATION_LICENSE) throw new Error(t('publishingWire.error.licenseLimit', { max: MAX_SYNDICATION_LICENSE }))

  let licenseUrlText = String(licenseUrl ?? '').trim() || defaultLicenseUrl(licenseText)
  if (licenseUrlText) {
    const safe = safeExternalUrl(licenseUrlText)
    if (!safe || safe.length > MAX_SYNDICATION_URL) throw new Error(t('publishingWire.error.licenseUrlInvalid'))
    licenseUrlText = safe
  }

  let noteText = ''
  if (note !== undefined && note !== null && String(note).trim()) {
    noteText = String(note).normalize('NFC').replace(/\r\n?/g, '\n').trim()
    if (noteText.length > MAX_SYNDICATION_NOTE) throw new Error(t('publishingWire.error.noteLimit', { max: MAX_SYNDICATION_NOTE }))
  }

  const publishedRaw = publishedAt || rawSource.publishedAt || ''
  const publishedIso = publishedRaw ? toIsoDate(publishedRaw, 'publishedAt') : ''
  const republishedAt = toIsoDate(now, 'republishedAt')

  const contentHash = syndicationContentHash({ title, body: sourceBody })
  const sourceOut = {
    author: ref.author,
    permlink: ref.permlink,
    url: ref.url
  }
  const revisionVersion = normalizeRevisionVersion(rawSource.revisionVersion)
  if (revisionVersion) sourceOut.revisionVersion = revisionVersion
  const revisionHash = normalizeHashField(rawSource.revisionHash, 0, 'source.revisionHash')
  if (revisionHash) sourceOut.revisionHash = revisionHash
  if (rawSource.contentHash !== undefined && rawSource.contentHash !== null && String(rawSource.contentHash).trim()) {
    const declaredHash = normalizeHashField(rawSource.contentHash, 64, 'source.contentHash')
    if (declaredHash !== contentHash) throw new Error(t('publishingWire.error.contentHashMismatch'))
    sourceOut.contentHash = declaredHash
  }

  return {
    format: SYNDICATION_FORMAT,
    version: SYNDICATION_VERSION,
    source: sourceOut,
    original: {
      title,
      excerpt: syndicationExcerpt(sourceBody, 200),
      license: licenseText,
      ...(licenseUrlText ? { licenseUrl: licenseUrlText } : {}),
      ...(publishedIso ? { publishedAt: publishedIso } : {})
    },
    republishedAt,
    ...(noteText ? { note: noteText } : {}),
    contentHash
  }
}

function syndicationCandidate (jsonMetadata) {
  const meta = metadataOf(jsonMetadata)
  if (!isPlainObject(meta)) return null
  if (isPlainObject(meta.banksia) && Object.prototype.hasOwnProperty.call(meta.banksia, SYNDICATION_KEY)) {
    return meta.banksia[SYNDICATION_KEY]
  }
  if (meta.format === SYNDICATION_FORMAT) return meta
  if (isPlainObject(meta.metadata)) return syndicationCandidate(meta.metadata)
  return null
}

function cappedString (value, max, label, { allowEmpty = false, trim = true } = {}) {
  if (typeof value !== 'string') return { value: '', error: label + ' must be a string.' }
  const text = trim ? value.trim() : value
  if (!allowEmpty && !text) return { value: '', error: label + ' is required.' }
  if (text.length > max) return { value: '', error: label + ' exceeds ' + max + ' characters.' }
  return { value: text, error: '' }
}

function validateSyndication (raw) {
  const errors = []
  if (!isPlainObject(raw)) {
    return { metadata: null, errors: ['Syndication metadata must be an object.'] }
  }
  if (raw.format !== SYNDICATION_FORMAT) errors.push('format must be "' + SYNDICATION_FORMAT + '".')
  if (raw.version !== SYNDICATION_VERSION) errors.push('version must be ' + SYNDICATION_VERSION + '.')

  const sourceRaw = raw.source
  const sourceOut = {}
  if (!isPlainObject(sourceRaw)) {
    errors.push('source must be an object.')
  } else {
    const author = normalizeWireAccount(sourceRaw.author)
    if (!author) errors.push('source.author is not a valid Hive account.')
    const permlink = typeof sourceRaw.permlink === 'string' ? sourceRaw.permlink.trim().toLowerCase() : ''
    if (!PERMLINK_RE.test(permlink)) errors.push('source.permlink is not valid.')
    const urlText = typeof sourceRaw.url === 'string' ? sourceRaw.url.trim() : ''
    const safeUrl = safeExternalUrl(urlText)
    if (!safeUrl || safeUrl.length > MAX_SYNDICATION_URL) {
      errors.push('source.url must be an http(s) URL.')
    } else {
      const parsedUrl = extractSourceFromUrl(safeUrl)
      if (!parsedUrl || parsedUrl.author !== author || parsedUrl.permlink !== permlink) {
        errors.push('source.url does not point to source.author/source.permlink.')
      }
    }
    if (author && permlink) {
      sourceOut.author = author
      sourceOut.permlink = permlink
    }
    if (safeUrl && safeUrl.length <= MAX_SYNDICATION_URL) sourceOut.url = safeUrl

    if (sourceRaw.revisionVersion !== undefined && sourceRaw.revisionVersion !== null && sourceRaw.revisionVersion !== '') {
      try {
        const version = normalizeRevisionVersion(sourceRaw.revisionVersion)
        if (version) sourceOut.revisionVersion = version
      } catch (error) {
        errors.push(error.message)
      }
    }
    if (sourceRaw.revisionHash !== undefined && sourceRaw.revisionHash !== null && sourceRaw.revisionHash !== '') {
      try {
        const hash = normalizeHashField(sourceRaw.revisionHash, 0, 'source.revisionHash')
        if (hash) sourceOut.revisionHash = hash
      } catch (error) {
        errors.push(error.message)
      }
    }
    if (sourceRaw.contentHash !== undefined && sourceRaw.contentHash !== null && sourceRaw.contentHash !== '') {
      try {
        const hash = normalizeHashField(sourceRaw.contentHash, 64, 'source.contentHash')
        if (hash) sourceOut.contentHash = hash
      } catch (error) {
        errors.push(error.message)
      }
    }
  }

  const originalRaw = raw.original
  const originalOut = {}
  if (!isPlainObject(originalRaw)) {
    errors.push('original must be an object.')
  } else {
    const title = cappedString(originalRaw.title, MAX_TITLE_CHARS, 'original.title')
    if (title.error) errors.push(title.error)
    else originalOut.title = normalizeSourceTitle(title.value)

    const excerpt = cappedString(originalRaw.excerpt, MAX_SYNDICATION_EXCERPT, 'original.excerpt', { allowEmpty: true })
    if (excerpt.error) errors.push(excerpt.error)
    else originalOut.excerpt = excerpt.value

    const license = cappedString(originalRaw.license, MAX_SYNDICATION_LICENSE, 'original.license')
    if (license.error) errors.push(license.error)
    else originalOut.license = license.value

    if (originalRaw.licenseUrl !== undefined && originalRaw.licenseUrl !== null && originalRaw.licenseUrl !== '') {
      const licenseUrl = cappedString(originalRaw.licenseUrl, MAX_SYNDICATION_URL, 'original.licenseUrl')
      const safe = licenseUrl.error ? null : safeExternalUrl(licenseUrl.value)
      if (licenseUrl.error || !safe) errors.push('original.licenseUrl must be an http(s) URL.')
      else originalOut.licenseUrl = safe
    }
    if (originalRaw.publishedAt !== undefined && originalRaw.publishedAt !== null && originalRaw.publishedAt !== '') {
      if (typeof originalRaw.publishedAt !== 'string') {
        errors.push('original.publishedAt must be a date string.')
      } else {
        try {
          originalOut.publishedAt = toIsoDate(originalRaw.publishedAt, 'original.publishedAt')
        } catch (error) {
          errors.push(error.message)
        }
      }
    }
  }

  let republishedAt = ''
  if (typeof raw.republishedAt !== 'string') {
    errors.push('republishedAt must be a date string.')
  } else {
    try {
      republishedAt = toIsoDate(raw.republishedAt, 'republishedAt')
    } catch (error) {
      errors.push(error.message)
    }
  }

  let note
  if (raw.note !== undefined && raw.note !== null && raw.note !== '') {
    const checked = cappedString(raw.note, MAX_SYNDICATION_NOTE, 'note')
    if (checked.error) errors.push(checked.error)
    else note = checked.value.normalize('NFC').replace(/\r\n?/g, '\n')
  }

  let contentHash = ''
  if (typeof raw.contentHash !== 'string' || !HASH64_RE.test(raw.contentHash.trim().toLowerCase())) {
    errors.push('contentHash must be a 64-character SHA-256 hex string.')
  } else {
    contentHash = raw.contentHash.trim().toLowerCase()
  }
  if (sourceOut.contentHash && contentHash && sourceOut.contentHash !== contentHash) {
    errors.push('source.contentHash must match contentHash.')
  }

  if (errors.length) return { metadata: null, errors }
  return {
    metadata: {
      format: SYNDICATION_FORMAT,
      version: SYNDICATION_VERSION,
      source: sourceOut,
      original: originalOut,
      republishedAt,
      ...(note ? { note } : {}),
      contentHash
    },
    errors: []
  }
}

/**
 * Parse and strictly validate `banksia.syndication` metadata from a post's
 * json_metadata (object or JSON string). Returns normalized metadata or null.
 * Unknown fields are dropped and every string is capped.
 */
export function parseSyndicationMetadata (jsonMetadata) {
  const candidate = syndicationCandidate(jsonMetadata)
  if (!candidate) return null
  const { metadata, errors } = validateSyndication(candidate)
  return errors.length ? null : metadata
}

/**
 * Verify required fields and, when the fresh source body is provided, compare
 * its canonical hash with the recorded `contentHash`. `updated` is true when
 * fresh source content no longer matches; without a fresh body it stays false
 * (unknown) and no hash is invented.
 */
export function verifySyndicationMetadata ({ metadata, sourceBody, sourceTitle } = {}) {
  const raw = syndicationCandidate(metadata)
  const checked = validateSyndication(raw)
  const errors = checked.errors.slice()
  let sourceHash = ''
  let updated = false

  if (typeof sourceBody === 'string') {
    const rawTitle = isPlainObject(raw) && isPlainObject(raw.original) && typeof raw.original.title === 'string'
      ? raw.original.title
      : ''
    const title = typeof sourceTitle === 'string' && sourceTitle.trim() ? sourceTitle : rawTitle
    sourceHash = syndicationContentHash({ title, body: sourceBody })
    const recorded = isPlainObject(raw) && typeof raw.contentHash === 'string'
      ? raw.contentHash.trim().toLowerCase()
      : ''
    updated = sourceHash !== recorded
    if (!recorded) {
      if (!errors.some(message => message.startsWith('contentHash'))) errors.push('contentHash is required.')
    } else if (updated) {
      errors.push('The source content no longer matches metadata.contentHash.')
    }
  }

  return {
    valid: Boolean(checked.metadata) && errors.length === 0,
    errors,
    updated,
    sourceHash,
    metadata: checked.metadata
  }
}

function escapeLinkLabel (value, max = MAX_TITLE_CHARS) {
  return cleanOneLine(value, max).replace(/\\/g, '\\\\').replace(/([[\]])/g, '\\$1')
}

/**
 * Build the Markdown body for a republish: a visible provenance banner with
 * source credit, license link and note, then the source Markdown preserved
 * verbatim, then a hidden machine marker. Sanitization stays in the renderer.
 */
export function buildSyndicationBody ({ metadata, sourceBody } = {}) {
  const parsed = parseSyndicationMetadata(metadata)
  if (!parsed) throw new Error(t('publishingWire.error.metadataRequiredBanner'))
  if (typeof sourceBody !== 'string') throw new Error(t('publishingWire.error.sourceBodyRequiredBody'))

  const sourceUrl = parsed.source.url
  const licenseText = escapeLinkLabel(parsed.original.license, MAX_SYNDICATION_LICENSE)
  const licensePart = parsed.original.licenseUrl
    ? '[' + licenseText + '](' + parsed.original.licenseUrl + ')'
    : licenseText
  const lines = [
    '> **Republished with provenance** — originally by [@' + parsed.source.author + '](' + sourceUrl + ') on Hive.',
    '>',
    '> Source: [' + escapeLinkLabel(parsed.original.title) + '](' + sourceUrl + ')',
    '> License: ' + licensePart
  ]
  if (parsed.note) {
    const noteLine = String(parsed.note).replace(/\s*\n\s*/g, ' ').trim()
    if (noteLine) lines.push('> Note: ' + noteLine)
  }
  lines.push('> Republished: ' + parsed.republishedAt + ' · Content hash: `' + parsed.contentHash + '`')
  const footer = '\n\n<!-- banksia-syndication:v1 source=@' + parsed.source.author + '/' + parsed.source.permlink + ' contentHash=' + parsed.contentHash + ' -->'
  return lines.join('\n') + '\n\n' + sourceBody + footer
}

/**
 * Recover the preserved source Markdown from a body produced by
 * buildSyndicationBody. Returns null when the body has no provenance banner.
 */
export function extractSourceBodyFromSyndicationBody (body) {
  const text = String(body ?? '')
  if (!text.startsWith('> **Republished with provenance**')) return null
  const marker = text.lastIndexOf('\n\n<!-- banksia-syndication:v1 ')
  const withoutFooter = marker >= 0 ? text.slice(0, marker) : text
  const split = withoutFooter.indexOf('\n\n')
  if (split === -1) return null
  return withoutFooter.slice(split + 2)
}

/**
 * Build the posting-authority `comment` operation for a republish. Callers
 * still add it to the review queue explicitly; nothing is signed or broadcast.
 */
export function buildRepublishCommentOperation ({
  account,
  source,
  metadata,
  body,
  title,
  tags = [],
  community = '',
  beneficiaries = [],
  permlink = '',
  now = new Date()
} = {}) {
  const author = normalizeWireAccount(account)
  if (!author) throw new Error(t('publishingWire.error.accountRequired'))

  const parsed = parseSyndicationMetadata(metadata)
  if (!parsed) throw new Error(t('publishingWire.error.metadataRequiredRepublish'))
  const ref = normalizeSourceRef(source || parsed.source)
  if (ref.author !== parsed.source.author || ref.permlink !== parsed.source.permlink) {
    throw new Error(t('publishingWire.error.republishSourceMismatch'))
  }

  const cleanTitle = normalizeSourceTitle(title)
  if (!cleanTitle) throw new Error(t('publishingWire.error.republishTitleRequired'))
  if (cleanTitle.length > MAX_TITLE_CHARS) throw new Error(t('publishingWire.error.titlesLimit', { max: MAX_TITLE_CHARS }))
  if (typeof body !== 'string' || !body.trim()) throw new Error(t('publishingWire.error.republishBodyRequired'))
  const bodyBytes = new TextEncoder().encode(body).length
  if (bodyBytes > MAX_BODY_BYTES) throw new Error(t('publishingWire.error.bodyTooLarge', { bytes: bodyBytes, limit: MAX_BODY_BYTES }))

  const communityText = String(community ?? '').trim()
  const communityTag = communityText ? sanitizeTag(communityText) : ''
  if (communityText && !communityTag) throw new Error(t('publishingWire.error.communityTagInvalid'))

  let tagList = normalizeTags(tags)
  if (communityTag) tagList = [communityTag, ...tagList.filter(tag => tag !== communityTag)]
  if (!tagList.length) tagList = [WIRE_TAG]
  tagList = tagList.slice(0, MAX_TAGS)

  const parentPermlink = communityTag || tagList[0] || WIRE_TAG
  const postPermlink = String(permlink || '').trim().toLowerCase() || createPostPermlink(cleanTitle, now instanceof Date ? now : new Date(now))
  if (!PERMLINK_RE.test(postPermlink)) throw new Error(t('publishingWire.error.postPermlinkInvalid'))

  const jsonMetadata = {
    app: 'banksia.io',
    format: 'markdown',
    tags: tagList,
    banksia: {
      [SYNDICATION_KEY]: parsed
    }
  }

  return ['comment', {
    parent_author: '',
    parent_permlink: parentPermlink,
    author,
    permlink: postPermlink,
    title: cleanTitle,
    body,
    json_metadata: JSON.stringify(jsonMetadata),
    comment_options: buildCommentOptions({
      username: author,
      permlink: postPermlink,
      beneficiaries,
      rewards: undefined
    })
  }]
}

/** Queue action `[account, 'posting', ['comment', operation]]` for explicit review. */
export function buildRepublishQueueAction (options = {}) {
  const author = normalizeWireAccount(options.account)
  if (!author) throw new Error(t('publishingWire.error.accountRequired'))
  return [author, 'posting', buildRepublishCommentOperation({ ...options, account: author })]
}

function splitDiffLines (value) {
  const lines = String(value ?? '').replace(/\r\n?/g, '\n').split('\n')
  if (lines.length && lines[lines.length - 1] === '') lines.pop()
  return lines
}

function emptyDiffSummary () {
  return { available: false, additions: 0, removals: 0, unchanged: 0, truncated: false, changes: [] }
}

/**
 * Simple LCS line diff summary. Rows are capped for large posts; overflow is
 * counted honestly in additions/removals and flagged with `truncated`.
 */
export function lineDiffSummary (before, after, { maxLines = 400, maxChanges = 120 } = {}) {
  const left = splitDiffLines(before)
  const right = splitDiffLines(after)

  let start = 0
  while (start < left.length && start < right.length && left[start] === right[start]) start++
  let endLeft = left.length
  let endRight = right.length
  while (endLeft > start && endRight > start && left[endLeft - 1] === right[endRight - 1]) {
    endLeft--
    endRight--
  }

  const prefix = left.slice(0, start)
  const suffix = left.slice(endLeft)
  const midLeft = left.slice(start, endLeft)
  const midRight = right.slice(start, endRight)
  let truncated = false
  let workLeft = midLeft
  let workRight = midRight
  if (workLeft.length > maxLines) {
    workLeft = workLeft.slice(0, maxLines)
    truncated = true
  }
  if (workRight.length > maxLines) {
    workRight = workRight.slice(0, maxLines)
    truncated = true
  }

  const n = workLeft.length
  const m = workRight.length
  const columns = m + 1
  const table = new Uint32Array((n + 1) * columns)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * columns + j] = workLeft[i] === workRight[j]
        ? table[(i + 1) * columns + (j + 1)] + 1
        : Math.max(table[(i + 1) * columns + j], table[i * columns + j + 1])
    }
  }

  let additions = 0
  let removals = 0
  let unchanged = prefix.length + suffix.length
  const changes = []
  let i = 0
  let j = 0
  const pushChange = (type, text) => {
    if (type === 'add') additions++
    else removals++
    if (changes.length < maxChanges) changes.push({ type, text })
  }
  while (i < n && j < m) {
    if (workLeft[i] === workRight[j]) {
      unchanged++
      i++
      j++
    } else if (table[(i + 1) * columns + j] >= table[i * columns + j + 1]) {
      pushChange('remove', workLeft[i])
      i++
    } else {
      pushChange('add', workRight[j])
      j++
    }
  }
  while (i < n) {
    pushChange('remove', workLeft[i])
    i++
  }
  while (j < m) {
    pushChange('add', workRight[j])
    j++
  }
  if (truncated) {
    const extraLeft = midLeft.length - workLeft.length
    const extraRight = midRight.length - workRight.length
    removals += extraLeft
    additions += extraRight
  }

  return {
    available: true,
    additions,
    removals,
    unchanged,
    truncated,
    changes
  }
}

function previousSourceBodyOf (metadata) {
  if (!isPlainObject(metadata)) return null
  for (const key of ['previousSourceBody', 'sourceBody']) {
    if (typeof metadata[key] === 'string') return metadata[key]
  }
  if (isPlainObject(metadata.metadata)) {
    const nested = previousSourceBodyOf(metadata.metadata)
    if (nested !== null) return nested
  }
  if (isPlainObject(metadata.original) && typeof metadata.original.body === 'string') {
    return metadata.original.body
  }
  return null
}

/**
 * Compare a fresh source body (and optional title) with the recorded
 * provenance hash. Returns `{ updated, summary, ... }`; when the previous
 * source body is known (from a ledger entry, `previousSourceBody`, or the
 * republished body) the summary is a simple LCS line diff. No revision is
 * invented when the source body or previous body is unavailable.
 */
export function compareSourceRevision ({
  metadata,
  currentSourceBody,
  currentTitle,
  previousSourceBody = null
} = {}) {
  const parsed = parseSyndicationMetadata(metadata)
  if (!parsed) {
    return {
      valid: false,
      checked: false,
      updated: false,
      sourceHash: '',
      contentHash: '',
      titleChanged: false,
      summary: emptyDiffSummary(),
      errors: [t('publishingWire.error.metadataMissingOrInvalid')]
    }
  }
  const base = {
    valid: true,
    checked: false,
    updated: false,
    sourceHash: '',
    contentHash: parsed.contentHash,
    titleChanged: false,
    summary: emptyDiffSummary(),
    errors: []
  }
  if (typeof currentSourceBody !== 'string') {
    return { ...base, errors: [t('publishingWire.error.currentSourceUnavailable')] }
  }

  const currentTitleValue = typeof currentTitle === 'string' && currentTitle.trim()
    ? currentTitle
    : parsed.original.title
  const sourceHash = syndicationContentHash({ title: currentTitleValue, body: currentSourceBody })
  const updated = sourceHash !== parsed.contentHash
  const titleChanged = normalizeSourceTitle(currentTitleValue) !== normalizeSourceTitle(parsed.original.title)

  const previousBody = typeof previousSourceBody === 'string'
    ? previousSourceBody
    : previousSourceBodyOf(metadata)
  let summary
  if (previousBody !== null) {
    summary = lineDiffSummary(previousBody, currentSourceBody)
  } else {
    summary = {
      ...emptyDiffSummary(),
      available: false,
      currentLines: splitDiffLines(currentSourceBody).length
    }
  }

  return {
    ...base,
    checked: true,
    updated,
    sourceHash,
    titleChanged,
    summary,
    errors: updated ? [t('publishingWire.error.sourceContentChanged')] : []
  }
}

function currentSourceLookup (options) {
  if (!options) return new Map()
  if (options instanceof Map) return options
  if (!isPlainObject(options)) return new Map()
  const nested = options.currentSources || options.sources
  if (nested instanceof Map) return nested
  if (isPlainObject(nested)) return new Map(Object.entries(nested))
  return new Map(Object.entries(options))
}

function lookupCurrentSource (map, key, url) {
  if (map.has(key)) return map.get(key)
  if (map.has(key.toLowerCase())) return map.get(key.toLowerCase())
  if (url && map.has(url)) return map.get(url)
  for (const [rawKey, value] of map) {
    const normalized = String(rawKey || '').trim().toLowerCase()
    if (normalized === key) return value
  }
  return undefined
}

/**
 * Summarize public Wire posts: only posts carrying valid syndication metadata
 * are returned. When a current-source map keyed by `author/permlink` (or URL)
 * is supplied, each summary reports `updated` as true/false from the verified
 * hash; otherwise `updated` stays null (unchecked).
 */
export function summarizeWirePosts (posts, options = {}) {
  const sources = currentSourceLookup(options)
  const out = []
  for (const raw of Array.isArray(posts) ? posts : []) {
    const post = isPlainObject(raw?.post) ? raw.post : raw
    if (!isPlainObject(post)) continue
    const author = normalizeWireAccount(post.author)
    const permlink = typeof post.permlink === 'string' ? post.permlink.trim().toLowerCase() : ''
    if (!author || !PERMLINK_RE.test(permlink)) continue
    const metadata = parseSyndicationMetadata(post.json_metadata)
    if (!metadata) continue

    const sourceKey = metadata.source.author + '/' + metadata.source.permlink
    const lookup = lookupCurrentSource(sources, sourceKey, metadata.source.url)
    let currentBody = null
    let currentTitle = ''
    if (typeof lookup === 'string') {
      currentBody = lookup
    } else if (isPlainObject(lookup)) {
      currentBody = typeof lookup.body === 'string'
        ? lookup.body
        : typeof lookup.sourceBody === 'string'
          ? lookup.sourceBody
          : typeof lookup.currentSourceBody === 'string' ? lookup.currentSourceBody : null
      currentTitle = typeof lookup.title === 'string'
        ? lookup.title
        : typeof lookup.sourceTitle === 'string'
          ? lookup.sourceTitle
          : typeof lookup.currentTitle === 'string' ? lookup.currentTitle : ''
    }

    const sourceBody = extractSourceBodyFromSyndicationBody(post.body)
    let checked = false
    let updated = null
    let summary = emptyDiffSummary()
    if (typeof currentBody === 'string') {
      const comparison = compareSourceRevision({
        metadata,
        currentSourceBody: currentBody,
        currentTitle: currentTitle || undefined,
        previousSourceBody: sourceBody
      })
      checked = comparison.checked
      updated = comparison.checked ? comparison.updated : null
      summary = comparison.summary
    }

    out.push({
      key: author + '/' + permlink,
      author,
      permlink,
      title: String(post.title || '').trim(),
      created: post.created || post.created_at || '',
      url: sourceUrlFor(author, permlink),
      metadata,
      source: metadata.source,
      original: metadata.original,
      license: metadata.original.license,
      licenseUrl: metadata.original.licenseUrl || '',
      republishedAt: metadata.republishedAt,
      contentHash: metadata.contentHash,
      sourceBody,
      checked,
      updated,
      summary
    })
  }
  return out
}

function ledgerTimestamp (value, fallback) {
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value)
    if (Number.isFinite(ms)) return new Date(ms).toISOString()
  }
  return fallback
}

/**
 * Build one local wire ledger entry. Nothing leaves the browser; entries keep
 * the prepared metadata and body so the creator can review or later compare
 * the source revision.
 */
export function buildLocalWireEntry ({
  account = '',
  source,
  sourceTitle = '',
  sourceBody = '',
  metadata,
  title = '',
  tags = [],
  community = '',
  body = '',
  permlink = '',
  status = WIRE_STATUSES.PREPARED,
  now = Date.now(),
  id = ''
} = {}) {
  const parsed = parseSyndicationMetadata(metadata)
  if (!parsed) throw new Error(t('publishingWire.error.metadataRequiredLocalEntry'))
  if (!STATUS_VALUES.has(status)) throw new Error(t('publishingWire.error.unknownLedgerStatus'))
  const ref = normalizeSourceRef(source || parsed.source)
  if (ref.author !== parsed.source.author || ref.permlink !== parsed.source.permlink) {
    throw new Error(t('publishingWire.error.wireSourceMismatch'))
  }
  const cleanTitle = String(title || parsed.original.title || '').trim()
  if (!cleanTitle) throw new Error(t('publishingWire.error.wireTitleRequired'))
  if (cleanTitle.length > MAX_TITLE_CHARS) throw new Error(t('publishingWire.error.titlesLimit', { max: MAX_TITLE_CHARS }))
  const bodyText = typeof body === 'string' && body
    ? body
    : (typeof sourceBody === 'string' && sourceBody ? buildSyndicationBody({ metadata: parsed, sourceBody }) : '')
  if (bodyText.length > MAX_LOCAL_BODY) throw new Error(t('publishingWire.error.localBodyTooLarge'))
  const timestamp = toIsoDate(now, 'now')
  const entryId = String(id || '').trim() || ('wire-' + ref.author + '-' + ref.permlink + '-' + parsed.contentHash.slice(0, 12))

  return {
    id: entryId,
    status,
    account: normalizeWireAccount(account),
    source: { author: ref.author, permlink: ref.permlink, url: parsed.source.url },
    title: cleanTitle,
    tags: normalizeTags(tags),
    community: sanitizeTag(community),
    permlink: String(permlink || '').trim().toLowerCase(),
    metadata: parsed,
    body: bodyText,
    sourceTitle: String(sourceTitle || parsed.original.title || '').trim(),
    sourceBody: typeof sourceBody === 'string' ? sourceBody : '',
    createdAt: timestamp,
    updatedAt: timestamp
  }
}

function normalizeWireLedgerEntry (raw, now) {
  if (!isPlainObject(raw)) return null
  const metadata = parseSyndicationMetadata(raw.metadata || raw)
  if (!metadata) return null
  const status = STATUS_VALUES.has(raw.status) ? raw.status : WIRE_STATUSES.PREPARED
  const title = typeof raw.title === 'string' ? raw.title.trim() : metadata.original.title
  if (!title || title.length > MAX_TITLE_CHARS) return null
  const body = typeof raw.body === 'string' ? raw.body : ''
  const sourceBody = typeof raw.sourceBody === 'string' ? raw.sourceBody : ''
  if (body.length > MAX_LOCAL_BODY || sourceBody.length > MAX_LOCAL_BODY) return null
  const timestamp = toIsoDate(now, 'now')
  const id = typeof raw.id === 'string' && raw.id.trim()
    ? raw.id.trim()
    : 'wire-' + metadata.source.author + '-' + metadata.source.permlink + '-' + metadata.contentHash.slice(0, 12)
  return {
    id,
    status,
    account: normalizeWireAccount(raw.account),
    source: {
      author: metadata.source.author,
      permlink: metadata.source.permlink,
      url: metadata.source.url
    },
    title,
    tags: normalizeTags(raw.tags),
    community: typeof raw.community === 'string' ? sanitizeTag(raw.community) : '',
    permlink: typeof raw.permlink === 'string' ? raw.permlink.trim().toLowerCase() : '',
    metadata,
    body,
    sourceTitle: typeof raw.sourceTitle === 'string' ? raw.sourceTitle.trim() : metadata.original.title,
    sourceBody,
    createdAt: ledgerTimestamp(raw.createdAt, timestamp),
    updatedAt: ledgerTimestamp(raw.updatedAt, timestamp)
  }
}

/** Read the local wire ledger, discarding invalid or duplicate entries. */
export function readWireLedger (storage = browserStorage(), now = Date.now()) {
  const raw = readStoredJson(storage, WIRE_LEDGER_STORAGE_KEY)
  const list = Array.isArray(raw)
    ? raw
    : isPlainObject(raw) && Array.isArray(raw.entries) ? raw.entries : []
  const seen = new Set()
  const out = []
  for (const item of list) {
    const entry = normalizeWireLedgerEntry(item, now)
    if (!entry || seen.has(entry.id)) continue
    seen.add(entry.id)
    out.push(entry)
    if (out.length >= MAX_WIRE_LEDGER_ENTRIES) break
  }
  return out
}

/** Persist the local wire ledger. Returns false when storage is unavailable. */
export function writeWireLedger (storage = browserStorage(), entries = [], now = Date.now()) {
  const seen = new Set()
  const out = []
  const timestamp = toIsoDate(now, 'now')
  for (const item of Array.isArray(entries) ? entries : []) {
    const entry = normalizeWireLedgerEntry(item, timestamp)
    if (!entry || seen.has(entry.id)) continue
    seen.add(entry.id)
    out.push(entry)
    if (out.length >= MAX_WIRE_LEDGER_ENTRIES) break
  }
  return storageSetJson(storage, WIRE_LEDGER_STORAGE_KEY, {
    version: WIRE_LEDGER_VERSION,
    updatedAt: timestamp,
    entries: out
  })
}

/** Insert or replace one local wire ledger entry (newest first). */
export function upsertWireLedgerEntry (entries, entry) {
  const list = Array.isArray(entries) ? entries.filter(item => item && item.id !== entry?.id) : []
  if (!entry || !entry.id) return list
  return [entry, ...list].slice(0, MAX_WIRE_LEDGER_ENTRIES)
}

/** Remove one local wire ledger entry by id. */
export function removeWireLedgerEntry (entries, id) {
  return (Array.isArray(entries) ? entries : []).filter(entry => entry && entry.id !== id)
}

/** Update one local wire ledger entry's status, keeping its original timestamps. */
export function updateWireLedgerEntryStatus (entries, id, status, now = Date.now()) {
  if (!STATUS_VALUES.has(status)) return Array.isArray(entries) ? entries : []
  const timestamp = toIsoDate(now, 'now')
  return (Array.isArray(entries) ? entries : []).map(entry =>
    entry && entry.id === id ? { ...entry, status, updatedAt: timestamp } : entry
  )
}
