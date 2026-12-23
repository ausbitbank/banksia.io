// Encrypted draft rooms — local-first editorial handoff and merge.
//
// A room is a versioned editorial workspace for one draft: a base snapshot, a
// list of saved revisions, anchored comments and approvals. Nothing here talks
// to a server. Rooms can be stored in localStorage, exported as a passphrase-
// encrypted `.banksia-room` bundle, or merged three ways line by line.
//
// Content hashes and encryption use WebCrypto. Mutations are pure: they take a
// room and return a new normalized room. Only operations that need SHA-256
// (`createRoom`, `addRevision`, `hashRoomContent`, `verifyRoomHashes`) are
// async, plus sealing and opening bundles.

import {
  MAX_BODY_BYTES,
  MAX_TITLE_CHARS,
  MAX_TAGS,
  MAX_BENEFICIARIES,
  normalizeAuthorDisplay,
  normalizeBeneficiaries,
  normalizeTags
} from '../drafts'
import { storageGet, storageRemove, storageSetRaw } from '../../utils/storage'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const ROOM_VERSION = 1
export const ROOM_STORAGE_KEY = 'draftRooms'
export const ROOM_BUNDLE_FORMAT = 'banksia-room'
export const ROOM_BUNDLE_VERSION = 1
export const ROOM_FILE_EXTENSION = '.banksia-room'
export const ROOM_KDF_ITERATIONS = 210000
export const ROOM_KDF_MIN_ITERATIONS = 10000
export const ROOM_KDF_MAX_ITERATIONS = 5000000
export const ROOM_MIN_PASSPHRASE = 8

export const MAX_ROOM_TITLE_CHARS = MAX_TITLE_CHARS
export const MAX_ROOM_BODY_CHARS = MAX_BODY_BYTES * 2
export const MAX_ROOM_TAGS = MAX_TAGS
export const MAX_ROOM_BENEFICIARIES = MAX_BENEFICIARIES
export const MAX_ROOM_REVISIONS = 100
export const MAX_ROOM_COMMENTS = 200
export const MAX_ROOM_APPROVALS = 500
export const MAX_ROOM_TITLE_CHARS_ROOM = 255
export const MAX_AUTHOR_CHARS = 80
export const MAX_COMMENT_CHARS = 4000
export const MAX_ANCHOR_QUOTE_CHARS = 1000
export const MAX_ANCHOR_CONTEXT_CHARS = 40
export const MAX_ROOMS = 20
export const MAX_ROOM_BUNDLE_BYTES = 4 * 1024 * 1024
export const MAX_ROOM_PLAINTEXT_BYTES = 2 * 1024 * 1024
export const MAX_MERGE_LINES = 8000
export const MAX_MERGE_CELLS = 4000000

const SALT_BYTES = 16
const IV_BYTES = 12
const GCM_TAG_BYTES = 16
const ROOM_AAD_PREFIX = 'banksia.draft-room.v1'
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/
const HASH_RE = /^[0-9a-f]{64}$/

export class RoomError extends Error {
  constructor (code, message, options = {}) {
    super(message || code)
    this.name = 'RoomError'
    this.code = code
    if (options && options.cause !== undefined) this.cause = options.cause
  }
}

function subtle () {
  const api = globalThis.crypto && globalThis.crypto.subtle
  if (!api) throw new RoomError('crypto-unavailable', 'WebCrypto is not available in this browser.')
  return api
}

function randomBytes (length) {
  const api = globalThis.crypto
  if (!api || typeof api.getRandomValues !== 'function') {
    throw new RoomError('crypto-unavailable', 'A secure random source is not available in this browser.')
  }
  const bytes = new Uint8Array(length)
  api.getRandomValues(bytes)
  return bytes
}

function bytesToBinary (bytes) {
  const chunk = 0x8000
  let binary = ''
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk))
  }
  return binary
}

