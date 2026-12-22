// Pure parsing and validation for the PWA share target and file handlers.
//
// Shared content is untrusted text. Everything here produces plain, bounded
// values for review; HTML is converted to readable text and never returned as
// markup. Draft mapping only creates a local draft — nothing is signed or
// published.

import {
  MAX_BODY_BYTES,
  MAX_TITLE_CHARS,
  createDraft
} from 'src/services/drafts'

export const MAX_SHARE_FILE_BYTES = 512 * 1024
export const MAX_SHARE_TEXT_CHARS = 100000
export const MAX_SHARE_TAGS = 10
export const SHARE_FILE_ACCEPT = '.txt,.md,.markdown,.html,.htm,.json,text/plain,text/markdown,text/html,application/json'
export const SHARE_FORMAT_LABELS = Object.freeze({
  text: 'Plain text',
  markdown: 'Markdown',
  html: 'HTML (sanitized to text)',
  json: 'JSON',
  url: 'Link',
  mixed: 'Mixed content'
})

function scalar (value) {
  const first = Array.isArray(value) ? value[0] : value
  if (first === undefined || first === null) return ''
  return String(first)
}

function cleanText (value, limit = MAX_SHARE_TEXT_CHARS) {
  return scalar(value)
    // eslint-disable-next-line no-control-regex
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .slice(0, limit)
}

function cleanTitle (value) {
  return cleanText(value, 500)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

function byteLength (text) {
  try {
    return new TextEncoder().encode(String(text || '')).length
  } catch {
    return String(text || '').length * 3
  }
}

function unique (list) {
  return [...new Set((Array.isArray(list) ? list : []).filter(Boolean))]
}

export function normalizeShareUrl (value) {
  const raw = cleanText(value, 4096)
  if (!raw) return ''
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return ''
    const href = parsed.href
    return href.length <= 2048 ? href : href.slice(0, 2048)
  } catch {
    return ''
  }
}

