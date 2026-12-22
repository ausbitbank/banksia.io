// PWA share-target and file-handler intake for the composer.
//
// Shared text, URLs and Markdown/HTML/JSON/TXT files become local draft
// candidates that the creator reviews before anything is saved. This module
// never queues or publishes a post.

import { DRAFT_EXPORT_TYPE, MAX_BODY_BYTES, MAX_TITLE_CHARS, normalizeDraft, normalizeTags, parseDraftExport } from './drafts'
import { parseHtmlPost, parseMarkdownPost, titleFromFileName } from './post/postImport'
import { safeExternalUrl } from '../utils/safeUrl'

export const SHARE_PREFILL_SOURCE = 'pwa-share'
export const MAX_SHARE_FILES = 12
const MAX_SHARE_TEXT_CHARS = 2_000_000

function scalar (value) {
  if (Array.isArray(value)) return scalar(value[0])
  if (value === null || value === undefined) return ''
  return String(value)
}

function cleanText (value, max = MAX_BODY_BYTES) {
  // eslint-disable-next-line no-control-regex
  return scalar(value).replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim().slice(0, max)
}

function cleanTitle (value) {
  return cleanText(value, MAX_TITLE_CHARS * 2)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TITLE_CHARS)
}

function shareUrl (value) {
  const text = scalar(value).trim()
  if (!text) return ''
  const safe = safeExternalUrl(text)
  return safe && /^https?:\/\//i.test(safe) ? safe : ''
}

export function queryHasShare (query) {
  const source = query && typeof query === 'object' ? query : {}
  return Boolean(
    cleanText(source.text) ||
    cleanTitle(source.title) ||
    scalar(source.url).trim()
  )
}

/**
 * Parse Web Share Target GET params (`title`, `text`, `url`) into one
 * reviewable prefill candidate. Returns null when there is nothing shared.
 */
export function sharePrefillFromQuery (query, { now = Date.now() } = {}) {
  const source = query && typeof query === 'object' ? query : {}
  const title = cleanTitle(source.title)
  const text = cleanText(source.text)
  const url = shareUrl(source.url)
  if (!title && !text && !url) return null
  let body = text
  if (url && !body.includes(url)) body = body ? body + '\n\n' + url : url
  let finalTitle = title
  if (!finalTitle && url) {
    try {
      finalTitle = new URL(url).hostname.replace(/^www\./i, '').slice(0, MAX_TITLE_CHARS)
    } catch {
      finalTitle = ''
    }
  }
  if (!finalTitle && !body) return null
  return {
    source: SHARE_PREFILL_SOURCE,
    sourceLabel: 'Shared from another app',
    title: finalTitle,
    body,
    description: '',
    tags: [],
    coverImage: '',
    sharedUrl: url,
    createdAt: now
  }
}

function extractJsonItems (parsed, fileName) {
  if (Array.isArray(parsed)) {
    return parsed.flatMap(item => extractJsonItems(item, fileName))
  }
  if (!parsed || typeof parsed !== 'object') {
    const text = cleanText(parsed)
    return text ? [{ title: titleFromFileName(fileName), body: text }] : []
  }
  if (parsed.type === DRAFT_EXPORT_TYPE || Array.isArray(parsed.drafts)) {
    const text = JSON.stringify(parsed)
    const result = parseDraftExport(text)
    return result.drafts.map(draft => ({
      title: draft.title,
      body: draft.body,
      description: draft.description,
      tags: draft.tags,
      coverImage: draft.coverImage,
      draft
    }))
  }
  if (typeof parsed.html === 'string' && parsed.html.trim()) {
    const html = parseHtmlPost(parsed.html, fileName)
    return [{
      title: cleanTitle(parsed.title) || html.title,
      body: html.body,
      description: html.description,
      tags: html.tags,
      coverImage: html.coverImage
    }]
  }
  let body = cleanText(parsed.body ?? parsed.text ?? parsed.content ?? parsed.markdown ?? parsed.description ?? '')
  const url = shareUrl(parsed.url)
  if (url && !body.includes(url)) body = body ? body + '\n\n' + url : url
  const title = cleanTitle(parsed.title ?? parsed.name ?? '')
  if (!title && !body) return []
  const tags = Array.isArray(parsed.tags) ? normalizeTags(parsed.tags) : []
  return [{
    title: title || titleFromFileName(fileName),
    body,
    description: cleanText(parsed.description, 500),
    tags,
    coverImage: shareUrl(parsed.coverImage || parsed.image) || '',
    sharedUrl: url
  }]
}

function parseTextShare (name, type, text) {
  const lower = String(name || '').toLowerCase()
  const mime = String(type || '').toLowerCase().split(';')[0].trim()
  const ext = lower.match(/\.([a-z0-9]+)$/)?.[1] || ''
  if (ext === 'md' || ext === 'markdown' || mime === 'text/markdown' || mime === 'text/x-markdown') {
    const parsed = parseMarkdownPost(text, name)
    return [parsed]
  }
  if (ext === 'html' || ext === 'htm' || mime === 'text/html') {
    const parsed = parseHtmlPost(text, name)
    return [parsed]
  }
  if (ext === 'json' || mime === 'application/json' || mime.endsWith('+json')) {
    let parsed
    try {
      parsed = JSON.parse(text)
    } catch {
      return { error: 'That JSON file could not be parsed.' }
    }
    return extractJsonItems(parsed, name)
  }
  if (ext === 'txt' || ext === 'text' || mime === 'text/plain') {
    return [{ title: titleFromFileName(name), body: cleanText(text) }]
  }
  return { error: 'Unsupported shared file type. Use Markdown, HTML, JSON or TXT.' }
}