function toBase64Url (bytes) {
  return btoa(bytesToBinary(bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url (value, code = 'invalid-bundle') {
  const text = typeof value === 'string' ? value : ''
  if (!/^[A-Za-z0-9_-]+$/.test(text) || text.length % 4 === 1) {
    throw new RoomError(code, 'The room file contains invalid base64url data.')
  }
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)
  let binary
  try {
    binary = atob(padded)
  } catch (error) {
    throw new RoomError(code, 'The room file contains invalid base64url data.', { cause: error })
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function toHex (bytes) {
  let out = ''
  for (let index = 0; index < bytes.length; index += 1) {
    out += bytes[index].toString(16).padStart(2, '0')
  }
  return out
}

function cleanText (value, maxChars) {
  if (value === null || value === undefined) return ''
  return String(value)
    .replace(/\r\n?/g, '\n')
    .split('\u0000').join('')
    .slice(0, maxChars)
}

function normalizeTitle (value) {
  return cleanText(value, MAX_ROOM_TITLE_CHARS).replace(/\s+/g, ' ').trim()
}

function normalizeBody (value) {
  return cleanText(value, MAX_ROOM_BODY_CHARS)
}

function normalizeAuthor (value, fallback = 'local') {
  return normalizeAuthorDisplay(cleanText(value, MAX_AUTHOR_CHARS)) || fallback
}

function isValidId (value) {
  return typeof value === 'string' && ID_RE.test(value)
}

function isValidHash (value) {
  return typeof value === 'string' && HASH_RE.test(value)
}

function validTime (value, fallback = Date.now()) {
  const time = Number(value)
  return Number.isFinite(time) && time > 0 ? Math.floor(time) : fallback
}

function newId (prefix, now = Date.now()) {
  return prefix + '-' + validTime(now).toString(36) + '-' + Math.random().toString(36).slice(2, 10)
}

function uniqueId (prefix, items, now = Date.now()) {
  const used = new Set((Array.isArray(items) ? items : []).map(item => item && item.id))
  let id = newId(prefix, now)
  let salt = 0
  while (used.has(id)) {
    salt += 1
    id = newId(prefix + '-' + salt, now)
  }
  return id
}

function normalizeContent (raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    title: normalizeTitle(source.title),
    body: normalizeBody(source.body),
    tags: normalizeTags(source.tags),
    beneficiaries: normalizeBeneficiaries(source.beneficiaries)
  }
}

function normalizeAnchor (raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const quote = cleanText(raw.quote, MAX_ANCHOR_QUOTE_CHARS)
  if (!quote.trim()) return null
  const start = Number(raw.start)
  if (!Number.isInteger(start) || start < 0) return null
  return {
    quote,
    prefix: cleanText(raw.prefix, MAX_ANCHOR_CONTEXT_CHARS),
    suffix: cleanText(raw.suffix, MAX_ANCHOR_CONTEXT_CHARS),
    start
  }
}

function normalizeRevision (raw, now = Date.now(), fallbackAuthor = 'local') {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const content = normalizeContent(raw)
  return {
    id: isValidId(raw.id) ? raw.id : newId('rev', now),
    author: normalizeAuthor(raw.author, fallbackAuthor),
    createdAt: validTime(raw.createdAt, now),
    title: content.title,
    body: content.body,
    tags: content.tags,
    beneficiaries: content.beneficiaries,
    contentHash: isValidHash(raw.contentHash) ? raw.contentHash : ''
  }
}

function normalizeComment (raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const body = cleanText(raw.body, MAX_COMMENT_CHARS).trim()
  const anchor = normalizeAnchor(raw.anchor)
  if (!body || !anchor) return null
  return {
    id: isValidId(raw.id) ? raw.id : newId('cmt', now),
    author: normalizeAuthor(raw.author, 'local'),
    createdAt: validTime(raw.createdAt, now),
    anchor,
    body,
    resolved: raw.resolved === true
  }
}

function normalizeApproval (raw, now = Date.now(), revisionIds = new Set()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  if (!isValidId(raw.revisionId) || !revisionIds.has(raw.revisionId)) return null
  return {
    id: isValidId(raw.id) ? raw.id : newId('apr', now),
    author: normalizeAuthor(raw.author, 'local'),
    revisionId: raw.revisionId,
    createdAt: validTime(raw.createdAt, now)
  }
}

/**
 * Validate and normalize a stored or imported room. Unsupported versions fail
 * closed; text fields are trimmed/capped and oversized arrays keep their most
 * recent entries. Missing or malformed content hashes are left empty here and
 * rejected by `verifyRoomHashes` (used by sealed imports).
 */
export function normalizeRoom (raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new RoomError('invalid-room', 'The draft room is not valid.')
  }
  if (raw.v !== ROOM_VERSION) {
    if (typeof raw.v === 'number') {
      throw new RoomError('unsupported-version', `Draft room version ${raw.v} is not supported.`)
    }
    throw new RoomError('invalid-room', 'The draft room is missing its version.')
  }
  if (!isValidId(raw.id)) {
    throw new RoomError('invalid-room', 'The draft room id is not valid.')
  }

  const base = normalizeContent(raw.base)
  const revisionSource = Array.isArray(raw.revisions)
    ? raw.revisions.slice(-MAX_ROOM_REVISIONS)
    : []
  const revisions = []
  const revisionIds = new Set()
  for (const item of revisionSource) {
    const revision = normalizeRevision(item, now)
    if (!revision || revisionIds.has(revision.id)) continue
    revisionIds.add(revision.id)
    revisions.push(revision)
  }

  const commentSource = Array.isArray(raw.comments)
    ? raw.comments.slice(-MAX_ROOM_COMMENTS)
    : []
  const comments = []
  const commentIds = new Set()
  for (const item of commentSource) {
    const comment = normalizeComment(item, now)
    if (!comment || commentIds.has(comment.id)) continue
    commentIds.add(comment.id)
    comments.push(comment)
  }

  const approvalSource = Array.isArray(raw.approvals)
    ? raw.approvals.slice(-MAX_ROOM_APPROVALS)
    : []
  const approvals = []
  const approvalKeys = new Set()
  const approvalIds = new Set()
  for (const item of approvalSource) {
    const approval = normalizeApproval(item, now, revisionIds)
    if (!approval) continue
    const key = approval.author + '|' + approval.revisionId
    if (approvalKeys.has(key) || approvalIds.has(approval.id)) continue
    approvalKeys.add(key)
    approvalIds.add(approval.id)
    approvals.push(approval)
  }

  const title = raw.title !== undefined ? normalizeTitle(raw.title) : base.title
  return {
    v: ROOM_VERSION,
    id: raw.id,
    title,
    base,
    revisions,
    comments,
    approvals,
    updatedAt: validTime(raw.updatedAt, now)
  }
}

function revisionContent (revision) {
  return {
    title: revision.title,
    body: revision.body,
    tags: revision.tags,
    beneficiaries: revision.beneficiaries
  }
}

async function hashRoomContent (content) {
  const normalized = normalizeContent(content)
  const payload = JSON.stringify({
    title: normalized.title,
    body: normalized.body,
    tags: normalized.tags,
    beneficiaries: normalized.beneficiaries
  })
  let digest
  try {
    digest = await subtle().digest('SHA-256', encoder.encode(payload))
  } catch (error) {
    throw new RoomError('crypto-unavailable', 'The content hash could not be computed.', { cause: error })
  }
  return toHex(new Uint8Array(digest))
}

export { hashRoomContent }

/** Recompute every revision hash; a sealed or imported room must match all of them. */
export async function verifyRoomHashes (room) {
  const revisions = Array.isArray(room && room.revisions) ? room.revisions : []
  for (const revision of revisions) {
    const expected = await hashRoomContent(revision)
    if (!isValidHash(revision.contentHash) || revision.contentHash !== expected) {
      throw new RoomError('hash-mismatch', 'A room revision does not match its content hash.')
    }
  }
  return true
}

async function buildRevision (content, { id, author, createdAt, now }) {
  const contentHash = await hashRoomContent(content)
  return {
    id: isValidId(id) ? id : newId('rev', now),
    author: normalizeAuthor(author, 'local'),
    createdAt: validTime(createdAt, now),
    title: content.title,
    body: content.body,
    tags: content.tags,
    beneficiaries: content.beneficiaries,
    contentHash
  }
}

/** Create a room whose base is its first saved revision. */
export async function createRoom (overrides = {}, now = Date.now()) {
  const source = overrides && typeof overrides === 'object' && !Array.isArray(overrides) ? overrides : {}
  const content = normalizeContent(source)
  const author = normalizeAuthor(source.author, 'local')
  const createdAt = validTime(source.createdAt, now)
  const roomTitle = source.roomTitle !== undefined
    ? normalizeTitle(source.roomTitle)
    : (content.title || 'Untitled room')
  const revision = await buildRevision(content, {
    id: source.revisionId,
    author,
    createdAt,
    now
  })
  return normalizeRoom({
    v: ROOM_VERSION,
    id: isValidId(source.id) ? source.id : newId('room', now),
    title: roomTitle,
    base: content,
    revisions: [revision],
    comments: [],
    approvals: [],
    updatedAt: validTime(source.updatedAt, now)
  }, now)
}

/**
 * Append a revision and make its content the room base (the latest revision is
 * the base for the next edit or merge). Partial content fields keep the base's
 * current values.
 */
export async function addRevision (room, input = {}, now = Date.now()) {
  const current = normalizeRoom(room, now)
  if (current.revisions.length >= MAX_ROOM_REVISIONS) {
    throw new RoomError('room-full', 'This room has reached its revision limit.')
  }
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const content = normalizeContent({
    title: source.title !== undefined ? source.title : current.base.title,
    body: source.body !== undefined ? source.body : current.base.body,
    tags: source.tags !== undefined ? source.tags : current.base.tags,
    beneficiaries: source.beneficiaries !== undefined ? source.beneficiaries : current.base.beneficiaries
  })
  const previous = current.revisions[current.revisions.length - 1]
  const author = normalizeAuthor(source.author, previous ? previous.author : 'local')
  const revision = await buildRevision(content, {
    id: uniqueId('rev', current.revisions, now),
    author,
    createdAt: validTime(source.createdAt, now),
    now
  })
  return normalizeRoom({
    ...current,
    base: content,
    revisions: [...current.revisions, revision],
    updatedAt: validTime(now, current.updatedAt)
  }, now)
}

function findQuoteStart (text, quote, source) {
  const starts = []
  let from = 0
  while (from <= text.length - quote.length) {
    const index = text.indexOf(quote, from)
    if (index === -1) break
    starts.push(index)
    from = index + 1
  }
  if (!starts.length) return -1
  if (Number.isInteger(source.start) && starts.includes(source.start)) return source.start
  const hintPrefix = typeof source.prefix === 'string'
    ? cleanText(source.prefix, MAX_ANCHOR_CONTEXT_CHARS * 2)
    : ''
  const hintSuffix = typeof source.suffix === 'string'
    ? cleanText(source.suffix, MAX_ANCHOR_CONTEXT_CHARS * 2)
    : ''
  if (hintPrefix || hintSuffix) {
    const match = starts.find(start => {
      const prefixOk = !hintPrefix || text.slice(Math.max(0, start - hintPrefix.length), start) === hintPrefix
      const end = start + quote.length
      const suffixOk = !hintSuffix || text.slice(end, end + hintSuffix.length) === hintSuffix
      return prefixOk && suffixOk
    })
    if (match !== undefined) return match
  }
  return starts[0]
}

function deriveAnchor (body, source) {
  const text = normalizeBody(body)
  const quote = cleanText(source.quote, MAX_ANCHOR_QUOTE_CHARS)
  if (!quote.trim()) {
    throw new RoomError('invalid-input', 'A comment needs a quoted passage.')
  }
  const start = findQuoteStart(text, quote, source)
  if (start === -1) {
    throw new RoomError('anchor-not-found', 'The quoted passage is not in the current draft.')
  }
  const end = start + quote.length
  return {
    quote,
    prefix: text.slice(Math.max(0, start - MAX_ANCHOR_CONTEXT_CHARS), start),
    suffix: text.slice(end, end + MAX_ANCHOR_CONTEXT_CHARS),
    start
  }
}

/**
 * Add a comment anchored to a quote in the room's current base body. The
 * anchor's context and offset are derived from the body; `start`/`prefix`/
 * `suffix` on the input only disambiguate repeated quotes.
 */
export function addAnchoredComment (room, input = {}, now = Date.now()) {
  const current = normalizeRoom(room, now)
  if (current.comments.length >= MAX_ROOM_COMMENTS) {
    throw new RoomError('room-full', 'This room has reached its comment limit.')
  }
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const body = cleanText(source.body, MAX_COMMENT_CHARS).trim()
  if (!body) {
    throw new RoomError('invalid-input', 'Write a comment before adding it.')
  }
  const anchor = deriveAnchor(current.base.body, source)
  const comment = {
    id: uniqueId('cmt', current.comments, now),
    author: normalizeAuthor(source.author, 'local'),
    createdAt: validTime(source.createdAt, now),
    anchor,
    body,
    resolved: false
  }
  return normalizeRoom({
    ...current,
    comments: [...current.comments, comment],
    updatedAt: validTime(now, current.updatedAt)
  }, now)
}

/** Resolve or reopen a comment. Unknown comment ids are rejected. */
export function setCommentResolved (room, commentId, resolved = true, now = Date.now()) {
  const current = normalizeRoom(room, now)
  const target = current.comments.find(comment => comment.id === commentId)
  if (!target) {
    throw new RoomError('not-found', 'That comment is not in this room.')
  }
  const nextResolved = resolved === true
  if (target.resolved === nextResolved) return current
  return normalizeRoom({
    ...current,
    comments: current.comments.map(comment => (
      comment.id === commentId ? { ...comment, resolved: nextResolved } : comment
    )),
    updatedAt: validTime(now, current.updatedAt)
  }, now)
}

/** Record an approval for a revision. The same author cannot approve twice. */
export function approveRevision (room, input = {}, now = Date.now()) {
  const current = normalizeRoom(room, now)
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const revisionId = source.revisionId
  if (!isValidId(revisionId)) {
    throw new RoomError('invalid-input', 'Choose a revision to approve.')
  }
  if (!current.revisions.some(revision => revision.id === revisionId)) {
    throw new RoomError('not-found', 'That revision is not in this room.')
  }
  const author = normalizeAuthor(source.author, 'local')
  if (current.approvals.some(item => item.author === author && item.revisionId === revisionId)) {
    return current
  }
  if (current.approvals.length >= MAX_ROOM_APPROVALS) {
    throw new RoomError('room-full', 'This room has reached its approval limit.')
  }
  const approval = {
    id: isValidId(source.id) ? source.id : uniqueId('apr', current.approvals, now),
    author,
    revisionId,
    createdAt: validTime(source.createdAt, now)
  }
  if (current.approvals.some(item => item.id === approval.id)) {
    approval.id = uniqueId('apr', current.approvals, now)
  }
  return normalizeRoom({
    ...current,
    approvals: [...current.approvals, approval],
    updatedAt: validTime(now, current.updatedAt)
  }, now)
}

/** Update room-level metadata (the room title). Content edits become revisions. */
export function updateRoomMeta (room, patch = {}, now = Date.now()) {
  const current = normalizeRoom(room, now)
  const source = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {}
  const title = source.title !== undefined ? normalizeTitle(source.title) : current.title
  if (title === current.title) return current
  return normalizeRoom({
    ...current,
    title,
    updatedAt: validTime(now, current.updatedAt)
  }, now)
}

// ---------------------------------------------------------------------------
// Line-based three-way merge

function splitLines (text) {
  return String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
}

function sideHunks (baseLines, sideLines) {
  let prefix = 0
  const maxPrefix = Math.min(baseLines.length, sideLines.length)
  while (prefix < maxPrefix && baseLines[prefix] === sideLines[prefix]) prefix += 1
  let suffix = 0
  const maxSuffix = Math.min(baseLines.length - prefix, sideLines.length - prefix)
  while (
    suffix < maxSuffix &&
    baseLines[baseLines.length - 1 - suffix] === sideLines[sideLines.length - 1 - suffix]
  ) suffix += 1

  const a = baseLines.slice(prefix, baseLines.length - suffix)
  const b = sideLines.slice(prefix, sideLines.length - suffix)
  if (!a.length && !b.length) return []
  if (!a.length) return [{ start: prefix, end: prefix, lines: b.slice() }]
  if (!b.length) return [{ start: prefix, end: prefix + a.length, lines: [] }]

  if (
    a.length + b.length > MAX_MERGE_LINES ||
    (a.length + 1) * (b.length + 1) > MAX_MERGE_CELLS
  ) {
    throw new RoomError('merge-too-large', 'These drafts are too large to merge line by line.')
  }

  const width = b.length + 1
  const dp = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      const index = i * width + j
      if (a[i] === b[j]) {
        dp[index] = dp[index + width + 1] + 1
      } else {
        const down = dp[index + width]
        const right = dp[index + 1]
        dp[index] = down >= right ? down : right
      }
    }
  }

  const matches = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      matches.push([i, j])
      i += 1
      j += 1
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
      i += 1
    } else {
      j += 1
    }
  }

  const hunks = []
  let baseIndex = 0
  let sideIndex = 0
  for (const [matchBase, matchSide] of matches) {
    if (matchBase > baseIndex || matchSide > sideIndex) {
      hunks.push({
        start: prefix + baseIndex,
        end: prefix + matchBase,
        lines: b.slice(sideIndex, matchSide)
      })
    }
    baseIndex = matchBase + 1
    sideIndex = matchSide + 1
  }
  if (baseIndex < a.length || sideIndex < b.length) {
    hunks.push({
      start: prefix + baseIndex,
      end: prefix + a.length,
      lines: b.slice(sideIndex)
    })
  }
  return hunks
}