function extractUrls (text) {
  const matches = String(text || '').match(/https?:\/\/[^\s<>"'`]+/gi) || []
  return matches
    .map(url => url.replace(/[),.;:!?]+$/, ''))
    .map(normalizeShareUrl)
    .filter(Boolean)
}

function firstUrl (text) {
  return extractUrls(text)[0] || ''
}

function fileBaseName (fileName) {
  const base = String(fileName || '').split(/[\\/]/).pop() || ''
  const withoutExt = base.replace(/\.[a-z0-9]+$/i, '')
  const label = withoutExt.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return cleanTitle(label)
}

function fileNameValue (fileName) {
  return cleanText(fileName, 300).split(/[\\/]/).pop() || 'shared-file'
}

function urlTitle (url) {
  const href = normalizeShareUrl(url)
  if (!href) return ''
  try {
    const parsed = new URL(href)
    const segments = parsed.pathname.split('/').filter(Boolean)
    const last = segments[segments.length - 1] || ''
    let decoded = last
    try { decoded = decodeURIComponent(last) } catch { decoded = last }
    const label = decoded.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim()
    return cleanTitle(label || parsed.hostname.replace(/^www\./i, ''))
  } catch {
    return ''
  }
}

function deriveTitleFromBody (body) {
  const lines = String(body || '').split(/\r?\n/)
  for (const line of lines) {
    const cleaned = line
      .replace(/^#{1,6}\s+/, '')
      .replace(/^\s*[-*+]\s+/, '')
      .replace(/^\s*>\s+/, '')
      .replace(/[*_`~]/g, '')
      .trim()
    if (cleaned) return cleanTitle(cleaned)
  }
  return ''
}

function clampShareBody (text, warnings) {
  let value = cleanText(text, MAX_SHARE_TEXT_CHARS + 1)
  if (value.length > MAX_SHARE_TEXT_CHARS) {
    value = value.slice(0, MAX_SHARE_TEXT_CHARS).trim()
    warnings.push('The shared content was trimmed to a reviewable preview.')
  }
  if (byteLength(value) > MAX_BODY_BYTES) {
    warnings.push('This content is longer than the 65,535-byte Hive post body limit; trim it in the composer before publishing.')
  }
  return value
}

function decodeHtmlEntities (value) {
  const named = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' '
  }
  return String(value || '').replace(/&(#x?[0-9a-f]+|[a-z]+);?/gi, (match, entity) => {
    const key = entity.toLowerCase()
    if (key[0] === '#') {
      const code = key[1] === 'x'
        ? Number.parseInt(key.slice(2), 16)
        : Number.parseInt(key.slice(1), 10)
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try { return String.fromCodePoint(code) } catch { return match }
      }
      return match
    }
    return Object.prototype.hasOwnProperty.call(named, key) ? named[key] : match
  })
}

function htmlInnerText (value) {
  return decodeHtmlEntities(String(value || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}

function extractHtmlTitle (html) {
  const source = String(html || '')
  const titleMatch = source.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)
  const title = titleMatch ? htmlInnerText(titleMatch[1]) : ''
  if (title) return cleanTitle(title)
  const heading = source.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)
  return heading ? cleanTitle(htmlInnerText(heading[1])) : ''
}

/** Convert untrusted HTML to readable Markdown-ish plain text. No HTML survives. */
export function htmlToReadable (html) {
  let output = String(html || '')
  output = output.replace(/<!--[\s\S]*?-->/g, ' ')
  output = output.replace(
    /<(head|script|style|noscript|template|svg|math|canvas|iframe|object|embed|form|select|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    ' '
  )
  output = output.replace(
    /<(script|style|noscript|template|svg|math|canvas|iframe|object|embed|form|select|textarea)\b[^>]*\/?>/gi,
    ' '
  )
  output = output.replace(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi, (_match, attrs, inner) => {
    const hrefMatch = String(attrs).match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
    const href = normalizeShareUrl(decodeHtmlEntities(hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || ''))
    const label = htmlInnerText(inner)
    if (!href) return label
    return '[' + (label || href) + '](' + href + ')'
  })
  output = output.replace(/<img\b[^>]*>/gi, ' ')
  output = output.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre\s*>/gi, (_match, inner) => {
    return '\n\n```\n' + htmlInnerText(inner).replace(/\s+$/g, '') + '\n```\n\n'
  })
  output = output.replace(/<code\b[^>]*>([\s\S]*?)<\/code\s*>/gi, (_match, inner) => {
    const text = htmlInnerText(inner)
    return text ? '`' + text + '`' : ''
  })
  output = output.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi, (_match, _tag, inner) => {
    const text = htmlInnerText(inner)
    return text ? '**' + text + '**' : ''
  })
  output = output.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi, (_match, _tag, inner) => {
    const text = htmlInnerText(inner)
    return text ? '*' + text + '*' : ''
  })
  output = output.replace(/<h([1-6])\b[^>]*>/gi, (_match, level) => {
    const depth = Math.min(6, Math.max(1, Number(level) || 1))
    return '\n\n' + '#'.repeat(depth) + ' '
  })
  output = output.replace(/<\/h[1-6]\s*>/gi, '\n\n')
  output = output.replace(/<li\b[^>]*>/gi, '\n- ')
  output = output.replace(/<br\s*\/?>/gi, '\n')
  output = output.replace(/<hr\s*\/?>/gi, '\n\n---\n\n')
  output = output.replace(
    /<\/(p|div|li|ul|ol|section|article|header|footer|blockquote|pre|table|tr|main|aside)\s*>/gi,
    '\n'
  )
  output = decodeHtmlEntities(output.replace(/<[^>]*>/g, ''))
  return output
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function looksLikeHtml (text) {
  return /<(?:!doctype\s+html|html|head|body|title|p|div|br|h[1-6]|ul|ol|li|a|strong|em|section|article|blockquote|table)\b[^>]*>/i.test(String(text || ''))
}

function looksLikeJson (text) {
  const trimmed = String(text || '').trim()
  if (!trimmed || !['{', '['].includes(trimmed[0])) return false
  try {
    JSON.parse(trimmed)
    return true
  } catch {
    return false
  }
}

export function allowedShareFileFormat (name, mimeType) {
  const lowerName = String(name || '').toLowerCase()
  const lowerType = String(mimeType || '').split(';')[0].trim().toLowerCase()
  const extension = (lowerName.match(/\.[a-z0-9]+$/) || [''])[0]
  if (['.md', '.markdown'].includes(extension) || ['text/markdown', 'text/x-markdown'].includes(lowerType)) return 'markdown'
  if (['.html', '.htm'].includes(extension) || lowerType === 'text/html') return 'html'
  if (extension === '.json' || ['application/json', 'text/json'].includes(lowerType)) return 'json'
  if (extension === '.txt' || lowerType === 'text/plain') return 'text'
  return null
}

function normalizeShareTags (value) {
  const list = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[\s,]+/)
      : []
  const tags = []
  for (const raw of list) {
    const tag = String(raw || '')
      .trim()
      .replace(/^#/, '')
      .toLowerCase()
    if (!/^[a-z0-9-]{1,24}$/.test(tag)) continue
    if (!tags.includes(tag)) tags.push(tag)
    if (tags.length >= MAX_SHARE_TAGS) break
  }
  return tags
}

function pickString (...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value
  }
  return ''
}

function parseJsonContent (text, fileName, warnings) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, error: 'This JSON file could not be parsed. Check that it is valid JSON.' }
  }

  let source = parsed
  if (source && typeof source === 'object' && !Array.isArray(source) && Array.isArray(source.drafts)) {
    const drafts = source.drafts.filter(item => item && typeof item === 'object')
    source = drafts.find(item => pickString(item.body, item.content, item.markdown, item.text, item.html)) || drafts[0] || {}
  }

  let title = ''
  let body = ''
  let url = ''
  let tags = []

  if (typeof source === 'string') {
    body = source
  } else if (source && typeof source === 'object' && !Array.isArray(source)) {
    title = cleanTitle(pickString(source.title, source.name, source.headline))
    const rawBody = source.body ?? source.content ?? source.markdown ?? source.text ?? source.description
    if (typeof rawBody === 'string') body = rawBody
    else if (rawBody && typeof rawBody === 'object') body = JSON.stringify(rawBody, null, 2)
    else if (typeof source.html === 'string') body = htmlToReadable(source.html)
    url = normalizeShareUrl(pickString(source.url, source.link, source.sourceUrl))
    tags = normalizeShareTags(source.tags)
  }

  if (!title && !body && !url) {
    body = '```json\n' + JSON.stringify(parsed, null, 2) + '\n```'
  }

  const cleanedBody = clampShareBody(body, warnings)
  if (!title && !cleanedBody && !url) {
    return { ok: false, error: 'This JSON file does not contain any reviewable content.' }
  }

  const fallbackTitle = cleanedBody.startsWith('```json')
    ? (fileBaseName(fileName) || 'Shared JSON')
    : (deriveTitleFromBody(cleanedBody) || fileBaseName(fileName) || 'Shared JSON')
  return {
    ok: true,
    format: 'json',
    title: cleanTitle(title || fallbackTitle),
    body: cleanedBody,
    url,
    tags,
    warnings
  }
}

/**
 * Parse a named format (or auto-detect) into reviewable plain content.
 * Never returns HTML markup; HTML is converted with htmlToReadable().
 */
export function parseShareContent ({ format = 'auto', text = '', fileName = '', title = '' } = {}) {
  const raw = cleanText(text, MAX_SHARE_TEXT_CHARS + 1)
  const warnings = []
  if (!raw) return { ok: false, error: 'This shared content is empty.' }

  let detected = format
  if (!detected || detected === 'auto') {
    if (looksLikeHtml(raw)) detected = 'html'
    else if (looksLikeJson(raw)) detected = 'json'
    else if (/^https?:\/\/\S+$/i.test(raw)) detected = 'url'
    else detected = fileName && allowedShareFileFormat(fileName, '') === 'markdown' ? 'markdown' : 'text'
  }

  if (detected === 'html') {
    const body = clampShareBody(htmlToReadable(raw), warnings)
    if (!body) return { ok: false, error: 'No readable text was found in this HTML.' }
    return {
      ok: true,
      format: 'html',
      title: cleanTitle(title || extractHtmlTitle(raw) || deriveTitleFromBody(body) || fileBaseName(fileName) || 'Shared HTML'),
      body,
      url: firstUrl(body),
      tags: [],
      warnings
    }
  }

  if (detected === 'json') {
    return parseJsonContent(raw, fileName, warnings)
  }

  if (detected === 'url' || /^https?:\/\/\S+$/i.test(raw)) {
    const singleUrl = normalizeShareUrl(raw)
    if (singleUrl) {
      return {
        ok: true,
        format: 'url',
        title: cleanTitle(title || urlTitle(singleUrl) || 'Shared link'),
        body: singleUrl,
        url: singleUrl,
        tags: [],
        warnings
      }
    }
  }

  const body = clampShareBody(raw, warnings)
  let heading = ''
  if (detected === 'markdown') {
    const match = body.match(/(^|\n)#{1,6}\s+(.+)/)
    heading = match ? cleanTitle(match[2]) : ''
  }
  return {
    ok: true,
    format: detected === 'markdown' ? 'markdown' : 'text',
    title: cleanTitle(title || heading || deriveTitleFromBody(body) || fileBaseName(fileName) || 'Shared text'),
    body,
    url: firstUrl(body),
    tags: [],
    warnings
  }
}

/**
 * Validate a shared file's name/type/size/text before review.
 * Returns either `{ ok: true, item }` or `{ ok: false, error }`.
 */
export function parseSharedFileContent ({ name = '', type = '', size = 0, text = '' } = {}) {
  const fileName = fileNameValue(name)
  const format = allowedShareFileFormat(fileName, type)
  if (!format) {
    return {
      ok: false,
      error: 'Unsupported file type. Share a .txt, .md, .markdown, .html, .htm or .json file.'
    }
  }
  const numericSize = Number(size)
  if (Number.isFinite(numericSize) && numericSize > MAX_SHARE_FILE_BYTES) {
    return { ok: false, error: 'This file is too large. Share files up to 512 KB.' }
  }
  const raw = String(text ?? '')
  if (raw.includes('\u0000')) {
    return { ok: false, error: 'This file does not look like readable text.' }
  }
  if (byteLength(raw) > MAX_SHARE_FILE_BYTES) {
    return { ok: false, error: 'This file is too large. Share files up to 512 KB.' }
  }
  if (!raw.trim()) {
    return { ok: false, error: 'This file is empty.' }
  }
  const warnings = []
  const parsed = parseShareContent({ format, text: raw, fileName, title: '' })
  if (!parsed.ok) return { ok: false, error: parsed.error }
  warnings.push(...(parsed.warnings || []))
  return {
    ok: true,
    item: {
      fileName,
      format: parsed.format,
      originalFormat: format,
      title: parsed.title,
      body: parsed.body,
      url: parsed.url,
      tags: parsed.tags,
      warnings
    }
  }
}

/** Read a browser File (or FileSystemFile) and validate it as shared content. */
export async function readSharedFile (file) {
  if (!file) return { ok: false, error: 'No file was provided.' }
  const name = typeof file.name === 'string' ? file.name : 'shared-file'
  const type = typeof file.type === 'string' ? file.type : ''
  const size = Number(file.size) || 0
  if (!allowedShareFileFormat(name, type)) {
    return {
      ok: false,
      error: 'Unsupported file type. Share a .txt, .md, .markdown, .html, .htm or .json file.'
    }
  }
  if (size > MAX_SHARE_FILE_BYTES) {
    return { ok: false, error: 'This file is too large. Share files up to 512 KB.' }
  }
  if (typeof file.text !== 'function') {
    return { ok: false, error: 'This browser could not read that file. Try sharing its text instead.' }
  }
  let text
  try {
    text = await file.text()
  } catch {
    return { ok: false, error: 'Could not read that file. It may have moved or be unavailable.' }
  }
  return parseSharedFileContent({ name, type, size, text })
}

/** Normalize the PWA share target query parameters (title/text/url). */
export function parseShareQuery (query = {}) {
  const source = query && typeof query === 'object' ? query : {}
  const warnings = []
  const title = cleanTitle(source.title)
    .slice(0, MAX_TITLE_CHARS)
  const rawText = cleanText(source.text, MAX_SHARE_TEXT_CHARS + 1)
  let text = rawText
  if (rawText.length > MAX_SHARE_TEXT_CHARS) {
    text = rawText.slice(0, MAX_SHARE_TEXT_CHARS)
    warnings.push('The shared text was trimmed to a reviewable preview.')
  }
  const rawUrl = cleanText(source.url, 4096)
  const url = normalizeShareUrl(rawUrl)
  if (rawUrl && !url) warnings.push('Only http and https links are included.')
  return { title, text, url, warnings }
}

/**
 * Combine share query fields and parsed files into one safe review object.
 * Body is plain text/Markdown; the page renders it with text interpolation.
 */
export function buildShareReview ({ title = '', text = '', url = '', files = [], warnings = [] } = {}) {
  const notes = [...(Array.isArray(warnings) ? warnings : [])]
  const explicitTitle = cleanTitle(title)
  const rawText = cleanText(text, MAX_SHARE_TEXT_CHARS + 1)
  let queryText = rawText
  if (rawText.length > MAX_SHARE_TEXT_CHARS) {
    queryText = rawText.slice(0, MAX_SHARE_TEXT_CHARS)
    notes.push('The shared text was trimmed to a reviewable preview.')
  }
  const rawUrl = cleanText(url, 4096)
  const queryUrl = normalizeShareUrl(rawUrl)
  if (rawUrl && !queryUrl) notes.push('Only http and https links are included.')

  const items = (Array.isArray(files) ? files : []).filter(Boolean)
  const pieces = []
  const formats = []
  let queryTitleFromContent = ''
  let fileTitleFromContent = ''
  let sourceUrl = queryUrl
  let fileName = ''
  let tags = []

  if (queryText.trim()) {
    const parsedQuery = parseShareContent({ format: 'auto', text: queryText, title: '' })
    if (parsedQuery.ok) {
      pieces.push(parsedQuery.body)
      formats.push(parsedQuery.format)
      if (!queryTitleFromContent) queryTitleFromContent = parsedQuery.title
      if (!sourceUrl && parsedQuery.url) sourceUrl = parsedQuery.url
      notes.push(...(parsedQuery.warnings || []))
    } else {
      notes.push(parsedQuery.error)
    }
  }

  for (const item of items) {
    const body = typeof item.body === 'string'
      ? item.body
      : typeof item.text === 'string'
        ? item.text
        : ''
    if (!body.trim()) continue
    pieces.push(body)
    formats.push(item.format || item.originalFormat || 'text')
    if (!fileTitleFromContent) fileTitleFromContent = cleanTitle(item.title)
    if (!sourceUrl && item.url) sourceUrl = normalizeShareUrl(item.url)
    if (!fileName && item.fileName) fileName = item.fileName
    tags = normalizeShareTags([...tags, ...(Array.isArray(item.tags) ? item.tags : [])])
    notes.push(...(Array.isArray(item.warnings) ? item.warnings : []))
  }

  if (!pieces.length && !sourceUrl && !explicitTitle) {
    return {
      ok: false,
      error: 'Share some text, a link or a supported file to review.',
      warnings: unique(notes),
      title: '',
      body: '',
      format: 'text',
      sourceUrl: '',
      fileName,
      tags,
      hasContent: false
    }
  }

  const titleFromContent = fileTitleFromContent || queryTitleFromContent
  let body = pieces.filter(Boolean).join('\n\n---\n\n').trim()
  if (sourceUrl && !body.includes(sourceUrl)) {
    body = body ? body + '\n\nSource: ' + sourceUrl : sourceUrl
  }
  if (formats.length === 0) formats.push(sourceUrl ? 'url' : 'text')
  const format = formats.every(item => item === formats[0]) ? formats[0] : 'mixed'
  const bodyBytes = byteLength(body)
  if (bodyBytes > MAX_BODY_BYTES) {
    notes.push('This content is longer than the 65,535-byte Hive post body limit; trim it in the composer before publishing.')
  }
  const finalTitle = cleanTitle(explicitTitle || titleFromContent || deriveTitleFromBody(body) || urlTitle(sourceUrl) || fileBaseName(fileName))
  return {
    ok: true,
    title: finalTitle || 'Shared draft',
    body,
    format,
    sourceUrl: sourceUrl || '',
    fileName,
    tags: tags.slice(0, MAX_SHARE_TAGS),
    warnings: unique(notes),
    hasContent: Boolean(finalTitle || body)
  }
}

/** Map a reviewed share payload to a fresh local draft. No signing or publishing. */
export function draftFromShareReview (review, { owner = null, now = Date.now() } = {}) {
  if (!review || review.ok !== true) {
    return { draft: null, error: (review && review.error) || 'There is nothing to save yet.' }
  }
  const title = cleanTitle(review.title)
  const body = typeof review.body === 'string' ? review.body.trim() : ''
  if (!title && !body) {
    return { draft: null, error: 'The shared content is empty.' }
  }
  const draft = createDraft({
    owner: owner || null,
    title,
    body,
    tags: normalizeShareTags(review.tags)
  }, now)
  if (!draft.title && !draft.body) {
    return { draft: null, error: 'The shared content could not be saved as a draft.' }
  }
  return { draft, error: '' }
}

export function shareFormatLabel (format) {
  return SHARE_FORMAT_LABELS[format] || 'Shared content'
}