/**
 * Turn launchQueue-provided text file payloads (`{name,type,text}`) into
 * prefill candidates. Never throws and never writes drafts.
 */
export function sharePrefillFromFiles (files, { now = Date.now() } = {}) {
  const list = Array.from(files || []).slice(0, MAX_SHARE_FILES)
  const items = []
  const errors = []
  for (const file of list) {
    const name = cleanText(file?.name || 'shared.txt', 255) || 'shared.txt'
    const text = scalar(file?.text)
    if (text.length > MAX_SHARE_TEXT_CHARS) {
      errors.push(name + ' is too large to import here.')
      continue
    }
    if (!text.trim()) {
      errors.push(name + ' is empty.')
      continue
    }
    const parsed = parseTextShare(name, file?.type, text)
    if (parsed && !Array.isArray(parsed) && parsed.error) {
      errors.push(name + ': ' + parsed.error)
      continue
    }
    for (const raw of Array.isArray(parsed) ? parsed : []) {
      const title = cleanTitle(raw.title)
      const body = cleanText(raw.body)
      if (!title && !body) {
        errors.push(name + ' had no readable content.')
        continue
      }
      items.push({
        source: SHARE_PREFILL_SOURCE,
        sourceLabel: 'Shared file: ' + name,
        fileName: name,
        title,
        body,
        description: cleanText(raw.description, 500),
        tags: Array.isArray(raw.tags) ? normalizeTags(raw.tags) : [],
        coverImage: raw.coverImage || '',
        sharedUrl: raw.sharedUrl || '',
        draft: raw.draft || null,
        createdAt: now
      })
    }
  }
  return { source: SHARE_PREFILL_SOURCE, items, errors, now }
}

/** Read File-like objects from launchQueue handlers into parseable payloads. */
export async function readSharedFiles (files) {
  const list = Array.from(files || []).slice(0, MAX_SHARE_FILES)
  const out = []
  for (const handle of list) {
    try {
      const file = typeof handle?.getFile === 'function' ? await handle.getFile() : handle
      if (!file) continue
      const name = typeof file.name === 'string' ? file.name : 'shared.txt'
      const type = typeof file.type === 'string' ? file.type : ''
      if (Number(file.size) > MAX_SHARE_TEXT_CHARS * 4) {
        out.push({ name, type, text: ' '.repeat(MAX_SHARE_TEXT_CHARS + 1) })
        continue
      }
      const text = typeof file.text === 'function'
        ? await file.text()
        : typeof handle?.text === 'function' ? await handle.text() : ''
      out.push({ name, type, text })
    } catch {
      out.push({ name: 'shared file', type: '', text: '', error: true })
    }
  }
  return out
}

/** Content fields to pass to createDraft for one reviewed candidate. */
export function shareCandidateDraftInput (candidate) {
  if (!candidate) return null
  if (candidate.draft && typeof candidate.draft === 'object') {
    const draft = { ...candidate.draft }
    delete draft.id
    delete draft.owner
    delete draft.createdAt
    delete draft.updatedAt
    return draft
  }
  return {
    title: candidate.title || '',
    body: candidate.body || '',
    ...(candidate.description ? { description: candidate.description } : {}),
    ...(Array.isArray(candidate.tags) && candidate.tags.length ? { tags: candidate.tags } : {}),
    ...(candidate.coverImage ? { coverImage: candidate.coverImage } : {})
  }
}

/** Combine query and file prefills for the review dialog; first wins as list. */
export function mergeSharePrefill (queryPrefill, fileResult) {
  const items = []
  if (queryPrefill) items.push(queryPrefill)
  for (const item of fileResult?.items || []) items.push(item)
  if (!items.length) return null
  return {
    source: SHARE_PREFILL_SOURCE,
    items: items.map(item => normalizeShareCandidate(item)),
    errors: Array.isArray(fileResult?.errors) ? fileResult.errors : []
  }
}

function normalizeShareCandidate (candidate) {
  // Keep the already-normalized draft payload on candidates from draft
  // exports, otherwise only the display content is needed here.
  const source = candidate && typeof candidate === 'object' ? candidate : {}
  return {
    source: source.source || SHARE_PREFILL_SOURCE,
    sourceLabel: source.sourceLabel || 'Shared content',
    fileName: source.fileName || '',
    title: cleanTitle(source.title),
    body: cleanText(source.body),
    description: cleanText(source.description, 500),
    tags: Array.isArray(source.tags) ? normalizeTags(source.tags) : [],
    coverImage: source.coverImage || '',
    sharedUrl: source.sharedUrl || '',
    draft: source.draft ? normalizeDraft(source.draft) : null
  }
}