function hunksConflict (left, right) {
  const leftInsert = left.start === left.end
  const rightInsert = right.start === right.end
  if (leftInsert && rightInsert) return left.start === right.start
  if (leftInsert) return right.start < left.start && left.start < right.end
  if (rightInsert) return left.start < right.start && right.start < left.end
  return left.start < right.end && right.start < left.end
}

function groupEdits (oursHunks, theirsHunks) {
  const edits = [
    ...oursHunks.map(hunk => ({ side: 'ours', start: hunk.start, end: hunk.end, lines: hunk.lines })),
    ...theirsHunks.map(hunk => ({ side: 'theirs', start: hunk.start, end: hunk.end, lines: hunk.lines }))
  ].sort((left, right) => (
    left.start - right.start ||
    left.end - right.end ||
    (left.side === right.side ? 0 : left.side === 'ours' ? -1 : 1)
  ))

  const groups = []
  for (const edit of edits) {
    const current = groups[groups.length - 1]
    if (current && current.edits.some(other => hunksConflict(other, edit))) {
      current.edits.push(edit)
      current.spanStart = Math.min(current.spanStart, edit.start)
      current.spanEnd = Math.max(current.spanEnd, edit.end)
    } else {
      groups.push({ edits: [edit], spanStart: edit.start, spanEnd: edit.end })
    }
  }
  return groups
}

