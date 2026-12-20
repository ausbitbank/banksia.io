import DiffMatchPatch from 'diff-match-patch'
import { loadCached } from '../cache'
import { CACHE_TTL } from '../chain/chainCache'

export const HAFBE_BASE_URL = 'https://api.syncad.com/hafbe-api'
const PAGE_SIZE = 1000
const MAX_PAGES = 5
const REQUEST_TIMEOUT_MS = 8000
const DIFF_CONTEXT_LINES = 3

export class RevisionHistoryError extends Error {
  constructor (code, message, options = {}) {
    super(message)
    this.name = 'RevisionHistoryError'
    this.code = code
    if (options.cause) this.cause = options.cause
  }
}

export function parseRevisionMetadata (value) {
  if (value && typeof value === 'object') return value
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export function revisionEditReason (metadata) {
  const reason = metadata?.banksia?.edit_reason
  return typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 280) : ''
}

function isPatchText (text) {
  return /^\s*@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/.test(text || '')
}

function applyTextRevision (previous, next) {
  const nextText = typeof next === 'string' ? next : ''
  if (!isPatchText(nextText)) return { text: nextText, reconstructedFrom: 'full' }
  const dmp = new DiffMatchPatch()
  let patches
  try {
    patches = dmp.patch_fromText(nextText)
  } catch (error) {
    throw new RevisionHistoryError('reconstruction', 'An on-chain edit patch could not be parsed', { cause: error })
  }
  if (!patches || patches.length === 0) {
    throw new RevisionHistoryError('reconstruction', 'An on-chain edit patch contained no patch data')
  }
  let applied
  try {
    applied = dmp.patch_apply(patches, previous || '')
  } catch (error) {
    throw new RevisionHistoryError('reconstruction', 'An on-chain edit patch could not be applied', { cause: error })
  }
  const [text, results] = applied
  if (!Array.isArray(results) || results.length === 0 || !results.every(Boolean)) {
    throw new RevisionHistoryError('reconstruction', 'An on-chain edit patch did not apply cleanly')
  }
  return { text, reconstructedFrom: 'patch' }
}

function operationValue (entry) {
  if (!entry || typeof entry !== 'object') return null
  const wrapped = entry.op && typeof entry.op === 'object' ? entry.op : entry
  const type = wrapped.type || entry.op_type
  if (type && type !== 'comment_operation') return null
  const value = wrapped.value || (wrapped.author !== undefined ? wrapped : entry.value)
  return value && typeof value === 'object' ? value : null
}

function normalizeOperations (operations, { author = '', permlink = '' } = {}) {
  if (!Array.isArray(operations)) return []
  const normalized = []
  operations.forEach((entry, index) => {
    const value = operationValue(entry)
    if (!value) return
    const opAuthor = typeof value.author === 'string' ? value.author : ''
    const opPermlink = typeof value.permlink === 'string' ? value.permlink : ''
    if (author && opAuthor && opAuthor !== author) return
    if (permlink && opPermlink && opPermlink !== permlink) return
    const metadataRaw = value.json_metadata === undefined
      ? ''
      : (typeof value.json_metadata === 'string' ? value.json_metadata : JSON.stringify(value.json_metadata))
    normalized.push({
      order: index,
      operationId: entry.operation_id === undefined ? '' : String(entry.operation_id),
      block: Number(entry.block) || 0,
      trxId: typeof entry.trx_id === 'string' ? entry.trx_id : '',
      trxInBlock: Number(entry.trx_in_block) || 0,
      opPos: Number(entry.op_pos) || 0,
      timestamp: typeof entry.timestamp === 'string' ? entry.timestamp : '',
      author: opAuthor,
      permlink: opPermlink,
      parentAuthor: typeof value.parent_author === 'string' ? value.parent_author : '',
      parentPermlink: typeof value.parent_permlink === 'string' ? value.parent_permlink : '',
      title: typeof value.title === 'string' ? value.title : '',
      body: typeof value.body === 'string' ? value.body : '',
      metadataRaw
    })
  })
  return normalized.sort(compareOperations)
}

function compareDigitStrings (left, right) {
  const a = left.replace(/^0+/, '')
  const b = right.replace(/^0+/, '')
  if (a.length !== b.length) return a.length - b.length
  if (a === b) return 0
  return a < b ? -1 : 1
}

function compareOperations (left, right) {
  const leftId = left.operationId
  const rightId = right.operationId
  if (/^\d+$/.test(leftId) && /^\d+$/.test(rightId)) {
    const idDiff = compareDigitStrings(leftId, rightId)
    if (idDiff) return idDiff
  }
  if (left.block !== right.block) return left.block - right.block
  if (left.trxInBlock !== right.trxInBlock) return left.trxInBlock - right.trxInBlock
  if (left.opPos !== right.opPos) return left.opPos - right.opPos
  return left.order - right.order
}