function applyGroupEdits (baseLines, group, side) {
  const edits = group.edits
    .filter(edit => edit.side === side)
    .sort((left, right) => left.start - right.start || left.end - right.end)
  if (!edits.length) return []
  const out = []
  let cursor = group.spanStart
  for (const edit of edits) {
    if (edit.start > cursor) out.push(...baseLines.slice(cursor, edit.start))
    out.push(...edit.lines)
    cursor = Math.max(cursor, edit.end)
  }
  if (cursor < group.spanEnd) out.push(...baseLines.slice(cursor, group.spanEnd))
  return out
}

function sameEdits (left, right) {
  if (left.length !== right.length) return false
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index]
    const b = right[index]
    if (!a || !b) return false
    if (a.start !== b.start || a.end !== b.end || a.lines.length !== b.lines.length) return false
    for (let line = 0; line < a.lines.length; line += 1) {
      if (a.lines[line] !== b.lines[line]) return false
    }
  }
  return true
}

/**
 * Line-based three-way merge of `base`, `ours` and `theirs`.
 *
 * Non-overlapping edits from both sides apply cleanly. Identical edits apply
 * once. Overlapping edits and differing insertions at the same line position
 * become conflicts with deterministic `<<<<<<< ours` / `=======` /
 * `>>>>>>> theirs` markers. Returns `{ text, clean, conflicts }` where each
 * conflict is `{ start, ours, theirs }` and `start` is the 0-based base line.
 */
export function threeWayMerge ({ base = '', ours = '', theirs = '' } = {}) {
  const baseLines = splitLines(base)
  const oursHunks = sideHunks(baseLines, splitLines(ours))
  const theirsHunks = sideHunks(baseLines, splitLines(theirs))
  if (!oursHunks.length && !theirsHunks.length) {
    return { text: baseLines.join('\n'), clean: true, conflicts: [] }
  }

  const groups = groupEdits(oursHunks, theirsHunks)
  const out = []
  const conflicts = []
  let cursor = 0

  for (const group of groups) {
    if (group.spanStart > cursor) {
      out.push(...baseLines.slice(cursor, group.spanStart))
    }
    const oursEdits = group.edits
      .filter(edit => edit.side === 'ours')
      .sort((left, right) => left.start - right.start || left.end - right.end)
    const theirsEdits = group.edits
      .filter(edit => edit.side === 'theirs')
      .sort((left, right) => left.start - right.start || left.end - right.end)
    const oursLines = applyGroupEdits(baseLines, group, 'ours')
    const theirsLines = applyGroupEdits(baseLines, group, 'theirs')

    if (!oursEdits.length) {
      out.push(...theirsLines)
    } else if (!theirsEdits.length) {
      out.push(...oursLines)
    } else if (sameEdits(oursEdits, theirsEdits)) {
      out.push(...oursLines)
    } else {
      conflicts.push({
        start: group.spanStart,
        ours: oursLines.join('\n'),
        theirs: theirsLines.join('\n')
      })
      out.push('<<<<<<< ours', ...oursLines, '=======', ...theirsLines, '>>>>>>> theirs')
    }
    cursor = Math.max(cursor, group.spanEnd)
  }
  if (cursor < baseLines.length) out.push(...baseLines.slice(cursor))

  return {
    text: out.join('\n'),
    clean: conflicts.length === 0,
    conflicts
  }
}