export function buildRevisions (operations = [], options = {}) {
  const {
    expectedBody,
    expectedTitle,
    totalOperations,
    truncated = false,
    author = '',
    permlink = ''
  } = options
  const ordered = normalizeOperations(operations, { author, permlink })
  const versions = []
  let previousTitle = ''
  let previousBody = ''
  let previousMetadataRaw = null

  ordered.forEach((operation, index) => {
    const first = index === 0
    let title = operation.title
    let body = operation.body
    let reconstructedFrom = 'full'
    if (first) {
      if (isPatchText(body) || isPatchText(title)) {
        throw new RevisionHistoryError('reconstruction', 'The first comment operation contained a patch instead of the full post')
      }
    } else {
      const titleRevision = applyTextRevision(previousTitle, operation.title)
      const bodyRevision = applyTextRevision(previousBody, operation.body)
      title = titleRevision.text
      body = bodyRevision.text
      reconstructedFrom = bodyRevision.reconstructedFrom === 'patch' || titleRevision.reconstructedFrom === 'patch'
        ? 'patch'
        : 'full'
    }
    const metadata = parseRevisionMetadata(operation.metadataRaw)
    versions.push({
      version: index + 1,
      title,
      body,
      metadata,
      metadataRaw: operation.metadataRaw,
      editReason: revisionEditReason(metadata),
      timestamp: operation.timestamp,
      block: operation.block,
      trxId: operation.trxId,
      operationId: operation.operationId,
      parentAuthor: operation.parentAuthor,
      parentPermlink: operation.parentPermlink,
      reconstructedFrom,
      titleChanged: !first && title !== previousTitle,
      bodyChanged: !first && body !== previousBody,
      metadataChanged: !first && operation.metadataRaw !== previousMetadataRaw
    })
    previousTitle = title
    previousBody = body
    previousMetadataRaw = operation.metadataRaw
  })

  const latest = versions[versions.length - 1] || null
  const hasExpectations = typeof expectedBody === 'string' || typeof expectedTitle === 'string'
  let verification
  if (!latest) {
    verification = { checked: hasExpectations, matches: false, reason: 'no-history' }
  } else if (!hasExpectations) {
    verification = { checked: false, matches: null, reason: 'not-checked' }
  } else {
    const bodyMatches = typeof expectedBody !== 'string' || latest.body === expectedBody
    const titleMatches = typeof expectedTitle !== 'string' || latest.title === expectedTitle
    const matches = bodyMatches && titleMatches
    verification = { checked: true, matches, reason: matches ? 'match' : 'mismatch' }
  }

  const numericTotal = Number(totalOperations)
  return {
    versions,
    totalOperations: totalOperations !== null && totalOperations !== undefined && Number.isFinite(numericTotal)
      ? numericTotal
      : ordered.length,
    truncated: Boolean(truncated),
    verification
  }
}

function diffLines (diffs) {
  const lines = []
  for (const [operation, text] of diffs) {
    if (!text) continue
    const kind = operation === 1 ? 'add' : operation === -1 ? 'remove' : 'equal'
    const segments = text.split('\n')
    const count = text.endsWith('\n') ? segments.length - 1 : segments.length
    for (let index = 0; index < count; index += 1) {
      lines.push({ op: kind, text: segments[index] })
    }
  }
  return lines
}

export function computeRevisionDiff (before = '', after = '') {
  if (before === after) return { lines: [], added: 0, removed: 0, changed: false }
  const dmp = new DiffMatchPatch()
  const { chars1, chars2, lineArray } = dmp.diff_linesToChars_(before, after)
  const diffs = dmp.diff_main(chars1, chars2, false)
  dmp.diff_charsToLines_(diffs, lineArray)
  const allLines = diffLines(diffs)
  let added = 0
  let removed = 0
  const changedIndexes = []
  allLines.forEach((line, index) => {
    if (line.op === 'add') added += 1
    if (line.op === 'remove') removed += 1
    if (line.op !== 'equal') changedIndexes.push(index)
  })
  if (!changedIndexes.length) return { lines: [], added: 0, removed: 0, changed: false }

  const ranges = []
  changedIndexes.forEach((index) => {
    const start = Math.max(0, index - DIFF_CONTEXT_LINES)
    const end = Math.min(allLines.length - 1, index + DIFF_CONTEXT_LINES)
    const last = ranges[ranges.length - 1]
    if (last && start <= last.end + 1) last.end = Math.max(last.end, end)
    else ranges.push({ start, end })
  })

  const lines = []
  let previousEnd = -1
  ranges.forEach((range) => {
    if (previousEnd >= 0 && range.start > previousEnd + 1) {
      lines.push({ op: 'gap', count: range.start - previousEnd - 1, text: '' })
    }
    for (let index = range.start; index <= range.end; index += 1) lines.push(allLines[index])
    previousEnd = range.end
  })
  return { lines, added, removed, changed: added > 0 || removed > 0 }
}