function resolveRevisionContent (room, value, label) {
  if (typeof value === 'string') {
    const revision = room.revisions.find(item => item.id === value)
    if (!revision) throw new RoomError('not-found', `The ${label} revision is not in this room.`)
    return revisionContent(revision)
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (typeof value.id === 'string' && value.title === undefined && value.body === undefined) {
      const revision = room.revisions.find(item => item.id === value.id)
      if (!revision) throw new RoomError('not-found', `The ${label} revision is not in this room.`)
      return revisionContent(revision)
    }
    return normalizeContent(value)
  }
  throw new RoomError('invalid-input', `Choose a ${label} revision to merge.`)
}

function mergeScalarField (base, ours, theirs) {
  if (ours === theirs) return { value: ours, conflict: false }
  if (ours === base) return { value: theirs, conflict: false }
  if (theirs === base) return { value: ours, conflict: false }
  return { value: ours, conflict: true }
}

function mergeJsonField (base, ours, theirs) {
  const baseJson = JSON.stringify(base)
  const oursJson = JSON.stringify(ours)
  const theirsJson = JSON.stringify(theirs)
  if (oursJson === theirsJson) return { value: ours, conflict: false }
  if (oursJson === baseJson) return { value: theirs, conflict: false }
  if (theirsJson === baseJson) return { value: ours, conflict: false }
  return { value: ours, conflict: true }
}

/**
 * Merge two revisions of a room with the base content as the common ancestor.
 * `oursRevision`, `theirsRevision` and `base` accept a revision id, a revision
 * object or a content object. Returns the merged text/conflicts, per-field
 * conflicts (`title`, `tags`, `beneficiaries`) with base/ours/theirs values,
 * and a draft. `clean` is true only when neither the body nor any field
 * conflicts; conflicting fields default to ours in `draft` and must be
 * resolved explicitly by the caller.
 */
export function mergeRoomRevisions ({ room, oursRevision, theirsRevision, base } = {}) {
  const current = normalizeRoom(room)
  const ours = resolveRevisionContent(current, oursRevision, 'ours')
  const theirs = resolveRevisionContent(current, theirsRevision, 'theirs')
  const baseContent = base === undefined
    ? normalizeContent(current.base)
    : resolveRevisionContent(current, base, 'base')
  const merged = threeWayMerge({ base: baseContent.body, ours: ours.body, theirs: theirs.body })
  const title = mergeScalarField(baseContent.title, ours.title, theirs.title)
  const tags = mergeJsonField(baseContent.tags, ours.tags, theirs.tags)
  const beneficiaries = mergeJsonField(baseContent.beneficiaries, ours.beneficiaries, theirs.beneficiaries)
  const fieldConflicts = []
  if (title.conflict) {
    fieldConflicts.push({
      field: 'title',
      base: baseContent.title,
      ours: ours.title,
      theirs: theirs.title
    })
  }
  if (tags.conflict) {
    fieldConflicts.push({
      field: 'tags',
      base: baseContent.tags,
      ours: ours.tags,
      theirs: theirs.tags
    })
  }
  if (beneficiaries.conflict) {
    fieldConflicts.push({
      field: 'beneficiaries',
      base: baseContent.beneficiaries,
      ours: ours.beneficiaries,
      theirs: theirs.beneficiaries
    })
  }
  return {
    clean: merged.clean && fieldConflicts.length === 0,
    text: merged.text,
    conflicts: merged.conflicts,
    fieldConflicts,
    draft: {
      title: title.value,
      body: merged.text,
      tags: tags.value,
      beneficiaries: beneficiaries.value
    }
  }
}

// ---------------------------------------------------------------------------
// Passphrase encryption (.banksia-room bundle)

function roomAadBytes (roomId) {
  return encoder.encode(`${ROOM_AAD_PREFIX}|${ROOM_BUNDLE_FORMAT}|${ROOM_BUNDLE_VERSION}|${roomId}`)
}

async function deriveRoomKey (passphrase, salt, iterations) {
  const material = await subtle().importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  return subtle().deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

/**
 * Seal a room into a `.banksia-room` JSON bundle. PBKDF2-SHA256 derives an
 * AES-256-GCM key; AAD binds the format, bundle version and room id. The
 * returned string is the exact file content.
 */
export async function sealRoom ({
  room,
  passphrase,
  iterations = ROOM_KDF_ITERATIONS
} = {}) {
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new RoomError('invalid-input', 'Enter a passphrase to seal this room.')
  }
  if (passphrase.length < ROOM_MIN_PASSPHRASE) {
    throw new RoomError('weak-passphrase', `Use a passphrase of at least ${ROOM_MIN_PASSPHRASE} characters.`)
  }
  if (
    !Number.isInteger(iterations) ||
    iterations < ROOM_KDF_MIN_ITERATIONS ||
    iterations > ROOM_KDF_MAX_ITERATIONS
  ) {
    throw new RoomError('invalid-input', 'The key derivation iteration count is not supported.')
  }
  const normalized = normalizeRoom(room)
  await verifyRoomHashes(normalized)

  const plaintext = encoder.encode(JSON.stringify(normalized))
  if (plaintext.length > MAX_ROOM_PLAINTEXT_BYTES) {
    throw new RoomError('too-large', 'This room is too large to seal in one bundle.')
  }

  const salt = randomBytes(SALT_BYTES)
  const iv = randomBytes(IV_BYTES)
  const key = await deriveRoomKey(passphrase, salt, iterations)
  let ciphertext
  try {
    ciphertext = await subtle().encrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: roomAadBytes(normalized.id),
        tagLength: 128
      },
      key,
      plaintext
    )
  } catch (error) {
    throw new RoomError('crypto-unavailable', 'The room could not be encrypted.', { cause: error })
  }

  const bundle = JSON.stringify({
    format: ROOM_BUNDLE_FORMAT,
    version: ROOM_BUNDLE_VERSION,
    roomId: normalized.id,
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations,
      salt: toBase64Url(salt)
    },
    iv: toBase64Url(iv),
    ct: toBase64Url(new Uint8Array(ciphertext))
  })
  if (encoder.encode(bundle).length > MAX_ROOM_BUNDLE_BYTES) {
    throw new RoomError('too-large', 'This room is too large to seal in one bundle.')
  }
  return bundle
}

/**
 * Open and authenticate a `.banksia-room` bundle. Wrong passphrases, tampered
 * ciphertext, AAD mismatches and unsupported versions fail closed.
 */
export async function openRoom ({ bundle, passphrase } = {}) {
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new RoomError('invalid-input', 'Enter the passphrase for this room file.')
  }

  let envelope
  if (typeof bundle === 'string') {
    if (!bundle.trim()) throw new RoomError('invalid-bundle', 'This room file is empty.')
    if (encoder.encode(bundle).length > MAX_ROOM_BUNDLE_BYTES) {
      throw new RoomError('too-large', 'This room file is too large.')
    }
    try {
      envelope = JSON.parse(bundle)
    } catch (error) {
      throw new RoomError('invalid-bundle', 'This room file is not valid JSON.', { cause: error })
    }
  } else if (bundle && typeof bundle === 'object' && !Array.isArray(bundle)) {
    try {
      if (encoder.encode(JSON.stringify(bundle)).length > MAX_ROOM_BUNDLE_BYTES) {
        throw new RoomError('too-large', 'This room file is too large.')
      }
    } catch (error) {
      if (error instanceof RoomError) throw error
      throw new RoomError('invalid-bundle', 'This room file is not valid.', { cause: error })
    }
    envelope = bundle
  } else {
    throw new RoomError('invalid-bundle', 'This room file is not valid.')
  }

  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new RoomError('invalid-bundle', 'This room file is not valid.')
  }
  if (envelope.format !== ROOM_BUNDLE_FORMAT) {
    throw new RoomError('invalid-bundle', 'This file is not a Banksia draft room bundle.')
  }
  if (envelope.version !== ROOM_BUNDLE_VERSION) {
    throw new RoomError('unsupported-version', `Draft room bundle version ${envelope.version} is not supported.`)
  }
  if (!isValidId(envelope.roomId)) {
    throw new RoomError('invalid-bundle', 'This room file is missing its room id.')
  }

  const kdf = envelope.kdf && typeof envelope.kdf === 'object' ? envelope.kdf : null
  if (!kdf || kdf.name !== 'PBKDF2' || kdf.hash !== 'SHA-256') {
    throw new RoomError('invalid-bundle', 'This room file uses an unsupported key derivation.')
  }
  if (typeof kdf.iterations !== 'number') {
    throw new RoomError('invalid-bundle', 'This room file has invalid key derivation parameters.')
  }
  const iterations = kdf.iterations
  if (
    !Number.isInteger(iterations) ||
    iterations < ROOM_KDF_MIN_ITERATIONS ||
    iterations > ROOM_KDF_MAX_ITERATIONS
  ) {
    throw new RoomError('invalid-bundle', 'This room file has invalid key derivation parameters.')
  }

  const salt = fromBase64Url(kdf.salt)
  const iv = fromBase64Url(envelope.iv)
  const ciphertext = fromBase64Url(envelope.ct)
  if (
    salt.length !== SALT_BYTES ||
    iv.length !== IV_BYTES ||
    ciphertext.length < GCM_TAG_BYTES ||
    ciphertext.length > MAX_ROOM_BUNDLE_BYTES
  ) {
    throw new RoomError('invalid-bundle', 'This room file is not valid.')
  }

  const key = await deriveRoomKey(passphrase, salt, iterations)
  let plaintext
  try {
    plaintext = await subtle().decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: roomAadBytes(envelope.roomId),
        tagLength: 128
      },
      key,
      ciphertext
    )
  } catch (error) {
    throw new RoomError('decrypt-failed', 'The passphrase is incorrect or the room file has been altered.', { cause: error })
  }

  if (plaintext.byteLength > MAX_ROOM_PLAINTEXT_BYTES) {
    throw new RoomError('too-large', 'This room file is too large.')
  }
  let parsed
  try {
    parsed = JSON.parse(decoder.decode(plaintext))
  } catch (error) {
    throw new RoomError('invalid-bundle', 'The sealed room could not be read.', { cause: error })
  }
  if (!parsed || typeof parsed !== 'object' || parsed.id !== envelope.roomId) {
    throw new RoomError('invalid-bundle', 'The sealed room does not match its room id.')
  }
  const room = normalizeRoom(parsed)
  await verifyRoomHashes(room)
  return room
}