function commentsUrl (author, permlink, page) {
  const authorPart = encodeURIComponent(author)
  const permlinkPart = encodeURIComponent(permlink)
  return `${HAFBE_BASE_URL}/accounts/${authorPart}/operations/comments/${permlinkPart}?operation-types=1&direction=asc&page=${page}&page-size=${PAGE_SIZE}`
}

async function fetchJsonPage (url, { fetchImpl, timeoutMs }) {
  if (typeof fetchImpl !== 'function') {
    throw new RevisionHistoryError('network', 'Could not reach the revision index')
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    let response
    try {
      response = await fetchImpl(url, {
        headers: { Accept: 'application/json' },
        signal: controller?.signal
      })
    } catch (error) {
      if (controller?.signal.aborted) {
        throw new RevisionHistoryError('timeout', 'The revision index timed out', { cause: error })
      }
      throw new RevisionHistoryError('network', 'Could not reach the revision index', { cause: error })
    }
    if (!response.ok) {
      throw new RevisionHistoryError('response', `Revision index returned ${response.status}`)
    }
    try {
      return await response.json()
    } catch (error) {
      if (controller?.signal.aborted) {
        throw new RevisionHistoryError('timeout', 'The revision index timed out', { cause: error })
      }
      throw new RevisionHistoryError('response', 'Revision index returned invalid data', { cause: error })
    }
  } finally {
    clearTimeout(timer)
  }
}

async function fetchCommentOperations (author, permlink, { fetchImpl = globalThis.fetch, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const operations = []
  let totalOperations = null
  let truncated = false
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const payload = await fetchJsonPage(commentsUrl(author, permlink, page), { fetchImpl, timeoutMs })
    if (!payload || !Array.isArray(payload.operations_result)) {
      throw new RevisionHistoryError('response', 'Revision index returned an unexpected response')
    }
    operations.push(...payload.operations_result)
    const reportedTotal = Number(payload.total_operations)
    if (payload.total_operations !== null && payload.total_operations !== undefined && Number.isFinite(reportedTotal)) {
      totalOperations = reportedTotal
    }
    const reportedPages = Number(payload.total_pages)
    const pageCount = Number.isFinite(reportedPages) && reportedPages > 0
      ? reportedPages
      : (payload.operations_result.length >= PAGE_SIZE ? page + 1 : page)
    if (page >= pageCount) break
    if (page === MAX_PAGES) truncated = true
  }
  return {
    operations,
    totalOperations: totalOperations === null ? operations.length : totalOperations,
    truncated,
    fetchedAt: Date.now()
  }
}

function revisionCacheKey (author, permlink) {
  return `revisions:comment:${author}/${permlink}`
}

export async function fetchRevisionHistory (author, permlink, options = {}) {
  if (!author || !permlink) {
    throw new RevisionHistoryError('request', 'Author and permlink are required')
  }
  const { force = false, ...fetchOptions } = options
  return loadCached(
    revisionCacheKey(author, permlink),
    () => fetchCommentOperations(author, permlink, fetchOptions),
    { ttl: CACHE_TTL.revisions, force, swr: false }
  )
}

export async function fetchPostRevisions (author, permlink, options = {}) {
  const history = await fetchRevisionHistory(author, permlink, options)
  return {
    ...buildRevisions(history.operations, {
      expectedBody: options.expectedBody,
      expectedTitle: options.expectedTitle,
      totalOperations: history.totalOperations,
      truncated: history.truncated,
      author,
      permlink
    }),
    fetchedAt: history.fetchedAt
  }
}

export function revisionHistoryErrorMessage (error) {
  const code = error && error.code
  if (code === 'reconstruction') {
    return 'On-chain edits could not be reconstructed into a reliable revision. Banksia will not show a version that failed patch verification.'
  }
  if (code === 'timeout') return 'The revision index took too long to respond. Try again.'
  if (code === 'response') return 'The revision index returned an unexpected response. Try again.'
  if (code === 'network') return 'Could not reach the revision index. Check your connection and try again.'
  return 'Revision history is unavailable right now. Try again.'
}