// ---------------------------------------------------------------------------
// `.banksia-room` file helpers

/** A short, readable file name for a room bundle. */
export function roomBundleFileName (room) {
  const title = typeof room === 'string'
    ? room
    : (room && (room.title || (room.base && room.base.title))) || ''
  const slug = String(title)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return (slug || 'draft-room') + ROOM_FILE_EXTENSION
}

/** Trigger a browser download for a sealed room bundle. */
export function downloadRoomBundle (bundle, filename = 'draft-room.banksia-room') {
  if (typeof bundle !== 'string' || !bundle || typeof document === 'undefined') return false
  const blob = new Blob([bundle], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

/** Read a `.banksia-room` file into text, enforcing the bundle size cap. */
export async function readRoomBundleFile (file) {
  if (!file || typeof file.text !== 'function') {
    throw new RoomError('invalid-input', 'Choose a .banksia-room file to import.')
  }
  if (Number(file.size) > MAX_ROOM_BUNDLE_BYTES) {
    throw new RoomError('too-large', 'That room file is too large.')
  }
  let text
  try {
    text = await file.text()
  } catch (error) {
    throw new RoomError('invalid-bundle', 'That room file could not be read.', { cause: error })
  }
  if (typeof text !== 'string' || !text.trim()) {
    throw new RoomError('invalid-bundle', 'That room file is empty.')
  }
  if (encoder.encode(text).length > MAX_ROOM_BUNDLE_BYTES) {
    throw new RoomError('too-large', 'That room file is too large.')
  }
  return text
}

// ---------------------------------------------------------------------------
// Local room storage

/** Read locally stored rooms. Corrupt entries are skipped safely. */
export function readRooms (storage, now = Date.now()) {
  try {
    const raw = storageGet(storage, ROOM_STORAGE_KEY)
    if (raw === null || raw === undefined || raw === '') return []
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed && parsed.rooms)
        ? parsed.rooms
        : []
    const rooms = []
    for (const item of list) {
      try {
        rooms.push(normalizeRoom(item, now))
      } catch {
        // Skip a corrupt stored room rather than losing every room.
      }
    }
    return rooms.sort((left, right) => right.updatedAt - left.updatedAt).slice(0, MAX_ROOMS)
  } catch {
    storageRemove(storage, ROOM_STORAGE_KEY)
    return []
  }
}

/** Persist rooms locally. Returns false when storage is unavailable or full. */
export function writeRooms (storage, rooms, now = Date.now()) {
  const normalized = []
  for (const item of Array.isArray(rooms) ? rooms : []) {
    try {
      normalized.push(normalizeRoom(item, now))
    } catch {
      // Skip a room that cannot be normalized.
    }
  }
  normalized.sort((left, right) => right.updatedAt - left.updatedAt)
  const kept = normalized.slice(0, MAX_ROOMS)
  if (!kept.length) {
    storageRemove(storage, ROOM_STORAGE_KEY)
    return true
  }
  try {
    return storageSetRaw(storage, ROOM_STORAGE_KEY, JSON.stringify({
      version: ROOM_VERSION,
      savedAt: now,
      rooms: kept
    }))
  } catch {
    return false
  }
}

/** Insert or replace a room in a list, keeping the newest rooms. */
export function upsertRoom (rooms, room, now = Date.now()) {
  const next = normalizeRoom(room, now)
  const list = Array.isArray(rooms) ? rooms.slice() : []
  const index = list.findIndex(item => item && item.id === next.id)
  if (index === -1) list.push(next)
  else list[index] = next
  return list
    .map(item => {
      try {
        return normalizeRoom(item, now)
      } catch {
        return null
      }
    })
    .filter(Boolean)
    .sort((left, right) => right.updatedAt - left.updatedAt)
    .slice(0, MAX_ROOMS)
}

export function removeRoomById (rooms, id) {
  return (Array.isArray(rooms) ? rooms : []).filter(room => room && room.id !== id)
}
